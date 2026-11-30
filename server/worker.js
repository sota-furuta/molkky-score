// モルック記録表（公開版）グループ同期 API
// Cloudflare Workers + D1。グループの合言葉（コード）を知る人だけが読み書きできる。
// 認証はコード自体（能力証明）。個人情報は扱わない前提の小さなAPI。
//
// エンドポイント:
//   POST /api/groups        -> { code } 新しいグループを作る
//   GET  /api/g/:code       -> { revision, doc } / 404
//   PUT  /api/g/:code       -> { revision } / 409 { revision, doc }（楽観ロック）
// doc はアプリの state 全体＋削除墓標＋updatedAt を入れた JSON オブジェクト。

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // 紛らわしい I,L,O,0,1 を除く31文字
const CODE_LEN = 10;
const MAX_DOC_BYTES = 1500000; // 1.5MB

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      "Cache-Control": "no-store",
    },
  });
}

function genCode() {
  const buf = new Uint32Array(CODE_LEN);
  crypto.getRandomValues(buf);
  let out = "";
  for (let i = 0; i < CODE_LEN; i++) out += CODE_ALPHABET[buf[i] % CODE_ALPHABET.length];
  return out;
}

function isValidCode(code) {
  if (typeof code !== "string" || code.length !== CODE_LEN) return false;
  for (const ch of code) if (!CODE_ALPHABET.includes(ch)) return false;
  return true;
}

// doc の最低限の形だけを検証する（中身の詳細な検証は受信側クライアントの sanitize が担う）
function isValidDoc(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return false;
  const st = doc.state;
  if (!st || typeof st !== "object" || Array.isArray(st)) return false;
  if (!Array.isArray(st.history)) return false;
  if (doc.deletedIds !== undefined) {
    if (!Array.isArray(doc.deletedIds)) return false;
    // 墓標も日時が解釈できるものだけを通す（文字列比較で永久に勝つ墓標を防ぐ）
    for (const t of doc.deletedIds) {
      if (!t || typeof t.id !== "string" || typeof t.at !== "string" || Number.isNaN(Date.parse(t.at))) return false;
    }
  }
  // updatedAt はマージ判定の軸になるため、日時として解釈できる文字列だけを通す
  if (typeof doc.updatedAt !== "string" || Number.isNaN(Date.parse(doc.updatedAt))) return false;
  // currentGame は null か、throws 配列を持つオブジェクトだけを通す（壊れた型で受信側を落とさないため）
  const cg = st.currentGame;
  if (cg !== null && cg !== undefined && (typeof cg !== "object" || Array.isArray(cg) || !Array.isArray(cg.throws))) return false;
  return true;
}

async function getGroup(env, code) {
  return env.DB.prepare("SELECT code, doc, revision FROM groups WHERE code = ?")
    .bind(code)
    .first();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      // 204 は本文を持てないため、json() を使わず空で返す
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    try {
      // グループ作成
      if (path === "/api/groups" && request.method === "POST") {
        for (let attempt = 0; attempt < 5; attempt++) {
          const code = genCode();
          const emptyDoc = {
            state: { lastNames: [], lastTeams: null, currentGame: null, history: [] },
            deletedIds: [],
            updatedAt: new Date().toISOString(),
            deviceId: "server",
          };
          try {
            await env.DB.prepare(
              "INSERT INTO groups (code, doc, revision, updated_at) VALUES (?, ?, 0, ?)"
            )
              .bind(code, JSON.stringify(emptyDoc), emptyDoc.updatedAt)
              .run();
            return json({ code }, 201);
          } catch (e) {
            // コード衝突（主キー制約）のときだけ再試行する
            if (String(e && e.message).includes("UNIQUE")) continue;
            throw e;
          }
        }
        return json({ error: "code_generation_failed" }, 500);
      }

      // グループの読み書き
      const m = path.match(/^\/api\/g\/([A-Z0-9]+)$/);
      if (m) {
        const code = m[1];
        if (!isValidCode(code)) return json({ error: "invalid_code" }, 400);

        if (request.method === "GET") {
          const row = await getGroup(env, code);
          if (!row) return json({ error: "group_not_found" }, 404);
          return json({ revision: row.revision, doc: JSON.parse(row.doc) });
        }

        if (request.method === "PUT") {
          const raw = await request.text();
          const enc = new TextEncoder();
          // サイズはバイト数で統一して測る（封筒ぶんの余裕は 1024 バイト）
          if (enc.encode(raw).length > MAX_DOC_BYTES + 1024) {
            return json({ error: "doc_too_large" }, 413);
          }
          let body;
          try {
            body = JSON.parse(raw);
          } catch (e) {
            return json({ error: "invalid_json" }, 400);
          }
          if (!body || !Number.isInteger(body.revision) || body.revision < 0) {
            return json({ error: "invalid_revision" }, 400);
          }
          if (!isValidDoc(body.doc)) return json({ error: "invalid_doc" }, 400);
          if (enc.encode(JSON.stringify(body.doc)).length > MAX_DOC_BYTES) {
            return json({ error: "doc_too_large" }, 413);
          }
          const res = await env.DB.prepare(
            "UPDATE groups SET doc = ?, revision = revision + 1, updated_at = ? WHERE code = ? AND revision = ?"
          )
            .bind(JSON.stringify(body.doc), body.doc.updatedAt, code, body.revision)
            .run();
          if (res.meta && res.meta.changes === 1) {
            return json({ revision: body.revision + 1 });
          }
          const row = await getGroup(env, code);
          if (!row) {
            // 行が消えている場合の復旧：revision 0 での PUT は、記録を持つ端末からの
            // 作り直しとして受け付ける（コード自体が能力証明である前提は変わらない）
            if (body.revision === 0) {
              try {
                await env.DB.prepare(
                  "INSERT INTO groups (code, doc, revision, updated_at) VALUES (?, ?, 1, ?)"
                )
                  .bind(code, JSON.stringify(body.doc), body.doc.updatedAt)
                  .run();
                return json({ revision: 1 });
              } catch (e) {
                if (!String(e && e.message).includes("UNIQUE")) throw e;
                const row2 = await getGroup(env, code);
                if (row2) return json({ revision: row2.revision, doc: JSON.parse(row2.doc) }, 409);
              }
            }
            return json({ error: "group_not_found" }, 404);
          }
          return json({ revision: row.revision, doc: JSON.parse(row.doc) }, 409);
        }

        return json({ error: "method_not_allowed" }, 405);
      }

      if (path === "/" || path === "/api") {
        return json({ name: "molkky-sync-api", ok: true });
      }
      return json({ error: "not_found" }, 404);
    } catch (e) {
      return json({ error: "internal_error" }, 500);
    }
  },
};

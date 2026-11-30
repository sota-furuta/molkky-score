// グループ同期 API（worker.js）の自動テスト。D1 をインメモリの偽物に差し替えて実行する。
// 実行方法: node server/test-worker.mjs
import worker from "./worker.js";

let pass = 0, fail = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass++; } else { fail++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
function ok(cond, label) { eq(!!cond, true, label); }

// --- 偽 D1 ---
// 注意：この偽物は SQL を解釈せず、文の形（接頭辞とリテラルの revision）で振り分ける。
// 実 SQL の誤りは検知できないため、発行された SQL の形状は sqlLog で別途検証する（W8）。
function makeDB() {
  const rows = new Map();
  const sqlLog = [];
  return {
    sqlLog,
    prepare(sql) {
      sqlLog.push(sql);
      let args = [];
      const stmt = {
        bind(...a) { args = a; return stmt; },
        async first() {
          if (sql.startsWith("SELECT")) {
            const r = rows.get(args[0]);
            return r ? { code: r.code, doc: r.doc, revision: r.revision } : null;
          }
          throw new Error("unexpected first(): " + sql);
        },
        async run() {
          if (sql.startsWith("INSERT")) {
            const [code, doc, updatedAt] = args;
            if (rows.has(code)) throw new Error("UNIQUE constraint failed: groups.code");
            const revision = sql.includes("?, ?, 1, ?") ? 1 : 0;
            rows.set(code, { code, doc, revision, updated_at: updatedAt });
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("UPDATE")) {
            const [doc, updatedAt, code, revision] = args;
            const r = rows.get(code);
            if (r && r.revision === revision) {
              r.doc = doc; r.revision += 1; r.updated_at = updatedAt;
              return { meta: { changes: 1 } };
            }
            return { meta: { changes: 0 } };
          }
          throw new Error("unexpected run(): " + sql);
        },
      };
      return stmt;
    },
  };
}
const db = makeDB();
const env = { DB: db };
const BASE = "https://api.example";
async function call(method, path, body) {
  const req = new Request(BASE + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await worker.fetch(req, env);
  let json = null;
  try { json = await res.json(); } catch (e) { /* 本文なし */ }
  return { status: res.status, json };
}
async function callRaw(method, path, rawBody) {
  const req = new Request(BASE + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: rawBody,
  });
  const res = await worker.fetch(req, env);
  let json = null;
  try { json = await res.json(); } catch (e) { /* 本文なし */ }
  return { status: res.status, json };
}
function sampleDoc(hist) {
  return {
    state: { lastNames: [], lastTeams: null, currentGame: null, history: hist || [] },
    deletedIds: [],
    updatedAt: "2026-12-01T10:00:00.000Z",
    deviceId: "dev1",
  };
}

// --- 作成と取得 ---
const created = await call("POST", "/api/groups");
eq(created.status, 201, "W1: グループ作成は 201");
ok(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/.test(created.json.code), "W1: コードは10文字・使用可能文字のみ");
const code = created.json.code;

const got0 = await call("GET", "/api/g/" + code);
eq(got0.status, 200, "W2: 作成直後の取得は 200");
eq(got0.json.revision, 0, "W2: 初期 revision は 0");
eq(got0.json.doc.state.history, [], "W2: 初期履歴は空");

eq((await call("GET", "/api/g/ZZZZZZZZZZ")).status, 404, "W3: 存在しないグループは 404");
eq((await call("GET", "/api/g/SHORT")).status, 400, "W3: 短いコードは 400");
eq((await call("GET", "/api/g/AB3KMN7XYI")).status, 400, "W3: 使えない文字（I）は 400");

// --- 楽観ロック ---
const doc1 = sampleDoc([{ id: "g1", players: ["A", "B"], throws: [{ p: 0, s: 5 }], finishedAt: "2026-12-01T09:00:00.000Z" }]);
eq((await call("PUT", "/api/g/" + code, { revision: 5, doc: doc1 })).status, 409, "W4: revision 不一致は 409");
const conflict = await call("PUT", "/api/g/" + code, { revision: 5, doc: doc1 });
eq(conflict.json.revision, 0, "W4: 409 の応答に現在の revision が入る");
const put1 = await call("PUT", "/api/g/" + code, { revision: 0, doc: doc1 });
eq(put1.status, 200, "W5: 正しい revision は 200");
eq(put1.json.revision, 1, "W5: revision が 1 になる");
const got1 = await call("GET", "/api/g/" + code);
eq(got1.json.doc.state.history.length, 1, "W5: 保存した履歴が返る");

// --- doc の検証 ---
eq((await call("PUT", "/api/g/" + code, { revision: 1, doc: { state: { history: "x" } } })).status, 400, "W6: 形が壊れた doc は 400");
// updatedAt を正しく付けた上で history だけを壊し、history チェック単独で落ちることを確かめる
{
  const badHist = sampleDoc([]);
  badHist.state.history = "x";
  eq((await call("PUT", "/api/g/" + code, { revision: 1, doc: badHist })).status, 400, "W6b: history が配列でない doc は 400（updatedAt は正常）");
  const badCg = sampleDoc([]);
  badCg.state.currentGame = 5;
  eq((await call("PUT", "/api/g/" + code, { revision: 1, doc: badCg })).status, 400, "W6b: currentGame が数値の doc は 400");
  const badCg2 = sampleDoc([]);
  badCg2.state.currentGame = {};
  eq((await call("PUT", "/api/g/" + code, { revision: 1, doc: badCg2 })).status, 400, "W6b: throws のない currentGame は 400");
  const badAt = sampleDoc([]);
  badAt.updatedAt = "not-a-date";
  eq((await call("PUT", "/api/g/" + code, { revision: 1, doc: badAt })).status, 400, "W6b: updatedAt が日時でない doc は 400");
  const badTomb = sampleDoc([]);
  badTomb.deletedIds = [{ id: "g1", at: "ZZZZ" }];
  eq((await call("PUT", "/api/g/" + code, { revision: 1, doc: badTomb })).status, 400, "W6b: 墓標の at が日時でない doc は 400");
}
eq((await call("PUT", "/api/g/" + code, { revision: 1, doc: null })).status, 400, "W6: doc が null は 400");
eq((await call("PUT", "/api/g/" + code, { doc: doc1 })).status, 400, "W6: revision 欠落は 400");
eq((await call("PUT", "/api/g/" + code, { revision: 1.5, doc: doc1 })).status, 400, "W6: revision が非整数は 400");
eq((await callRaw("PUT", "/api/g/" + code, "{")).status, 400, "W6: 壊れた JSON は 400");
eq((await call("PUT", "/api/g/ZZZZZZZZZZ", { revision: 3, doc: doc1 })).status, 404, "W6: 存在しないグループへの PUT（revision>0）は 404");

// --- 行が消えたグループの作り直し（upsert） ---
{
  const up = await call("PUT", "/api/g/KKKKKKKKKK", { revision: 0, doc: doc1 });
  eq(up.status, 200, "W9: 行が無いグループへの revision 0 の PUT は作り直しとして 200");
  eq(up.json.revision, 1, "W9: 作り直し後の revision は 1");
  const gotUp = await call("GET", "/api/g/KKKKKKKKKK");
  eq(gotUp.json.doc.state.history.length, 1, "W9: 作り直した doc が取得できる");
}

// --- サイズ上限 ---
{
  const big = sampleDoc([]);
  big.state.lastNames = ["x".repeat(1600000)];
  eq((await call("PUT", "/api/g/" + code, { revision: 1, doc: big })).status, 413, "W10: 1.5MB 超の doc は 413");
  // 第2段（doc 単体のバイト数）だけに当たる境界：文字数では上限未満でもバイト数では超える
  const edge = sampleDoc([]);
  edge.state.lastNames = ["あ".repeat(500100)]; // 500,100文字 / 1,500,300バイト
  const rawLen = new TextEncoder().encode(JSON.stringify({ revision: 1, doc: edge })).length;
  ok(rawLen <= 1500000 + 1024, "W10b: 前提として生ボディは第1段の上限以内");
  eq((await call("PUT", "/api/g/" + code, { revision: 1, doc: edge })).status, 413, "W10b: doc のバイト数が上限超なら 413（文字数でなくバイト数で測る）");
}

// --- その他 ---
eq((await call("GET", "/")).json.ok, true, "W7: ヘルスチェック");
eq((await call("DELETE", "/api/g/" + code)).status, 405, "W7: DELETE は 405");
eq((await call("OPTIONS", "/api/g/" + code)).status, 204, "W7: OPTIONS プリフライトは 204");

// --- SQL の形状（偽 D1 では意味論を検証できないための歯止め） ---
{
  const upd = db.sqlLog.find((s) => s.startsWith("UPDATE"));
  ok(upd && upd.includes("revision = revision + 1") && upd.includes("AND revision = ?"), "W8: UPDATE に楽観ロックの条件と加算が含まれる");
  const ins = db.sqlLog.find((s) => s.startsWith("INSERT"));
  ok(ins && ins.includes("INSERT INTO groups (code, doc, revision, updated_at)"), "W8: INSERT の対象列が schema と一致する");
  const sel = db.sqlLog.find((s) => s.startsWith("SELECT"));
  ok(sel && sel.includes("FROM groups WHERE code = ?"), "W8: SELECT が code で引いている");
}

console.log("worker tests: " + pass + " passed, " + fail + " failed");
process.exit(fail > 0 ? 1 : 0);

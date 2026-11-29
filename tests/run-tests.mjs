// モルック記録表（公開版）ルール計算 computeGame の自動テスト
//
// 実行方法（Node.js が必要です）:
//   node tests/run-tests.mjs
// リポジトリのどこから実行しても動きます（index.html の場所はこのファイルからの相対で解決します）。
//
// 仕組み: ../index.html の「// === RULES START ===」〜「// === RULES END ===」の間にある
// computeGame の実コードをそのまま読み込んで検証します。index.html 本体からは参照されません。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "..", "index.html"), "utf8");
const start = html.indexOf("// === RULES START ===");
const end = html.indexOf("// === RULES END ===");
if (start < 0 || end < 0 || end <= start) {
  console.error("FAIL: index.html から RULES 区間が見つかりません");
  process.exit(1);
}
const code = html.slice(start, end);
const computeGame = new Function(code + "\nreturn computeGame;")();

let pass = 0, fail = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass++; }
  else { fail++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
function T(list) { return list.map(function (pair) { return { p: pair[0], s: pair[1] }; }); }

// --- 1. 50点ちょうどで勝利 ---
{
  const r = computeGame(2, T([[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]]));
  eq(r.totals, [50, 20], "50点勝利: 合計");
  eq(r.winner, 0, "50点勝利: 勝者");
  eq(r.finished, true, "50点勝利: 終了");
  eq(r.computed[r.computed.length - 1].event, "win", "50点勝利: 最終投げのイベント");
}

// --- 2. バースト（50点を超えたら25点に戻る） ---
{
  const r = computeGame(2, T([[0,12],[1,1],[0,12],[1,1],[0,12],[1,1],[0,12],[1,1],[0,5]]));
  eq(r.totals[0], 25, "バースト: 48+5→25");
  eq(r.computed[r.computed.length - 1].event, "bust", "バースト: イベント");
  eq(r.finished, false, "バースト: まだ終了しない");
}

// --- 3. ミス3連続で失格 ---
{
  const r = computeGame(2, T([[0,0],[1,3],[0,0],[1,3],[0,0]]));
  eq(r.disqualified[0], true, "失格: disqualified");
  eq(r.computed[r.computed.length - 1].event, "dq", "失格: 3回目のミスのイベント");
  eq(r.missStreak[0], 3, "失格: ミス連続数");
}

// --- 4. 失格者は番をスキップされる ---
{
  // 3人。A(0)が3連続ミスで失格したあと、C(2)の次は A を飛ばして B(1) の番になる
  const r = computeGame(3, T([[0,0],[1,5],[2,5],[0,0],[1,5],[2,5],[0,0],[1,5],[2,5]]));
  eq(r.disqualified[0], true, "スキップ: Aが失格");
  eq(r.finished, false, "スキップ: 2人残っているので継続");
  eq(r.current, 1, "スキップ: Cの次はAを飛ばしてB");
}

// --- 5. 残り1人になったら勝利 ---
{
  const r = computeGame(3, T([[0,0],[1,0],[2,5],[0,0],[1,0],[2,5],[0,0],[1,0]]));
  eq(r.disqualified, [true, true, false], "残り1人: A・Bが失格");
  eq(r.winner, 2, "残り1人: 勝者はC");
  eq(r.finished, true, "残り1人: 終了");
  eq(r.totals[2], 10, "残り1人: Cの合計");
}

// --- 6. ラウンドごとの集計（ラウンド番号と投げごとの累計） ---
{
  const r = computeGame(2, T([[0,3],[1,4],[0,5],[1,6]]));
  eq(r.computed.map(function (t) { return t.round; }), [1, 1, 2, 2], "ラウンド: 番号");
  eq(r.computed.map(function (t) { return t.totalAfter; }), [3, 4, 8, 10], "ラウンド: 累計");
  eq(r.totals, [8, 10], "ラウンド: 最終合計");
  eq(r.nextRound, 3, "ラウンド: 次の投げは3ラウンド目");
  eq(r.current, 0, "ラウンド: 次の番はA");
}

// --- 7. ミスを挟んでも得点すればミス連続はリセットされる ---
{
  const r = computeGame(2, T([[0,0],[1,1],[0,0],[1,1],[0,7],[1,1],[0,0]]));
  eq(r.disqualified[0], false, "リセット: 失格にならない");
  eq(r.missStreak[0], 1, "リセット: 得点後のミスは1回目から");
}

console.log("computeGame tests: " + pass + " passed, " + fail + " failed");
process.exit(fail > 0 ? 1 : 0);

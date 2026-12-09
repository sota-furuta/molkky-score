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
const api = new Function(code + "\nreturn { computeGame: computeGame, teamMemberIndexAt: teamMemberIndexAt, teamNextMemberIndex: teamNextMemberIndex, teamColor: teamColor };")();
const computeGame = api.computeGame;
const teamMemberIndexAt = api.teamMemberIndexAt;
const teamNextMemberIndex = api.teamNextMemberIndex;
const teamColor = api.teamColor;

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

// --- 8. チーム戦：50点ちょうどで勝利（単位＝チーム） ---
{
  const r = computeGame(2, T([[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]]));
  eq(r.totals, [50, 20], "チーム50点勝利: 合計");
  eq(r.winner, 0, "チーム50点勝利: 勝者チーム");
  eq(r.finished, true, "チーム50点勝利: 終了");
}

// --- 9. チーム戦：バースト（チーム合計が50を超えたら25に戻る） ---
{
  const r = computeGame(2, T([[0,12],[1,1],[0,12],[1,1],[0,12],[1,1],[0,12],[1,1],[0,5]]));
  eq(r.totals[0], 25, "チームバースト: 48+5→25");
  eq(r.computed[r.computed.length - 1].event, "bust", "チームバースト: イベント");
}

// --- 10. チーム戦：ミス3連続でチームが失格し、番がスキップされる ---
{
  // 3チーム。チーム0が3連続ミスで失格したあと、チーム2の次はチーム0を飛ばしてチーム1の番
  const r = computeGame(3, T([[0,0],[1,5],[2,5],[0,0],[1,5],[2,5],[0,0],[1,5],[2,5]]));
  eq(r.disqualified[0], true, "チーム失格: チーム0が失格");
  eq(r.missStreak[0], 3, "チーム失格: ミス連続はチーム単位で3");
  eq(r.finished, false, "チーム失格: 2チーム残っているので継続");
  eq(r.current, 1, "チーム失格: チーム2の次はチーム0を飛ばしてチーム1");
}

// --- 11. チーム戦：残り1チームになったら勝利 ---
{
  const r = computeGame(3, T([[0,0],[1,0],[2,5],[0,0],[1,0],[2,5],[0,0],[1,0]]));
  eq(r.disqualified, [true, true, false], "チーム残り1: チーム0・1が失格");
  eq(r.winner, 2, "チーム残り1: 勝者はチーム2");
  eq(r.finished, true, "チーム残り1: 終了");
}

// --- 12. チーム戦：メンバーのローテーション（チーム内の投げ回数で順番に回る） ---
{
  const teams = [["A", "B"], ["C", "D"]];
  const throwsList = T([[0, 5], [1, 5], [0, 5], [1, 5], [0, 5]]);
  // 投げる順：チーム0→チーム1→…、チーム内は A→B→A… / C→D→C…
  eq(throwsList.map(function (_, i) { return teamMemberIndexAt(teams, throwsList, i); }), [0, 0, 1, 1, 0], "ローテーション: 各投げのメンバーindex");
  eq(teams[0][teamMemberIndexAt(teams, throwsList, 2)], "B", "ローテーション: チーム0の2投目はB");
  eq(teamNextMemberIndex(teams, throwsList, 0), 1, "ローテーション: チーム0の次はB(index1)");
  eq(teamNextMemberIndex(teams, throwsList, 1), 0, "ローテーション: チーム1の次はC(index0)");
  // メンバー数が違うチーム（3人）でも回る
  const teams3 = [["A", "B", "C"], ["D", "E"]];
  const throws3 = T([[0, 1], [1, 1], [0, 1], [1, 1], [0, 1], [1, 1], [0, 1]]);
  eq(throws3.map(function (_, i) { return teamMemberIndexAt(teams3, throws3, i); }), [0, 0, 1, 1, 2, 0, 0], "ローテーション: 3人チームは A→B→C→A");
}

// --- 13. チームの色（チームindexごとに固定、4色で回る） ---
{
  eq(teamColor(0), "#16a34a", "チーム色: 0番目は緑");
  eq(teamColor(-1), teamColor(0), "チーム色: -1は0番目と同じ色に倒す");
  eq(teamColor(1), "#2563eb", "チーム色: 1番目は青");
  eq(teamColor(2), "#b45309", "チーム色: 2番目は琥珀");
  eq(teamColor(3), "#7c3aed", "チーム色: 3番目は紫");
  eq(teamColor(4), teamColor(0), "チーム色: 5チーム目は0番目と同じ色に回る");
  eq(new Set([0, 1, 2, 3].map(teamColor)).size, 4, "チーム色: 4色は互いに異なる");
}

// ---------- computeStats（成績集計）のテスト ----------
// index.html から isTeamGame / memberNameForThrow / computeStats の実コードを抜き出して検証する。
// computeStats はグローバルな state.history を読むため、テスト用の state を引数で差し込む。
function extractFn(name) {
  const s = html.indexOf("function " + name + "(");
  if (s < 0) { console.error("FAIL: index.html から " + name + " が見つかりません"); process.exit(1); }
  const e = html.indexOf("\nfunction ", s + 10);
  return html.slice(s, e < 0 ? undefined : e);
}
const statsCode = ["isTeamGame", "memberNameForThrow", "newStatsEntry", "finalizeStatsList", "aggregatePlayerUnits", "computeStats", "computeTeamStats"].map(extractFnSync).join("\n");
function makeStats(history) {
  return new Function("state", code + "\n" + statsCode + "\nreturn computeStats;")({ history: history });
}
function makeTeamStats(history) {
  return new Function("state", code + "\n" + statsCode + "\nreturn computeTeamStats;")({ history: history });
}
let pass2 = 0, fail2 = 0;
function eq2(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass2++; }
  else { fail2++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
function byName(list, name) { return list.filter(function (s) { return s.name === name; })[0]; }
function H(players, list, extra) {
  const h = { players: players, throws: T(list), finishedAt: "2026-11-30T10:00:00.000Z" };
  if (extra) { Object.keys(extra).forEach(function (k) { h[k] = extra[k]; }); }
  return h;
}

// --- S1. 個人戦：50点ちょうどで勝利した人の集計 ---
{
  const cs = makeStats([H(["A", "B"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]])])();
  const a = byName(cs, "A"), b = byName(cs, "B");
  eq2([a.games, a.wins, a.exact50], [1, 1, 1], "S1: Aの試合/勝利/50点到達");
  eq2([a.throwCount, a.throwSum, a.perThrowAvg], [5, 50, 10], "S1: Aの投げ数/合計/1投平均");
  eq2([b.games, b.wins, b.throwCount, b.throwSum], [1, 0, 4, 20], "S1: Bの集計");
  eq2(cs[0].name, "A", "S1: 並びは勝利数の多いAが先頭");
}

// --- S2. 個人戦：バーストは投げた人、失格は本人の「失格」に数える ---
{
  const cs = makeStats([H(["A", "B", "C"], [[0,12],[1,0],[2,12],[0,12],[1,0],[2,12],[0,12],[1,0],[0,12],[2,12],[0,5],[2,12],[0,1],[2,2]])])();
  const a = byName(cs, "A"), b = byName(cs, "B"), c = byName(cs, "C");
  eq2([a.busts, a.throwCount, a.throwSum], [1, 6, 54], "S2: Aのバースト/投げ数/合計（バースト投げも投げ値のまま）");
  eq2([b.dqs, b.missCount, b.missRate], [1, 3, 100], "S2: Bの失格/ミス数/ミス率");
  eq2([c.wins, c.exact50], [1, 1], "S2: Cの勝利/50点到達");
}

// --- S3. 残り1人での勝利は「50点到達」に数えない ---
{
  const cs = makeStats([H(["A", "B"], [[0,0],[1,5],[0,0],[1,5],[0,0]])])();
  const a = byName(cs, "A"), b = byName(cs, "B");
  eq2([b.wins, b.exact50], [1, 0], "S3: Bは勝利だが50点到達ではない");
  eq2(a.dqs, 1, "S3: Aの失格");
}

// --- S4. チーム戦：投げはメンバー個人、勝敗はメンバー全員に数える ---
{
  const cs = makeStats([H(["チーム1", "チーム2"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]], { mode: "team", teams: [["A", "B"], ["C", "D"]] })])();
  const a = byName(cs, "A"), b = byName(cs, "B"), c = byName(cs, "C");
  eq2([a.games, a.wins, a.exact50], [1, 1, 1], "S4: A（勝ちチーム）の試合/勝利/50点到達");
  eq2([a.throwCount, a.throwSum], [3, 26], "S4: Aの投げはローテーション分だけ（12,12,2）");
  eq2([b.throwCount, b.throwSum], [2, 24], "S4: Bの投げ（12,12）");
  eq2([c.wins, c.throwCount, c.throwSum], [0, 2, 10], "S4: C（負けチーム）の集計");
}

// --- S5. チーム戦：チームの失格は個人の「失格」に数えない ---
{
  const cs = makeStats([H(["チーム1", "チーム2"], [[0,5],[1,0],[0,5],[1,0],[0,5],[1,0]], { mode: "team", teams: [["A", "B"], ["C", "D"]] })])();
  const a = byName(cs, "A"), c = byName(cs, "C"), d = byName(cs, "D");
  eq2([c.dqs, d.dqs], [0, 0], "S5: チーム失格でも個人の失格は0");
  eq2([a.wins, a.exact50], [1, 0], "S5: 残り1チームでの勝利は50点到達に数えない");
  eq2([c.missCount, d.missCount], [2, 1], "S5: ミスは投げた本人に数える");
}

// --- S6. 同じ名前が複数チームにいても二重に数えない ---
{
  const cs = makeStats([H(["T1", "T2"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]], { mode: "team", teams: [["A", "B"], ["A", "C"]] })])();
  const a = byName(cs, "A");
  eq2([a.games, a.wins], [1, 1], "S6: Aの試合/勝利は1試合分だけ");
  eq2([a.throwCount, a.throwSum], [5, 36], "S6: Aの投げは両チーム分を合算（26+10）");
}

// --- S7. 絞り込み（filterFn）は対象ゲームだけを集計する ---
{
  const g1 = H(["A", "B"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]]);
  const g2 = H(["A", "B"], [[0,5],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,2]], { finishedAt: "2026-11-01T10:00:00.000Z" });
  const all = makeStats([g1, g2])();
  eq2(byName(all, "B").games, 2, "S7: 絞り込みなしでは2試合");
  const filtered = makeStats([g1, g2])(function (h) { return h.finishedAt.indexOf("2026-11-30") === 0; });
  eq2([byName(filtered, "B").games, byName(filtered, "B").wins], [1, 0], "S7: 11/30のゲームだけに絞るとBは1試合0勝");
}

// --- S9. ブレイク（各ゲームの第1投＝先攻の投げ）の平均 ---
{
  const g1 = H(["A", "B"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]]); // 先攻A、ブレイク12点
  const g2 = H(["B", "A"], [[0,5],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,2]]); // 先攻B、ブレイク5点
  const g3 = H(["A", "B"], [[0,0],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,2]]); // 先攻A、ブレイクはミス（0点）
  const cs = makeStats([g1, g2, g3])();
  const a = byName(cs, "A"), b = byName(cs, "B");
  eq2([a.breakCount, a.breakSum, a.breakAvg], [2, 12, 6], "S9: Aのブレイク回数/合計/平均（12点と0点）");
  eq2([b.breakCount, b.breakSum, b.breakAvg], [1, 5, 5], "S9: Bのブレイク回数/合計/平均");
  const cs2 = makeStats([H(["A", "C"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]])])();
  eq2([byName(cs2, "C").breakCount, byName(cs2, "C").breakAvg], [0, 0], "S9: 先攻になったことがない人はブレイク0回・平均0");
}

// --- S10. チーム戦のブレイクは、先攻チームの1人目のメンバーに数える ---
{
  const g1 = H(["チーム1", "チーム2"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]], { mode: "team", teams: [["A", "B"], ["C", "D"]] }); // 先攻チーム1、ブレイクはAが12点
  const g2 = H(["チーム2", "チーム1"], [[0,7],[1,12],[0,7],[1,12],[0,7],[1,12],[0,7],[1,12],[0,7],[1,2]], { mode: "team", teams: [["C", "D"], ["A", "B"]] }); // 先攻チーム2、ブレイクはCが7点
  const cs = makeStats([g1, g2])();
  eq2([byName(cs, "A").breakCount, byName(cs, "A").breakSum, byName(cs, "A").breakAvg], [1, 12, 12], "S10: Aのブレイク（先攻チームの1人目）");
  eq2([byName(cs, "C").breakCount, byName(cs, "C").breakSum, byName(cs, "C").breakAvg], [1, 7, 7], "S10: Cのブレイク");
  eq2([byName(cs, "B").breakCount, byName(cs, "D").breakCount], [0, 0], "S10: 2人目メンバーにはブレイクを数えない");
}

// --- S8. 既定の並び順（勝利数→勝率→試合数） ---
{
  const g1 = H(["A", "B"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]]);
  const g2 = H(["A", "B"], [[0,5],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,2]]);
  const g3 = H(["C", "D"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]]);
  const cs = makeStats([g1, g2, g3])();
  // C: 1試合1勝（勝率100%）、A・B: 2試合1勝（勝率50%）→ C, A, B の順
  eq2(cs.map(function (s) { return s.name; }).slice(0, 3), ["C", "A", "B"], "S8: 勝率の高いCが先頭、同率のA・Bは登場順");
}

// --- S11. 個人戦／チーム戦の内訳（行タップで開く詳細の計算） ---
{
  const g1 = H(["A", "B"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]]); // 個人戦、Aが勝ち
  const g2 = H(["赤組", "青組"], [[0,5],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,2]], { mode: "team", teams: [["A", "B"], ["C", "D"]] }); // チーム戦、青組が勝ち
  const solo = makeStats([g1, g2])(function (h) { return h.mode !== "team"; });
  const team = makeStats([g1, g2])(function (h) { return h.mode === "team"; });
  eq2([byName(solo, "A").games, byName(solo, "A").wins], [1, 1], "S11: Aの個人戦は1試合1勝");
  eq2([byName(team, "A").games, byName(team, "A").wins], [1, 0], "S11: Aのチーム戦は1試合0勝");
  eq2(byName(team, "B").games, 1, "S11: Bのチーム戦も1試合");
}

// --- T1. チーム戦：チーム名ごとに集計する（メンバーが変わっても同じチーム名で集計） ---
{
  const g1 = H(["赤組", "青組"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]], { mode: "team", teams: [["A", "B"], ["C", "D"]] });
  const g2 = H(["赤組", "青組"], [[0,5],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,2]], { mode: "team", teams: [["A", "X"], ["C", "Y"]] });
  const cs = makeTeamStats([g1, g2])();
  const red = byName(cs, "赤組"), blue = byName(cs, "青組");
  eq2([red.games, red.wins, red.exact50], [2, 1, 1], "T1: 赤組の試合/勝利/50点到達");
  eq2([red.throwCount, red.throwSum], [10, 75], "T1: 赤組の投げ数/合計");
  eq2([blue.games, blue.wins], [2, 1], "T1: 青組の試合/勝利");
  eq2([red.breakCount, red.breakSum, red.breakAvg], [2, 17, 8.5], "T1: 赤組のブレイク（両ゲームとも先攻）");
  eq2([blue.breakCount, blue.breakAvg], [0, 0], "T1: 青組にブレイクはない");
  eq2(cs[0].name, "赤組", "T1: 同率なら登場順で赤組が先頭");
}

// --- T2. 個人戦の履歴はチーム集計に含まない ---
{
  const g1 = H(["赤組", "青組"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]], { mode: "team", teams: [["A", "B"], ["C", "D"]] });
  const g2 = H(["赤組", "青組"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]]); // 個人戦（同名だがチーム戦ではない）
  const cs = makeTeamStats([g1, g2])();
  eq2(byName(cs, "赤組").games, 1, "T2: 個人戦の履歴はチーム集計に入らない");
  eq2(cs.length, 2, "T2: チームは2つだけ");
}

// --- T3. チームの失格を数える ---
{
  const cs = makeTeamStats([H(["赤組", "青組"], [[0,0],[1,5],[0,0],[1,5],[0,0]], { mode: "team", teams: [["A", "B"], ["C", "D"]] })])();
  eq2([byName(cs, "赤組").dqs, byName(cs, "青組").wins], [1, 1], "T3: 失格したチームは失格1、相手チームは勝利1");
}

// --- T4. チーム戦：残り1チームでの勝利は50点到達に数えない ---
{
  const cs = makeTeamStats([H(["赤組", "青組"], [[0,0],[1,5],[0,0],[1,5],[0,0]], { mode: "team", teams: [["A", "B"], ["C", "D"]] })])();
  eq2([byName(cs, "青組").wins, byName(cs, "青組").exact50], [1, 0], "T4: 残り1チームでの勝利は50点到達に数えない");
}

// --- T5. 同じチーム名が1ゲームに2つあっても1試合分だけ数える ---
{
  const cs = makeTeamStats([H(["A", "A"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2],[1,2]], { mode: "team", teams: [["X", "Y"], ["Z", "W"]] })])();
  eq2(cs.length, 1, "T5: チームは1つだけ");
  eq2([byName(cs, "A").games, byName(cs, "A").wins, byName(cs, "A").throwCount], [1, 1, 5], "T5: 重複名は1試合・1勝・先頭チームの5投だけ");
}

// --- S12. 個人戦でも同じ名前が2人いても1試合分だけ数える ---
{
  const cs = makeStats([H(["A", "A"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]])])();
  eq2([byName(cs, "A").games, byName(cs, "A").wins, byName(cs, "A").throwCount], [1, 1, 5], "S12: 重複名は1試合・1勝・先頭の5投だけ");
  eq2(cs.length, 1, "S12: プレイヤーは1人だけ");
}

// --- B1. 内訳（行タップで開く詳細）の文面 ---
{
  const bdCode = ["isTeamGame", "memberNameForThrow", "newStatsEntry", "finalizeStatsList", "aggregatePlayerUnits", "computeStats", "statsBreakdown"].map(extractFnSync).join("\n");
  function breakdownFor(history) {
    // statsBreakdown は statsPeriodMatch（期間の絞り込み）を使うが、このテストは期間「すべて」で行うため
    // statsPeriodMatch は恒真のスタブで置き換える（日付依存の分岐はここでは対象外）。
    return new Function("state", "function statsPeriodMatch(h){ return true; }\n" + code + "\n" + bdCode + "\nreturn statsBreakdown;")({ history: history });
  }
  const g1 = H(["A", "B"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]]);
  const g2 = H(["赤組", "青組"], [[0,5],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,2]], { mode: "team", teams: [["A", "B"], ["C", "D"]] });
  const bd = breakdownFor([g1, g2]);
  eq2(bd("A"), "個人戦：1試合・1勝（勝率100%）／チーム戦：1試合・0勝（勝率0%）（期間の絞り込みのみ適用）", "B1: Aの内訳");
  eq2(bd("Z"), "個人戦：—／チーム戦：—（期間の絞り込みのみ適用）", "B1: 記録のない人は両方—");
}

// ---------- editWarnings（修正時の差分予告）のテスト ----------
// index.html から isTeamGame / editWarnings の実コードを抜き出して検証する。
// editWarnings はグローバルな editThrowIndex を参照するため、テストでは引数として差し込む。
// before / sim は previewEditThrow と同じ組み立て（対象の投げだけ差し替えて computeGame で再計算）。
const ewCode = ["isTeamGame", "editWarnings"].map(extractFnSync).join("\n");
function warningsFor(players, list, editIdx, newScore, extra) {
  const g = { players: players, throws: T(list) };
  if (extra) { Object.keys(extra).forEach(function (k) { g[k] = extra[k]; }); }
  const before = computeGame(players.length, g.throws);
  const simThrows = g.throws.map(function (t, i) { return i === editIdx ? { p: t.p, s: newScore } : { p: t.p, s: t.s }; });
  const sim = computeGame(players.length, simThrows);
  const fn = new Function("editThrowIndex", ewCode + "\nreturn editWarnings;")(editIdx);
  return fn(g, before, sim, newScore);
}
let pass5 = 0, fail5 = 0;
function eq5(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass5++; }
  else { fail5++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
const TEAM_G = { mode: "team", teams: [["a", "b"], ["c", "d"]] };

// --- E1. 修正した投げ自体が50点ちょうどで勝利になる ---
eq5(warningsFor(["A", "B"], [[0,12],[1,1],[0,12],[1,1],[0,12],[1,1],[0,12],[1,1],[0,1]], 8, 2),
  [{ cls: "win", text: "🏆 50点ちょうどで勝利になります！" }], "E1: 本人の投げで勝利");

// --- E2. 後続の投げで勝利が発生し、もとのバーストが消える ---
eq5(warningsFor(["A", "B"], [[0,10],[1,1],[0,12],[1,1],[0,12],[1,1],[0,12],[1,1],[0,5]], 0, 9),
  [{ cls: "win", text: "🏆 この修正で、Aが50点ちょうどで勝利し、試合が終了します" },
   { cls: "", text: "この修正で、Aのバーストがなくなります" }], "E2: 後続の投げで勝利＋バースト消滅");

// --- E3. 勝者交代（修正前はAの勝利、修正後はBの勝利） ---
eq5(warningsFor(["A", "B"], [[0,12],[1,12],[0,12],[1,12],[0,12],[1,12],[0,12],[1,12],[0,2],[1,2]], 8, 1),
  [{ cls: "win", text: "🏆 この修正で、勝者がBに変わります" }], "E3: 勝者交代");

// --- E4. 修正した投げ自体が3回目のミスで失格になる（3人戦） ---
eq5(warningsFor(["A", "B", "C"], [[0,0],[1,5],[2,5],[0,0],[1,5],[2,5],[0,5]], 6, 0),
  [{ cls: "dq", text: "⚠ ミス3回連続で失格になります" }], "E4: 本人の投げで失格");

// --- E5. 後続の投げで第三者（B）が失格になる ---
// 修正前はAが途中で勝利し、Bの最後のミスは無効（ignored）。修正で試合が続くと、そのミスが3回連続になってBが失格する
eq5(warningsFor(["A", "B"], [[0,12],[1,0],[0,12],[1,0],[0,12],[1,5],[0,12],[1,0],[0,2],[1,0],[0,0],[1,0]], 8, 1),
  [{ cls: "dq", text: "⚠ この修正で、Bがミス3回連続で失格になります" }], "E5: 後続の投げで第三者が失格");

// --- E6. 後続の投げで第三者（B）がバーストし、勝者がいなくなって試合が再開する ---
eq5(warningsFor(["A", "B"], [[0,12],[1,12],[0,12],[1,12],[0,12],[1,12],[0,12],[1,12],[0,2],[1,5]], 8, 1),
  [{ cls: "", text: "この修正で勝者がいなくなり、試合が再開します" },
   { cls: "bust", text: "⚠ この修正で、Bがバーストし、25点に戻ります" }], "E6: 後続バースト（第三者）＋再開");

// --- E7. 修正した投げ自体がバーストする ---
eq5(warningsFor(["A", "B"], [[0,12],[1,1],[0,12],[1,1],[0,12],[1,1],[0,12],[1,1],[0,1]], 8, 5),
  [{ cls: "bust", text: "⚠ 50点を超えるためバーストし、25点に戻ります" }], "E7: 本人の投げでバースト");

// --- E8. 失格が取り消され、試合が再開する ---
eq5(warningsFor(["A", "B"], [[0,0],[1,5],[0,0],[1,5],[0,0]], 2, 5),
  [{ cls: "", text: "この修正で勝者がいなくなり、試合が再開します" },
   { cls: "", text: "この修正で、Aの失格が取り消されます" }], "E8: 失格の取り消し＋再開");

// --- E9. ミス2回連続の状態予告（失格にはならない） ---
eq5(warningsFor(["A", "B"], [[0,0],[1,5],[0,5]], 2, 0),
  [{ cls: "dq", text: "⚠ ミス2回連続になります。次にミスすると失格になります" }], "E9: ミス2回連続の予告");

// --- E10. 後続の自分の投げがバーストする（修正した投げ自体はバーストしない） ---
eq5(warningsFor(["A", "B"], [[0,8],[1,1],[0,12],[1,1],[0,12],[1,1],[0,12],[1,1],[0,5]], 0, 10),
  [{ cls: "bust", text: "⚠ この修正で、Aがバーストし、25点に戻ります" }], "E10: 後続バースト（本人）");

// --- E11. チーム戦の文言（バースト） ---
eq5(warningsFor(["赤組", "青組"], [[0,12],[1,1],[0,12],[1,1],[0,12],[1,1],[0,12],[1,1],[0,1]], 8, 5, TEAM_G),
  [{ cls: "bust", text: "⚠ 50点を超えるためチームがバーストし、25点に戻ります" }], "E11: チーム戦のバースト文言");

// --- E12. チーム戦の文言（勝利） ---
eq5(warningsFor(["赤組", "青組"], [[0,12],[1,1],[0,12],[1,1],[0,12],[1,1],[0,12],[1,1],[0,1]], 8, 2, TEAM_G),
  [{ cls: "win", text: "🏆 50点ちょうどでチームの勝利になります！" }], "E12: チーム戦の勝利文言");

// --- E13. イベントに変化がなければ予告は空 ---
eq5(warningsFor(["A", "B"], [[0,5],[1,5],[0,5]], 0, 7), [], "E13: 変化なしは予告なし");

// --- E14. チーム戦の失格取り消し（3チーム） ---
eq5(warningsFor(["赤組", "青組", "黄組"], [[0,0],[1,5],[2,5],[0,0],[1,5],[2,5],[0,0]], 3, 5, { mode: "team", teams: [["a","b"],["c","d"],["e","f"]] }),
  [{ cls: "", text: "この修正で、赤組の失格が取り消されます" }], "E14: チーム戦の失格取り消し");

// --- E15. 3チームでの波及予告：後続の投げで第三者チームが失格になる ---
// 修正前は赤組が途中で勝利し、青組の最後のミスは無効（ignored）。修正で試合が続くと、そのミスが3回連続になって青組が失格する（勝者がいなくなる再開予告も同時に出る）
eq5(warningsFor(["赤組", "青組", "黄組"], [[0,12],[1,0],[2,5],[0,12],[1,0],[2,5],[0,12],[1,5],[2,5],[0,12],[1,0],[2,5],[0,2],[1,0],[2,5],[0,0],[1,0]], 12, 1, { mode: "team", teams: [["a","b"],["c","d"],["e","f"]] }),
  [{ cls: "", text: "この修正で勝者がいなくなり、試合が再開します" },
   { cls: "dq", text: "⚠ この修正で、青組がミス3回連続で失格になります" }], "E15: 3チームでの波及予告（失格）");

// --- E16. 3チームでの波及予告：後続の投げで第三者チームがバーストする ---
eq5(warningsFor(["赤組", "青組", "黄組"], [[0,12],[1,12],[2,5],[0,12],[1,12],[2,5],[0,12],[1,12],[2,5],[0,12],[1,12],[2,5],[0,2],[1,5],[2,5]], 12, 1, { mode: "team", teams: [["a","b"],["c","d"],["e","f"]] }),
  [{ cls: "", text: "この修正で勝者がいなくなり、試合が再開します" },
   { cls: "bust", text: "⚠ この修正で、青組がバーストし、25点に戻ります" }], "E16: 3チームでの波及予告（バースト）");

// ---------- previewEditThrow（修正前→修正後の合計）のテスト ----------
// index.html から isTeamGame / editWarnings / previewEditThrow の実コードを抜き出して検証する。
// previewEditThrow はグローバルな state と editThrowIndex を参照するため、テストでは引数として差し込む。
const pvCode = ["isTeamGame", "editWarnings", "previewEditThrow"].map(extractFnSync).join("\n");
function previewFor(players, list, editIdx, newScore, extra) {
  const g = { players: players, throws: T(list) };
  if (extra) { Object.keys(extra).forEach(function (k) { g[k] = extra[k]; }); }
  const fn = new Function("state", "editThrowIndex", code + "\n" + pvCode + "\nreturn previewEditThrow;")({ currentGame: g }, editIdx);
  return fn(newScore);
}
let pass7 = 0, fail7 = 0;
function eq7(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass7++; }
  else { fail7++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}

// --- P1. 個人戦：修正前24点 → 修正後13点 ---
{
  const pv = previewFor(["A", "B"], [[0,12],[1,5],[0,12],[1,5]], 0, 1);
  eq7([pv.totalBefore, pv.totalAfter, pv.remain], [24, 13, 37], "P1: 個人戦の修正前→修正後（24点 → 13点）");
  eq7(pv.warnings, [], "P1: イベント変化なしで予告は空");
}

// --- P2. チーム戦：チーム合計の修正前24点 → 修正後13点 ---
{
  const pv = previewFor(["赤組", "青組"], [[0,12],[1,5],[0,12],[1,5]], 0, 1, { mode: "team", teams: [["a","b"],["c","d"]] });
  eq7([pv.totalBefore, pv.totalAfter, pv.remain], [24, 13, 37], "P2: チーム戦の修正前→修正後（チーム合計）");
}

// ============================================================
// グループ同期（純関数）のテスト
// ============================================================
const syncStart = html.indexOf("// === SYNC START ===");
const syncEnd = html.indexOf("// === SYNC END ===");
if (syncStart < 0 || syncEnd < 0 || syncEnd <= syncStart) {
  console.error("FAIL: index.html から SYNC 区間が見つかりません");
  process.exit(1);
}
// sanitizeSyncDoc が使う既存の sanitize 系も実コードから切り出して注入する
function extractFnSync(name) {
  const start = html.indexOf("function " + name + "(");
  if (start < 0) throw new Error("function not found: " + name);
  const end = html.indexOf("\nfunction ", start + 10);
  return html.slice(start, end < 0 ? undefined : end);
}
const syncPrelude = ["sanitizePlayers", "sanitizeThrows", "sanitizeTeams", "sanitizeGame", "sanitizeLastTeams", "uid"].map(extractFnSync).join("\n");
const syncApi = new Function("var sanitizeDroppedCount = 0;\nvar sanitizeDroppedDetail = { history: 0, current: 0, throws: 0 };\n" + syncPrelude + "\n" + html.slice(syncStart, syncEnd) + "\nreturn { isValidGroupCode: isValidGroupCode, normalizeGroupCode: normalizeGroupCode, diffDeletedIds: diffDeletedIds, mergeSyncDocs: mergeSyncDocs, buildSyncDoc: buildSyncDoc, sanitizeSyncDoc: sanitizeSyncDoc };")();
const { isValidGroupCode, normalizeGroupCode, diffDeletedIds, mergeSyncDocs, buildSyncDoc, sanitizeSyncDoc } = syncApi;
let pass4 = 0, fail4 = 0;
function eq4(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass4++; } else { fail4++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
function sG(id, finishedAt) { return { id: id, players: ["A", "B"], throws: [{ p: 0, s: 5 }], finishedAt: finishedAt }; }
function sCG(id, n) { return { id: id, players: ["A", "B"], throws: Array.from({ length: n }, () => ({ p: 0, s: 5 })) }; }
function sDOC(hist, opts) {
  opts = opts || {};
  return { state: { lastNames: opts.names || [], lastTeams: null, currentGame: opts.cur || null, history: hist }, deletedIds: opts.del || [], updatedAt: opts.at || "2026-12-01T00:00:00.000Z", deviceId: opts.dev || "d1" };
}
const T1 = "2026-12-01T10:00:00.000Z", T15 = "2026-12-01T10:30:00.000Z", T2 = "2026-12-01T11:00:00.000Z";

// --- コード検証 ---
eq4(isValidGroupCode("AB3KMN7XYZ"), true, "SY1: 正しいコード");
eq4(isValidGroupCode("AB3KMN7XY"), false, "SY1: 9文字は不可");
eq4(isValidGroupCode("AB3KMN7XYI"), false, "SY1: I は使えない");
eq4(isValidGroupCode("AB3KMN7XY0"), false, "SY1: 0 は使えない");
eq4(isValidGroupCode("ab3kmn7xyz"), false, "SY1: 小文字は不可");
eq4(normalizeGroupCode("ab3k-mn7 xyz"), "AB3KMN7XYZ", "SY1: 正規化（大文字化・記号除去）");

// --- 削除差分 ---
eq4(diffDeletedIds(["a", "b", "c"], ["a", "c"]), ["b"], "SY2: 消えた id だけ返す");
eq4(diffDeletedIds([], ["a"]), [], "SY2: 前回が空なら削除なし");

// --- M1. 履歴の union と finishedAt 順 ---
{
  const m = mergeSyncDocs(sDOC([sG("g1", "2026-11-30T10:00:00.000Z")], { at: T1 }), sDOC([sG("g2", "2026-11-30T09:00:00.000Z")], { at: T2 }));
  eq4(m.state.history.map((g) => g.id), ["g2", "g1"], "M1: 両側の履歴が合わさり古い順に並ぶ");
}
// --- M2. 墓標：古いdocにだけある試合は復活しない ---
{
  const older = sDOC([sG("g1", "2026-11-30T10:00:00.000Z")], { at: T1 });
  const newer = sDOC([], { at: T2, del: [{ id: "g1", at: T15 }] });
  eq4(mergeSyncDocs(older, newer).state.history, [], "M2: 削除された試合は残らない");
}
// --- M3. 墓標より新しいdocに含まれていれば残る（削除の取り消し） ---
{
  const older = sDOC([], { at: T1, del: [{ id: "g1", at: T15 }] });
  const newer = sDOC([sG("g1", "2026-11-30T10:00:00.000Z")], { at: T2 });
  eq4(mergeSyncDocs(older, newer).state.history.map((g) => g.id), ["g1"], "M3: 取り消された削除は無効になる");
}
// --- M4. 進行中ゲーム：新しい方で終了済みなら新しい方（null）を採用 ---
{
  const older = sDOC([], { at: T1, cur: sCG("g9", 3) });
  const newer = sDOC([sG("g9", "2026-12-01T10:50:00.000Z")], { at: T2, cur: null });
  eq4(mergeSyncDocs(older, newer).state.currentGame, null, "M4: 終了済みのゲームは進行中に戻らない");
}
// --- M5. 同じゲーム同士は投げ数が多い方 ---
{
  const a = sDOC([], { at: T1, cur: sCG("g9", 3) });
  const b = sDOC([], { at: T2, cur: sCG("g9", 5) });
  eq4(mergeSyncDocs(a, b).state.currentGame.throws.length, 5, "M5: 同一ゲームは進んでいる方");
}
// --- M6. 別々の進行中ゲームは投げ数が多い方（古いdocでも） ---
{
  const a = sDOC([], { at: T2, cur: sCG("ga", 2) });
  const b = sDOC([], { at: T1, cur: sCG("gb", 6) });
  eq4(mergeSyncDocs(a, b).state.currentGame.id, "gb", "M6: 別のゲーム同士でも進んでいる方を残す");
}
// --- M7. lastNames は新しい方 ---
{
  const a = sDOC([], { at: T1, names: ["古い"] });
  const b = sDOC([], { at: T2, names: ["新しい"] });
  eq4(mergeSyncDocs(a, b).state.lastNames, ["新しい"], "M7: 前回入力は新しいdocから");
}
// --- M8. buildSyncDoc の形 ---
{
  const d = buildSyncDoc({ lastNames: ["A"], lastTeams: null, currentGame: null, history: [sG("g1", "2026-11-30T10:00:00.000Z")] }, [{ id: "gx", at: T1 }], "dev1", T2);
  eq4([d.state.history.length, d.deletedIds.length, d.updatedAt, d.deviceId], [1, 1, T2, "dev1"], "M8: doc の形がそろう");
}
// --- M9. 墓標は300件で頭打ち ---
{
  const many = [];
  for (let i = 0; i < 350; i++) many.push({ id: "t" + i, at: "2026-12-01T00:00:" + String(i % 60).padStart(2, "0") + ".000Z" });
  const m = mergeSyncDocs(sDOC([], { at: T1, del: many }), sDOC([], { at: T2 }));
  eq4(m.deletedIds.length, 300, "M9: 墓標は300件に制限される");
}
// --- M10. 同じゲーム・同数のタイは新しい方 ---
{
  const gA = sCG("g9", 2); gA.throws[0].s = 5;
  const gB = sCG("g9", 2); gB.throws[0].s = 9;
  const m = mergeSyncDocs(sDOC([], { at: T1, cur: gA }), sDOC([], { at: T2, cur: gB }));
  eq4(m.state.currentGame.throws[0].s, 9, "M10: 同一ゲーム同数は新しいdocの内容");
}
// --- M11. updatedAt が同値でも履歴は union される ---
{
  const m = mergeSyncDocs(sDOC([sG("g1", "2026-11-30T10:00:00.000Z")], { at: T1 }), sDOC([sG("g2", "2026-11-30T11:00:00.000Z")], { at: T1 }));
  eq4(m.state.history.map((g) => g.id), ["g1", "g2"], "M11: 同時刻のdoc同士でも合わさる");
}
// --- M12. 同じ試合の内容が違えば新しい方が勝つ（スコア修正の同期） ---
{
  const old1 = sG("g1", "2026-11-30T10:00:00.000Z");
  const new1 = sG("g1", "2026-11-30T10:00:00.000Z"); new1.throws.push({ p: 1, s: 7 });
  const m = mergeSyncDocs(sDOC([old1], { at: T1 }), sDOC([new1], { at: T2 }));
  eq4(m.state.history[0].throws.length, 2, "M12: 同一idは新しいdocの内容が勝つ");
}
// --- M13. 新しい方に進行中ゲームがなく、古い方のが未終了なら古い方を残す ---
{
  const m = mergeSyncDocs(sDOC([], { at: T1, cur: sCG("g7", 4) }), sDOC([], { at: T2, cur: null }));
  eq4(m.state.currentGame && m.state.currentGame.id, "g7", "M13: 未終了のゲームは消えない");
}
// --- M14. 同一idの墓標が複数あれば最新の at が残る ---
{
  const m = mergeSyncDocs(sDOC([], { at: T1, del: [{ id: "gx", at: T1 }] }), sDOC([], { at: T2, del: [{ id: "gx", at: T2 }] }));
  eq4(m.deletedIds, [{ id: "gx", at: T2 }], "M14: 墓標はidごとに最新だけ残る");
}
// --- M15. 特殊な id（__proto__ 等）でもマージが崩れない ---
{
  const evil = sG("__proto__", "2026-11-30T10:00:00.000Z");
  const m = mergeSyncDocs(sDOC([evil], { at: T1 }), sDOC([], { at: T2 }));
  eq4(m.state.history.map((g) => g.id), ["__proto__"], "M15: __proto__ という id の試合も消えない");
  const m2 = mergeSyncDocs(sDOC([sG("toString", "2026-11-30T10:00:00.000Z")], { at: T1 }), sDOC([], { at: T2, del: [] }));
  eq4(m2.state.history.length, 1, "M15: toString という id でも墓標判定が誤らない");
}
// --- S1. sanitizeSyncDoc（受信docの整形） ---
{
  const bad = {
    state: { lastNames: ["A", 5], lastTeams: null, currentGame: 5, history: [sG("g1", "2026-11-30T10:00:00.000Z"), { id: "bad" }] },
    deletedIds: [{ id: "gx", at: "ZZZZ" }, { id: "gy", at: T1 }],
    updatedAt: "not-a-date",
    deviceId: 42,
  };
  const clean = sanitizeSyncDoc(bad);
  eq4(clean.state.currentGame, null, "S1: 壊れた currentGame は null になる");
  eq4(clean.state.history.map((g) => g.id), ["g1"], "S1: 壊れた履歴は落ち、正しいものだけ残る");
  eq4(clean.state.lastNames, ["A"], "S1: 名前は文字列だけ残る");
  eq4(clean.deletedIds, [{ id: "gy", at: T1 }], "S1: 日時でない墓標は除去される");
  eq4(clean.updatedAt, "1970-01-01T00:00:00.000Z", "S1: updatedAt が日時でなければ 1970 に落ちる");
  eq4(clean.deviceId, "", "S1: deviceId が文字列でなければ空になる");
  eq4(sanitizeSyncDoc(null).state.history, [], "S1: doc が null でも落ちない");
  eq4(sanitizeSyncDoc({ state: [], deletedIds: "x", updatedAt: T1 }).deletedIds, [], "S1: deletedIds が配列でなければ空になる");
  const lt = sanitizeSyncDoc({ state: { lastNames: [], lastTeams: { names: ["T1", "T2"], members: [["a", "b"], ["c", "d"]] }, currentGame: null, history: [] }, deletedIds: [], updatedAt: T1 });
  eq4(lt.state.lastTeams.names, ["T1", "T2"], "S1: 正しい lastTeams はそのまま通る");
  const ltBad = sanitizeSyncDoc({ state: { lastNames: [], lastTeams: { names: ["T1"], members: [] }, currentGame: null, history: [] }, deletedIds: [], updatedAt: T1 });
  eq4(ltBad.state.lastTeams, null, "S1: 壊れた lastTeams は null になる");
}

// ============================================================
// PWA（Service Worker／マニフェスト／アイコン）の静的チェック
// ============================================================
import { existsSync } from "node:fs";
let pass3 = 0, fail3 = 0;
function chk(cond, label) {
  if (cond) { pass3++; } else { fail3++; console.error("FAIL: " + label); }
}
const root = join(here, "..");

// --- W1. sw.js があり、構文が通り、要点が入っている ---
const swPath = join(root, "sw.js");
chk(existsSync(swPath), "W1: sw.js が存在する");
if (existsSync(swPath)) {
  const sw = readFileSync(swPath, "utf8");
  let syntaxOk = true;
  try { new Function(sw); } catch (e) { syntaxOk = false; }
  chk(syntaxOk, "W1: sw.js の構文が正しい");
  chk(/const VERSION = "[^"]+"/.test(sw), "W1: VERSION が定義されている");
  chk(sw.includes("caches.open") && sw.includes("addAll"), "W1: プリキャッシュ処理がある");
  chk(sw.includes('req.mode === "navigate"'), "W1: ページ遷移はネットワーク優先になっている");
  const assetsBlock = sw.slice(sw.indexOf("const ASSETS"), sw.indexOf("];", sw.indexOf("const ASSETS")));
  const assetNames = [...assetsBlock.matchAll(/"\.\/([^"]+)"/g)].map((m) => m[1]);
  chk(assetNames.includes("index.html") && assetNames.includes("manifest.webmanifest"), "W1: ASSETS に本体とマニフェストが含まれる");
  for (const name of assetNames) {
    if (name === "") continue;
    chk(existsSync(join(root, name)), "W1: ASSETS の " + name + " が実在する");
  }
}

// --- W2. index.html 側の配線 ---
chk(html.includes('navigator.serviceWorker.register("sw.js")'), "W2: SW の登録コードがある");
chk(html.includes('rel="manifest"'), "W2: マニフェストへの link がある");
chk(html.includes('rel="apple-touch-icon"'), "W2: apple-touch-icon への link がある");

// --- W3. マニフェストとアイコンの実物 ---
const manPath = join(root, "manifest.webmanifest");
chk(existsSync(manPath), "W3: manifest.webmanifest が存在する");
if (existsSync(manPath)) {
  let man = null;
  try { man = JSON.parse(readFileSync(manPath, "utf8")); } catch (e) { /* man は null のまま */ }
  chk(!!man, "W3: マニフェストが JSON として読める");
  if (man) {
    chk(man.display === "standalone" && !!man.start_url && !!man.name, "W3: name／start_url／display がある");
    chk(Array.isArray(man.icons) && man.icons.length >= 1, "W3: アイコンが1件以上ある");
    for (const icon of man.icons || []) {
      const p = join(root, icon.src);
      chk(existsSync(p), "W3: アイコン " + icon.src + " が実在する");
      if (existsSync(p)) {
        const buf = readFileSync(p);
        const isPng = buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50;
        const w = isPng ? buf.readUInt32BE(16) : 0;
        const h = isPng ? buf.readUInt32BE(20) : 0;
        chk(isPng && icon.sizes === w + "x" + h, "W3: " + icon.src + " の実寸が sizes と一致する（実寸 " + w + "x" + h + "）");
      }
    }
  }
}
const appleIcon = join(root, "image.png");
chk(existsSync(appleIcon), "W3: image.png（apple-touch-icon の実体）が実在する");
chk(html.includes('rel="apple-touch-icon" href="image.png"'), "W3: apple-touch-icon が image.png を指している");
if (existsSync(appleIcon)) {
  const buf = readFileSync(appleIcon);
  chk(buf.readUInt32BE(16) === 180 && buf.readUInt32BE(20) === 180, "W3: image.png が 180x180");
}

// ---------- チーム戦セットアップの上部開始ボタン（静的チェック） ----------
let pass8 = 0, fail8 = 0;
function eq8(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass8++; }
  else { fail8++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
eq8(html.indexOf('id="btn-start-team-top"') >= 0, true, "上部開始ボタン: チーム戦セットアップに存在する");
eq8(html.indexOf('el("btn-start-team-top").addEventListener("click", startGame)') >= 0, true, "上部開始ボタン: 下部と同じ startGame に繋がっている");
eq8(html.indexOf('id="btn-start-team-top"') > html.indexOf('id="setup-team"') && html.indexOf('id="btn-start-team-top"') < html.indexOf('id="btn-shuffle"'), true, "上部開始ボタン: チーム戦セットアップの内側（上部）にある");

console.log("computeGame tests: " + pass + " passed, " + fail + " failed");
console.log("computeStats tests: " + pass2 + " passed, " + fail2 + " failed");
console.log("editWarnings tests: " + pass5 + " passed, " + fail5 + " failed");
console.log("previewEditThrow tests: " + pass7 + " passed, " + fail7 + " failed");
console.log("setup static tests: " + pass8 + " passed, " + fail8 + " failed");
console.log("sync tests: " + pass4 + " passed, " + fail4 + " failed");
console.log("PWA tests: " + pass3 + " passed, " + fail3 + " failed");
process.exit(fail + fail2 + fail3 + fail4 + fail5 + fail7 + fail8 > 0 ? 1 : 0);

// モルック記録表（公開版）ルール計算 computeGame の自動テスト
//
// 実行方法（Node.js が必要です）:
//   node tests/run-tests.mjs
// リポジトリのどこから実行しても動きます（index.html の場所はこのファイルからの相対で解決します）。
//
// 仕組み: ../index.html の「// === RULES START ===」〜「// === RULES END ===」の間にある
// computeGame の実コードをそのまま読み込んで検証します。index.html 本体からは参照されません。
//
// 約束事（台帳284）: 「不具合の存在を観測するチェック」（既知の不具合がある前提で、その症状を
// 検出するためだけに置くチェック）を追加するときは、ラベルに【観測】と明記すること。
// 不具合が解消されたら、そのチェックは失敗するようになるのが正しい挙動なので、
// 解消時点でアサーションを正しい挙動側へ書き換えること（失敗を見たらまず【観測】かどうかを確認する）。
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
const api = new Function(code + "\nreturn { computeGame: computeGame, teamMemberIndexAt: teamMemberIndexAt, teamNextMemberIndex: teamNextMemberIndex, teamColor: teamColor, matchTargetOf: matchTargetOf, matchWinsOf: matchWinsOf, matchWinsAfter: matchWinsAfter, matchWinnerOf: matchWinnerOf, matchScoreText: matchScoreText, matchResultLine: matchResultLine, matchSetupFor: matchSetupFor, carryMatchWins: carryMatchWins };")();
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
  eq(r.totals[2], 50, "残り1人: 勝者の得点は50点になる（公式ルール）");
}

// --- 5b. 失格したら得点は0点になる（公式ルール） ---
{
  // 3人。Aは13点持ったまま3連続ミスで失格 → 合計は0点、試合は継続
  const r = computeGame(3, T([[0,11],[1,5],[2,5],[0,2],[1,5],[2,5],[0,0],[1,5],[2,5],[0,0],[1,5],[2,5],[0,0]]));
  eq(r.disqualified[0], true, "失格0点: Aが失格");
  eq(r.totals[0], 0, "失格0点: 13点持っていても合計は0点になる");
  eq(r.computed[r.computed.length - 1].totalAfter, 0, "失格0点: 失格した投げの累計も0");
  eq(r.finished, false, "失格0点: 2人残っているので継続");
  eq(r.current, 1, "失格0点: 次はB");
  // 2人。Aが失格したらBの勝利で、Bの得点は50点になる
  const r2 = computeGame(2, T([[0,11],[1,8],[0,2],[1,10],[0,0],[1,5],[0,0],[1,8],[0,0]]));
  eq(r2.totals, [0, 50], "失格0点: 2人戦は失格側0点・勝者50点");
  eq(r2.winner, 1, "失格0点: 勝者はB");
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
// 成績集計まわりは STATS マーカー区間を丸ごと切り出す（computeGame 側の RULES 方式に統一。台帳314）。
// 「次の function まで」方式は、関数の直後に function で始まらないコードが挟まると壊れるため使わない。
const statsStart = html.indexOf("// === STATS START ===");
const statsEnd = html.indexOf("// === STATS END ===");
if (statsStart < 0 || statsEnd < 0 || statsEnd <= statsStart) {
  console.error("FAIL: index.html から STATS 区間が見つかりません");
  process.exit(1);
}
const statsBlock = html.slice(statsStart, statsEnd);
const statsCode = ["isTeamGame", "memberNameForThrow"].map(extractFnSync).join("\n") + "\n" + statsBlock;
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
  const bdCode = ["isTeamGame", "memberNameForThrow"].map(extractFnSync).join("\n") + "\n" + statsBlock + "\n" + extractFnSync("statsBreakdown");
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

// --- E3b. 勝者交代で新勝者が残り1人勝利になる場合は50点化も予告する ---
eq5(warningsFor(["A", "B"], [[0,12],[1,0],[0,0],[1,0],[0,0],[1,0]], 0, 0),
  [{ cls: "win", text: "🏆 この修正で、勝者がBに変わります（得点は50点になります）" },
   { cls: "dq", text: "⚠ この修正で、Aがミス3回連続で失格になり、得点は0点になります" },
   { cls: "", text: "この修正で、Bの失格が取り消されます" }], "E3b: 勝者交代（残り1人勝利への交代）");

// --- E4. 修正した投げ自体が3回目のミスで失格になる（3人戦） ---
eq5(warningsFor(["A", "B", "C"], [[0,0],[1,5],[2,5],[0,0],[1,5],[2,5],[0,5]], 6, 0),
  [{ cls: "dq", text: "⚠ ミス3回連続で失格になり、得点は0点になります" }], "E4: 本人の投げで失格");

// --- E5. 後続の投げで第三者（B）が失格になる ---
// 修正前はAが途中で勝利し、Bの最後のミスは無効（ignored）。修正で試合が続くと、そのミスが3回連続になってBが失格する
eq5(warningsFor(["A", "B"], [[0,12],[1,0],[0,12],[1,0],[0,12],[1,5],[0,12],[1,0],[0,2],[1,0],[0,0],[1,0]], 8, 1),
  [{ cls: "dq", text: "⚠ この修正で、Bがミス3回連続で失格になり、得点は0点になります" }], "E5: 後続の投げで第三者が失格");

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
   { cls: "dq", text: "⚠ この修正で、青組がミス3回連続で失格になり、得点は0点になります" }], "E15: 3チームでの波及予告（失格）");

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
const syncApi = new Function("var sanitizeDroppedCount = 0;\nvar sanitizeDroppedDetail = { history: 0, current: 0, throws: 0 };\nvar sanitizeCappedCount = 0;\nvar HISTORY_CAP = 500;\n" + syncPrelude + "\n" + html.slice(syncStart, syncEnd) + "\nreturn { isValidGroupCode: isValidGroupCode, normalizeGroupCode: normalizeGroupCode, diffDeletedIds: diffDeletedIds, mergeSyncDocs: mergeSyncDocs, buildSyncDoc: buildSyncDoc, sanitizeSyncDoc: sanitizeSyncDoc };")();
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


// --- S13. ブレイクの帰属：同名メンバーが複数チームにいる場合（台帳370） ---
{
  // チーム0の1人目とチーム1の1人目が同名「A」。ブレイク（第1投）はチーム0のAのものとして1回だけ数える
  const g = H(["赤組", "青組"], [[0,7],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,7]], { mode: "team", teams: [["A", "B"], ["A", "C"]] });
  const cs = makeStats([g])();
  const a = byName(cs, "A");
  eq2([a.breakCount, a.breakSum], [1, 7], "S13: ブレイクは第1投を投げた側のAに1回だけ");
  eq2(a.games, 1, "S13: 同名でも試合数は1試合に1回だけ");
}

// --- S14. 投げ0件の履歴でも集計が落ちない（台帳370） ---
{
  const cs = makeStats([H(["A", "B"], [])])();
  const a = byName(cs, "A");
  eq2([a.games, a.throwCount, a.breakCount, a.breakAvg], [1, 0, 0, 0], "S14: 投げ0件でも集計できる（ブレイクなし）");
}

// --- B2. 内訳の期間の絞り込み（実物の statsPeriodMatch で検証。台帳377） ---
{
  const bdCode2 = ["isTeamGame", "memberNameForThrow"].map(extractFnSync).join("\n") + "\n" + statsBlock + "\n"
    + ["statsPeriodMatch", "statsBreakdown"].map(extractFnSync).join("\n");
  function breakdownWithPeriod(history, period) {
    // statsPeriodMatch の抜き出しには、直後の addEventListener 登録文も含まれるため、el のスタブを渡す
    const elStub = function () { return { addEventListener: function () {} }; };
    return new Function("state", "statsPeriod", "el",
      code + "\n" + bdCode2 + "\nreturn statsBreakdown;")({ history: history }, period, elStub);
  }
  const nowIso = new Date().toISOString();
  const gToday = H(["A", "B"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]], { finishedAt: nowIso });
  const gOld = H(["A", "B"], [[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]], { finishedAt: "2020-01-01T10:00:00.000Z" });
  eq2(breakdownWithPeriod([gToday, gOld], "today")("A"), "個人戦：1試合・1勝（勝率100%）／チーム戦：—（期間の絞り込みのみ適用）", "B2: 今日で絞ると今日の分だけ");
  eq2(breakdownWithPeriod([gToday, gOld], "month")("A"), "個人戦：1試合・1勝（勝率100%）／チーム戦：—（期間の絞り込みのみ適用）", "B2: 今月で絞ると今月の分だけ");
  eq2(breakdownWithPeriod([gToday, gOld], "week")("A"), "個人戦：1試合・1勝（勝率100%）／チーム戦：—（期間の絞り込みのみ適用）", "B2: 今週で絞ると今週の分だけ");
  eq2(breakdownWithPeriod([gToday, gOld], "all")("A"), "個人戦：2試合・2勝（勝率100%）／チーム戦：—（期間の絞り込みのみ適用）", "B2: すべてでは両方数える");
}
// --- B3. 期間判定の境界（固定した「今」を注入して検証。実行日に依存しない。台帳377の境界側） ---
{
  const elStub = function () { return { addEventListener: function () {} }; };
  function makePM(period) {
    return new Function("statsPeriod", "el", extractFnSync("statsPeriodMatch") + "\nreturn statsPeriodMatch;")(period, elStub);
  }
  const now = new Date(2026, 11, 9, 12, 0, 0); // 2026-12-09（水）正午
  const at = function (d) { return { finishedAt: new Date(2026, 11, d, 10, 0, 0).toISOString() }; };
  const atNov = function (d) { return { finishedAt: new Date(2026, 10, d, 10, 0, 0).toISOString() }; };
  eq2(makePM("week")(at(7), now), true, "B3: 今週は月曜を含む");
  eq2(makePM("week")(at(6), now), false, "B3: 今週は前の日曜を含まない");
  eq2(makePM("month")(at(1), now), true, "B3: 今月は1日を含む");
  eq2(makePM("month")(atNov(30), now), false, "B3: 今月は先月末を含まない");
  eq2(makePM("today")(at(9), now), true, "B3: 今日は当日を含む");
  eq2(makePM("today")(at(8), now), false, "B3: 今日は前日を含まない");
  eq2(makePM("all")(atNov(30), now), true, "B3: すべては常に含む");
}

// --- SY17. doc のスキーマ版数とグループ名（台帳326／323） ---
{
  const d = buildSyncDoc({ lastNames: [], lastTeams: null, currentGame: null, history: [] }, [], "dev1", T1, "モルック部");
  eq4([d.v, d.groupName], [1, "モルック部"], "SY17: buildSyncDoc に v:1 とグループ名が入る");
  // sanitize を通しても JSON が一致する（キーの並び含め。syncNow の同一判定が無変更で PUT しないための要）
  eq4(JSON.stringify(sanitizeSyncDoc(JSON.parse(JSON.stringify(d)))), JSON.stringify(d), "SY17: sanitize の往復で doc が一致する");
  const m = mergeSyncDocs(sDOC([], { at: T1 }), Object.assign(sDOC([], { at: T2 }), { groupName: "新しい名前" }));
  eq4([m.v, m.groupName], [1, "新しい名前"], "SY17: マージ結果は新しい方のグループ名と v:1 を持つ");
  eq4(sanitizeSyncDoc({ state: {}, groupName: "あ".repeat(40) }).groupName.length, 30, "SY17: グループ名は30文字で切れる");
  // 新しい方が空文字なら「名前なしに戻した」として扱い、古い方の名前は復活させない
  const mClear = mergeSyncDocs(Object.assign(sDOC([], { at: T1 }), { groupName: "古い名前" }), Object.assign(sDOC([], { at: T2 }), { groupName: "" }));
  eq4(mClear.groupName, "", "SY17: グループ名を空に戻すとマージでも空になる");
  // マージ側でも履歴の上限が効く（2つのdocの合算が上限を超えたら古いものから落ちる。台帳327）
  const half = function (from) {
    const h = [];
    for (let i = from; i < from + 300; i++) h.push({ id: "g" + i, players: ["A", "B"], throws: [{ p: 0, s: 5 }], finishedAt: "2026-01-01T00:" + String(Math.floor(i / 60)).padStart(2, "0") + ":" + String(i % 60).padStart(2, "0") + ".000Z", set: 1 });
    return h;
  };
  const mCap = mergeSyncDocs(sDOC(half(0), { at: T1 }), sDOC(half(300), { at: T2 }));
  eq4(mCap.state.history.length, 500, "SY18: マージ後も履歴は500件で頭打ち");
  eq4(mCap.state.history[0].id, "g100", "SY18: マージでも古いものから落ちる");
}

// ============================================================
// sanitize／load（壊れた保存データの整理と内訳）のテスト（台帳368／327／283）
// ============================================================
let pass9 = 0, fail9 = 0;
function eq9(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass9++; } else { fail9++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
function loadWith(raw) {
  const store = { molkky_public_state_v1: raw };
  const localStorageStub = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function () {}, removeItem: function () {} };
  const prelude = "var LS_KEY = 'molkky_public_state_v1';\nvar HISTORY_CAP = 500;\nvar storageOK = true;\nvar sanitizeDroppedCount = 0;\nvar sanitizeDroppedDetail = { history: 0, current: 0, throws: 0 };\nvar sanitizeCappedCount = 0;\nvar state = { lastNames: [], lastTeams: null, currentGame: null, history: [] };\n";
  const fns = ["sanitizePlayers", "sanitizeThrows", "sanitizeTeams", "sanitizeGame", "sanitizeLastTeams", "uid", "load"].map(extractFnSync).join("\n");
  const api = new Function("localStorage", prelude + fns + "\nload();\nreturn { state: state, count: sanitizeDroppedCount, detail: sanitizeDroppedDetail, capped: sanitizeCappedCount };")(localStorageStub);
  return api;
}
{
  const good = { id: "g1", players: ["A", "B"], throws: [{ p: 0, s: 5 }, { p: 9, s: 5 }, { p: 1, s: 3 }], finishedAt: "2026-11-30T10:00:00.000Z" };
  const brokenHist = { id: "g2", players: ["A"], throws: [{ p: 0, s: 5 }], finishedAt: "2026-11-30T11:00:00.000Z" };
  const raw = JSON.stringify({ lastNames: [], lastTeams: null, currentGame: { players: "x" }, history: [good, brokenHist] });
  const r = loadWith(raw);
  eq9(r.detail, { history: 1, current: 1, throws: 1 }, "SAN1: 内訳（履歴1・進行中1・投げ1）");
  eq9(r.count, 3, "SAN1: 合計は内訳の和と一致する");
  eq9(r.state.history.length, 1, "SAN1: 正しい履歴だけ残る");
  eq9(r.state.history[0].throws.length, 2, "SAN1: 壊れた投げだけ落ちる");
  eq9(r.state.currentGame, null, "SAN1: 壊れた進行中ゲームは落ちる");
}
{
  // 履歴の上限（500件）を超えたら古いものから落ち、上限分は破損とは別の数で数える（台帳327）
  const many = [];
  for (let i = 0; i < 505; i++) many.push({ id: "g" + i, players: ["A", "B"], throws: [{ p: 0, s: 5 }], finishedAt: "2026-11-30T10:00:00.000Z" });
  const r = loadWith(JSON.stringify({ lastNames: [], lastTeams: null, currentGame: null, history: many }));
  eq9(r.state.history.length, 500, "SAN2: 履歴は500件で頭打ち");
  eq9(r.state.history[0].id, "g5", "SAN2: 古いものから落ちる");
  eq9(r.detail.history, 0, "SAN2: 上限分は破損の内訳に数えない");
  eq9(r.capped, 5, "SAN2: 上限分は別の数（capped）で数える");
}


// ============================================================
// 簡易DOM（glue層のテスト用）。実ブラウザの代わりに、要素の作成・id検索・
// classList・子要素の走査（querySelectorAll）だけを再現する。
// ============================================================
function makeDocument(autoCreate) {
  const idIndex = Object.create(null);
  const registry = Object.create(null);
  function matchSel(elm, sel) {
    sel = sel.trim();
    let m;
    if ((m = sel.match(/^#(.+)$/))) return elm._id === m[1];
    if ((m = sel.match(/^([a-zA-Z]+)\[([a-zA-Z-]+)(?:="([^"]*)")?\]$/))) {
      if (elm.tagName !== m[1].toUpperCase() || !(m[2] in elm.attrs)) return false;
      return m[3] === undefined || elm.attrs[m[2]] === m[3];
    }
    if ((m = sel.match(/^\[([a-zA-Z-]+)(?:="([^"]*)")?\]$/))) {
      if (!(m[1] in elm.attrs)) return false;
      return m[2] === undefined || elm.attrs[m[1]] === m[2];
    }
    if ((m = sel.match(/^([a-zA-Z]+)\.(.+)$/))) return elm.tagName === m[1].toUpperCase() && elm._classes.has(m[2]);
    if ((m = sel.match(/^\.(.+)$/))) return elm._classes.has(m[1]);
    return elm.tagName === sel.toUpperCase();
  }
  class FakeEl {
    constructor(tag) {
      this.tagName = (tag || "div").toUpperCase();
      this.children = []; this.style = {}; this.attrs = {}; this._classes = new Set();
      this._listeners = {}; this.value = ""; this.disabled = false;
      this._text = ""; this._html = ""; this._id = "";
      this.offsetWidth = 0; this.offsetHeight = 0; this.scrollTop = 0; this.scrollHeight = 0;
      const self = this;
      this.classList = {
        add: function (c) { self._classes.add(c); },
        remove: function (c) { self._classes.delete(c); },
        toggle: function (c, f) { if (f === undefined) f = !self._classes.has(c); if (f) self._classes.add(c); else self._classes.delete(c); return f; },
        contains: function (c) { return self._classes.has(c); }
      };
    }
    get id() { return this._id; }
    set id(v) { this._id = String(v); if (this._id) idIndex[this._id] = this; }
    get options() { return this.children.filter(function (c) { return c.tagName === "OPTION"; }); }
    get textContent() { return this._text; }
    set textContent(v) { this._text = String(v); this._clearChildren(); }
    get innerHTML() { return this._html; }
    set innerHTML(v) { this._html = String(v); this._clearChildren(); }
    _clearChildren() {
      const walk = (el) => { el.children.forEach((c) => { if (c._id && idIndex[c._id] === c) delete idIndex[c._id]; walk(c); }); };
      walk(this); this.children = [];
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
    addEventListener(t, f) { (this._listeners[t] = this._listeners[t] || []).push(f); }
    removeEventListener(t, f) { const a = this._listeners[t] || []; const i = a.indexOf(f); if (i >= 0) a.splice(i, 1); }
    dispatchEvent(ev) { const self = this; (this._listeners[ev.type] || []).slice().forEach(function (f) { f.call(self, ev); }); return true; }
    click() { this.dispatchEvent({ type: "click", target: this }); }
    querySelector(sel) { const r = this.querySelectorAll(sel); return r.length ? r[0] : null; }
    querySelectorAll(sel) {
      const out = [];
      const walk = (el) => { el.children.forEach((c) => { if (matchSel(c, sel)) out.push(c); walk(c); }); };
      walk(this); return out;
    }
    focus() {}
  }
  const document = {
    getElementById: function (id) {
      if (idIndex[id]) return idIndex[id];
      if (!autoCreate) return null;
      if (!registry[id]) { const e = new FakeEl("div"); e._id = id; registry[id] = e; idIndex[id] = e; }
      return registry[id];
    },
    createElement: function (t) { return new FakeEl(t); },
    body: new FakeEl("body"),
    head: new FakeEl("head"),
    addEventListener: function () {},
    visibilityState: "visible"
  };
  return { document: document, FakeEl: FakeEl, idIndex: idIndex, registry: registry };
}
class FakeEvent {
  constructor(type, opts) { this.type = type; this.bubbles = !!(opts && opts.bubbles); this.target = null; }
}

// ============================================================
// battleHistoryHTML（対戦画面のスコア表）のテスト（台帳334／348／357）
// ============================================================
let pass10 = 0, fail10 = 0;
function eq10(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass10++; } else { fail10++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
// 注：el は抜き出さない（el の直後にはモジュール変数の宣言が続き、抜き出すと巻き込んでしまうため、必要なハーネスでは引数で渡す）
const bhCode = ["esc", "isTeamGame", "memberNameForThrow", "nextMemberName", "buildByRound", "roundsTableHTML", "battleHistoryHTML"].map(extractFnSync).join("\n");
function battleHTMLFor(game, document) {
  return new Function("document", code + "\n" + bhCode + "\nreturn battleHistoryHTML;")(document)(game);
}
function roundsHTMLFor(game, document) {
  return new Function("document", code + "\n" + bhCode + "\nreturn roundsTableHTML;")(document)(game);
}
{
  const doc = makeDocument(true);
  // 個人戦：A=5, B=3 のあと、次はAの番（ラウンド2のA列に「次」マーカー）
  const htmlSolo = battleHTMLFor({ players: ["A", "B"], throws: T([[0, 5], [1, 3]]) }, doc.document);
  eq10(htmlSolo.includes('<span class="sc">5</span>') && htmlSolo.includes('<span class="sc">3</span>'), true, "BH1: 記録済みチップが出る");
  const rows = htmlSolo.split("<tr>");
  eq10(rows[3].split("<td>")[1].includes("sc next"), true, "BH1: 次マーカーはラウンド2のA列");
  eq10(rows[1].includes("▼A"), true, "BH1: 次の投げ手の列見出しに▼");
}
{
  const doc = makeDocument(true);
  // チーム戦：チップの下に投げたメンバー名（ローテーションどおり）が出る（台帳348）
  const g = { mode: "team", players: ["赤組", "青組"], teams: [["a", "b"], ["c", "d"]], throws: T([[0, 5], [1, 5], [0, 5]]) };
  const h = battleHTMLFor(g, doc.document);
  const ia = h.indexOf(">a<"), ic = h.indexOf(">c<"), ib = h.indexOf(">b<");
  eq10(ia >= 0 && ic > ia && ib > ic, true, "BH2: メンバー名が a→c→b の順（ローテーションどおり）に出る");
  // 次に投げる青組のメンバーは d（マーカーのマスの下に出る）
  eq10(h.includes(">d<"), true, "BH2: 次マーカーのマスに次のメンバー d が出る");
}
{
  const doc = makeDocument(true);
  // 失格スキップ：Aが3連続ミスで失格したあと、次の番はB（ラウンド3のB列にマーカー）（台帳357）
  const g = { players: ["A", "B", "C"], throws: T([[0, 0], [1, 0], [2, 5], [0, 0], [1, 0], [2, 5], [0, 0], [1, 5], [2, 5]]) };
  const h = battleHTMLFor(g, doc.document);
  const rows = h.split("<tr>");
  // rows: [0]=前置き, [1]=見出し, [2]=R1, [3]=R2, [4]=R3, [5]=R4（次の投げはラウンド4のB列）
  eq10(rows[5].split("<td>")[2].includes("sc next"), true, "BH3: 失格したAを飛ばしてラウンド4のB列に次マーカー");
  eq10(rows[1].includes("▼B"), true, "BH3: 列見出しの▼はB");
}
{
  const doc = makeDocument(true);
  // 履歴詳細表：失格した側の合計は0点、残り1人で勝った側の合計は50点（公式ルール）
  const g = { players: ["るふー", "とも"], throws: T([[0, 11], [1, 8], [0, 2], [1, 10], [0, 0], [1, 5], [0, 0], [1, 8], [0, 0]]) };
  const h = roundsHTMLFor(g, doc.document);
  eq10(h.includes('<tr class="total"><td>合計</td><td>0</td><td>50</td></tr>'), true, "BH4: 合計行は失格0点・勝者50点");
  eq10(h.includes('<span class="cum">計0</span><span class="mark dq">失格</span>'), true, "BH4: 失格した投げの累計は計0＋失格");
}

// ============================================================
// 成績の描画（renderStats／buildStatsText）のDOMテスト（台帳315）
// ============================================================
let pass11 = 0, fail11 = 0;
function eq11(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass11++; } else { fail11++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
function makeStatsUI(history) {
  const doc = makeDocument(true);
  const modeSel = doc.document.getElementById("stats-mode");
  const opt = doc.document.createElement("option");
  opt.setAttribute("value", "solo");
  modeSel.appendChild(opt);
  const fns = ["esc", "isTeamGame", "memberNameForThrow"].map(extractFnSync).join("\n") + "\n" + statsBlock + "\n"
    + ["statsGameMatch", "statsPeriodMatch", "currentStatsData", "statsBreakdown", "sortStatsList", "applyStatsSort", "kpiCard", "renderStats", "buildStatsText"].map(extractFnSync).join("\n");
  const prelude = "var statsPeriod = 'all', statsMode = 'all', statsSort = 'wins', statsSortDir = 'desc', statsPerson = '', statsUnit = 'player', expandedStatsName = null;\n";
  const elFn = function (id) { return doc.document.getElementById(id); };
  const api = new Function("state", "document", "Event", "el",
    prelude + code + "\n" + fns + "\nreturn { renderStats: renderStats, buildStatsText: buildStatsText, applyStatsSort: applyStatsSort, el: el, setVar: function (k, v) { eval(k + ' = v'); }, getVar: function (k) { return eval(k); } };"
  )({ history: history }, doc.document, FakeEvent, elFn);
  return api;
}
{
  // 投げていないメンバー（D）の1投平均は「—」（台帳336の画面側）
  const g = H(["赤組", "青組"], [[0, 12], [1, 1], [0, 12], [0, 12], [0, 12], [0, 2]], { mode: "team", teams: [["A", "B"], ["C", "D"]] });
  const ui = makeStatsUI([g]);
  ui.renderStats();
  const listHtml = ui.el("stats-list").innerHTML;
  const dRow = listHtml.slice(listHtml.indexOf('data-name="D"'), listHtml.indexOf("</tr>", listHtml.indexOf('data-name="D"')));
  eq11(dRow.includes("<td>—</td>"), true, "RS1: 投げ数0のメンバーの1投平均は—");
  eq11(listHtml.includes('aria-sort="descending"'), true, "RS1: 並び替え中の見出しに aria-sort が付く（台帳310）");
}
{
  // チーム集計でチーム戦の記録自体がないときの専用文言（台帳378）
  const ui = makeStatsUI([H(["A", "B"], [[0, 12], [1, 5], [0, 12], [1, 5], [0, 12], [1, 5], [0, 12], [1, 5], [0, 2]])]);
  ui.setVar("statsUnit", "team");
  ui.renderStats();
  eq11(ui.el("stats-list").innerHTML.includes("チーム戦の記録がありません"), true, "RS2: チーム戦の記録がないときの文言");
}
{
  // KPIの対象者セレクトは名前順（台帳341）。Bが勝ち数で上でも選択肢は A→B
  const gB = H(["B", "A"], [[0, 12], [1, 5], [0, 12], [1, 5], [0, 12], [1, 5], [0, 12], [1, 5], [0, 2]]);
  const ui = makeStatsUI([gB]);
  ui.renderStats();
  const kpi = ui.el("stats-kpi").innerHTML;
  eq11(kpi.indexOf('value="A"') >= 0 && kpi.indexOf('value="A"') < kpi.indexOf('value="B"'), true, "RS3: 対象者セレクトは名前順");
  // リセット導線：既定では隠れ、絞り込むと出る（台帳311）
  eq11(ui.el("btn-stats-reset").classList.contains("hidden"), true, "RS3: 既定状態ではリセットは隠れている");
  ui.setVar("statsPeriod", "today");
  ui.renderStats();
  eq11(ui.el("btn-stats-reset").classList.contains("hidden"), false, "RS3: 絞り込み中はリセットが出る");
}
{
  // 成績コピー：並び順（台帳313）・まとめ行（台帳333）・対象者（台帳343）
  const g = H(["A", "B"], [[0, 12], [1, 5], [0, 12], [1, 5], [0, 12], [1, 5], [0, 12], [1, 5], [0, 2]]);
  const ui = makeStatsUI([g]);
  const t1 = ui.buildStatsText();
  eq11(t1.includes("並び順：勝利数（降順）"), true, "RS4: コピー文面に並び順が入る");
  eq11(t1.includes("まとめ（全員）：1投平均"), true, "RS4: コピー文面に全員のまとめ行が入る");
  ui.setVar("statsPerson", "A");
  const t2 = ui.buildStatsText();
  eq11(t2.includes("対象：A") && t2.includes("まとめ（A）："), true, "RS4: 個人を選ぶと対象者とそのまとめ行が入る");
}
{
  // 並び替えの本体（applyStatsSort）の状態遷移。見出しのキー操作はこの関数を共用する（台帳310）
  const ui = makeStatsUI([H(["A", "B"], [[0, 12], [1, 5], [0, 12], [1, 5], [0, 12], [1, 5], [0, 12], [1, 5], [0, 2]])]);
  eq11([ui.getVar("statsSort"), ui.getVar("statsSortDir")], ["wins", "desc"], "RS5: 初期は勝利数の降順");
  ui.applyStatsSort("wins");
  eq11([ui.getVar("statsSort"), ui.getVar("statsSortDir")], ["wins", "asc"], "RS5: 同じ見出しで昇順に切り替わる");
  ui.applyStatsSort("games");
  eq11([ui.getVar("statsSort"), ui.getVar("statsSortDir")], ["games", "desc"], "RS5: 別の数値見出しは降順から");
  ui.applyStatsSort("name");
  eq11([ui.getVar("statsSort"), ui.getVar("statsSortDir")], ["name", "asc"], "RS5: 名前見出しは昇順から");
}

// ============================================================
// 対戦画面の描画（再開ノート／次バナー）のDOMテスト（台帳315／353）
// ============================================================
let pass12 = 0, fail12 = 0;
function eq12(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass12++; } else { fail12++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
function makeBattleUI(game, resumed) {
  const doc = makeDocument(true);
  const fns = ["esc", "isTeamGame", "memberNameForThrow", "nextMemberName", "buildByRound", "battleHistoryHTML", "showNextBanner", "hideNextBanner", "currentComputed", "renderBattle"].map(extractFnSync).join("\n");
  const prelude = "var lastThrowCount = -1, lastThrowerKey = null, nextBannerTimer = null;\nvar resumedGame = " + (resumed ? "true" : "false") + ";\nvar copyResult = function () {};\n";
  const fakeSetTimeout = function () { return 1; };
  const fakeClearTimeout = function () {};
  const state = { currentGame: game, history: [], lastNames: [], lastTeams: null };
  const elFn = function (id) { return doc.document.getElementById(id); };
  const api = new Function("state", "document", "Event", "setTimeout", "clearTimeout", "el",
    prelude + code + "\n" + fns + "\nreturn { renderBattle: renderBattle, el: el, state: state };"
  )(state, doc.document, FakeEvent, fakeSetTimeout, fakeClearTimeout, elFn);
  return api;
}
{
  // 再開ノート：進行中＋再開時のみ出る（台帳315）
  const g = { id: "g1", players: ["A", "B"], throws: T([[0, 5]]), set: 1 };
  const ui = makeBattleUI(g, true);
  ui.renderBattle();
  eq12(ui.el("resume-note").textContent.indexOf("前回の続きです") === 0, true, "RB1: 再開時はノートが出る");
  eq12(ui.el("resume-note").classList.contains("hidden"), false, "RB1: 再開時はノートが表示状態");
  const ui2 = makeBattleUI({ id: "g1", players: ["A", "B"], throws: T([[0, 5]]), set: 1 }, false);
  ui2.renderBattle();
  eq12(ui2.el("resume-note").classList.contains("hidden"), true, "RB1: 新規開始ではノートは隠れる");
}
{
  // 次バナー：投げが増えて投げ手が替わったら出て、Undoで消える（台帳353）
  const g = { id: "g1", players: ["A", "B"], throws: T([[0, 5]]), set: 1 };
  const ui = makeBattleUI(g, false);
  ui.renderBattle();
  const banner = ui.el("next-banner");
  eq12(banner.classList.contains("show"), false, "RB2: 初回描画ではバナーは出ない");
  g.throws.push({ p: 1, s: 5 });
  ui.renderBattle();
  eq12(banner.classList.contains("show"), true, "RB2: 投げ手が替わるとバナーが出る");
  eq12(banner.children.map(function (c) { return c.textContent; }).join("").includes("次は A"), true, "RB2: バナーは次の投げ手を示す");
  g.throws.pop();
  ui.renderBattle();
  eq12(banner.classList.contains("show"), false, "RB2: Undoでバナーは消える");
}


// ============================================================
// セット判定・名前チップ・シャッフルの glue テスト（台帳355／359／360／361／352）
// ============================================================
let pass13 = 0, fail13 = 0;
function eq13(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass13++; } else { fail13++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
{
  // セット判定（nextSetInfo／computeSetupPrefill）
  const fns = ["isTeamGame", "lastFinishedGame", "sameNameSet", "nextSetInfo", "computeSetupPrefill"].map(extractFnSync).join("\n");
  function setAPI(state) {
    return new Function("state", "var setupPrefillNames = null, setupPrefillTeams = null;\n" + fns
      + "\nreturn { nextSetInfo: nextSetInfo, computeSetupPrefill: computeSetupPrefill, prefill: function () { return { names: setupPrefillNames, teams: setupPrefillTeams }; } };")(state);
  }
  const prevSolo = { id: "g1", players: ["A", "B"], throws: T([[0, 5]]), set: 1, finishedAt: "2026-11-30T10:00:00.000Z" };
  const api = setAPI({ history: [prevSolo], lastNames: ["B", "A"], lastTeams: null });
  eq13(api.nextSetInfo("solo", ["B", "A"], null).set, 2, "SET1: 同じ顔ぶれなら次のセット番号");
  eq13(api.nextSetInfo("solo", ["A", "C"], null), null, "SET1: 顔ぶれが違えば継続ではない");
  api.computeSetupPrefill();
  eq13(api.prefill().names, ["B", "A"], "SET1: プリフィルは前回の逆順");
  const prevTeam = { id: "g2", players: ["赤組", "青組"], teams: [["a", "b"], ["c", "d"]], throws: T([[0, 5]]), set: 2, mode: "team", finishedAt: "2026-11-30T10:00:00.000Z" };
  const api2 = setAPI({ history: [prevTeam], lastNames: [], lastTeams: null });
  eq13(api2.nextSetInfo("team", ["青組", "赤組"], [["d", "c"], ["b", "a"]]).set, 3, "SET2: チーム戦はメンバー順が違っても継続（第2セットの次は第3セット）");
  eq13(api2.nextSetInfo("team", ["青組", "赤組"], [["d", "x"], ["b", "a"]]), null, "SET2: メンバーが1人でも違えば継続ではない");
  eq13(api2.nextSetInfo("solo", ["赤組", "青組"], null), null, "SET2: モードが違えば継続ではない");
}
{
  // 名前チップまわり（recentNames の順序と非表示の解除）
  const fns = ["isDefaultName", "isDefaultTeamName", "unhideNames", "recentNames"].map(extractFnSync).join("\n");
  const state = { history: [{ id: "g1", players: ["昔の人", "B"], throws: T([[0, 5]]), finishedAt: "2026-11-30T10:00:00.000Z" }], lastNames: ["前回の人", "B"], lastTeams: null };
  const api = new Function("state",
    "var hiddenNames = ['前回の人'];\nvar saveCalls = 0;\nfunction saveHiddenNames(){ saveCalls++; }\n" + fns
    + "\nreturn { recentNames: recentNames, unhideNames: unhideNames, getHidden: function () { return hiddenNames; }, getSaveCalls: function () { return saveCalls; } };")(state);
  eq13(api.recentNames().includes("前回の人"), false, "CHIP1: 非表示の名前は候補に出ない");
  api.unhideNames(["前回の人"]);
  eq13(api.getHidden(), [], "CHIP1: その名前で始めると非表示が解除される");
  eq13(api.getSaveCalls(), 1, "CHIP1: 解除は保存される");
  eq13(api.recentNames()[0], "前回の人", "CHIP1: 前回の入力が履歴より先に出る（台帳352）");
}
{
  // シャッフルの適用（個人戦の順列保存／チーム塊と人数の対応）
  const doc = makeDocument(true);
  const elFn = function (id) { return doc.document.getElementById(id); };
  const fns = ["setInputValue", "shuffleArray", "applySoloOrder", "applyTeamOrder", "flashNameFields"].map(extractFnSync).join("\n");
  let teamBuilds = 0;
  const api = new Function("document", "Event", "el", "updateNameStats", "renderNameChips", "hideSetNote", "buildTeamFields",
    "var pendingTeamValues = null, teamMemberCounts = [2, 2, 2, 2], setupNameTarget = null;\n" + fns
    + "\nreturn { applySoloOrder: applySoloOrder, applyTeamOrder: applyTeamOrder, getCounts: function () { return teamMemberCounts; }, getPending: function () { return pendingTeamValues; } };"
  )(doc.document, FakeEvent, elFn, function () {}, function () {}, function () {}, function () { teamBuilds++; });
  const box = doc.document.getElementById("name-fields");
  ["A", "B", "C"].forEach(function (v) {
    const inp = doc.document.createElement("input");
    inp.classList.add("nm-in"); inp.value = v; box.appendChild(inp);
  });
  api.applySoloOrder(["C", "A", "B"]);
  eq13(box.querySelectorAll("input.nm-in").map(function (i) { return i.value; }), ["C", "A", "B"], "SHF1: 個人戦は指定の並びがそのまま入る（順列の保存）");
  api.applyTeamOrder([{ name: "青", members: ["c", "d"] }, { name: "赤", members: ["a", "b", "e"] }]);
  eq13(api.getCounts(), [2, 3, 2, 2], "SHF1: チーム塊のメンバー人数がそのまま人数になる");
  eq13(api.getPending(), { names: ["青", "赤"], members: [["c", "d"], ["a", "b", "e"]] }, "SHF1: チーム塊（名前＋メンバー）が保持値になる");
  eq13(teamBuilds, 1, "SHF1: チーム欄が作り直される");
}

// ============================================================
// セットアップ画面のDOM回帰テスト（台帳356）
// ============================================================
let pass14 = 0, fail14 = 0;
function eq14(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass14++; } else { fail14++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
{
  const doc = makeDocument(false);
  // chip-edit-toggle は renderNameChips が innerHTML で作るボタンを el で引き直すため、あらかじめ登録しておく
  ["player-count", "team-count", "name-fields", "team-fields", "name-chips", "setup-set-note", "setup-set-reset", "mode-solo", "mode-team", "setup-solo", "setup-team", "chip-edit-toggle", "match-target"].forEach(function (id) {
    const e = doc.document.createElement("div"); e.id = id;
  });
  const elFn = function (id) { return doc.document.getElementById(id); };
  const fns = ["esc", "setInputValue", "wrapNameInput", "isDefaultName", "isDefaultTeamName", "recentNames", "renderNameChips", "isTeamGame", "memberNameForThrow", "lastFinishedGame", "sameNameSet", "nextSetInfo", "computeSetupPrefill", "setupMatchState", "hideSetNote", "fieldsMatchPrefill", "updateSetNote", "renderModeToggle", "buildNameFields", "memberDelLabel", "buildTeamFields", "updateNameStats", "updateMemberStats", "buildSetup", "setSetupMode"].map(extractFnSync).join("\n")
    + "\n" + statsBlock;
  const prelude = "var setupNameTarget = null, chipEditMode = false, teamMemberCounts = [2, 2, 2, 2], droppedMemberValues = {}, teamCountsSourceKey = null, soloSourceKey = null, setResetMode = null, pendingTeamValues = null, matchTargetWired = false, matchTargetSourceKey = null;\nvar hiddenNames = [];\nfunction saveHiddenNames(){}\n";
  const prevGame = { id: "g1", players: ["A", "B"], teams: [["a1", "a2", "a3"], ["b1", "b2"]], throws: T([[0, 5], [1, 5]]), set: 1, mode: "team", finishedAt: "2026-11-30T10:00:00.000Z" };
  const state = { history: [prevGame], lastNames: [], lastTeams: { names: ["A", "B"], members: [["a1", "a2", "a3"], ["b1", "b2"]] }, currentGame: null };
  const api = new Function("state", "document", "Event", "el",
    prelude + code + "\n" + fns + "\nreturn { buildSetup: buildSetup, setSetupMode: setSetupMode, buildTeamFields: buildTeamFields, updateSetNote: updateSetNote, setVar: function (k, v) { eval(k + ' = v'); }, getCounts: function () { return teamMemberCounts; }, getPending: function () { return pendingTeamValues; } };"
  )(state, doc.document, FakeEvent, elFn);
  api.buildSetup();
  api.setSetupMode("team");
  // 第1セット A=3人・B=2人 → 第2セットは逆順で B=2人・A=3人 の位置になる
  eq14(elFn("tname-0").value, "B", "SU1: チームの並びが逆順プリフィルになる");
  eq14(elFn("tname-1").value, "A", "SU1: 2番目はA");
  eq14(!!doc.idIndex["mname-1-2"], true, "SU1: A（3人）は2番目の位置で3人分ある");
  eq14(!!doc.idIndex["mname-0-2"], false, "SU1: B（2人）は1番目の位置で2人分だけ");
  eq14(elFn("mname-1-0").value, "a1", "SU1: メンバーの対応は保たれる");
  eq14(elFn("setup-set-note").textContent.includes("第2セット"), true, "SU1: セット継続の注記が出る");
  // メンバー追加の操作は、同じ元データでの作り直しでは保持される
  let addBtn = null;
  (function walk(el) { el.children.forEach(function (c) { if (c.tagName === "BUTTON" && c.textContent === "メンバーを追加" && !addBtn) addBtn = c; walk(c); }); })(elFn("team-fields"));
  eq14(!!addBtn, true, "SU2: メンバー追加ボタンがある");
  addBtn.click();
  eq14(api.getCounts()[0], 3, "SU2: 追加で人数が増える");
  api.buildSetup();
  eq14(api.getCounts()[0], 3, "SU2: 作り直してもメンバー増減は保持される");
  eq14(!!doc.idIndex["mname-0-2"], true, "SU2: 増えた分の欄がある");
  // 編集したら注記は消え、作り直しのタイミングでも戻らない
  const tn = elFn("tname-0");
  tn.value = "X";
  tn.dispatchEvent(new FakeEvent("input"));
  eq14(elFn("setup-set-note").classList.contains("hidden"), true, "SU3: 編集すると注記は消える");
  api.updateSetNote();
  eq14(elFn("setup-set-note").classList.contains("hidden"), true, "SU3: 編集後の注記は戻らない");
  // pendingTeamValues は1回だけ消費される（台帳361）
  api.setVar("teamMemberCounts", [2, 3, 2, 2]);
  api.setVar("pendingTeamValues", { names: ["P", "Q"], members: [["p1", "p2"], ["q1", "q2", "q3"]] });
  api.buildTeamFields();
  eq14(elFn("tname-0").value, "P", "SU4: 保持値のチーム名が入る");
  eq14(elFn("mname-1-2").value, "q3", "SU4: 保持値のメンバーが入る");
  eq14(api.getPending(), null, "SU4: 保持値は1回で消費される");
  // 削除ボタンの名前表示は、最後のメンバー欄の入力に追従する（台帳281）
  const blocks = elFn("team-fields").children;
  const delBtns = blocks[1].querySelectorAll("[data-mdel]");
  eq14(delBtns.length, 1, "SU5: 3人チームには名前付き削除ボタンがある");
  eq14(delBtns[0].textContent, "メンバーを削除（q3）", "SU5: 初期表示は最後のメンバーの名前");
  const lastInp = elFn("mname-1-2");
  lastInp.value = "q9";
  lastInp.dispatchEvent(new FakeEvent("input"));
  eq14(delBtns[0].textContent, "メンバーを削除（q9）", "SU5: 書き換えると表示も追従する");
  lastInp.value = "";
  lastInp.dispatchEvent(new FakeEvent("input"));
  eq14(delBtns[0].textContent, "メンバーを削除", "SU5: 空にすると名前なしに戻る");
}

// ============================================================
// ルーレット演出のテスト（台帳363／365／366／364）
// ============================================================
let pass15 = 0, fail15 = 0;
function eq15(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass15++; } else { fail15++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
function makeTimers() {
  const q = []; let head = 0;
  return {
    setTimeout: function (fn) { q.push(fn); return q.length; },
    clearTimeout: function (id) { if (id >= 1 && q[id - 1]) q[id - 1] = null; },
    pump: function (n) { let c = 0; while (head < q.length && (n === undefined || c < n)) { const f = q[head++]; c++; if (f) f(); } },
    pending: function () { return q.slice(head).filter(Boolean).length; }
  };
}
function makeRoulette() {
  const doc = makeDocument(true);
  const elFn = function (id) { return doc.document.getElementById(id); };
  const timers = makeTimers();
  const overlay = doc.document.getElementById("overlay");
  const modal = doc.document.getElementById("modal");
  function openModal(html) {
    modal.innerHTML = html;
    overlay.classList.add("open");
    const rl = doc.document.createElement("div"); rl.id = "roulette-list";
    const rt = doc.document.createElement("div"); rt.id = "roulette-title";
  }
  function closeModal() { overlay.classList.remove("open"); }
  const fns = ["shuffleArray", "runRoulette"].map(extractFnSync).join("\n");
  const api = new Function("document", "Event", "el", "setTimeout", "clearTimeout", "openModal", "closeModal",
    "var shuffling = false;\n" + fns + "\nreturn { runRoulette: runRoulette };"
  )(doc.document, FakeEvent, elFn, timers.setTimeout, timers.clearTimeout, openModal, closeModal);
  function frames() {
    const rl = elFn("roulette-list");
    if (!rl || !rl.children.length) return "";
    return rl.children.map(function (item) { return item.children[1] ? item.children[1].textContent : ""; }).join(",");
  }
  return { api: api, timers: timers, frames: frames, el: elFn, closeModal: closeModal };
}
{
  // 2項目は毎回入れ替わって交互に見える（台帳365）。適用は1回だけ（台帳363）
  const r = makeRoulette();
  let applied = 0;
  r.api.runRoulette(["A", "B"], ["B", "A"], function () { applied++; });
  const seen = [];
  while (r.timers.pending() > 0) { r.timers.pump(1); const f = r.frames(); if (f && seen[seen.length - 1] !== f) seen.push(f); }
  let alternates = true;
  for (let i = 1; i < seen.length; i++) if (seen[i] === seen[i - 1]) alternates = false;
  eq15(alternates, true, "RO1: 2項目のコマは交互に入れ替わる");
  eq15(seen[seen.length - 1], "B,A", "RO1: 最後は最終結果で止まる");
  eq15(applied, 1, "RO1: 適用は1回だけ");
}
{
  // 途中で閉じたら適用しない（台帳363）
  const r = makeRoulette();
  let applied = 0;
  r.api.runRoulette(["A", "B", "C"], ["C", "B", "A"], function () { applied++; });
  r.timers.pump(3);
  r.closeModal();
  r.timers.pump();
  eq15(applied, 0, "RO2: 途中で閉じたら適用しない");
}
{
  // タップでスキップして最終結果へ進める（台帳364）
  const r = makeRoulette();
  let applied = 0;
  r.api.runRoulette(["A", "B", "C"], ["C", "B", "A"], function () { applied++; });
  r.timers.pump(2);
  r.el("modal").click();
  r.timers.pump();
  eq15(applied, 1, "RO3: タップでスキップして適用される");
  eq15(r.frames(), "C,B,A", "RO3: スキップ後は最終結果が表示される");
}
{
  // 決定直前のコマは最終結果と一致しない（台帳366）。3項目以上では前コマとも一致しない（台帳365）
  const r = makeRoulette();
  let applied = 0;
  r.api.runRoulette(["A", "B", "C"], ["A", "B", "C"], function () { applied++; });
  const seen = [];
  while (r.timers.pending() > 0) { r.timers.pump(1); const f = r.frames(); if (f && seen[seen.length - 1] !== f) seen.push(f); }
  eq15(seen[seen.length - 1], "A,B,C", "RO4: 最終結果で止まる");
  eq15(seen[seen.length - 2] !== seen[seen.length - 1], true, "RO4: 決定直前のコマは最終結果と違う並び");
  let noRepeat = true;
  for (let i = 1; i < seen.length - 1; i++) if (seen[i] === seen[i - 1]) noRepeat = false;
  eq15(noRepeat, true, "RO4: 回転中のコマは前コマと一致しない");
}


// ============================================================
// 同期の本体（syncNow）の結合テスト（台帳324）と Service Worker の挙動テスト（台帳318）
// ============================================================
let pass16 = 0, fail16 = 0;
function eq16(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass16++; } else { fail16++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
const flushMicro = async function () { for (let i = 0; i < 20; i++) await Promise.resolve(); };
function makeSyncNow(meta, state, responses) {
  const calls = [];
  const statuses = [];
  const applied = [];
  let recovered = 0;
  const syncFetch = function (path, opts) {
    calls.push({ path: path, opts: opts || {} });
    const r = responses[calls.length - 1];
    if (!r) return Promise.reject(new Error("no script"));
    return Promise.resolve(r);
  };
  const fns = ["syncCompactTombstones", "syncLocalDoc", "syncNow"].map(extractFnSync).join("\n");
  const prelude = "var sanitizeDroppedCount = 0;\nvar sanitizeDroppedDetail = { history: 0, current: 0, throws: 0 };\nvar sanitizeCappedCount = 0;\nvar HISTORY_CAP = 500;\nvar syncBusy = false, syncDirty = false, syncTimer = null;\n";
  new Function("state", "syncMeta", "syncFetch", "setSyncStatus", "applySyncDoc", "syncRecoverGroup", "syncSaveMeta", "setTimeout", "clearTimeout",
    prelude + syncPrelude + "\n" + html.slice(syncStart, syncEnd) + "\n" + fns + "\nreturn syncNow;"
  )(state, meta, syncFetch,
    function (st) { statuses.push(st); },
    function (doc) { applied.push(doc); },
    function () { recovered++; },
    function () {},
    function () { return 1; }, function () {})();
  return { calls: calls, statuses: statuses, applied: applied, recovered: function () { return recovered; }, meta: meta };
}
function resp(status, body) {
  return { status: status, ok: status >= 200 && status < 300, json: function () { return Promise.resolve(body); } };
}
const GAME1 = { id: "g1", players: ["A", "B"], throws: [{ p: 0, s: 5 }], finishedAt: "2026-11-30T10:00:00.000Z", set: 1 };
function baseMeta(extra) {
  return Object.assign({ code: "AB3KMN7XYZ", revision: 0, deviceId: "d1", tombstones: [], lastSyncedIds: [], lastSyncAt: "", lastLocalChangeAt: "2026-12-01T00:00:00.000Z", groupName: "" }, extra || {});
}
function emptyState() { return { lastNames: [], lastTeams: null, currentGame: null, history: [] }; }
await (async function () {
  // N1. 未参加なら何もしない
  {
    const h = makeSyncNow(baseMeta({ code: null }), emptyState(), []);
    h.calls.length; // syncNow は構築時に返した関数を実行済み
    eq16(h.calls.length, 0, "SN1: 未参加なら通信しない");
  }
  // N2. サーバーに行がなければ復旧経路へ
  {
    const h = makeSyncNow(baseMeta(), emptyState(), [resp(404, {})]);
    await flushMicro();
    eq16(h.recovered(), 1, "SN2: 404なら復旧経路に入る");
  }
  // N3. サーバーと手元が同じなら、適用もPUTもせず同期済みになる
  {
    const st = emptyState();
    const doc = JSON.parse(JSON.stringify(buildSyncDoc(st, [], "d1", "2026-12-01T00:00:00.000Z", "")));
    const h = makeSyncNow(baseMeta(), st, [resp(200, { revision: 5, doc: doc })]);
    await flushMicro();
    eq16(h.calls.length, 1, "SN3: 無変更ならGETだけ");
    eq16(h.applied.length, 0, "SN3: 無変更なら適用しない");
    eq16(h.meta.revision, 5, "SN3: revisionが進む");
    eq16(h.statuses[h.statuses.length - 1], "ok", "SN3: 同期済みになる");
  }
  // N4. 手元にだけある記録はPUTで送る（適用はしない）
  {
    const st = emptyState(); st.history = [GAME1];
    const serverDoc = JSON.parse(JSON.stringify(buildSyncDoc(emptyState(), [], "d2", "2026-11-30T00:00:00.000Z", "")));
    const h = makeSyncNow(baseMeta(), st, [resp(200, { revision: 3, doc: serverDoc }), resp(200, { revision: 4 })]);
    await flushMicro();
    eq16(h.calls.length, 2, "SN4: GETのあとPUTする");
    eq16(h.calls[1].opts.method, "PUT", "SN4: 2回目はPUT");
    eq16(h.applied.length, 0, "SN4: 手元が新しいだけなら適用しない");
    eq16(h.meta.revision, 4, "SN4: PUT後のrevisionになる");
  }
  // N6. 実生成形（historyEntryFrom／startGame の形）の記録が両側にあっても、無変更ならPUTも適用もしない
  {
    const st = { lastNames: [], lastTeams: null,
      currentGame: { id: "cur1", players: ["A", "B"], throws: [{ p: 0, s: 5 }], inHistory: false, set: 1 },
      history: [{ id: "g1", players: ["A", "B"], throws: [{ p: 0, s: 5 }], finishedAt: "2026-11-30T10:00:00.000Z", set: 1 }] };
    const doc = sanitizeSyncDoc(JSON.parse(JSON.stringify(buildSyncDoc(st, [], "d1", "2026-12-01T00:00:00.000Z", ""))));
    const h = makeSyncNow(baseMeta(), st, [resp(200, { revision: 9, doc: doc })]);
    await flushMicro();
    eq16(h.calls.length, 1, "SN6: 実生成形でも無変更ならGETだけ");
    eq16(h.applied.length, 0, "SN6: 実生成形でも無変更なら適用しない");
    eq16(h.meta.revision, 9, "SN6: revisionが進む");
  }
  // N7. 初期化の順序の回帰：保存済みメタを読み込んでから保存し直しても、参加コード等は消えない（台帳283）
  {
    const stored = { code: "AB3KMN7XYZ", revision: 5, deviceId: "d1", tombstones: [{ id: "g9", at: "2026-11-30T00:00:00.000Z" }], lastSyncedIds: ["g1"], lastSyncAt: "", lastLocalChangeAt: "2026-11-30T00:00:00.000Z", groupName: "モルック部" };
    const store = { molkky_sync_v1: JSON.stringify(stored) };
    const ls = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = v; }, removeItem: function () {} };
    const metaFns = ["syncSaveMeta", "syncLoadMeta", "syncOnLocalSave"].map(extractFnSync).join("\n");
    const api = new Function("localStorage", "setTimeout", "clearTimeout",
      "var SYNC_LS_KEY = 'molkky_sync_v1';\nvar SYNC_API_BASE = '';\nvar syncApplying = false;\nvar syncMeta = { code: null, revision: 0, deviceId: '', tombstones: [], lastSyncedIds: [], lastSyncAt: '', lastLocalChangeAt: '', groupName: '' };\nvar syncBusy = false, syncDirty = false, syncTimer = null;\n"
      + syncPrelude + "\n" + html.slice(syncStart, syncEnd) + "\n" + metaFns
      + "\nreturn { run: function () { syncLoadMeta(); syncOnLocalSave(); return syncMeta; } };"
    )(ls, function () { return 1; }, function () {});
    const m = api.run();
    eq16([m.code, m.revision, m.tombstones.length, m.groupName], ["AB3KMN7XYZ", 5, 1, "モルック部"], "SN7: 読み込み→保存し直しでもメタは保たれる");
    const back = JSON.parse(store.molkky_sync_v1);
    eq16(back.code, "AB3KMN7XYZ", "SN7: 保存先のメタも消えていない");
  }
  // N5. サーバーにだけある記録は適用する（PUTはしない）
  {
    const serverState = emptyState(); serverState.history = [GAME1];
    const serverDoc = JSON.parse(JSON.stringify(buildSyncDoc(serverState, [], "d2", "2026-12-01T00:00:00.000Z", "")));
    const h = makeSyncNow(baseMeta({ lastLocalChangeAt: "2026-11-30T00:00:00.000Z" }), emptyState(), [resp(200, { revision: 7, doc: serverDoc })]);
    await flushMicro();
    eq16(h.applied.length, 1, "SN5: サーバー側の記録を適用する");
    eq16(h.applied[0].state.history.length, 1, "SN5: 適用されたdocに記録が入っている");
    eq16(h.calls.length, 1, "SN5: マージ結果がサーバーと同じならPUTしない");
    eq16(h.meta.revision, 7, "SN5: revisionが進む");
  }
})();

// ---------- Service Worker の挙動（モックによる疑似実行。台帳318／319） ----------
const swSrc = readFileSync(join(root, "sw.js"), "utf8");
const swVersion = (swSrc.match(/const VERSION = "([^"]+)"/) || [])[1];
function makeSW(fetchImpl) {
  const listeners = {};
  const store = new Map();
  const deleted = [];
  const puts = [];
  let assetsAdded = null, skipWaitingCalled = false, claimCalled = false;
  const cache = {
    addAll: function (assets) { assetsAdded = assets; return Promise.resolve(); },
    put: function (k, v) { puts.push(k); store.set(k, v); return Promise.resolve(); }
  };
  const caches = {
    open: function () { return Promise.resolve(cache); },
    keys: function () { return Promise.resolve(["molkky-cache-19990101-1", "molkky-cache-" + swVersion, "other-app-cache"]); },
    delete: function (k) { deleted.push(k); return Promise.resolve(true); },
    match: function (req) { return Promise.resolve(store.get(typeof req === "string" ? req : req.url)); }
  };
  const self = {
    location: { origin: "https://sota-furuta.github.io" },
    addEventListener: function (t, f) { listeners[t] = f; },
    skipWaiting: function () { skipWaitingCalled = true; },
    clients: { claim: function () { claimCalled = true; return Promise.resolve(); } }
  };
  new Function("self", "caches", "fetch", swSrc)(self, caches, fetchImpl);
  return { listeners: listeners, store: store, deleted: deleted, puts: puts,
    assetsAdded: function () { return assetsAdded; },
    flags: function () { return { skipWaitingCalled: skipWaitingCalled, claimCalled: claimCalled }; } };
}
await (async function () {
  // インストール：プリキャッシュして即時有効化
  {
    const sw = makeSW(function () { return Promise.reject(new Error("offline")); });
    const ev = { waitUntil: function (p) { this.p = p; } };
    sw.listeners.install(ev);
    await ev.p;
    eq16(sw.flags().skipWaitingCalled, true, "SW1: installでskipWaitingする");
    eq16((sw.assetsAdded() || []).includes("./index.html"), true, "SW1: 本体をプリキャッシュする");
  }
  // 有効化：自アプリの古いキャッシュだけ消す
  {
    const sw = makeSW(function () { return Promise.reject(new Error("offline")); });
    const ev = { waitUntil: function (p) { this.p = p; } };
    sw.listeners.activate(ev);
    await ev.p;
    eq16(sw.deleted, ["molkky-cache-19990101-1"], "SW2: 古い自アプリキャッシュだけ消す（他アプリ・現行は消さない）");
    eq16(sw.flags().claimCalled, true, "SW2: clients.claimする");
  }
  // 画面遷移：ネットワーク優先で取得し、waitUntilの中でキャッシュ保存する（台帳319）
  {
    const res = { ok: true, clone: function () { return { cloned: true }; } };
    const sw = makeSW(function () { return Promise.resolve(res); });
    const ev = { request: { method: "GET", url: "https://sota-furuta.github.io/molkky-score/", mode: "navigate" },
      respondWith: function (p) { this.p = p; }, waitUntil: function (p) { this.w = p; } };
    sw.listeners.fetch(ev);
    eq16(await ev.p, res, "SW3: 遷移はネットワークの応答を返す");
    eq16(!!ev.w, true, "SW3: キャッシュ保存は waitUntil で囲う");
    await ev.w;
    eq16(sw.puts, ["./index.html"], "SW3: 取得した本体をキャッシュに保存する");
  }
  // 画面遷移：圏外ではキャッシュで開く
  {
    const cached = { fromCache: true };
    const sw = makeSW(function () { return Promise.reject(new Error("offline")); });
    sw.store.set("./index.html", cached);
    const ev = { request: { method: "GET", url: "https://sota-furuta.github.io/molkky-score/", mode: "navigate" },
      respondWith: function (p) { this.p = p; }, waitUntil: function () {} };
    sw.listeners.fetch(ev);
    eq16(await ev.p, cached, "SW4: 圏外の遷移はキャッシュで開く");
  }
  // それ以外：キャッシュ優先（fetchしない）。GET以外・他オリジンは素通り
  {
    let fetchCalls = 0;
    const hit = { asset: true };
    const sw = makeSW(function () { fetchCalls++; return Promise.resolve({ ok: true }); });
    sw.store.set("https://sota-furuta.github.io/molkky-score/icon-192.png", hit);
    const ev = { request: { method: "GET", url: "https://sota-furuta.github.io/molkky-score/icon-192.png", mode: "cors" },
      respondWith: function (p) { this.p = p; }, waitUntil: function () {} };
    sw.listeners.fetch(ev);
    eq16(await ev.p, hit, "SW5: アイコン等はキャッシュ優先");
    eq16(fetchCalls, 0, "SW5: キャッシュにあれば通信しない");
    let responded = false;
    sw.listeners.fetch({ request: { method: "POST", url: "https://sota-furuta.github.io/molkky-score/", mode: "navigate" }, respondWith: function () { responded = true; }, waitUntil: function () {} });
    eq16(responded, false, "SW5: GET以外は扱わない");
    sw.listeners.fetch({ request: { method: "GET", url: "https://example.com/x", mode: "cors" }, respondWith: function () { responded = true; }, waitUntil: function () {} });
    eq16(responded, false, "SW5: 他オリジンは扱わない");
  }
})();

// ============================================================
// 静的チェック（台帳308／309／283／321／359／369）
// ============================================================
let pass17 = 0, fail17 = 0;
function eq17(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass17++; } else { fail17++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
{
  eq17(html.includes("btn-howto-setup") || html.includes("btn-settings-setup"), false, "ST1: セットアップの重複ボタンはない（台帳308）");
  const initSec = html.slice(html.indexOf("// ---------- 初期化 ----------"));
  eq17(initSec.includes("buildSetup();"), false, "ST1: 初期化で buildSetup を単独に呼ばない（台帳309）");
  eq17(initSec.includes("if(sanitizeDroppedCount>0 || sanitizeCappedCount>0) save();"), true, "ST1: sanitize後は保存し直す（台帳283）");
  eq17(initSec.indexOf("syncLoadMeta();") >= 0 && initSec.indexOf("syncLoadMeta();") < initSec.indexOf("save();"), true, "ST1: 同期メタの読み込みが保存し直しより前にある（台帳283）");
  const rsSrc = extractFnSync("renderStats");
  eq17(rsSrc.includes("keydown") && rsSrc.includes("Enter"), true, "ST1: 成績見出しのキー操作（Enter／Space）が配線されている（台帳310）");
  eq17(html.includes('<link rel="icon" href="image.png">'), true, "ST1: faviconがある（台帳321）");
  eq17(html.includes('id="howto-sync"'), true, "ST1: 遊び方の同期説明に id があり、renderSyncCard の書き換え先が実在する（台帳332）");
  const sgSrc = extractFnSync("startGame");
  eq17(sgSrc.includes('setResetMode==="team"') && sgSrc.includes('setResetMode==="solo"') && sgSrc.includes("matchSetupFor"), true, "ST1: セットリセットの消費と先取判定が開始処理にある（台帳359）");
  // 記録モーダルと修正モーダルの文言の対応（台帳369：対応表コメントと実装リテラルの突き合わせ）
  const askSrc = extractFnSync("askScore");
  const ewSrc = extractFnSync("editWarnings");
  eq17(askSrc.includes("勝利です！") && ewSrc.includes("勝利になります！"), true, "ST2: 勝利の文言（です調／になります調）");
  eq17(askSrc.includes("ミス2回連続です。次にミスすると") && ewSrc.includes("ミス2回連続になります。次にミスすると"), true, "ST2: ミス2回連続の文言");
  eq17(askSrc.includes("バーストし、25点に戻ります") && ewSrc.includes("バーストし、25点に戻ります"), true, "ST2: バーストの文言は共通");
  eq17(askSrc.includes("ミス3回連続で") && ewSrc.includes("ミス3回連続で"), true, "ST2: 失格の文言は共通の言い回し");
  eq17(ewSrc.includes("この修正で、") && !askSrc.includes("この修正で"), true, "ST2: 「この修正で、」は修正モーダルだけ");
}

// ============================================================
// 先取（2先・3先）のテスト
// ============================================================
let pass18 = 0, fail18 = 0;
function eq18(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass18++; } else { fail18++; console.error("FAIL: " + label + "\n  expected: " + e + "\n  actual:   " + a); }
}
{
  const winThrows = T([[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]]); // Aが50点で勝利
  const cWin = computeGame(2, winThrows);
  // M1: 先取なしでは勝数もマッチ勝者も出ない
  const g0 = { players: ["A", "B"], throws: winThrows };
  eq18(api.matchWinsAfter(g0, cWin), null, "M1: 先取なしはセット勝数なし");
  eq18(api.matchWinnerOf(g0, cWin), -1, "M1: 先取なしはマッチ勝者なし");
  eq18(api.matchResultLine(g0, cWin), null, "M1: 先取なしは結果行なし");
  // M2: 2先・開始時点1-0でAが勝てば2-0でマッチ勝利
  const g1 = { players: ["A", "B"], throws: winThrows, matchTarget: 2, matchWins: [1, 0] };
  eq18(api.matchWinsAfter(g1, cWin), [2, 0], "M2: セット勝数は結果込み");
  eq18(api.matchWinnerOf(g1, cWin), 0, "M2: 先取数に達したらマッチ勝利");
  eq18(api.matchResultLine(g1, cWin), "2先・セット勝数：A 2勝／B 0勝（マッチ勝利）", "M2: 結果行");
  // M3: 3先・開始時点1-1でAが勝っても未決着
  const g2 = { players: ["A", "B"], throws: winThrows, matchTarget: 3, matchWins: [1, 1] };
  eq18(api.matchWinsAfter(g2, cWin), [2, 1], "M3: 3先の途中経過");
  eq18(api.matchWinnerOf(g2, cWin), -1, "M3: 3先は2勝では決着しない");
  // M4: 進行中は開始時点の勝数のまま
  const cMid = computeGame(2, T([[0,12],[1,5]]));
  eq18(api.matchWinsAfter(g1, cMid), [1, 0], "M4: 進行中は開始時点の勝数");
  // M5: matchWins が壊れていても0として扱う
  eq18(api.matchWinsOf({ players: ["A", "B"], matchTarget: 2, matchWins: ["x", -1] }), [0, 0], "M5: 壊れた勝数は0");
  eq18(api.matchTargetOf({ matchTarget: 1 }), 0, "M5: 1は先取数として扱わない");
}
{
  // M6: 継続時は勝数が名前について回る（並びが逆順でも）
  const prev = { players: ["A", "B"], throws: T([[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,12],[1,5],[0,2]]), set: 1, matchTarget: 2, matchWins: [0, 0] };
  const info = { set: 2, prev: prev };
  eq18(api.matchSetupFor(info, ["B", "A"], 2, false), { target: 2, wins: [0, 1], carry: true }, "M6: 逆順でも勝数は人について回る");
  // M7: マッチ決着後は新しい試合（勝数0）
  const prevDecided = { players: ["A", "B"], throws: prev.throws, set: 2, matchTarget: 2, matchWins: [1, 0] };
  eq18(api.matchSetupFor({ set: 3, prev: prevDecided }, ["B", "A"], 2, false), { target: 2, wins: [0, 0], carry: false }, "M7: 決着後は勝数リセット");
  // M8: 先取数を変えたら新しい試合
  eq18(api.matchSetupFor(info, ["B", "A"], 3, false), { target: 3, wins: [0, 0], carry: false }, "M8: 先取数変更で勝数リセット");
  // M9: リセット指定・継続でない・先取なし
  eq18(api.matchSetupFor(info, ["B", "A"], 2, true), { target: 2, wins: [0, 0], carry: false }, "M9: リセット指定で勝数リセット");
  eq18(api.matchSetupFor(null, ["A", "B"], 2, false), { target: 2, wins: [0, 0], carry: false }, "M9: 継続でなければ勝数0から");
  eq18(api.matchSetupFor(info, ["B", "A"], 0, false), { target: 0, wins: null, carry: false }, "M9: 先取なし");
  // M10: 前回が先取なしで今回2先を選んだら新しい試合
  const prevPlain = { players: ["A", "B"], throws: prev.throws, set: 3 };
  eq18(api.matchSetupFor({ set: 4, prev: prevPlain }, ["B", "A"], 2, false), { target: 2, wins: [0, 0], carry: false }, "M10: 先取なし→2先は勝数0から");
}
{
  // M11: sanitize で先取設定が残り、壊れた値は正規化される
  const raw = JSON.stringify({ lastNames: [], lastTeams: null,
    currentGame: { id: "c1", players: ["A", "B"], throws: [{ p: 0, s: 5 }], set: 2, matchTarget: 2, matchWins: [1, 0] },
    history: [
      { id: "h1", players: ["A", "B"], throws: [{ p: 0, s: 5 }], finishedAt: "2026-12-29T10:00:00.000Z", set: 1, matchTarget: 3, matchWins: [2, "x", 9] },
      { id: "h2", players: ["A", "B"], throws: [{ p: 0, s: 5 }], finishedAt: "2026-12-29T11:00:00.000Z", matchTarget: 1, matchWins: [5, 5] }
    ] });
  const r = loadWith(raw);
  eq18([r.state.currentGame.matchTarget, r.state.currentGame.matchWins], [2, [1, 0]], "M11: 進行中の先取設定が残る");
  eq18([r.state.history[0].matchTarget, r.state.history[0].matchWins], [3, [2, 0]], "M11: 勝数は人数分に正規化");
  eq18("matchTarget" in r.state.history[1], false, "M11: 不正な先取数は落とす");
  // M12: 同名プレイヤーでも勝数の合計が増えない（出現順対応）
  eq18(api.carryMatchWins(["A", "A", "B"], [1, 0, 0], ["B", "A", "A"]), [0, 1, 0], "M12: 同名は出現順で引き継ぐ");
  // M13: 開始時点で先取数以上の勝数があっても、セット勝者が達していればその人がマッチ勝者
  const gBroken = { players: ["A", "B"], throws: T([[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,12],[0,5],[1,2]]), matchTarget: 2, matchWins: [2, 1] };
  eq18(api.matchWinnerOf(gBroken, computeGame(2, gBroken.throws)), 1, "M13: セット勝者を優先する");
}

console.log("computeGame tests: " + pass + " passed, " + fail + " failed");
console.log("computeStats tests: " + pass2 + " passed, " + fail2 + " failed");
console.log("editWarnings tests: " + pass5 + " passed, " + fail5 + " failed");
console.log("previewEditThrow tests: " + pass7 + " passed, " + fail7 + " failed");
console.log("setup static tests: " + pass8 + " passed, " + fail8 + " failed");
console.log("sync tests: " + pass4 + " passed, " + fail4 + " failed");
console.log("PWA tests: " + pass3 + " passed, " + fail3 + " failed");
console.log("sanitize tests: " + pass9 + " passed, " + fail9 + " failed");
console.log("battleHistory tests: " + pass10 + " passed, " + fail10 + " failed");
console.log("renderStats tests: " + pass11 + " passed, " + fail11 + " failed");
console.log("renderBattle tests: " + pass12 + " passed, " + fail12 + " failed");
console.log("glue (set/chips/shuffle) tests: " + pass13 + " passed, " + fail13 + " failed");
console.log("setup DOM tests: " + pass14 + " passed, " + fail14 + " failed");
console.log("roulette tests: " + pass15 + " passed, " + fail15 + " failed");
console.log("syncNow/SW behavior tests: " + pass16 + " passed, " + fail16 + " failed");
console.log("static tests: " + pass17 + " passed, " + fail17 + " failed");
console.log("match tests: " + pass18 + " passed, " + fail18 + " failed");
const totalPass = pass + pass2 + pass3 + pass4 + pass5 + pass7 + pass8 + pass9 + pass10 + pass11 + pass12 + pass13 + pass14 + pass15 + pass16 + pass17 + pass18;
const totalFail = fail + fail2 + fail3 + fail4 + fail5 + fail7 + fail8 + fail9 + fail10 + fail11 + fail12 + fail13 + fail14 + fail15 + fail16 + fail17 + fail18;
console.log("total: " + totalPass + " passed, " + totalFail + " failed");
process.exit(totalFail > 0 ? 1 : 0);

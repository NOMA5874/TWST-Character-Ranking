import test from "node:test";
import assert from "node:assert/strict";

import { createGameState, generateNextMatch, submitChoice, getRanking, getTopRanking, getGameProgress, GAME_CONFIG } from "../js/game.js";

// ========================================
// 测试辅助函数
// ========================================

// 创建测试用角色
function createCharacters(count = 4) {
  return Array.from({ length: count }, (_, index) => ({ ID: 100 + index, Name: `测试角色${index + 1}`, Firstname: `Character${index + 1}`, image: `assets/characters/chara_${100 + index}.png` }));
}

// 创建测试游戏
function createTestGame(count = 4) {
  return createGameState(createCharacters(count));
}

// 获取角色
function getCharacter(state, id) {
  return state.characters.find((character) => character.ID === id);
}

// 开始一场比赛
function startMatch(state) {
  const match = generateNextMatch(state);

  assert.ok(match, "应该能够生成下一场比赛");

  return match;
}

// ========================================
// 测试 1：游戏初始化
// ========================================

test("正确初始化游戏状态", () => {
  const state = createTestGame(4);

  assert.equal(state.characters.length, 4);
  assert.equal(state.phase, "exploration");
  assert.equal(state.round, 1);
  assert.equal(state.completedMatches, 0);
  assert.equal(state.skippedMatches, 0);
  assert.equal(state.indifferentMatches, 0);

  assert.equal(state.currentMatch, null);
  assert.deepEqual(state.attemptedPairs, []);
  assert.deepEqual(state.history, []);
  assert.equal(state.status, "playing");

  for (const character of state.characters) {
    assert.equal(character.rating, 1000);
    assert.equal(character.wins, 0);
    assert.equal(character.losses, 0);
    assert.equal(character.comparisons, 0);
    assert.equal(character.excluded, false);
  }
});

test("拒绝少于两名角色的游戏", () => {
  assert.throws(() => createGameState(createCharacters(1)), /至少需要两名角色/);
});

test("拒绝空角色数组", () => {
  assert.throws(() => createGameState([]), /至少需要两名角色/);
});

test("拒绝重复角色 ID", () => {
  const characters = [
    { ID: 101, Name: "角色A", Firstname: "A" },
    { ID: 101, Name: "角色B", Firstname: "B" },
  ];

  assert.throws(() => createGameState(characters), /发现重复角色 ID/);
});

test("拒绝不完整的角色资料", () => {
  const characters = [
    { ID: 101, Name: "角色A", Firstname: "A" },
    { ID: 102, Name: "", Firstname: "B" },
  ];

  assert.throws(() => createGameState(characters), /角色资料不完整/);
});

// ========================================
// 测试 2：配对生成
// ========================================

test("能够生成第一场比赛", () => {
  const state = createTestGame();

  const match = generateNextMatch(state);

  assert.ok(match);
  assert.equal(match.phase, "exploration");
  assert.equal(match.round, 1);

  assert.ok(state.characters.some((character) => character.ID === match.characterA));

  assert.ok(state.characters.some((character) => character.ID === match.characterB));

  assert.notEqual(match.characterA, match.characterB);
});

test("已有当前比赛时不会重复生成新比赛", () => {
  const state = createTestGame();

  const firstMatch = generateNextMatch(state);
  const secondMatch = generateNextMatch(state);

  assert.deepEqual(secondMatch, firstMatch);
});

test("优先选择比较次数较少的角色", () => {
  const state = createTestGame(4);

  // 角色 100、101：0 次
  // 角色 102、103：1 次
  getCharacter(state, 102).comparisons = 1;
  getCharacter(state, 103).comparisons = 1;

  const match = generateNextMatch(state);

  assert.equal(match.characterA, 100);
  assert.equal(match.characterB, 101);
});

test("同一角色组合不会重复生成", () => {
  const state = createTestGame(3);

  const firstMatch = startMatch(state);

  submitChoice(state, "skip");

  const secondMatch = startMatch(state);

  const firstPair = [firstMatch.characterA, firstMatch.characterB].sort();

  const secondPair = [secondMatch.characterA, secondMatch.characterB].sort();

  assert.notDeepEqual(secondPair, firstPair);
});

test("每次生成的组合都不包含相同角色", () => {
  const state = createTestGame(4);

  const match = startMatch(state);

  assert.notEqual(match.characterA, match.characterB);
});

// ========================================
// 测试 3：选择 A
// ========================================

test("选择 A 后正确更新 Elo 和胜负记录", () => {
  const state = createTestGame(2);

  const match = startMatch(state);

  const idA = match.characterA;
  const idB = match.characterB;

  submitChoice(state, "A");

  const A = getCharacter(state, idA);
  const B = getCharacter(state, idB);

  assert.equal(A.rating, 1016);
  assert.equal(B.rating, 984);

  assert.equal(A.wins, 1);
  assert.equal(A.losses, 0);

  assert.equal(B.wins, 0);
  assert.equal(B.losses, 1);

  assert.equal(A.comparisons, 1);
  assert.equal(B.comparisons, 1);

  assert.equal(state.completedMatches, 1);
  assert.equal(state.round, 2);
});

test("选择 A 后正确记录历史和积分变化", () => {
  const state = createTestGame(2);

  const match = startMatch(state);

  submitChoice(state, "A");

  const record = state.history[0];

  assert.equal(record.result, "A");
  assert.equal(record.characterA, match.characterA);
  assert.equal(record.characterB, match.characterB);

  assert.equal(record.ratingBefore.A, 1000);
  assert.equal(record.ratingBefore.B, 1000);

  assert.equal(record.ratingAfter.A, 1016);
  assert.equal(record.ratingAfter.B, 984);

  assert.equal(record.ratingChange.A, 16);
  assert.equal(record.ratingChange.B, -16);
});

// ========================================
// 测试 4：选择 B
// ========================================

test("选择 B 后正确更新 Elo 和胜负记录", () => {
  const state = createTestGame(2);

  const match = startMatch(state);

  const idA = match.characterA;
  const idB = match.characterB;

  submitChoice(state, "B");

  const A = getCharacter(state, idA);
  const B = getCharacter(state, idB);

  assert.equal(A.rating, 984);
  assert.equal(B.rating, 1016);

  assert.equal(A.wins, 0);
  assert.equal(A.losses, 1);

  assert.equal(B.wins, 1);
  assert.equal(B.losses, 0);

  assert.equal(A.comparisons, 1);
  assert.equal(B.comparisons, 1);

  assert.equal(state.completedMatches, 1);
});

// ========================================
// 测试 5：无感
// ========================================

test("无感后双方退出候选池", () => {
  const state = createTestGame(3);

  const match = startMatch(state);

  const idA = match.characterA;
  const idB = match.characterB;

  submitChoice(state, "both");

  const A = getCharacter(state, idA);
  const B = getCharacter(state, idB);

  assert.equal(A.excluded, true);
  assert.equal(B.excluded, true);

  assert.equal(A.rating, 1000);
  assert.equal(B.rating, 1000);

  assert.equal(A.comparisons, 0);
  assert.equal(B.comparisons, 0);

  assert.equal(A.wins, 0);
  assert.equal(B.wins, 0);

  assert.equal(state.completedMatches, 0);
  assert.equal(state.indifferentMatches, 1);
  assert.equal(state.round, 2);
});

test("无感不会让已排除角色重新参与配对", () => {
  const state = createTestGame(4);

  const firstMatch = startMatch(state);

  const excludedIDs = [firstMatch.characterA, firstMatch.characterB];

  submitChoice(state, "both");

  const nextMatch = startMatch(state);

  assert.ok(nextMatch);

  assert.ok(!excludedIDs.includes(nextMatch.characterA));

  assert.ok(!excludedIDs.includes(nextMatch.characterB));
});

test("无感的角色不会进入最终排名", () => {
  const state = createTestGame(3);

  startMatch(state);
  submitChoice(state, "both");

  const ranking = getRanking(state);

  assert.equal(ranking.length, 1);
});

// ========================================
// 测试 6：跳过
// ========================================

test("跳过不会改变积分、胜负和有效比较次数", () => {
  const state = createTestGame(3);

  const match = startMatch(state);

  const idA = match.characterA;
  const idB = match.characterB;

  submitChoice(state, "skip");

  const A = getCharacter(state, idA);
  const B = getCharacter(state, idB);

  assert.equal(A.rating, 1000);
  assert.equal(B.rating, 1000);

  assert.equal(A.wins, 0);
  assert.equal(B.wins, 0);

  assert.equal(A.losses, 0);
  assert.equal(B.losses, 0);

  assert.equal(A.comparisons, 0);
  assert.equal(B.comparisons, 0);

  assert.equal(state.completedMatches, 0);
  assert.equal(state.skippedMatches, 1);
  assert.equal(state.round, 2);
});

test("跳过的组合仍然会被记录", () => {
  const state = createTestGame(3);

  const match = startMatch(state);

  submitChoice(state, "skip");

  const pairKey = [match.characterA, match.characterB].sort((a, b) => a - b).join("-");

  assert.ok(state.attemptedPairs.includes(pairKey));
});

test("跳过后不会再次出现相同组合", () => {
  const state = createTestGame(3);

  const firstMatch = startMatch(state);

  submitChoice(state, "skip");

  const secondMatch = startMatch(state);

  const firstPair = [firstMatch.characterA, firstMatch.characterB].sort();

  const secondPair = [secondMatch.characterA, secondMatch.characterB].sort();

  assert.notDeepEqual(firstPair, secondPair);
});

// ========================================
// 测试 7：阶段切换
// ========================================

test("探索阶段结束后能够进入精细比较阶段", () => {
  const state = createTestGame(3);

  // 模拟所有角色达到探索目标
  for (const character of state.characters) {
    character.comparisons = GAME_CONFIG.EXPLORATION_TARGET;
  }

  const match = generateNextMatch(state);

  assert.ok(match);
  assert.equal(state.phase, "refinement");
  assert.equal(match.phase, "refinement");
});

test("精细比较阶段只从 TOP12 中选择角色", () => {
  const state = createTestGame(13);

  // 模拟探索阶段已经完成
  for (const character of state.characters) {
    character.comparisons = GAME_CONFIG.EXPLORATION_TARGET;
  }

  // 设置不同积分，ID 112 为 TOP12 中最低者
  state.characters.forEach((character, index) => {
    character.rating = 2000 - index * 10;
  });

  const match = generateNextMatch(state);

  assert.ok(match);
  assert.equal(match.phase, "refinement");

  const top12IDs = state.characters
    .slice()
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 12)
    .map((character) => character.ID);

  assert.ok(top12IDs.includes(match.characterA));
  assert.ok(top12IDs.includes(match.characterB));

  assert.ok(![match.characterA, match.characterB].includes(112 + 1));
});

test("精细比较阶段不会优先配对双方都已达到目标的组合", () => {
  const state = createTestGame(3);

  state.phase = "refinement";

  // 角色 100 和 101 已达到精细比较目标
  getCharacter(state, 100).comparisons = GAME_CONFIG.REFINEMENT_TARGET;

  getCharacter(state, 101).comparisons = GAME_CONFIG.REFINEMENT_TARGET;

  const match = generateNextMatch(state);

  assert.ok(match);

  assert.ok(match.characterA === 102 || match.characterB === 102);
});

// ========================================
// 测试 8：游戏结束
// ========================================

test("所有可用组合耗尽后游戏正常结束", () => {
  const state = createTestGame(2);

  startMatch(state);
  submitChoice(state, "skip");

  const nextMatch = generateNextMatch(state);

  assert.equal(nextMatch, null);
  assert.equal(state.status, "finished");
});

test("游戏结束后不能继续提交选择", () => {
  const state = createTestGame(2);

  startMatch(state);
  submitChoice(state, "skip");

  generateNextMatch(state);

  assert.equal(state.status, "finished");

  assert.throws(() => submitChoice(state, "A"), /游戏已经结束/);
});

test("候选角色不足两人时游戏结束", () => {
  const state = createTestGame(2);

  const match = startMatch(state);

  // 无感后没有剩余候选角色
  submitChoice(state, "both");

  const nextMatch = generateNextMatch(state);

  assert.equal(nextMatch, null);
  assert.equal(state.status, "finished");
});

// ========================================
// 测试 9：排名
// ========================================

test("最终排名按照 Elo 从高到低排列", () => {
  const state = createTestGame(3);

  getCharacter(state, 100).rating = 900;
  getCharacter(state, 101).rating = 1200;
  getCharacter(state, 102).rating = 1000;

  const ranking = getRanking(state);

  assert.deepEqual(
    ranking.map((character) => character.ID),
    [101, 102, 100]
  );
});

test("积分相同时优先按照胜场排序", () => {
  const state = createTestGame(3);

  getCharacter(state, 100).rating = 1000;
  getCharacter(state, 101).rating = 1000;
  getCharacter(state, 102).rating = 1000;

  getCharacter(state, 100).wins = 1;
  getCharacter(state, 101).wins = 3;
  getCharacter(state, 102).wins = 2;

  const ranking = getRanking(state);

  assert.deepEqual(
    ranking.map((character) => character.ID),
    [101, 102, 100]
  );
});

test("能够获取指定数量的 TOP 排名", () => {
  const state = createTestGame(15);

  const ranking = getTopRanking(state, 10);

  assert.equal(ranking.length, 10);
});

test("拒绝无效的 TOP 排名数量", () => {
  const state = createTestGame(4);

  assert.throws(() => getTopRanking(state, 0), /必须是正整数/);
});

// ========================================
// 测试 10：游戏进度
// ========================================

test("正确统计游戏进度", () => {
  const state = createTestGame(4);

  startMatch(state);
  submitChoice(state, "A");

  const progress = getGameProgress(state);

  assert.equal(progress.round, 2);
  assert.equal(progress.completedMatches, 1);
  assert.equal(progress.skippedMatches, 0);
  assert.equal(progress.indifferentMatches, 0);

  assert.equal(progress.totalCharacters, 4);
  assert.equal(progress.activeCharacters, 4);
  assert.equal(progress.excludedCharacters, 0);

  assert.equal(progress.phase, "exploration");
  assert.equal(progress.status, "playing");
});

test("正确统计跳过和无感", () => {
  const state = createTestGame(4);

  startMatch(state);
  submitChoice(state, "skip");

  startMatch(state);
  submitChoice(state, "both");

  const progress = getGameProgress(state);

  assert.equal(progress.skippedMatches, 1);
  assert.equal(progress.indifferentMatches, 1);
  assert.equal(progress.completedMatches, 0);

  assert.equal(progress.excludedCharacters, 2);
  assert.equal(progress.activeCharacters, 2);
});

// ========================================
// 测试 11：非法操作
// ========================================

test("拒绝无效的选择结果", () => {
  const state = createTestGame(2);

  startMatch(state);

  assert.throws(() => submitChoice(state, "invalid"), /无效的选择结果/);

  // 非法操作不应破坏当前比赛
  assert.ok(state.currentMatch);
  assert.equal(state.history.length, 0);
  assert.equal(state.round, 1);
});

test("没有当前比赛时不能提交选择", () => {
  const state = createTestGame(2);

  assert.throws(() => submitChoice(state, "A"), /没有正在进行的比赛/);
});

test("不能重复提交同一场比赛", () => {
  const state = createTestGame(2);

  startMatch(state);

  submitChoice(state, "A");

  assert.throws(() => submitChoice(state, "B"), /没有正在进行的比赛/);

  assert.equal(state.completedMatches, 1);
  assert.equal(state.history.length, 1);
});

import { loadCharacters } from "./characters.js";
import { calculateElo, ELO_CONFIG } from "./rating.js";

// ========================================
// 游戏参数
// ========================================

export const GAME_CONFIG = { EXPLORATION_TARGET: 3, REFINEMENT_TARGET: 5, REFINEMENT_POOL_SIZE: 12 };

// ========================================
// 创建游戏
// ========================================

// 正式游戏入口：读取角色资料
export async function createGame() {
  const characters = await loadCharacters();
  return createGameState(characters);
}

// 根据角色数组创建游戏状态
// 该函数也方便后续进行单元测试
export function createGameState(characters) {
  if (!Array.isArray(characters) || characters.length < 2) {
    throw new Error("游戏至少需要两名角色");
  }

  const ids = new Set();

  const characterStates = characters.map((character) => {
    if (!Number.isInteger(character.ID) || typeof character.Name !== "string" || !character.Name.trim() || typeof character.Firstname !== "string" || !character.Firstname.trim()) {
      throw new Error(`角色资料不完整：ID ${character.ID}`);
    }

    if (ids.has(character.ID)) {
      throw new Error(`发现重复角色 ID：${character.ID}`);
    }

    ids.add(character.ID);

    return {
      ...character,

      rating: ELO_CONFIG.INITIAL_RATING,
      wins: 0,
      losses: 0,
      comparisons: 0,
      excluded: false,
    };
  });

  return {
    characters: characterStates,

    // 当前阶段
    phase: "exploration",

    // 操作轮次
    round: 1,

    // 有效比较次数
    completedMatches: 0,

    // 跳过次数
    skippedMatches: 0,

    // 无感次数
    indifferentMatches: 0,

    // 当前比赛
    currentMatch: null,

    // 已出现过的角色组合
    attemptedPairs: [],

    // 历史记录
    history: [],

    status: "playing",
  };
}

// ========================================
// 工具函数
// ========================================

// 生成唯一的角色组合 ID
function getPairKey(idA, idB) {
  return [idA, idB].sort((a, b) => a - b).join("-");
}

// 获取未被排除的角色
function getActiveCharacters(state) {
  return state.characters.filter((character) => !character.excluded);
}

// 获取已经出现过的组合
function getAttemptedPairSet(state) {
  return new Set(state.attemptedPairs);
}

// ========================================
// 配对算法
// ========================================

// 从候选角色中选择最佳组合

function selectBestPair(candidates, attemptedPairs, target, random = Math.random) {
  const availablePairs = [];

  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const A = candidates[i];
      const B = candidates[j];

      if (A.comparisons >= target && B.comparisons >= target) {
        continue;
      }

      const pairKey = getPairKey(A.ID, B.ID);

      if (attemptedPairs.has(pairKey)) {
        continue;
      }

      availablePairs.push({ A, B, minComparisons: Math.min(A.comparisons, B.comparisons), maxComparisons: Math.max(A.comparisons, B.comparisons), ratingDifference: Math.abs(A.rating - B.rating) });
    }
  }

  if (availablePairs.length === 0) {
    return null;
  }

  // 仍然按照原有的公平性规则排序
  availablePairs.sort((a, b) => a.minComparisons - b.minComparisons || a.maxComparisons - b.maxComparisons || a.ratingDifference - b.ratingDifference);

  // 找到与最佳组合优先级完全相同的候选组合
  const bestPair = availablePairs[0];

  const equallyRankedPairs = availablePairs.filter((pair) => pair.minComparisons === bestPair.minComparisons && pair.maxComparisons === bestPair.maxComparisons && pair.ratingDifference === bestPair.ratingDifference);

  // 从同优先级组合中随机选择
  const randomIndex = Math.min(equallyRankedPairs.length - 1, Math.floor(random() * equallyRankedPairs.length));

  return equallyRankedPairs[randomIndex];
}

// ========================================
// 生成下一场比赛
// ========================================

export function generateNextMatch(state, random = Math.random) {
  if (state.status !== "playing") {
    return null;
  }

  // 如果已有比赛，不重复生成
  if (state.currentMatch) {
    return state.currentMatch;
  }

  const activeCharacters = getActiveCharacters(state);

  // 候选角色不足两人，游戏结束
  if (activeCharacters.length < 2) {
    state.status = "finished";
    return null;
  }

  const attemptedPairs = getAttemptedPairSet(state);

  // ------------------------------------
  // 阶段 A：均衡探索
  // ------------------------------------

  if (state.phase === "exploration") {
    const pair = selectBestPair(activeCharacters, attemptedPairs, GAME_CONFIG.EXPLORATION_TARGET, random);

    if (pair) {
      state.currentMatch = { round: state.round, phase: "exploration", characterA: pair.A.ID, characterB: pair.B.ID };

      return state.currentMatch;
    }

    // 没有可用的探索组合，进入下一阶段
    state.phase = "refinement";
  }

  // ------------------------------------
  // 阶段 B：TOP12 精细比较
  // ------------------------------------

  if (state.phase === "refinement") {
    const refinementCharacters = [...activeCharacters].sort((a, b) => b.rating - a.rating || b.wins - a.wins || a.ID - b.ID).slice(0, GAME_CONFIG.REFINEMENT_POOL_SIZE);

    const pair = selectBestPair(refinementCharacters, attemptedPairs, GAME_CONFIG.REFINEMENT_TARGET, random);

    if (pair) {
      state.currentMatch = { round: state.round, phase: "refinement", characterA: pair.A.ID, characterB: pair.B.ID };

      return state.currentMatch;
    }
  }

  // 没有符合条件的可用组合
  state.status = "finished";
  return null;
}

// ========================================
// 提交比赛结果
// ========================================

export function submitChoice(state, choice) {
  if (state.status !== "playing") {
    throw new Error("当前游戏已经结束");
  }

  if (!state.currentMatch) {
    throw new Error("当前没有正在进行的比赛");
  }

  const validChoices = ["A", "B", "both", "skip"];

  if (!validChoices.includes(choice)) {
    throw new Error("无效的选择结果");
  }

  const match = state.currentMatch;

  const characterA = state.characters.find((character) => character.ID === match.characterA);

  const characterB = state.characters.find((character) => character.ID === match.characterB);

  if (!characterA || !characterB) {
    throw new Error("找不到当前比赛角色");
  }

  const pairKey = getPairKey(characterA.ID, characterB.ID);

  if (state.attemptedPairs.includes(pairKey)) {
    throw new Error("该角色组合已经比较过");
  }

  // ------------------------------------
  // 创建历史记录
  // ------------------------------------

  const record = {
    round: match.round,
    phase: match.phase,

    characterA: characterA.ID,
    characterB: characterB.ID,

    result: choice,

    ratingBefore: { A: characterA.rating, B: characterB.rating },

    ratingAfter: null,

    ratingChange: { A: 0, B: 0 },
  };

  // ------------------------------------
  // 选择 A 或 B
  // ------------------------------------

  if (choice === "A" || choice === "B") {
    const winner = choice === "A" ? characterA : characterB;

    const loser = choice === "A" ? characterB : characterA;

    const result = calculateElo(characterA.rating, characterB.rating, choice);

    characterA.rating = result.ratingA;
    characterB.rating = result.ratingB;

    characterA.wins += choice === "A" ? 1 : 0;
    characterB.wins += choice === "B" ? 1 : 0;

    characterA.losses += choice === "B" ? 1 : 0;
    characterB.losses += choice === "A" ? 1 : 0;

    characterA.comparisons += 1;
    characterB.comparisons += 1;

    state.completedMatches += 1;

    record.ratingChange = { A: result.ratingChangeA, B: result.ratingChangeB };
  }

  // ------------------------------------
  // 无感
  // ------------------------------------

  if (choice === "both") {
    characterA.excluded = true;
    characterB.excluded = true;

    state.indifferentMatches += 1;
  }

  // ------------------------------------
  // 跳过
  // ------------------------------------

  if (choice === "skip") {
    state.skippedMatches += 1;
  }

  // ------------------------------------
  // 保存记录
  // ------------------------------------

  record.ratingAfter = { A: characterA.rating, B: characterB.rating };

  state.history.push(record);

  // 无论选择哪种操作，都记录该组合
  state.attemptedPairs.push(pairKey);

  // 清除当前比赛
  state.currentMatch = null;

  // 增加操作轮次
  state.round += 1;

  return state;
}

// ========================================
// 获取排名
// ========================================

export function getRanking(state) {
  return [...state.characters].filter((character) => !character.excluded).sort((a, b) => b.rating - a.rating || b.wins - a.wins || a.ID - b.ID);
}

// 获取 TOP N
export function getTopRanking(state, limit = 10) {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("排名数量必须是正整数");
  }

  return getRanking(state).slice(0, limit);
}

// ========================================
// 获取游戏进度
// ========================================

export function getGameProgress(state) {
  return {
    round: state.round,
    completedMatches: state.completedMatches,
    skippedMatches: state.skippedMatches,
    indifferentMatches: state.indifferentMatches,

    totalCharacters: state.characters.length,

    activeCharacters: getActiveCharacters(state).length,

    excludedCharacters: state.characters.filter((character) => character.excluded).length,

    phase: state.phase,
    status: state.status,
  };
}

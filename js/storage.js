import { getRanking, getGameProgress } from "./game.js";

// ========================================
// 存档配置
// ========================================

export const STORAGE_KEY = "twst-character-ranking-result";
export const STORAGE_VERSION = 1;

// ========================================
// 获取 localStorage
// ========================================

function getStorage() {
  if (typeof globalThis.localStorage === "undefined") {
    throw new Error("当前环境不支持 localStorage");
  }

  return globalThis.localStorage;
}

// ========================================
// 保存最终结果
// ========================================

export function saveResult(state) {
  if (!state || state.status !== "finished") {
    throw new Error("只能保存已经结束的游戏结果");
  }

  const ranking = getRanking(state);

  const progress = getGameProgress(state);

  const result = {
    version: STORAGE_VERSION,

    savedAt: new Date().toISOString(),

    ranking: ranking.map((character, index) => ({
      rank: index + 1,

      ID: character.ID,
      Name: character.Name,
      Firstname: character.Firstname,
      image: character.image,

      rating: character.rating,
      wins: character.wins,
      losses: character.losses,
      comparisons: character.comparisons,
    })),

    statistics: {
      totalCharacters: progress.totalCharacters,
      rankedCharacters: ranking.length,
      excludedCharacters: progress.excludedCharacters,

      completedMatches: progress.completedMatches,
      skippedMatches: progress.skippedMatches,
      indifferentMatches: progress.indifferentMatches,
    },
  };

  try {
    getStorage().setItem(STORAGE_KEY, JSON.stringify(result));
  } catch (error) {
    throw new Error(`保存游戏结果失败：${error.message}`);
  }

  return result;
}

// ========================================
// 读取最终结果
// ========================================

export function loadResult() {
  let rawData;

  try {
    rawData = getStorage().getItem(STORAGE_KEY);
  } catch (error) {
    throw new Error(`读取游戏结果失败：${error.message}`);
  }

  if (rawData === null) {
    return null;
  }

  let result;

  try {
    result = JSON.parse(rawData);
  } catch {
    throw new Error("游戏结果无法解析，可能已经损坏");
  }

  validateResult(result);

  return result;
}

// ========================================
// 检查结果是否存在
// ========================================

export function hasSavedResult() {
  return getStorage().getItem(STORAGE_KEY) !== null;
}

// ========================================
// 删除最终结果
// ========================================

export function clearResult() {
  getStorage().removeItem(STORAGE_KEY);
}

// ========================================
// 检查最终结果
// ========================================

function validateResult(result) {
  if (!result || typeof result !== "object" || result.version !== STORAGE_VERSION) {
    throw new Error("游戏结果格式无效或版本不兼容");
  }

  if (typeof result.savedAt !== "string" || Number.isNaN(Date.parse(result.savedAt))) {
    throw new Error("游戏结果保存时间无效");
  }

  if (!Array.isArray(result.ranking)) {
    throw new Error("游戏排名数据无效");
  }

  if (!result.statistics || typeof result.statistics !== "object") {
    throw new Error("游戏统计数据无效");
  }

  const ids = new Set();

  for (let i = 0; i < result.ranking.length; i++) {
    const character = result.ranking[i];

    if (!Number.isInteger(character.ID) || typeof character.Name !== "string" || !character.Name.trim() || typeof character.Firstname !== "string" || !character.Firstname.trim() || !Number.isFinite(character.rating) || !Number.isInteger(character.wins) || !Number.isInteger(character.losses) || !Number.isInteger(character.comparisons)) {
      throw new Error("排名中存在无效的角色资料");
    }

    if (character.rank !== i + 1) {
      throw new Error("排名序号不正确");
    }

    if (ids.has(character.ID)) {
      throw new Error("排名中存在重复角色");
    }

    ids.add(character.ID);
  }

  const statisticFields = ["totalCharacters", "rankedCharacters", "excludedCharacters", "completedMatches", "skippedMatches", "indifferentMatches"];

  for (const field of statisticFields) {
    if (!Number.isInteger(result.statistics[field]) || result.statistics[field] < 0) {
      throw new Error(`统计数据无效：${field}`);
    }
  }

  if (result.statistics.rankedCharacters !== result.ranking.length) {
    throw new Error("排名人数与统计数据不一致");
  }

  if (result.statistics.totalCharacters !== result.statistics.rankedCharacters + result.statistics.excludedCharacters) {
    throw new Error("角色总数与排名、排除人数不一致");
  }

  return true;
}

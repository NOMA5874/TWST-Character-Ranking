import { getRanking, getGameProgress } from "./game.js";

export const STORAGE_KEY = "twst-character-ranking-result";
export const STORAGE_VERSION = 2;

const INITIAL_RATING = 1000;
const VALID_RESULTS = ["A", "B", "both", "skip"];
const VALID_PHASES = ["exploration", "refinement"];
const EPSILON = 1e-7;

function getStorage() {
  if (typeof globalThis.localStorage === "undefined") {
    throw new Error("当前环境不支持 localStorage");
  }

  return globalThis.localStorage;
}

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0;
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isClose(a, b) {
  return Math.abs(a - b) <= EPSILON;
}

function compareCharacters(a, b) {
  return b.rating - a.rating || b.wins - a.wins || a.ID - b.ID;
}

/**
 * 将游戏结束状态整理为可保存的数据。
 */
export function saveResult(state) {
  if (!state || state.status !== "finished") {
    throw new Error("只能保存已经结束的游戏结果");
  }

  const ranking = getRanking(state);
  const progress = getGameProgress(state);

  const result = {
    version: STORAGE_VERSION,
    savedAt: new Date().toISOString(),

    ranking: ranking.map((character, index) => ({ rank: index + 1, ID: character.ID, Name: character.Name, Firstname: character.Firstname, image: character.image, rating: character.rating, wins: character.wins, losses: character.losses, comparisons: character.comparisons })),

    characterStats: state.characters.map((character) => ({ ID: character.ID, Name: character.Name, Firstname: character.Firstname, image: character.image, rating: character.rating, wins: character.wins, losses: character.losses, comparisons: character.comparisons, excluded: character.excluded })),

    statistics: { totalCharacters: progress.totalCharacters, rankedCharacters: ranking.length, excludedCharacters: progress.excludedCharacters, totalRounds: state.history.length, completedMatches: progress.completedMatches, skippedMatches: progress.skippedMatches, indifferentMatches: progress.indifferentMatches },

    // history 中已经包含每轮双方的 Elo 前后数值及变化量。
    history: state.history.map((record) => ({ round: record.round, phase: record.phase, characterA: record.characterA, characterB: record.characterB, result: record.result, ratingBefore: { ...record.ratingBefore }, ratingAfter: { ...record.ratingAfter }, ratingChange: { ...record.ratingChange } })),
  };

  const validation = validateResult(result);

  if (!validation.valid) {
    throw new Error(`游戏结果数据不完整：${validation.message}`);
  }

  try {
    getStorage().setItem(STORAGE_KEY, JSON.stringify(result));
  } catch (error) {
    throw new Error(`保存游戏结果失败：${error.message}`);
  }

  return result;
}

/**
 * 从 localStorage 读取最近一局结果。
 */
export function loadResult() {
  let raw;

  try {
    raw = getStorage().getItem(STORAGE_KEY);
  } catch (error) {
    throw new Error(`读取游戏结果失败：${error.message}`);
  }

  if (!raw) {
    return null;
  }

  let result;

  try {
    result = JSON.parse(raw);
  } catch {
    throw new Error("游戏结果存档格式无效，无法解析");
  }

  const validation = validateResult(result);

  if (!validation.valid) {
    throw new Error(`游戏结果存档无效：${validation.message}`);
  }

  return result;
}

/**
 * 检查是否存在上次游戏结果。
 */
export function hasSavedResult() {
  try {
    return getStorage().getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * 清除上次游戏结果。
 */
export function clearResult() {
  try {
    getStorage().removeItem(STORAGE_KEY);
  } catch (error) {
    throw new Error(`清除游戏结果失败：${error.message}`);
  }
}

/**
 * 验证存档结构及数据之间的一致性。
 *
 * 返回：
 * { valid: true }
 * { valid: false, message: "错误原因" }
 */
export function validateResult(result) {
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    return { valid: false, message: "存档不是有效对象" };
  }

  if (result.version !== STORAGE_VERSION) {
    return { valid: false, message: "存档版本不兼容，请重新完成一局游戏" };
  }

  if (typeof result.savedAt !== "string" || Number.isNaN(Date.parse(result.savedAt))) {
    return { valid: false, message: "存档日期无效" };
  }

  if (!Array.isArray(result.ranking)) {
    return { valid: false, message: "排名数据格式无效" };
  }

  if (!Array.isArray(result.characterStats)) {
    return { valid: false, message: "角色统计数据格式无效" };
  }

  if (!Array.isArray(result.history)) {
    return { valid: false, message: "逐轮记录格式无效" };
  }

  if (!result.statistics || typeof result.statistics !== "object" || Array.isArray(result.statistics)) {
    return { valid: false, message: "游戏统计数据格式无效" };
  }

  // --------------------------------------------------
  // 1. 验证汇总统计
  // --------------------------------------------------

  const statisticFields = ["totalCharacters", "rankedCharacters", "excludedCharacters", "totalRounds", "completedMatches", "skippedMatches", "indifferentMatches"];

  for (const field of statisticFields) {
    if (!isNonNegativeInteger(result.statistics[field])) {
      return { valid: false, message: `游戏统计字段 ${field} 无效` };
    }
  }

  const stats = result.statistics;

  if (stats.totalCharacters !== result.characterStats.length) {
    return { valid: false, message: "角色总数与角色统计数据不一致" };
  }

  if (stats.rankedCharacters !== result.ranking.length) {
    return { valid: false, message: "排名人数与排名数据不一致" };
  }

  if (stats.totalRounds !== result.history.length) {
    return { valid: false, message: "总轮数与逐轮记录数量不一致" };
  }

  if (stats.totalRounds !== stats.completedMatches + stats.skippedMatches + stats.indifferentMatches) {
    return { valid: false, message: "总轮数与操作统计不一致" };
  }

  // --------------------------------------------------
  // 2. 验证全部角色数据
  // --------------------------------------------------

  const characterMap = new Map();

  for (const character of result.characterStats) {
    if (!character || typeof character !== "object") {
      return { valid: false, message: "角色统计中存在无效数据" };
    }

    if (!Number.isInteger(character.ID)) {
      return { valid: false, message: "角色 ID 无效" };
    }

    if (typeof character.Name !== "string" || !character.Name.trim() || typeof character.Firstname !== "string" || !character.Firstname.trim()) {
      return { valid: false, message: `角色 ${character.ID} 的名称资料不完整` };
    }

    if (!isFiniteNumber(character.rating) || !isNonNegativeInteger(character.wins) || !isNonNegativeInteger(character.losses) || !isNonNegativeInteger(character.comparisons) || typeof character.excluded !== "boolean") {
      return { valid: false, message: `角色 ${character.ID} 的统计数据无效` };
    }

    if (character.image !== undefined && typeof character.image !== "string") {
      return { valid: false, message: `角色 ${character.ID} 的图片路径无效` };
    }

    if (characterMap.has(character.ID)) {
      return { valid: false, message: `发现重复角色 ID：${character.ID}` };
    }

    characterMap.set(character.ID, character);
  }

  const excludedCharacters = result.characterStats.filter((character) => character.excluded);

  const activeCharacters = result.characterStats.filter((character) => !character.excluded).sort(compareCharacters);

  if (stats.excludedCharacters !== excludedCharacters.length) {
    return { valid: false, message: "被排除角色数量不一致" };
  }

  if (stats.rankedCharacters !== activeCharacters.length) {
    return { valid: false, message: "参与排名的角色数量不一致" };
  }

  if (stats.totalCharacters !== stats.rankedCharacters + stats.excludedCharacters) {
    return { valid: false, message: "角色总数统计不一致" };
  }

  // --------------------------------------------------
  // 3. 验证逐轮记录
  // --------------------------------------------------

  const attemptedPairs = new Set();
  const lastRatings = new Map();
  const derivedStats = new Map();

  for (const character of result.characterStats) {
    lastRatings.set(character.ID, INITIAL_RATING);

    derivedStats.set(character.ID, { wins: 0, losses: 0, comparisons: 0, skippedCount: 0, indifferentCount: 0, excluded: false });
  }

  let completedMatches = 0;
  let skippedMatches = 0;
  let indifferentMatches = 0;

  for (let index = 0; index < result.history.length; index++) {
    const record = result.history[index];

    if (!record || typeof record !== "object") {
      return { valid: false, message: `第 ${index + 1} 轮记录无效` };
    }

    const expectedRound = index + 1;

    if (record.round !== expectedRound) {
      return { valid: false, message: `第 ${expectedRound} 轮的轮次编号不连续` };
    }

    if (!VALID_PHASES.includes(record.phase)) {
      return { valid: false, message: `第 ${expectedRound} 轮的游戏阶段无效` };
    }

    if (!VALID_RESULTS.includes(record.result)) {
      return { valid: false, message: `第 ${expectedRound} 轮的操作类型无效` };
    }

    if (!Number.isInteger(record.characterA) || !Number.isInteger(record.characterB) || record.characterA === record.characterB) {
      return { valid: false, message: `第 ${expectedRound} 轮的角色组合无效` };
    }

    const characterA = characterMap.get(record.characterA);
    const characterB = characterMap.get(record.characterB);

    if (!characterA || !characterB) {
      return { valid: false, message: `第 ${expectedRound} 轮引用了不存在的角色` };
    }

    const pairKey = [record.characterA, record.characterB].sort((a, b) => a - b).join("-");

    if (attemptedPairs.has(pairKey)) {
      return { valid: false, message: `第 ${expectedRound} 轮出现了重复角色组合` };
    }

    attemptedPairs.add(pairKey);

    // 已经退出候选池的角色不能再次参与比较。
    const derivedA = derivedStats.get(record.characterA);
    const derivedB = derivedStats.get(record.characterB);

    if (derivedA.excluded || derivedB.excluded) {
      return { valid: false, message: `第 ${expectedRound} 轮包含已经退出的角色` };
    }

    const ratingObjects = [record.ratingBefore, record.ratingAfter, record.ratingChange];

    for (const ratingObject of ratingObjects) {
      if (!ratingObject || typeof ratingObject !== "object" || !isFiniteNumber(ratingObject.A) || !isFiniteNumber(ratingObject.B)) {
        return { valid: false, message: `第 ${expectedRound} 轮的 Elo 数据无效` };
      }
    }

    // 检查每个角色的 Elo 是否与上一轮记录衔接。
    const previousA = lastRatings.get(record.characterA);
    const previousB = lastRatings.get(record.characterB);

    if (!isClose(record.ratingBefore.A, previousA) || !isClose(record.ratingBefore.B, previousB)) {
      return { valid: false, message: `第 ${expectedRound} 轮的 Elo 初始值与此前记录不一致` };
    }

    // 检查变化量是否等于前后数值之差。
    if (!isClose(record.ratingAfter.A - record.ratingBefore.A, record.ratingChange.A) || !isClose(record.ratingAfter.B - record.ratingBefore.B, record.ratingChange.B)) {
      return { valid: false, message: `第 ${expectedRound} 轮的 Elo 变化量不一致` };
    }

    if (record.result === "A" || record.result === "B") {
      completedMatches++;

      derivedA.comparisons++;
      derivedB.comparisons++;

      if (record.result === "A") {
        derivedA.wins++;
        derivedB.losses++;
      } else {
        derivedB.wins++;
        derivedA.losses++;
      }

      // 一次有效比较中，双方 Elo 变化量之和应为 0。
      if (!isClose(record.ratingChange.A + record.ratingChange.B, 0)) {
        return { valid: false, message: `第 ${expectedRound} 轮的 Elo 总变化量不为零` };
      }
    } else {
      // 跳过和双双无感都不改变 Elo。
      if (!isClose(record.ratingChange.A, 0) || !isClose(record.ratingChange.B, 0) || !isClose(record.ratingAfter.A, record.ratingBefore.A) || !isClose(record.ratingAfter.B, record.ratingBefore.B)) {
        return { valid: false, message: `第 ${expectedRound} 轮不应产生 Elo 变化` };
      }

      if (record.result === "skip") {
        skippedMatches++;
        derivedA.skippedCount++;
        derivedB.skippedCount++;
      } else {
        indifferentMatches++;
        derivedA.indifferentCount++;
        derivedB.indifferentCount++;

        derivedA.excluded = true;
        derivedB.excluded = true;
      }
    }

    lastRatings.set(record.characterA, record.ratingAfter.A);
    lastRatings.set(record.characterB, record.ratingAfter.B);
  }

  // --------------------------------------------------
  // 4. 检查逐轮记录与汇总统计是否一致
  // --------------------------------------------------

  if (completedMatches !== stats.completedMatches) {
    return { valid: false, message: "有效比较次数与逐轮记录不一致" };
  }

  if (skippedMatches !== stats.skippedMatches) {
    return { valid: false, message: "跳过次数与逐轮记录不一致" };
  }

  if (indifferentMatches !== stats.indifferentMatches) {
    return { valid: false, message: "双双无感次数与逐轮记录不一致" };
  }

  // --------------------------------------------------
  // 5. 检查角色最终数据是否与历史记录一致
  // --------------------------------------------------

  for (const character of result.characterStats) {
    const derived = derivedStats.get(character.ID);
    const expectedRating = lastRatings.get(character.ID);

    if (!isClose(character.rating, expectedRating) || character.wins !== derived.wins || character.losses !== derived.losses || character.comparisons !== derived.comparisons || character.excluded !== derived.excluded) {
      return { valid: false, message: `角色 ${character.ID} 的最终数据与逐轮记录不一致` };
    }

    if (character.wins + character.losses !== character.comparisons) {
      return { valid: false, message: `角色 ${character.ID} 的胜负场与比较次数不一致` };
    }
  }

  // --------------------------------------------------
  // 6. 检查最终排名是否与角色数据一致
  // --------------------------------------------------

  for (let index = 0; index < result.ranking.length; index++) {
    const ranked = result.ranking[index];
    const expected = activeCharacters[index];

    if (!ranked || typeof ranked !== "object") {
      return { valid: false, message: "排名中存在无效数据" };
    }

    if (ranked.rank !== index + 1 || ranked.ID !== expected.ID || ranked.Name !== expected.Name || ranked.Firstname !== expected.Firstname || !isClose(ranked.rating, expected.rating) || ranked.wins !== expected.wins || ranked.losses !== expected.losses || ranked.comparisons !== expected.comparisons || ranked.image !== expected.image) {
      return { valid: false, message: `第 ${index + 1} 名的排名数据与角色最终数据不一致` };
    }
  }

  return { valid: true };
}

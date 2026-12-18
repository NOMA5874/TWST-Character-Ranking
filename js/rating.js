// ========================================
// Elo 积分配置
// ========================================

export const ELO_CONFIG = { INITIAL_RATING: 1000, K_FACTOR: 32, RATING_SCALE: 400 };

// ========================================
// 计算预期胜率
// ========================================

export function calculateExpectedScore(ratingA, ratingB) {
  if (!Number.isFinite(ratingA) || !Number.isFinite(ratingB)) {
    throw new Error("角色积分必须是有效数字");
  }

  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / ELO_CONFIG.RATING_SCALE));
}

// ========================================
// 计算 Elo 积分变化
// ========================================

export function calculateElo(ratingA, ratingB, choice) {
  // 检查参数
  if (!Number.isFinite(ratingA) || !Number.isFinite(ratingB)) {
    throw new Error("角色积分必须是有效数字");
  }

  if (choice !== "A" && choice !== "B") {
    throw new Error("比赛结果必须为 A 或 B");
  }

  // 计算 A 的预期胜率
  const expectedA = calculateExpectedScore(ratingA, ratingB);

  // 实际比赛结果
  const actualA = choice === "A" ? 1 : 0;

  // 计算积分变化
  const ratingChange = ELO_CONFIG.K_FACTOR * (actualA - expectedA);

  // 更新双方积分
  const newRatingA = ratingA + ratingChange;
  const newRatingB = ratingB - ratingChange;

  return {
    ratingA: newRatingA,
    ratingB: newRatingB,

    ratingChangeA: ratingChange,
    ratingChangeB: -ratingChange,

    expectedA: expectedA,
    expectedB: 1 - expectedA,
  };
}

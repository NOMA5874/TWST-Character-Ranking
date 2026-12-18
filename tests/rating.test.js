import test from "node:test";
import assert from "node:assert/strict";

import { calculateElo, calculateExpectedScore, ELO_CONFIG } from "../js/rating.js";

// ========================================
// 测试 1：相同积分时，A 获胜
// ========================================

test("同分角色比较，A 获胜", () => {
  const result = calculateElo(1000, 1000, "A");

  assert.equal(result.ratingA, 1016);
  assert.equal(result.ratingB, 984);

  assert.equal(result.ratingChangeA, 16);
  assert.equal(result.ratingChangeB, -16);
});

// ========================================
// 测试 2：相同积分时，B 获胜
// ========================================

test("同分角色比较，B 获胜", () => {
  const result = calculateElo(1000, 1000, "B");

  assert.equal(result.ratingA, 984);
  assert.equal(result.ratingB, 1016);

  assert.equal(result.ratingChangeA, -16);
  assert.equal(result.ratingChangeB, 16);
});

// ========================================
// 测试 3：高积分角色获胜
// ========================================

test("高积分角色战胜低积分角色", () => {
  const result = calculateElo(1200, 1000, "A");

  assert.ok(result.ratingA > 1200);
  assert.ok(result.ratingB < 1000);

  assert.ok(result.ratingChangeA > 0);
});

// ========================================
// 测试 4：低积分角色爆冷获胜
// ========================================

test("低积分角色战胜高积分角色", () => {
  const result = calculateElo(1000, 800, "B");

  assert.ok(result.ratingA < 1000);
  assert.ok(result.ratingB > 800);

  // 爆冷获胜的积分收益更高
  assert.ok(result.ratingChangeB > 0);
});

// ========================================
// 测试 5：积分总和保持不变
// ========================================

test("每次比较后双方积分总和不变", () => {
  const testCases = [
    [1000, 1000, "A"],
    [1200, 1000, "A"],
    [1000, 800, "B"],
    [1500, 900, "B"],
    [750, 1300, "A"],
  ];

  for (const [ratingA, ratingB, choice] of testCases) {
    const result = calculateElo(ratingA, ratingB, choice);

    assert.equal(result.ratingA + result.ratingB, ratingA + ratingB);
  }
});

// ========================================
// 测试 6：预期胜率计算
// ========================================

test("相同积分的角色预期胜率均为 50%", () => {
  const result = calculateExpectedScore(1000, 1000);

  assert.equal(result, 0.5);
});

test("高积分角色拥有更高的预期胜率", () => {
  const result = calculateExpectedScore(1200, 1000);

  assert.ok(result > 0.5);
  assert.ok(result < 1);
});

// ========================================
// 测试 7：非法输入检查
// ========================================

test("拒绝无效比赛结果", () => {
  assert.throws(() => calculateElo(1000, 1000, "both"), /比赛结果必须为 A 或 B/);
});

test("拒绝无效积分", () => {
  assert.throws(() => calculateElo(NaN, 1000, "A"), /角色积分必须是有效数字/);
});

// ========================================
// 测试 8：初始积分配置
// ========================================

test("初始 Elo 参数正确", () => {
  assert.equal(ELO_CONFIG.INITIAL_RATING, 1000);
  assert.equal(ELO_CONFIG.K_FACTOR, 32);
  assert.equal(ELO_CONFIG.RATING_SCALE, 400);
});

import test from "node:test";
import assert from "node:assert/strict";

import { saveResult, loadResult, hasSavedResult, clearResult, validateResult, STORAGE_KEY, STORAGE_VERSION } from "../js/storage.js";

import { createGameState } from "../js/game.js";
import { calculateElo } from "../js/rating.js";

// --------------------------------------------------
// Mock localStorage
// --------------------------------------------------

function createMockStorage() {
  const data = new Map();

  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },

    setItem(key, value) {
      data.set(key, String(value));
    },

    removeItem(key) {
      data.delete(key);
    },

    clear() {
      data.clear();
    },
  };
}

function withMockStorage(callback) {
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

  const mockStorage = createMockStorage();

  Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: mockStorage });

  try {
    callback(mockStorage);
  } finally {
    if (originalDescriptor) {
      Object.defineProperty(globalThis, "localStorage", originalDescriptor);
    } else {
      delete globalThis.localStorage;
    }
  }
}

// --------------------------------------------------
// Test data
// --------------------------------------------------

function createTestCharacters() {
  return [
    { ID: 101, Name: "Character One", Firstname: "One", image: "assets/characters/chara_101.png" },
    { ID: 102, Name: "Character Two", Firstname: "Two", image: "assets/characters/chara_102.png" },
    { ID: 103, Name: "Character Three", Firstname: "Three", image: "assets/characters/chara_103.png" },
    { ID: 104, Name: "Character Four", Firstname: "Four", image: "assets/characters/chara_104.png" },
    { ID: 105, Name: "Character Five", Firstname: "Five", image: "assets/characters/chara_105.png" },
  ];
}

/**
 * 创建一局已经结束、且历史记录与角色数据完全一致的游戏。
 *
 * 角色 101、102：双双无感，退出排名。
 * 角色 103、104：有效比较，103 获胜。
 * 角色 103、105：跳过。
 * 角色 104、105：有效比较，105 获胜。
 */
function createFinishedGame() {
  const state = createGameState(createTestCharacters());

  const characterMap = new Map(state.characters.map((character) => [character.ID, character]));

  const history = [];

  function addRecord(round, characterA, characterB, result) {
    const a = characterMap.get(characterA);
    const b = characterMap.get(characterB);

    const ratingBefore = { A: a.rating, B: b.rating };

    let ratingAfter = { ...ratingBefore };
    let ratingChange = { A: 0, B: 0 };

    if (result === "A" || result === "B") {
      const elo = calculateElo(ratingBefore.A, ratingBefore.B, result);

      ratingAfter = { A: elo.ratingA, B: elo.ratingB };

      ratingChange = { A: elo.ratingChangeA, B: elo.ratingChangeB };

      a.rating = elo.ratingA;
      b.rating = elo.ratingB;

      a.comparisons++;
      b.comparisons++;

      if (result === "A") {
        a.wins++;
        b.losses++;
      } else {
        b.wins++;
        a.losses++;
      }
    }

    if (result === "both") {
      a.excluded = true;
      b.excluded = true;
    }

    history.push({ round, phase: "exploration", characterA, characterB, result, ratingBefore, ratingAfter, ratingChange });
  }

  // 第 1 轮：双双无感。
  addRecord(1, 101, 102, "both");

  // 第 2 轮：角色 103 获胜。
  addRecord(2, 103, 104, "A");

  // 第 3 轮：跳过。
  addRecord(3, 103, 105, "skip");

  // 第 4 轮：角色 105 获胜。
  addRecord(4, 104, 105, "B");

  state.history = history;
  state.completedMatches = 2;
  state.skippedMatches = 1;
  state.indifferentMatches = 1;
  state.round = 5;
  state.currentMatch = null;
  state.status = "finished";

  return state;
}
/**
 * 创建一个已经保存的有效测试结果。
 * 自动提供 mock localStorage，避免测试依赖浏览器环境。
 */
function createSavedResult() {
  let result;

  withMockStorage(() => {
    result = saveResult(createFinishedGame());
  });

  return result;
}
// --------------------------------------------------
// Save tests
// --------------------------------------------------

test("游戏结束后能够保存完整结果", () => {
  withMockStorage((storage) => {
    const state = createFinishedGame();
    const result = saveResult(state);

    assert.equal(result.version, STORAGE_VERSION);
    assert.equal(result.version, 2);

    assert.ok(result.savedAt);
    assert.equal(result.ranking.length, 3);
    assert.equal(result.characterStats.length, 5);
    assert.equal(result.history.length, 4);

    assert.equal(result.statistics.totalCharacters, 5);
    assert.equal(result.statistics.rankedCharacters, 3);
    assert.equal(result.statistics.excludedCharacters, 2);

    assert.equal(result.statistics.totalRounds, 4);
    assert.equal(result.statistics.completedMatches, 2);
    assert.equal(result.statistics.skippedMatches, 1);
    assert.equal(result.statistics.indifferentMatches, 1);

    assert.equal(storage.getItem(STORAGE_KEY) !== null, true);
  });
});

test("未结束的游戏不能保存", () => {
  withMockStorage(() => {
    const state = createGameState(createTestCharacters());

    assert.throws(() => saveResult(state), /只能保存已经结束的游戏结果/);
  });
});

test("游戏结果包含全部角色，包括被排除的角色", () => {
  withMockStorage(() => {
    const result = saveResult(createFinishedGame());

    const excluded = result.characterStats.filter((character) => character.excluded);

    assert.equal(excluded.length, 2);

    assert.deepEqual(excluded.map((character) => character.ID).sort(), [101, 102]);

    assert.equal(
      result.ranking.some((character) => character.ID === 101),
      false
    );

    assert.equal(
      result.ranking.some((character) => character.ID === 102),
      false
    );
  });
});

test("保存的逐轮记录包含完整 Elo 数据", () => {
  withMockStorage(() => {
    const result = saveResult(createFinishedGame());

    const record = result.history[1];

    assert.equal(record.round, 2);
    assert.equal(record.characterA, 103);
    assert.equal(record.characterB, 104);
    assert.equal(record.result, "A");

    assert.equal(record.ratingBefore.A, 1000);
    assert.equal(record.ratingBefore.B, 1000);

    assert.ok(record.ratingAfter.A > record.ratingBefore.A);
    assert.ok(record.ratingAfter.B < record.ratingBefore.B);

    assert.equal(record.ratingChange.A + record.ratingChange.B, 0);
  });
});

test("双双无感和跳过记录不会改变 Elo", () => {
  withMockStorage(() => {
    const result = saveResult(createFinishedGame());

    const bothRecord = result.history[0];
    const skipRecord = result.history[2];

    for (const record of [bothRecord, skipRecord]) {
      assert.equal(record.ratingChange.A, 0);
      assert.equal(record.ratingChange.B, 0);

      assert.equal(record.ratingAfter.A, record.ratingBefore.A);

      assert.equal(record.ratingAfter.B, record.ratingBefore.B);
    }
  });
});

test("保存前会验证游戏结果数据的一致性", () => {
  withMockStorage(() => {
    const state = createFinishedGame();

    state.completedMatches = 99;

    assert.throws(() => saveResult(state), /游戏结果数据不完整/);
  });
});

// --------------------------------------------------
// Load tests
// --------------------------------------------------

test("能够读取已经保存的完整游戏结果", () => {
  withMockStorage(() => {
    const original = saveResult(createFinishedGame());
    const loaded = loadResult();

    assert.deepEqual(loaded, original);
    assert.equal(loaded.version, 2);
    assert.equal(loaded.history.length, 4);
    assert.equal(loaded.characterStats.length, 5);
  });
});

test("没有存档时 loadResult 返回 null", () => {
  withMockStorage(() => {
    assert.equal(loadResult(), null);
  });
});

test("能够检查是否存在存档", () => {
  withMockStorage(() => {
    assert.equal(hasSavedResult(), false);

    saveResult(createFinishedGame());

    assert.equal(hasSavedResult(), true);
  });
});

test("能够清除已经保存的游戏结果", () => {
  withMockStorage((storage) => {
    saveResult(createFinishedGame());

    assert.equal(hasSavedResult(), true);

    clearResult();

    assert.equal(hasSavedResult(), false);
    assert.equal(storage.getItem(STORAGE_KEY), null);
    assert.equal(loadResult(), null);
  });
});

// --------------------------------------------------
// Validation tests
// --------------------------------------------------

test("能够识别无效 JSON", () => {
  withMockStorage((storage) => {
    storage.setItem(STORAGE_KEY, "{invalid json");

    assert.throws(() => loadResult(), /存档格式无效/);
  });
});

test("能够拒绝旧版本存档", () => {
  withMockStorage((storage) => {
    const result = saveResult(createFinishedGame());

    result.version = 1;

    storage.setItem(STORAGE_KEY, JSON.stringify(result));

    assert.throws(() => loadResult(), /存档版本不兼容/);
  });
});

test("能够拒绝缺少 characterStats 的存档", () => {
  const result = createSavedResult();

  delete result.characterStats;

  const validation = validateResult(result);

  assert.equal(validation.valid, false);
  assert.match(validation.message, /角色统计数据格式无效/);
});

test("能够拒绝缺少 history 的存档", () => {
  const result = createSavedResult();

  delete result.history;

  const validation = validateResult(result);

  assert.equal(validation.valid, false);
  assert.match(validation.message, /逐轮记录格式无效/);
});

test("能够拒绝不完整的逐轮记录", () => {
  const result = createSavedResult();

  result.history[0].ratingBefore = null;

  const validation = validateResult(result);

  assert.equal(validation.valid, false);
  assert.match(validation.message, /Elo 数据无效/);
});

test("能够拒绝重复的角色组合", () => {
  const result = createSavedResult();

  result.history[3].characterA = 103;
  result.history[3].characterB = 104;

  const validation = validateResult(result);

  assert.equal(validation.valid, false);
  assert.match(validation.message, /重复角色组合/);
});

test("能够拒绝不连续的轮次编号", () => {
  const result = createSavedResult();

  result.history[1].round = 10;

  const validation = validateResult(result);

  assert.equal(validation.valid, false);
  assert.match(validation.message, /轮次编号不连续/);
});

test("能够拒绝错误的汇总统计", () => {
  const result = createSavedResult();

  result.statistics.completedMatches++;
  result.statistics.skippedMatches--;

  const validation = validateResult(result);

  assert.equal(validation.valid, false);
  assert.match(validation.message, /有效比较次数与逐轮记录不一致/);
});

test("能够拒绝与历史记录不一致的角色最终数据", () => {
  const result = createSavedResult();

  result.characterStats[2].wins++;

  const validation = validateResult(result);

  assert.equal(validation.valid, false);
  assert.match(validation.message, /最终数据与逐轮记录不一致/);
});

test("能够拒绝与角色数据不一致的最终排名", () => {
  const result = createSavedResult();

  result.ranking[0].ID = 105;

  const validation = validateResult(result);

  assert.equal(validation.valid, false);
  assert.match(validation.message, /排名数据与角色最终数据不一致/);
});

test("能够拒绝双双无感后仍继续参与游戏的角色", () => {
  const result = createSavedResult();

  const invalidRecord = { ...result.history[0], round: 5, characterA: 101, characterB: 103 };

  result.history.push(invalidRecord);
  result.statistics.totalRounds++;
  result.statistics.indifferentMatches++;

  const validation = validateResult(result);

  assert.equal(validation.valid, false);
  assert.match(validation.message, /已经退出的角色/);
});

// --------------------------------------------------
// Floating-point Elo tests
// --------------------------------------------------

test("允许保存和读取浮点 Elo 积分", () => {
  withMockStorage(() => {
    const state = createFinishedGame();

    const result = saveResult(state);
    const loaded = loadResult();

    const character = loaded.characterStats.find((item) => item.ID === 104);

    assert.equal(typeof character.rating, "number");

    assert.ok(!Number.isInteger(character.rating), "测试角色的 Elo 应保留浮点数");

    assert.equal(character.rating, result.characterStats.find((item) => item.ID === 104).rating);
  });
});

// --------------------------------------------------
// Direct validation tests
// --------------------------------------------------

test("有效的 Version 2 存档能够通过完整校验", () => {
  const result = createSavedResult();

  assert.deepEqual(validateResult(result), { valid: true });
});

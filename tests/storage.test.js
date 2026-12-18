import test from "node:test";
import assert from "node:assert/strict";

import { saveResult, loadResult, hasSavedResult, clearResult, STORAGE_KEY, STORAGE_VERSION } from "../js/storage.js";

import { createGameState } from "../js/game.js";

// ========================================
// 测试辅助函数
// ========================================

// 模拟 localStorage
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

// 创建测试游戏
function createTestGame() {
  return createGameState([
    { ID: 101, Name: "角色A", Firstname: "A", image: "assets/characters/chara_101.png" },
    { ID: 102, Name: "角色B", Firstname: "B", image: "assets/characters/chara_102.png" },
    { ID: 103, Name: "角色C", Firstname: "C", image: "assets/characters/chara_103.png" },
    { ID: 104, Name: "角色D", Firstname: "D", image: "assets/characters/chara_104.png" },
  ]);
}

// 创建已经结束的测试游戏
function createFinishedGame() {
  const state = createTestGame();

  // 模拟最终角色积分和胜负数据
  state.characters[0].rating = 1100;
  state.characters[0].wins = 3;
  state.characters[0].losses = 1;
  state.characters[0].comparisons = 4;

  state.characters[1].rating = 1000;
  state.characters[1].wins = 2;
  state.characters[1].losses = 2;
  state.characters[1].comparisons = 4;

  state.characters[2].rating = 900;
  state.characters[2].wins = 1;
  state.characters[2].losses = 3;
  state.characters[2].comparisons = 4;

  // 排除第四名角色
  state.characters[3].excluded = true;

  state.completedMatches = 6;
  state.skippedMatches = 2;
  state.indifferentMatches = 1;

  state.status = "finished";

  return state;
}

// 在每项测试中独立设置和恢复模拟存储
async function withMockStorage(callback) {
  const originalStorage = globalThis.localStorage;
  globalThis.localStorage = createMockStorage();

  try {
    await callback();
  } finally {
    if (originalStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = originalStorage;
    }
  }
}

// ========================================
// 测试 1：保存最终结果
// ========================================

test("游戏结束后能够保存最终结果", async () => {
  await withMockStorage(() => {
    const state = createFinishedGame();

    const result = saveResult(state);

    assert.ok(result);
    assert.equal(result.version, STORAGE_VERSION);
    assert.ok(!Number.isNaN(Date.parse(result.savedAt)));

    assert.equal(result.ranking.length, 3);
    assert.equal(result.statistics.totalCharacters, 4);
    assert.equal(result.statistics.rankedCharacters, 3);
    assert.equal(result.statistics.excludedCharacters, 1);
  });
});

test("保存的排名按照 Elo 从高到低排列", async () => {
  await withMockStorage(() => {
    const state = createFinishedGame();

    const result = saveResult(state);

    assert.deepEqual(
      result.ranking.map((character) => character.ID),
      [101, 102, 103]
    );

    assert.deepEqual(
      result.ranking.map((character) => character.rank),
      [1, 2, 3]
    );
  });
});

test("保存的角色资料包含必要字段", async () => {
  await withMockStorage(() => {
    const state = createFinishedGame();

    const result = saveResult(state);

    const character = result.ranking[0];

    assert.equal(character.ID, 101);
    assert.equal(character.Name, "角色A");
    assert.equal(character.Firstname, "A");
    assert.equal(character.image, "assets/characters/chara_101.png");

    assert.equal(character.rating, 1100);
    assert.equal(character.wins, 3);
    assert.equal(character.losses, 1);
    assert.equal(character.comparisons, 4);
  });
});

test("保存的统计数据正确", async () => {
  await withMockStorage(() => {
    const state = createFinishedGame();

    const result = saveResult(state);

    assert.deepEqual(result.statistics, { totalCharacters: 4, rankedCharacters: 3, excludedCharacters: 1, completedMatches: 6, skippedMatches: 2, indifferentMatches: 1 });
  });
});

test("未结束的游戏不能保存", async () => {
  await withMockStorage(() => {
    const state = createTestGame();

    assert.throws(() => saveResult(state), /只能保存已经结束/);
  });
});

// ========================================
// 测试 2：读取最终结果
// ========================================

test("能够读取已经保存的最终结果", async () => {
  await withMockStorage(() => {
    const state = createFinishedGame();

    saveResult(state);

    const result = loadResult();

    assert.ok(result);
    assert.equal(result.ranking.length, 3);
    assert.equal(result.statistics.totalCharacters, 4);
  });
});

test("没有保存结果时返回 null", async () => {
  await withMockStorage(() => {
    assert.equal(loadResult(), null);
  });
});

test("能够保持保存前后的排名数据一致", async () => {
  await withMockStorage(() => {
    const state = createFinishedGame();

    const savedResult = saveResult(state);
    const loadedResult = loadResult();

    assert.deepEqual(loadedResult.ranking, savedResult.ranking);

    assert.deepEqual(loadedResult.statistics, savedResult.statistics);
  });
});

// ========================================
// 测试 3：存档存在性检查
// ========================================

test("hasSavedResult 能正确判断结果是否存在", async () => {
  await withMockStorage(() => {
    assert.equal(hasSavedResult(), false);

    saveResult(createFinishedGame());

    assert.equal(hasSavedResult(), true);
  });
});

// ========================================
// 测试 4：删除最终结果
// ========================================

test("clearResult 能够删除最终结果", async () => {
  await withMockStorage(() => {
    saveResult(createFinishedGame());

    assert.equal(hasSavedResult(), true);

    clearResult();

    assert.equal(hasSavedResult(), false);
    assert.equal(loadResult(), null);
  });
});

test("删除结果后可以重新保存新一局的结果", async () => {
  await withMockStorage(() => {
    saveResult(createFinishedGame());

    clearResult();

    const newState = createFinishedGame();
    newState.characters[0].rating = 1200;

    saveResult(newState);

    const result = loadResult();

    assert.equal(result.ranking[0].rating, 1200);
  });
});

// ========================================
// 测试 5：存档格式检查
// ========================================

test("保存结果包含正确的版本号", async () => {
  await withMockStorage(() => {
    saveResult(createFinishedGame());

    const rawData = globalThis.localStorage.getItem(STORAGE_KEY);

    const result = JSON.parse(rawData);

    assert.equal(result.version, STORAGE_VERSION);
  });
});

test("拒绝无法解析的存档数据", async () => {
  await withMockStorage(() => {
    globalThis.localStorage.setItem(STORAGE_KEY, "{invalid json");

    assert.throws(() => loadResult(), /无法解析/);
  });
});

test("拒绝不兼容的存档版本", async () => {
  await withMockStorage(() => {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 999, savedAt: new Date().toISOString(), ranking: [], statistics: {} }));

    assert.throws(() => loadResult(), /版本不兼容/);
  });
});

test("拒绝缺少排名数据的存档", async () => {
  await withMockStorage(() => {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, savedAt: new Date().toISOString(), statistics: {} }));

    assert.throws(() => loadResult(), /排名数据无效/);
  });
});

test("拒绝不正确的排名序号", async () => {
  await withMockStorage(() => {
    const result = saveResult(createFinishedGame());

    result.ranking[0].rank = 2;

    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(result));

    assert.throws(() => loadResult(), /排名序号不正确/);
  });
});

test("拒绝重复角色 ID", async () => {
  await withMockStorage(() => {
    const result = saveResult(createFinishedGame());

    result.ranking[1].ID = result.ranking[0].ID;

    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(result));

    assert.throws(() => loadResult(), /重复角色/);
  });
});

test("拒绝排名人数与统计数据不一致的存档", async () => {
  await withMockStorage(() => {
    const result = saveResult(createFinishedGame());

    result.statistics.rankedCharacters = 99;

    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(result));

    assert.throws(() => loadResult(), /排名人数与统计数据不一致/);
  });
});

test("拒绝角色总数与排除人数不一致的存档", async () => {
  await withMockStorage(() => {
    const result = saveResult(createFinishedGame());

    result.statistics.totalCharacters = 99;

    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(result));

    assert.throws(() => loadResult(), /角色总数与排名、排除人数不一致/);
  });
});

test("拒绝无效的保存时间", async () => {
  await withMockStorage(() => {
    const result = saveResult(createFinishedGame());

    result.savedAt = "invalid-date";

    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(result));

    assert.throws(() => loadResult(), /保存时间无效/);
  });
});

test("拒绝无效的角色积分", async () => {
  await withMockStorage(() => {
    const result = saveResult(createFinishedGame());

    result.ranking[0].rating = "1000";

    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(result));

    assert.throws(() => loadResult(), /无效的角色资料/);
  });
});

test("拒绝无效的统计数据", async () => {
  await withMockStorage(() => {
    const result = saveResult(createFinishedGame());

    result.statistics.skippedMatches = -1;

    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(result));

    assert.throws(() => loadResult(), /统计数据无效/);
  });
});

test("允许保存和读取浮点 Elo 积分", async () => {
  await withMockStorage(() => {
    const state = createFinishedGame();

    state.characters[0].rating = 1000.375;
    state.characters[1].rating = 999.625;

    const savedResult = saveResult(state);
    const loadedResult = loadResult();

    assert.equal(savedResult.ranking.find((character) => character.ID === state.characters[0].ID).rating, 1000.375);

    assert.equal(loadedResult.ranking.find((character) => character.ID === state.characters[0].ID).rating, 1000.375);

    assert.equal(loadedResult.ranking.find((character) => character.ID === state.characters[1].ID).rating, 999.625);
  });
});

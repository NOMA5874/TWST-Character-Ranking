import { loadCharacters } from "./characters.js";

import { createGameState, generateNextMatch, submitChoice, getGameProgress, GAME_CONFIG } from "./game.js";

import { loadResult, saveResult, clearResult } from "./storage.js";

// ========================================
// 全局状态
// ========================================

const app = document.getElementById("app");

let characterPool = [];
let gameState = null;
let lastResult = null;
let isProcessing = false;

// ========================================
// 通用辅助函数
// ========================================

function createElement(tag, className = "", text = "") {
  const element = document.createElement(tag);

  if (className) {
    element.className = className;
  }

  if (text !== "") {
    element.textContent = text;
  }

  return element;
}

function createButton(text, className, onClick) {
  const button = createElement("button", className, text);

  button.type = "button";
  button.addEventListener("click", onClick);

  return button;
}

function showMessage(message) {
  return createElement("p", "status-message", message);
}

// ========================================
// 预计游戏场数
// ========================================

function estimateExpectedMatches(characterCount) {
  const explorationTarget = GAME_CONFIG.EXPLORATION_TARGET;
  const refinementTarget = GAME_CONFIG.REFINEMENT_TARGET;

  const refinementPoolSize = Math.min(characterCount, GAME_CONFIG.REFINEMENT_POOL_SIZE);

  const explorationMinimum = Math.ceil((characterCount * explorationTarget) / 2);

  const refinementEstimate = Math.ceil((refinementPoolSize * Math.max(0, refinementTarget - explorationTarget)) / 2);

  return { minimum: explorationMinimum, maximum: explorationMinimum + refinementEstimate };
}

// ========================================
// 初始化
// ========================================

async function initialize() {
  try {
    characterPool = await loadCharacters();
  } catch (error) {
    console.error("角色资料加载失败：", error);

    renderHome(`角色资料加载失败：${error.message}`);
    return;
  }

  try {
    lastResult = loadResult();
  } catch (error) {
    console.error("读取上次游戏结果失败：", error);
    lastResult = null;
  }

  renderHome();
}

// ========================================
// 首页
// ========================================

function renderHome(message = "") {
  app.replaceChildren();

  const section = createElement("section", "home-screen");

  section.appendChild(createElement("h2", "", "Who do you like more?"));

  section.appendChild(createElement("p", "home-tagline", "FIND YOUR TOP 10"));

  section.appendChild(createElement("p", "home-description", "选择你更喜欢的角色，完成专属 TOP10 排名。"));

  const stats = createElement("div", "home-stats");

  const expected = estimateExpectedMatches(characterPool.length);

  const characterStat = createElement("div", "home-stat");

  characterStat.appendChild(createElement("span", "home-stat-value", String(characterPool.length)));

  characterStat.appendChild(createElement("span", "home-stat-label", "角色总数"));

  const matchStat = createElement("div", "home-stat");

  matchStat.appendChild(createElement("span", "home-stat-value", `${expected.minimum}–${expected.maximum}`));

  matchStat.appendChild(createElement("span", "home-stat-label", "预期游戏局数"));

  stats.append(characterStat, matchStat);
  section.appendChild(stats);

  section.appendChild(createElement("p", "home-note", "预期游戏局数仅供参考，实际数量会因游戏过程中的选择而变化。"));

  section.appendChild(createElement("p", "home-rule", "CHOOSE YOUR FAVORITE · NO TAKEBACKS"));

  if (message) {
    section.appendChild(showMessage(message));
  }

  const startButton = createButton("开始新游戏", "start-button", startNewGame);

  if (characterPool.length < 2) {
    startButton.disabled = true;
  }

  section.appendChild(startButton);

  if (lastResult) {
    section.appendChild(createButton("查看上次结果", "result-button", () => renderResults(lastResult)));
  }

  app.appendChild(section);
}

// ========================================
// 开始新游戏
// ========================================

function startNewGame() {
  try {
    app.replaceChildren(showMessage("正在准备游戏..."));

    clearResult();
    lastResult = null;

    gameState = createGameState(characterPool);

    advanceGame();
  } catch (error) {
    console.error("游戏初始化失败：", error);

    renderHome(`游戏初始化失败：${error.message}`);
  }
}

// ========================================
// 推进游戏
// ========================================

function advanceGame() {
  if (!gameState) return;

  const match = generateNextMatch(gameState);

  if (!match) {
    if (gameState.status === "finished") {
      finishGame();
    }

    return;
  }

  renderCurrentMatch();
}

// ========================================
// 当前比较页面
// ========================================

function renderCurrentMatch() {
  app.replaceChildren();

  const match = gameState.currentMatch;

  const characterA = gameState.characters.find((character) => character.ID === match.characterA);

  const characterB = gameState.characters.find((character) => character.ID === match.characterB);

  if (!characterA || !characterB) {
    renderHome("无法读取当前比赛的角色资料。");
    return;
  }

  const progress = getGameProgress(gameState);
  const expected = estimateExpectedMatches(characterPool.length);

  const section = createElement("section", "game-screen");

  // 进度信息
  const progressInfo = createElement("div", "game-progress");

  const progressHeader = createElement("div", "game-progress-header");

  progressHeader.appendChild(createElement("p", "game-round", `第 ${progress.round} 轮`));

  // 视觉进度条，不显示局数或百分比
  const progressTrack = createElement("div", "progress-track");

  const progressBar = createElement("div", "progress-bar");

  const progressRatio = Math.min(progress.completedMatches / Math.max(1, expected.maximum), 1);

  progressBar.style.width = `${progressRatio * 100}%`;

  progressTrack.setAttribute("role", "progressbar");
  progressTrack.setAttribute("aria-label", "游戏进度");
  progressTrack.setAttribute("aria-valuemin", "0");
  progressTrack.setAttribute("aria-valuemax", "100");
  progressTrack.setAttribute("aria-valuenow", String(Math.round(progressRatio * 100)));

  progressTrack.appendChild(progressBar);

  progressInfo.append(progressHeader, progressTrack);
  section.appendChild(progressInfo);

  // 双方角色
  const characterArea = createElement("div", "character-comparison");

  characterArea.appendChild(createCharacterButton(characterA, "A"));

  characterArea.appendChild(createCharacterButton(characterB, "B"));

  section.appendChild(characterArea);

  // 其他操作
  const actionArea = createElement("div", "game-actions");

  // 双双无感
  const indifferentGroup = createElement("div", "game-action-group");

  indifferentGroup.appendChild(createButton("无感", "indifferent-button", () => handleChoice("both")));

  const indifferentDescription = createElement("p", "game-action-description");
  indifferentDescription.textContent = "两名角色同时退出本局游戏。";

  indifferentGroup.appendChild(indifferentDescription);

  // 跳过
  const skipGroup = createElement("div", "game-action-group");

  skipGroup.appendChild(createButton("跳过", "skip-button", () => handleChoice("skip")));

  const skipDescription = createElement("p", "game-action-description");
  skipDescription.textContent = "仅跳过当前组合，两名角色仍会参与之后的游戏。";

  skipGroup.appendChild(skipDescription);

  actionArea.appendChild(indifferentGroup);
  actionArea.appendChild(skipGroup);

  section.appendChild(actionArea);

  app.appendChild(section);
}

// ========================================
// 游戏角色按钮
// ========================================

function createCharacterButton(character, choice) {
  const button = createElement("button", `character-choice character-${choice.toLowerCase()}`);

  button.type = "button";

  button.setAttribute("aria-label", `选择角色 ${character.Firstname}`);

  const image = createElement("img");

  image.src = character.image;
  image.alt = character.Name;
  image.loading = "eager";

  const name = createElement("span", "character-name", character.Firstname);

  button.append(image, name);

  button.addEventListener("click", () => handleChoice(choice));

  return button;
}

// ========================================
// 处理玩家选择
// ========================================

function handleChoice(choice) {
  if (isProcessing || !gameState || gameState.status !== "playing") {
    return;
  }

  isProcessing = true;

  try {
    submitChoice(gameState, choice);
    advanceGame();
  } catch (error) {
    console.error("处理选择失败：", error);

    renderHome(`操作失败：${error.message}`);
  } finally {
    isProcessing = false;
  }
}

// ========================================
// 游戏结束与保存
// ========================================

function finishGame() {
  try {
    lastResult = saveResult(gameState);

    renderResults(lastResult);
  } catch (error) {
    console.error("保存最终结果失败：", error);

    renderResults(null, error.message);
  }
}

// ========================================
// 创建头像角标
// ========================================

function createRankingImage(imageSrc, alt, badgeText, className = "") {
  const wrapper = createElement("div", `ranking-image-wrap ${className}`.trim());

  const badge = createElement("span", "ranking-badge", badgeText);

  const image = createElement("img");

  image.src = imageSrc;
  image.alt = alt;
  image.loading = "eager";

  wrapper.append(badge, image);

  return { wrapper, image };
}

// ========================================
// 创建第一名展示区域
// ========================================

function createChampionCard(character) {
  const card = createElement("article", "champion-card");

  const isNarrowScreen = window.matchMedia("(max-width: 600px)").matches;

  const imageSrc = isNarrowScreen ? `assets/champion/h_${character.ID}.png` : `assets/champion/v_${character.ID}.png`;

  const { wrapper, image } = createRankingImage(imageSrc, character.Name, "1", "champion-image-wrap");

  // 专用图片加载失败时，回退至普通头像
  image.addEventListener("error", () => {
    if (image.dataset.fallback === "true") {
      return;
    }

    image.dataset.fallback = "true";

    image.src = character.image || `assets/characters/chara_${character.ID}.png`;
  });

  const name = createElement("p", "champion-name", character.Name);

  card.append(wrapper, name);

  return card;
}

// ========================================
// 创建普通排名卡片
// ========================================

function createRankingCard(character) {
  const item = createElement("article", "ranking-item");

  const { wrapper } = createRankingImage(character.image || `assets/characters/chara_${character.ID}.png`, character.Name, String(character.rank));

  const name = createElement("span", "ranking-name", character.Firstname);

  item.append(wrapper, name);

  return item;
}

// ========================================
// 最终排名页面
// ========================================

function renderResults(result, saveError = "") {
  app.replaceChildren();

  const section = createElement("section", "result-screen");

  if (saveError) {
    section.appendChild(showMessage(`结果暂时无法保存：${saveError}`));
  }

  if (!result) {
    section.appendChild(showMessage("当前游戏结果无法读取。"));

    section.appendChild(createButton("返回首页", "home-button", () => renderHome()));

    app.appendChild(section);
    return;
  }

  // 可导出区域
  const shareArea = createElement("div", "result-share-area");

  const heading = createElement("div", "result-heading");

  heading.appendChild(createElement("h2", "", "FINAL RANKING"));

  heading.appendChild(createElement("p", "", "YOUR TOP 10 CHARACTERS"));

  shareArea.appendChild(heading);

  const ranking = result.ranking.slice(0, 10);

  const rankingLayout = createElement("div", "ranking-layout");

  // 第一名
  if (ranking.length > 0) {
    rankingLayout.appendChild(createChampionCard(ranking[0]));
  }

  // 第二至第十名
  const rankingGrid = createElement("div", "ranking-list");

  for (const character of ranking.slice(1)) {
    rankingGrid.appendChild(createRankingCard(character));
  }

  rankingLayout.appendChild(rankingGrid);
  shareArea.appendChild(rankingLayout);

  // ====================================
  // 精简统计：角色总数、总轮次
  // ====================================

  const statistics = result.statistics;

  const totalRounds = statistics.completedMatches + statistics.skippedMatches + statistics.indifferentMatches;

  const statisticsArea = createElement("div", "game-statistics");

  const statisticItems = [
    ["角色总数", statistics.totalCharacters],
    ["总轮次", totalRounds],
  ];

  for (const [label, value] of statisticItems) {
    statisticsArea.appendChild(createElement("p", "", `${label}：${value}`));
  }

  shareArea.appendChild(statisticsArea);

  // 完成日期
  if (result.savedAt) {
    const savedDate = new Date(result.savedAt);

    const dateText = savedDate.toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });

    shareArea.appendChild(createElement("p", "result-date", dateText));
  }

  section.appendChild(shareArea);

  // 页面操作按钮
  const actions = createElement("div", "result-actions");

  const exportStatus = createElement("p", "export-status");

  const exportButton = createButton("DOWNLOAD PNG", "download-button", async () => {
    exportButton.disabled = true;
    exportButton.textContent = "GENERATING...";
    exportStatus.textContent = "";

    try {
      await exportResultImage(shareArea);

      exportStatus.textContent = "图片已生成，请检查浏览器下载记录。";
    } catch (error) {
      console.error("图片导出失败：", error);

      exportStatus.textContent = `图片导出失败：${error.message}`;
    } finally {
      exportButton.disabled = false;
      exportButton.textContent = "DOWNLOAD PNG";
    }
  });

  actions.appendChild(exportButton);
  actions.appendChild(exportStatus);

  actions.appendChild(createButton("返回首页", "home-button", () => renderHome()));

  actions.appendChild(createButton("开始新游戏", "start-button", startNewGame));

  section.appendChild(actions);

  app.appendChild(section);
}

// ========================================
// PNG 图片导出
// ========================================

async function waitForImage(image) {
  if (!image.complete) {
    await new Promise((resolve) => {
      image.addEventListener("load", resolve, { once: true });
      image.addEventListener("error", resolve, { once: true });
    });
  }

  if (image.naturalWidth === 0) {
    throw new Error(`图片加载失败：${image.src}`);
  }

  if (typeof image.decode === "function") {
    await image.decode();
  }
}

async function exportResultImage(target) {
  // 等待字体加载
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  // 确认导出区域内所有图片均已加载
  const images = Array.from(target.querySelectorAll("img"));

  await Promise.all(images.map(waitForImage));

  // 加载图片导出库
  const { toPng } = await import("https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/+esm");

  const dataUrl = await toPng(target, { pixelRatio: 2, cacheBust: true, backgroundColor: "#171820" });

  const link = document.createElement("a");

  const date = new Date().toISOString().slice(0, 10);

  link.download = `twst-character-ranking-${date}.png`;

  link.href = dataUrl;
  link.click();
}

// ========================================
// 启动
// ========================================

initialize();

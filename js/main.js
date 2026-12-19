import { loadCharacters, preloadCharacterImages } from "./characters.js";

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

function formatRating(value) {
  return Number(value).toFixed(2);
}

function formatRatingChange(value) {
  const formatted = Number(value).toFixed(2);

  if (value > 0) {
    return `+${formatted}`;
  }

  return formatted;
}

function getCharacterName(characterStats, id) {
  const character = characterStats.find((item) => item.ID === id);

  return character ? character.Firstname : `Unknown (${id})`;
}

function getCharacterByID(characterStats, id) {
  return characterStats.find((item) => item.ID === id) || null;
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

  // 静默预加载角色头像，不阻塞首页显示。
  preloadCharacterImages(characterPool).then((result) => {
    console.info(`角色头像预加载完成：${result.loaded} 张成功，${result.failed} 张失败`);
  });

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

  const indifferentGroup = createElement("div", "game-action-group");

  indifferentGroup.appendChild(createButton("无感", "indifferent-button", () => handleChoice("both")));

  indifferentGroup.appendChild(createElement("p", "game-action-description", "两名角色同时退出本局游戏。"));

  const skipGroup = createElement("div", "game-action-group");

  skipGroup.appendChild(createButton("跳过", "skip-button", () => handleChoice("skip")));

  skipGroup.appendChild(createElement("p", "game-action-description", "仅跳过当前组合，两名角色仍会参与之后的游戏。"));

  actionArea.append(indifferentGroup, skipGroup);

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
  image.decoding = "async";

  const name = createElement("span", "character-name", character.Firstname);

  button.append(image, name);

  button.addEventListener("click", () => {
    handleChoice(choice);
  });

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
  image.decoding = "async";

  wrapper.append(badge, image);

  return { wrapper, image };
}

// ========================================
// 创建第一名展示区域
// ========================================

function createChampionCard(character) {
  const card = createElement("article", "champion-card");

  const isNarrowScreen = window.matchMedia("(max-width: 600px)").matches;

  const imageSrc = isNarrowScreen ? `assets/champion/h_${character.ID}.webp` : `assets/champion/v_${character.ID}.webp`;

  const { wrapper, image } = createRankingImage(imageSrc, character.Name, "1", "champion-image-wrap");

  image.addEventListener("error", () => {
    if (image.dataset.fallback === "true") {
      return;
    }

    image.dataset.fallback = "true";

    image.src = character.image || `assets/characters/chara_${character.ID}.webp`;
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

  const { wrapper } = createRankingImage(character.image || `assets/characters/chara_${character.ID}.webp`, character.Name, String(character.rank));

  const name = createElement("span", "ranking-name", character.Firstname);

  item.append(wrapper, name);

  return item;
}

// ========================================
// 分析报告：游戏概况
// ========================================

function createOverviewSection(result) {
  const statistics = result.statistics;

  const section = createElement("section", "analysis-section");

  section.appendChild(createElement("h3", "analysis-section-title", "GAME OVERVIEW"));

  const grid = createElement("div", "analysis-overview-grid");

  const items = [
    ["角色总数", statistics.totalCharacters],
    ["进入排名", statistics.rankedCharacters],
    ["退出排名", statistics.excludedCharacters],
    ["总轮次", statistics.totalRounds],
    ["有效比较", statistics.completedMatches],
    ["双双无感", statistics.indifferentMatches],
    ["跳过", statistics.skippedMatches],
  ];

  for (const [label, value] of items) {
    const card = createElement("div", "analysis-overview-card");

    card.appendChild(createElement("span", "analysis-overview-value", String(value)));

    card.appendChild(createElement("span", "analysis-overview-label", label));

    grid.appendChild(card);
  }

  section.appendChild(grid);

  return section;
}

// ========================================
// 分析报告：角色表现统计
// ========================================

function createPerformanceSection(result) {
  const section = createElement("section", "analysis-section");

  section.appendChild(createElement("h3", "analysis-section-title", "FINAL PERFORMANCE"));

  section.appendChild(createElement("p", "analysis-description", "以下数据包含全部角色，包括因双双无感而退出排名的角色。排名仅适用于最终保留在排名中的角色。"));

  // 使用最终排名确定角色名次
  const ranking = Array.isArray(result.ranking) ? result.ranking : [];

  const rankByID = new Map(ranking.map((character, index) => [character.ID, character.rank ?? index + 1]));

  // 已排名角色按实际名次排列，退出角色排在末尾
  const sortedCharacters = [...result.characterStats].sort((a, b) => {
    const rankA = a.excluded ? undefined : rankByID.get(a.ID);

    const rankB = b.excluded ? undefined : rankByID.get(b.ID);

    if (rankA !== undefined && rankB !== undefined) {
      return rankA - rankB;
    }

    if (rankA !== undefined) return -1;
    if (rankB !== undefined) return 1;

    return b.rating - a.rating || b.wins - a.wins || a.ID - b.ID;
  });

  const tableWrap = createElement("div", "analysis-table-wrap");

  const table = createElement("table", "analysis-table performance-table");

  const thead = createElement("thead");
  const headerRow = createElement("tr");

  const headers = ["排名", "角色", "最终 Elo", "胜场", "负场", "有效比较", "跳过", "双双无感", "状态"];

  for (const header of headers) {
    headerRow.appendChild(createElement("th", "", header));
  }

  thead.appendChild(headerRow);

  const tbody = createElement("tbody");

  for (const character of sortedCharacters) {
    const row = createElement("tr");

    const rank = character.excluded ? "—" : (rankByID.get(character.ID) ?? "—");

    const rankCell = createElement("td", `performance-rank ${rank === "—" ? "performance-rank-unranked" : ""}`.trim(), String(rank));

    const values = [character.Firstname, formatRating(character.rating), character.wins, character.losses, character.comparisons, countCharacterOperations(result.history, character.ID, "skip"), countCharacterOperations(result.history, character.ID, "both"), character.excluded ? "已退出" : "已排名"];

    row.appendChild(rankCell);

    for (const value of values) {
      row.appendChild(createElement("td", "", String(value)));
    }

    if (character.excluded) {
      row.classList.add("excluded-character-row");
    }

    tbody.appendChild(row);
  }

  table.append(thead, tbody);
  tableWrap.appendChild(table);

  section.appendChild(tableWrap);

  return section;
}

// ========================================
// 分析报告：统计角色特殊操作次数
// ========================================

function countCharacterOperations(history, characterID, resultType) {
  return history.filter((record) => record.result === resultType && (record.characterA === characterID || record.characterB === characterID)).length;
}

// ========================================
// 分析报告：Elo 变化数据
// ========================================

function getCharacterRatingTimeline(result, characterID) {
  let currentRating = 1000;

  const timeline = [{ round: 0, rating: currentRating, participated: false, opponentID: null, result: null, ratingChange: 0 }];

  for (const record of result.history) {
    let participated = false;
    let opponentID = null;
    let ratingChange = 0;

    if (record.characterA === characterID) {
      currentRating = record.ratingAfter.A;
      opponentID = record.characterB;
      ratingChange = record.ratingChange.A;
      participated = true;
    } else if (record.characterB === characterID) {
      currentRating = record.ratingAfter.B;
      opponentID = record.characterA;
      ratingChange = record.ratingChange.B;
      participated = true;
    }

    timeline.push({ round: record.round, rating: currentRating, participated, opponentID, result: participated ? record.result : null, ratingChange });
  }

  return timeline;
}

// ========================================
// 分析报告：创建 SVG 图表
// ========================================

function createEloChart(timeline, characterStats) {
  const svgNS = "http://www.w3.org/2000/svg";

  const svg = document.createElementNS(svgNS, "svg");

  svg.setAttribute("viewBox", "0 0 640 300");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "角色 Elo 积分变化趋势");

  svg.classList.add("elo-chart");

  const width = 640;
  const height = 300;

  const padding = { top: 24, right: 30, bottom: 48, left: 68 };

  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;

  const ratings = timeline.map((point) => point.rating);

  const minRating = Math.min(1000, ...ratings);
  const maxRating = Math.max(1000, ...ratings);

  const range = Math.max(32, maxRating - minRating);

  const yMin = minRating - range * 0.15;
  const yMax = maxRating + range * 0.15;

  const x = (index) => {
    if (timeline.length <= 1) {
      return padding.left;
    }

    return padding.left + (index / (timeline.length - 1)) * plotWidth;
  };

  const y = (rating) => {
    return padding.top + ((yMax - rating) / (yMax - yMin)) * plotHeight;
  };

  function addSvgElement(tag, attributes = {}, text = "") {
    const element = document.createElementNS(svgNS, tag);

    for (const [key, value] of Object.entries(attributes)) {
      element.setAttribute(key, String(value));
    }

    if (text !== "") {
      element.textContent = text;
    }

    svg.appendChild(element);

    return element;
  }

  // Y 轴刻度
  const tickCount = 5;

  for (let i = 0; i <= tickCount; i++) {
    const rating = yMin + ((yMax - yMin) / tickCount) * i;

    const positionY = y(rating);

    addSvgElement("line", { x1: padding.left, y1: positionY, x2: width - padding.right, y2: positionY, class: "elo-grid-line" });

    addSvgElement("text", { x: padding.left - 10, y: positionY + 4, "text-anchor": "end", class: "elo-axis-label" }, String(Math.round(rating)));
  }

  // 初始 1000 分参考线
  addSvgElement("line", { x1: padding.left, y1: y(1000), x2: width - padding.right, y2: y(1000), class: "elo-baseline" });

  // X 轴
  addSvgElement("line", { x1: padding.left, y1: height - padding.bottom, x2: width - padding.right, y2: height - padding.bottom, class: "elo-axis-line" });

  // Y 轴
  addSvgElement("line", { x1: padding.left, y1: padding.top, x2: padding.left, y2: height - padding.bottom, class: "elo-axis-line" });

  // X 轴标签
  const xLabelIndices = new Set([0, Math.floor((timeline.length - 1) / 2), timeline.length - 1]);

  for (const index of xLabelIndices) {
    const point = timeline[index];

    if (!point) continue;

    addSvgElement("text", { x: x(index), y: height - padding.bottom + 22, "text-anchor": "middle", class: "elo-axis-label" }, String(point.round));
  }

  // 轴标题
  addSvgElement("text", { x: 18, y: height / 2, transform: `rotate(-90 18 ${height / 2})`, "text-anchor": "middle", class: "elo-axis-title" }, "Elo");

  addSvgElement("text", { x: padding.left + plotWidth / 2, y: height - 8, "text-anchor": "middle", class: "elo-axis-title" }, "Round");

  // 数据折线
  const points = timeline.map((point, index) => `${x(index)},${y(point.rating)}`).join(" ");

  addSvgElement("polyline", { points, class: "elo-data-line" });

  // 统计所选角色实际参与的对局
  const opponentPoints = timeline.map((point, index) => ({ ...point, index })).filter((point) => point.participated);

  // 对手标签数量较多时，减少常驻文字，避免互相遮挡
  const labelInterval = Math.max(1, Math.ceil(opponentPoints.length / 10));

  const opponentLabelIndices = new Set();

  opponentPoints.forEach((point, index) => {
    if (index % labelInterval === 0 || index === opponentPoints.length - 1) {
      opponentLabelIndices.add(point.index);
    }
  });

  // 普通数据点
  timeline.forEach((point, index) => {
    const circle = addSvgElement("circle", { cx: x(index), cy: y(point.rating), r: timeline.length <= 30 ? 3.5 : 2, class: "elo-data-point" });

    const title = document.createElementNS(svgNS, "title");

    title.textContent = `第 ${point.round} 轮：${formatRating(point.rating)}`;

    circle.appendChild(title);
  });

  // 对局标记：显示该轮对手和操作结果
  opponentPoints.forEach((point) => {
    const opponent = getCharacterByID(characterStats, point.opponentID);

    const opponentName = opponent ? opponent.Firstname : `Unknown (${point.opponentID})`;

    const marker = addSvgElement("circle", { cx: x(point.index), cy: y(point.rating), r: 5, class: "elo-opponent-marker", tabindex: 0, role: "img", "aria-label": `第 ${point.round} 轮，对手：${opponentName}` });

    const title = document.createElementNS(svgNS, "title");

    title.textContent = [`第 ${point.round} 轮`, `对手：${opponentName}`, `操作：${getResultLabel(point.result)}`, `积分变化：${formatRatingChange(point.ratingChange)}`, `结算 Elo：${formatRating(point.rating)}`].join(" | ");

    marker.appendChild(title);

    // 对局数量较少时直接显示对手姓名
    if (opponentLabelIndices.has(point.index)) {
      const labelY = y(point.rating) > padding.top + 18 ? y(point.rating) - 11 : y(point.rating) + 19;

      addSvgElement("text", { x: x(point.index), y: labelY, class: "elo-opponent-label" }, opponentName);
    }
  });

  return svg;
}

// ========================================
// 分析报告：Elo 变化趋势
// ========================================

function createEloSection(result, selection, onSelectionChange) {
  const section = createElement("section", "analysis-section");

  section.appendChild(createElement("h3", "analysis-section-title", "ELO PROGRESSION"));

  section.appendChild(createElement("p", "analysis-description", "选择角色查看其从初始 1000 分开始的积分变化。图表标记点代表该角色参与的对局，悬停可查看对手。"));

  const controls = createElement("div", "analysis-chart-controls");

  const label = createElement("label", "", "选择角色");

  const select = createElement("select", "analysis-character-select");

  select.setAttribute("aria-label", "选择要查看 Elo 变化的角色");

  const sortedCharacters = [...result.characterStats].sort((a, b) => b.rating - a.rating || b.wins - a.wins || a.ID - b.ID);

  for (const character of sortedCharacters) {
    const option = createElement("option", "", character.Firstname);

    option.value = String(character.ID);

    select.appendChild(option);
  }

  label.appendChild(select);
  controls.appendChild(label);

  const currentRating = createElement("p", "analysis-current-rating");

  const chartWrap = createElement("div", "analysis-chart-wrap");

  function updateChart() {
    const characterID = Number(select.value);

    const character = getCharacterByID(result.characterStats, characterID);

    if (!character) return;

    selection.characterID = characterID;

    const timeline = getCharacterRatingTimeline(result, characterID);

    chartWrap.replaceChildren(createEloChart(timeline, result.characterStats));

    currentRating.textContent = `最终 Elo：${formatRating(character.rating)}`;

    // 同步更新轮次详情中的高亮
    onSelectionChange();
  }

  select.addEventListener("change", updateChart);

  section.append(controls, currentRating, chartWrap);

  // 初始化当前选择
  if (sortedCharacters.length > 0) {
    select.value = String(sortedCharacters[0].ID);
    selection.characterID = Number(select.value);
  }

  updateChart();

  return section;
}

// ========================================
// 分析报告：操作类型标签
// ========================================

function getResultLabel(result) {
  const labels = { A: "A 胜", B: "B 胜", both: "双双无感", skip: "跳过" };

  return labels[result] || "未知";
}

function getPhaseLabel(phase) {
  const labels = { exploration: "探索阶段", refinement: "精细比较" };

  return labels[phase] || phase;
}

// ========================================
// 分析报告：逐轮记录
// ========================================

function createMatchHistorySection(result, selection) {
  const section = createElement("section", "analysis-section");

  section.appendChild(createElement("h3", "analysis-section-title", "MATCH HISTORY"));

  section.appendChild(createElement("p", "analysis-description", "按轮次记录每次角色比较及对应的 Elo 变化。当前选中角色参与的对局会高亮显示。"));

  const controls = createElement("div", "analysis-history-controls");

  const filterLabel = createElement("label", "", "操作筛选");

  const filter = createElement("select", "analysis-history-filter");

  filter.setAttribute("aria-label", "筛选逐轮记录的操作类型");

  const filterOptions = [
    ["all", "全部操作"],
    ["A", "选择 A"],
    ["B", "选择 B"],
    ["both", "双双无感"],
    ["skip", "跳过"],
  ];

  for (const [value, labelText] of filterOptions) {
    const option = createElement("option", "", labelText);

    option.value = value;

    filter.appendChild(option);
  }

  filterLabel.appendChild(filter);
  controls.appendChild(filterLabel);

  const countText = createElement("p", "analysis-history-count");

  const tableWrap = createElement("div", "analysis-table-wrap");

  const table = createElement("table", "analysis-table history-table");

  const thead = createElement("thead");
  const headerRow = createElement("tr");

  const headers = ["轮次", "阶段", "对局双方", "结果", "Elo 变化（绝对值）", "结算 Elo"];

  for (const header of headers) {
    headerRow.appendChild(createElement("th", "", header));
  }

  thead.appendChild(headerRow);

  const tbody = createElement("tbody");

  table.append(thead, tbody);
  tableWrap.appendChild(table);

  function renderRows() {
    tbody.replaceChildren();

    const selectedFilter = filter.value;

    const filteredHistory = result.history.filter((record) => selectedFilter === "all" || record.result === selectedFilter);

    countText.textContent = `显示 ${filteredHistory.length} / ${result.history.length} 轮`;

    if (filteredHistory.length === 0) {
      const row = createElement("tr");

      const cell = createElement("td", "analysis-empty-cell", "没有符合条件的记录。");

      cell.colSpan = headers.length;

      row.appendChild(cell);
      tbody.appendChild(row);

      return;
    }

    for (const record of filteredHistory) {
      const row = createElement("tr");

      const nameA = getCharacterName(result.characterStats, record.characterA);

      const nameB = getCharacterName(result.characterStats, record.characterB);

      // 双方对局信息合并为一列
      const matchup = `A: ${nameA} / B: ${nameB}`;

      // Elo 为零和变化，双方变化绝对值相同
      const changeA = Math.abs(Number(record.ratingChange.A));

      const changeB = Math.abs(Number(record.ratingChange.B));

      const absoluteChange = Math.max(changeA, changeB);

      // 结算分数合并为一列
      const settledRating = `A: ${formatRating(record.ratingAfter.A)} / ` + `B: ${formatRating(record.ratingAfter.B)}`;

      const values = [record.round, getPhaseLabel(record.phase), matchup, getResultLabel(record.result), formatRating(absoluteChange), settledRating];

      for (const value of values) {
        row.appendChild(createElement("td", "", String(value)));
      }

      row.classList.add(`history-result-${record.result}`);

      // 高亮当前图表所选角色参与的对局
      const selectedCharacterID = selection.characterID;

      const isSelectedCharacterMatch = selectedCharacterID !== null && (record.characterA === selectedCharacterID || record.characterB === selectedCharacterID);

      if (isSelectedCharacterMatch) {
        row.classList.add("is-selected-character-match");
      }

      tbody.appendChild(row);
    }
  }

  filter.addEventListener("change", renderRows);

  renderRows();

  section.append(controls, countText, tableWrap);

  return { section, refreshRows: renderRows };
}

// ========================================
// 分析报告：整体创建
// ========================================

function createAnalysisReport(result) {
  const section = createElement("section", "analysis-report");

  const details = createElement("details");

  details.className = "analysis-details";

  const summary = createElement("summary");

  summary.appendChild(createElement("span", "analysis-title", "GAME ANALYSIS"));

  summary.appendChild(createElement("span", "analysis-toggle-label", "展开 / 收起"));

  details.appendChild(summary);

  const body = createElement("div", "analysis-report-body");

  // 图表与轮次详情共享当前选中角色
  const selection = { characterID: null };

  let refreshHistory = () => {};

  body.appendChild(createOverviewSection(result));

  body.appendChild(createPerformanceSection(result));

  body.appendChild(createEloSection(result, selection, () => refreshHistory()));

  const historySection = createMatchHistorySection(result, selection);

  refreshHistory = historySection.refreshRows;

  body.appendChild(historySection.section);

  details.appendChild(body);

  section.appendChild(details);

  return section;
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

  // ====================================
  // 可导出区域
  // ====================================

  const shareArea = createElement("div", "result-share-area");

  const heading = createElement("div", "result-heading");

  heading.appendChild(createElement("h2", "", "FINAL RANKING"));

  heading.appendChild(createElement("p", "", "YOUR TOP 10 CHARACTERS"));

  shareArea.appendChild(heading);

  const ranking = result.ranking.slice(0, 10);

  const rankingLayout = createElement("div", "ranking-layout");

  if (ranking.length > 0) {
    rankingLayout.appendChild(createChampionCard(ranking[0]));
  }

  const rankingGrid = createElement("div", "ranking-list");

  for (const character of ranking.slice(1)) {
    rankingGrid.appendChild(createRankingCard(character));
  }

  rankingLayout.appendChild(rankingGrid);
  shareArea.appendChild(rankingLayout);

  // ====================================
  // 精简统计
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

  // ====================================
  // 完成日期
  // ====================================

  if (result.savedAt) {
    const savedDate = new Date(result.savedAt);

    const dateText = savedDate.toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });

    shareArea.appendChild(createElement("p", "result-date", dateText));
  }

  section.appendChild(shareArea);

  // ====================================
  // 完整分析报告
  // 不包含在 PNG 导出区域内
  // ====================================

  if (Array.isArray(result.characterStats) && Array.isArray(result.history)) {
    section.appendChild(createAnalysisReport(result));
  }

  // ====================================
  // 页面操作按钮
  // ====================================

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
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const images = Array.from(target.querySelectorAll("img"));

  await Promise.all(images.map(waitForImage));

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

// utils/quick-test-config.js
// 普通模式「连续测试」：四档难度与模块列表。
//
// 普通模式只选择一次难度，然后按 MODULES 的顺序从每个模块各取 1 道题。
// 题量由模块列表决定：新增模块后，首页、测试页进度与结果页会自动使用新数量。

const MODULES = [
  {
    type: "digit-read",
    title: "数字顺序点击",
    short: "数字顺序",
    summary: "在打乱的数字板中按 1 → 2 → 3… 依次点击",
  },
  {
    type: "digit-read-enhanced",
    title: "数字快速阅读",
    short: "快速阅读",
    summary: "按数值从小到大点出屏幕上最小的数字",
  },
  {
    type: "track-click",
    title: "动态数字追踪",
    short: "动态追踪",
    summary: "数字沿轨道移动，持续点中目标数字",
  },
  {
    type: "digit-mirror",
    title: "倒序与镜像数字",
    short: "镜像数字",
    summary: "判断倒序或左右镜像数字串的正确读法",
  },
  {
    type: "figure-mirror",
    title: "镜像图形判断",
    short: "镜像图形",
    summary: "判断右侧图形是否为左侧图形的左右镜像",
  },
  {
    type: "glyph-mirror",
    title: "镜像字符匹配",
    short: "字符匹配",
    summary: "按指令从候选中找出正像或左右镜像",
  },
];

const DIFFICULTIES = [
  {
    id: "D1",
    name: "入门",
    digitRead: { rows: 3, cols: 3, fontSize: 88 },
    enhanced: { count: 12, fontSize: 50 },
    track: { levelId: "T1", durationMs: 10000 },
    mirror: { digits: 3 },
    figure: { categories: ["line"], relations: ["mirrorX", "same"] },
    glyph: { options: 3, pools: ["digit"] },
  },
  {
    id: "D2",
    name: "标准",
    digitRead: { rows: 4, cols: 4, fontSize: 68 },
    enhanced: { count: 18, fontSize: 42 },
    track: { levelId: "T2", durationMs: 12000 },
    mirror: { digits: 4 },
    figure: {
      categories: ["line", "contour"],
      relations: ["mirrorX", "same", "mirrorY"],
    },
    glyph: { options: 4, pools: ["letter"] },
  },
  {
    id: "D3",
    name: "进阶",
    digitRead: { rows: 5, cols: 5, fontSize: 54 },
    enhanced: { count: 24, fontSize: 34 },
    track: { levelId: "T3", durationMs: 14000 },
    mirror: { digits: 5 },
    figure: {
      categories: ["contour", "alnum"],
      relations: ["mirrorX", "same", "mirrorY", "rotate180"],
    },
    glyph: { options: 4, pools: ["digit", "letter"] },
  },
  {
    id: "D4",
    name: "挑战",
    digitRead: { rows: 6, cols: 6, fontSize: 44 },
    enhanced: { count: 30, fontSize: 28 },
    track: { levelId: "T4", durationMs: 16000 },
    mirror: { digits: 6 },
    figure: {
      categories: ["line", "contour", "alnum", "life"],
      relations: ["mirrorX", "same", "mirrorY", "rotate180"],
    },
    glyph: { options: 6, pools: ["digit", "letter"] },
  },
];

const DEFAULT_DIFFICULTY_ID = "D2";

function findDifficulty(id) {
  for (let i = 0; i < DIFFICULTIES.length; i++) {
    if (DIFFICULTIES[i].id === id) return DIFFICULTIES[i];
  }
  return null;
}

module.exports = {
  MODULES,
  DIFFICULTIES,
  DEFAULT_DIFFICULTY_ID,
  findDifficulty,
};
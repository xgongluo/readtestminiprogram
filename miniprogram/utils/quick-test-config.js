// utils/quick-test-config.js
// 普通模式「连续测试」：四档难度与模块列表。
//
// 普通模式只选择一次难度，然后按 MODULES 的顺序出题，每个模块的题量取 MODULES[].questions。
// 题量由模块列表决定：新增模块后，首页、测试页进度与结果页会自动使用新数量。
//
// 难度标准：普通模式的 D1–D4 直接复用各专业模块的 L/E/T/M/F/G 四档关卡参数，
// 普通模式不再单独压缩题量或时长，避免同一难度在两套模式里表现不一致。

const { LEVELS: SCHULTE_LEVELS } = require("./digit-read-config");
const {
  LEVELS: ENHANCED_LEVELS,
} = require("./digit-read-enhanced-config");
const { LEVELS: TRACK_LEVELS } = require("./track-config");
const { LEVELS: MIRROR_LEVELS } = require("./mirror-config");
const { LEVELS: FIGURE_LEVELS } = require("./figure-config");
const {
  LEVELS: GLYPH_LEVELS,
} = require("./glyph-mirror-config");

const MODULES = [
  {
    type: "digit-read",
    title: "舒尔特方格",
    short: "舒尔特",
    questions: 1,
    summary: "在打乱的数字板中按 1 → 2 → 3… 依次点击",
  },
  {
    type: "digit-read-enhanced",
    title: "数字顺序阅读",
    short: "顺序阅读",
    questions: 1,
    summary: "按数值从小到大点出屏幕上最小的数字",
  },
  {
    type: "track-click",
    title: "动态数字追踪",
    short: "动态追踪",
    questions: 1,
    summary: "数字沿轨道移动，持续点中目标数字",
  },
  {
    type: "digit-mirror",
    mode: "reverse",
    title: "倒序数字",
    short: "倒序",
    questions: 3,
    summary: "把倒着排列的数字串按正常顺序读出来",
  },
  {
    type: "digit-mirror",
    mode: "mirror",
    title: "镜像数字",
    short: "镜像",
    questions: 3,
    summary: "把左右镜像的数字串在心里翻回来再读",
  },
  {
    type: "figure-mirror",
    title: "镜像图形判断",
    short: "镜像图形",
    questions: 3,
    summary: "判断右侧图形是否为左侧图形的左右镜像",
  },
  {
    type: "glyph-mirror",
    title: "镜像字符匹配",
    short: "字符匹配",
    questions: 3,
    summary: "按指令从候选中找出正像或左右镜像",
  },
];

function countQuestions(modules) {
  return (modules || []).reduce(function (sum, module) {
    return sum + (module.questions || 1);
  }, 0);
}

const QUESTION_COUNT = countQuestions(MODULES);

const DIFFICULTY_NAMES = ["入门", "标准", "进阶", "挑战"];

const DIFFICULTIES = DIFFICULTY_NAMES.map(function (name, index) {
  const schulte = SCHULTE_LEVELS[index];
  const enhanced = ENHANCED_LEVELS[index];
  const track = TRACK_LEVELS[index];
  const mirror = MIRROR_LEVELS[index];
  const figure = FIGURE_LEVELS[index];
  const glyph = GLYPH_LEVELS[index];

  return {
    id: "D" + (index + 1),
    name: name,
    levelIds: {
      schulte: schulte.id,
      enhanced: enhanced.id,
      track: track.id,
      mirror: mirror.id,
      figure: figure.id,
      glyph: glyph.id,
    },
    digitRead: {
      rows: schulte.rows,
      cols: schulte.cols,
      fontSize: schulte.fontSize,
    },
    enhanced: {
      count: enhanced.count,
      fontSize: enhanced.fontSize,
    },
    track: { levelId: track.id },
    mirror: { digits: mirror.digits },
    figure: {
      categories: figure.categories,
      relations: Object.keys(figure.relations),
    },
    glyph: {
      options: glyph.options,
      pools: glyph.pools,
    },
  };
});

const DEFAULT_DIFFICULTY_ID = "D2";

function findDifficulty(id) {
  for (let i = 0; i < DIFFICULTIES.length; i++) {
    if (DIFFICULTIES[i].id === id) return DIFFICULTIES[i];
  }
  return null;
}

module.exports = {
  MODULES,
  QUESTION_COUNT,
  countQuestions,
  DIFFICULTIES,
  DEFAULT_DIFFICULTY_ID,
  findDifficulty,
};
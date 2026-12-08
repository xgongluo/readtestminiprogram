// utils/mirror-config.js
// 倒序 / 镜像数字阅读：关卡、数字池与题型文案。
// 数字池不含 0，避免前导零歧义；镜像配对用于构造「镜像误判」干扰项。

const LEVELS = [
  {
    id: "M1",
    name: "入门",
    digits: 3,
    trials: 8,
    summary: "3 位 · 8 题",
  },
  {
    id: "M2",
    name: "标准",
    digits: 4,
    trials: 10,
    summary: "4 位 · 10 题",
  },
  {
    id: "M3",
    name: "进阶",
    digits: 5,
    trials: 12,
    summary: "5 位 · 12 题",
  },
  {
    id: "M4",
    name: "挑战",
    digits: 6,
    trials: 14,
    summary: "6 位 · 14 题",
  },
];

const DIGIT_POOL = "123456789";

// 水平镜像下容易互相误认的数字对，用于生成「镜像误判」干扰项
const MIRROR_PAIRS = {
  2: "5",
  5: "2",
  6: "9",
  9: "6",
};

const MODE_TEXT = {
  reverse: "倒序题",
  mirror: "镜像题",
};

// 做题时显示在数字下方的提示：直接说怎么做，不用「倒序题 / 镜像题」这类
// 抽象题名。MODE_TEXT 仍保留给结果报告，用题型术语归类和引用。
const TASK_TEXT = {
  reverse: "把上面的数字从右往左读，是哪一个？",
  mirror: "把上面的数字左右翻回来，是哪一个？",
};

const PROMPTS = {
  reverse: "这串数字是倒着排列的，请选出它的正确读法",
  mirror: "这串数字是左右镜像的，请选出它本来的读法",
};

const TYPE_TEXT = {
  order: "顺序颠倒",
  leftRight: "左右混淆",
  mirror: "镜像误判",
};

module.exports = {
  LEVELS,
  DIGIT_POOL,
  MIRROR_PAIRS,
  MODE_TEXT,
  TASK_TEXT,
  PROMPTS,
  TYPE_TEXT,
};
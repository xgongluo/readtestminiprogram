// utils/glyph-mirror-config.js
// 镜像数字 / 字母匹配：关卡、字符池、指令与文案。
//
// 每题先呈现一个标准字符（正像），再从多个候选中点出匹配项。
// 两种指令：
// - same（找正像）：候选里只有一个是与标准完全相同的正像；
// - mirror（找镜像）：候选里只有一个是标准的左右镜像。
//
// 字符池刻意只收录左右不对称、且镜像后不会与另一个标准字符重合的大写字母与数字，
// 避免「镜像 b = 正像 d」这类歧义，保证每题只有一个可判定答案。

const LEVELS = [
  {
    id: "G1",
    name: "入门",
    trials: 9,
    options: 4,
    pools: ["digit"],
    summary: "数字 · 4 选 1 · 9 题",
  },
  {
    id: "G2",
    name: "标准",
    trials: 9,
    options: 4,
    pools: ["letter"],
    summary: "字母 · 4 选 1 · 9 题",
  },
  {
    id: "G3",
    name: "进阶",
    trials: 12,
    options: 4,
    pools: ["digit", "letter"],
    summary: "数字 + 字母 · 4 选 1 · 12 题",
  },
  {
    id: "G4",
    name: "挑战",
    trials: 12,
    options: 6,
    pools: ["digit", "letter"],
    summary: "混合 · 6 选 1 · 12 题",
  },
];

const INSTRUCTION_ORDER = ["same", "mirror"];

const INSTRUCTIONS = {
  same: {
    id: "same",
    name: "找正像",
    shortName: "正像",
    prompt: "找出与标准完全相同的正像",
    rule: "方向不变、字符相同",
    correctMirrored: false,
    relationText: "正像",
  },
  mirror: {
    id: "mirror",
    name: "找镜像",
    shortName: "镜像",
    prompt: "找出标准的左右镜像",
    rule: "沿竖直轴左右翻转",
    correctMirrored: true,
    relationText: "镜像",
  },
};

const INSTRUCTION_MODES = [
  {
    id: "mixed",
    name: "混合指令",
    summary: "两种指令均衡出现",
  },
].concat(
  INSTRUCTION_ORDER.map(function (id) {
    return {
      id: INSTRUCTIONS[id].id,
      name: INSTRUCTIONS[id].name,
      summary: INSTRUCTIONS[id].rule,
    };
  })
);

// 左右不对称的字符池。数字去掉了 0、1、8，字母去掉了 A、H、I、M、O、T、U、V、W、X、Y
// 等镜像后近似自身、无法构成有效镜像题的字符。
const GLYPH_POOLS = {
  digit: ["2", "3", "4", "5", "6", "7", "9"],
  letter: [
    "B",
    "C",
    "D",
    "E",
    "F",
    "G",
    "J",
    "K",
    "L",
    "N",
    "P",
    "Q",
    "R",
    "S",
    "Z",
  ],
};

const POOL_TEXT = {
  digit: "数字",
  letter: "字母",
};

// 视觉上容易混淆的字符，用于生成更像「真实候选」的干扰项。
// 运行时只会取当前字符池中存在的字符，不足时再从字符池随机补齐。
const CONFUSABLE = {
  digit: {
    2: ["7", "5", "3"],
    3: ["5", "9", "2"],
    4: ["7", "9"],
    5: ["6", "2", "3"],
    6: ["5", "9", "8"],
    7: ["2", "4", "9"],
    9: ["7", "6", "4"],
  },
  letter: {
    B: ["D", "P", "R"],
    C: ["G", "Q", "S"],
    D: ["B", "P", "Q"],
    E: ["F", "L"],
    F: ["E", "P", "R"],
    G: ["C", "Q", "S"],
    J: ["L", "I"],
    K: ["R", "X"],
    L: ["J", "E"],
    N: ["M", "Z"],
    P: ["R", "B", "F"],
    Q: ["O", "G", "D"],
    R: ["P", "B", "K"],
    S: ["C", "G", "Z"],
    Z: ["S", "N", "L"],
  },
};

const ERROR_TEXT = {
  mirrorChosen: "镜像误选",
  normalChosen: "正像误选",
  identity: "字符混淆",
};

const ERROR_ORDER = ["mirrorChosen", "normalChosen", "identity"];

module.exports = {
  LEVELS,
  INSTRUCTION_ORDER,
  INSTRUCTIONS,
  INSTRUCTION_MODES,
  GLYPH_POOLS,
  POOL_TEXT,
  CONFUSABLE,
  ERROR_TEXT,
  ERROR_ORDER,
};
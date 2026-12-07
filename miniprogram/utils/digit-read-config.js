// utils/digit-read-config.js
// 舒尔特方格：四档难度与格子/字号参数。
// 专业模式与普通模式共用这份关卡定义，保证难度标准一致。

const LEVELS = [
  {
    id: "L1",
    name: "入门",
    rows: 3,
    cols: 3,
    fontSize: 88,
    summary: "3 × 3 · 1–9",
  },
  {
    id: "L2",
    name: "标准",
    rows: 4,
    cols: 4,
    fontSize: 68,
    summary: "4 × 4 · 1–16",
  },
  {
    id: "L3",
    name: "进阶",
    rows: 5,
    cols: 5,
    fontSize: 54,
    summary: "5 × 5 · 1–25",
  },
  {
    id: "L4",
    name: "挑战",
    rows: 6,
    cols: 6,
    fontSize: 44,
    summary: "6 × 6 · 1–36",
  },
];

module.exports = {
  LEVELS,
};
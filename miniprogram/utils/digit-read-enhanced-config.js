// utils/digit-read-enhanced-config.js
// 增强版数字阅读：数字由 0–9 随机组成（1–3 位，取值小于 1000），位置完全打乱，
// 按数值从小到大依次点出当前最小的未读数字，评估阅读速度与阅读准确性。

const LEVELS = [
  {
    id: "E1",
    name: "初级",
    count: 30,
    fontSize: 50,
    summary: "30 个数字 · 1–3 位",
  },
  {
    id: "E2",
    name: "中级",
    count: 50,
    fontSize: 42,
    summary: "50 个数字 · 1–3 位",
  },
  {
    id: "E3",
    name: "高级",
    count: 80,
    fontSize: 34,
    summary: "80 个数字 · 1–3 位",
  },
  {
    id: "E4",
    name: "挑战",
    count: 100,
    fontSize: 28,
    summary: "100 个数字 · 1–3 位",
  },
];

// 顺序错误类型：跳读（点到后面的数字）/ 回读（点到已经读过的数字）
const ERROR_TEXT = {
  skip: "跳读",
  regression: "回读",
};

module.exports = {
  LEVELS,
  ERROR_TEXT,
};
// utils/track-config.js
// 动态数字追踪点击：关卡与全局参数。
// points 为画布内的归一化控制点（0–1），运行时按画布尺寸缩放。
// travelSeconds 表示“穿越一屏宽度所需时间”，速度 = 画布宽度 / travelSeconds。

const LEVELS = [
  {
    id: "T1",
    name: "入门",
    summary: "水平往返 · 随机折返 · 2 个干扰",
    trackType: "line",
    trackTypeText: "水平往返",
    closed: true,
    points: [
      [0.12, 0.28],
      [0.5, 0.26],
      [0.88, 0.28],
      [0.88, 0.72],
      [0.5, 0.74],
      [0.12, 0.72],
    ],
    travelSeconds: 7.5,
    distractors: 2,
    durationMs: 30000,
    gapThresholdMs: 1500,
    reverseEveryMs: 4000,
  },
  {
    id: "T2",
    name: "标准",
    summary: "圆环 · 4 个干扰",
    trackType: "ellipse",
    trackTypeText: "圆环",
    closed: true,
    points: [
      [0.5, 0.16],
      [0.78, 0.24],
      [0.9, 0.5],
      [0.78, 0.76],
      [0.5, 0.84],
      [0.22, 0.76],
      [0.1, 0.5],
      [0.22, 0.24],
    ],
    travelSeconds: 6.0,
    distractors: 4,
    durationMs: 35000,
    gapThresholdMs: 1300,
  },
  {
    id: "T3",
    name: "进阶",
    summary: "S 形往返 · 随机折返 · 6 个干扰",
    trackType: "s",
    trackTypeText: "S 形往返",
    closed: true,
    points: [
      [0.1, 0.3],
      [0.3, 0.42],
      [0.5, 0.3],
      [0.7, 0.42],
      [0.9, 0.3],
      [0.9, 0.7],
      [0.7, 0.58],
      [0.5, 0.7],
      [0.3, 0.58],
      [0.1, 0.7],
    ],
    travelSeconds: 4.8,
    distractors: 6,
    durationMs: 40000,
    gapThresholdMs: 1100,
    reverseEveryMs: 5000,
  },
  {
    id: "T4",
    name: "挑战",
    summary: "双环 + 随机换向 · 8 个干扰",
    trackType: "figure8",
    trackTypeText: "双环换向",
    closed: true,
    points: [
      [0.5, 0.33],
      [0.36, 0.24],
      [0.18, 0.32],
      [0.12, 0.5],
      [0.2, 0.68],
      [0.36, 0.77],
      [0.5, 0.67],
      [0.64, 0.77],
      [0.8, 0.68],
      [0.88, 0.5],
      [0.82, 0.32],
      [0.64, 0.24],
    ],
    travelSeconds: 3.6,
    distractors: 8,
    durationMs: 40000,
    gapThresholdMs: 900,
    reverseEveryMs: 4000,
  },
];

const ANSWER_MODES = [
  { id: "tap", name: "点击" },
  { id: "follow", name: "跟随" },
];

// 数字圆点半径占画布宽度的比例，以及命中容差（额外像素）
const RADIUS_RATIO = 0.062;
const RADIUS_MIN = 16;
const RADIUS_MAX = 28;
const TAP_TOLERANCE_RATIO = 0.016;
const TAP_MOVE_LIMIT = 12; // px，超过视为拖动而非点击
const TAP_TIME_LIMIT = 400; // ms

// 跟随模式：手指按住后，判定光标固定在手指正上方，避免手指遮住目标数字。
// 偏移量按画布宽度取比例并夹在 [MIN, MAX] 之间；设为 0 即恢复“手指直接按住目标”。
const FOLLOW_OFFSET_RATIO = 0.15;
const FOLLOW_OFFSET_MIN = 48; // px
const FOLLOW_OFFSET_MAX = 72; // px

// 换向随机化：reverseEveryMs 只是基准间隔，实际每次换向的间隔在
// [MIN_RATIO, MAX_RATIO] 倍之间随机；到达换向时刻时还有一定概率“跳过换向”，
// 继续向前 [EXTEND_MIN, EXTEND_MAX] 倍基准间隔后再折返，从而不断改变折返位置。
const REVERSE_INTERVAL_MIN_RATIO = 0.55;
const REVERSE_INTERVAL_MAX_RATIO = 1.75;
const REVERSE_SKIP_CHANCE = 0.22;
const REVERSE_EXTEND_MIN_RATIO = 0.15;
const REVERSE_EXTEND_MAX_RATIO = 0.45;

module.exports = {
  LEVELS,
  ANSWER_MODES,
  RADIUS_RATIO,
  RADIUS_MIN,
  RADIUS_MAX,
  TAP_TOLERANCE_RATIO,
  TAP_MOVE_LIMIT,
  TAP_TIME_LIMIT,
  FOLLOW_OFFSET_RATIO,
  FOLLOW_OFFSET_MIN,
  FOLLOW_OFFSET_MAX,
  REVERSE_INTERVAL_MIN_RATIO,
  REVERSE_INTERVAL_MAX_RATIO,
  REVERSE_SKIP_CHANCE,
  REVERSE_EXTEND_MIN_RATIO,
  REVERSE_EXTEND_MAX_RATIO,
};
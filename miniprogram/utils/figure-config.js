// utils/figure-config.js
// 镜像图形判断：关卡、图形库与文案。
//
// 图形统一绘制在 100 × 100 的归一化坐标系中，由 canvas 按面板尺寸缩放。
// 每个图形都用 poly / line / circle / text 四种原子操作描述，左右镜像只需翻转画布坐标系。
// 为保证「左右镜像」与「相同 / 上下翻转 / 旋转 180°」在视觉上可区分，
// 图形必须左右不对称：完全对称的图形（如“大”字）镜像后与原图一致，
// 这时「是 / 否」都成立、题目没有唯一答案。新增或修改图形后请运行
// scripts/test-figure-mirror.js，utils/figure-symmetry.js 会逐点校验并拦截这类图形。

const LEVELS = [
  {
    id: "F1",
    name: "入门",
    trials: 8,
    categories: ["line"],
    relations: { mirrorX: 4, same: 4 },
    summary: "简单线条 · 8 题",
  },
  {
    id: "F2",
    name: "标准",
    trials: 12,
    categories: ["line", "contour"],
    relations: { mirrorX: 6, same: 3, mirrorY: 3 },
    summary: "线条 + 轮廓 · 12 题",
  },
  {
    id: "F3",
    name: "进阶",
    trials: 14,
    categories: ["contour", "alnum"],
    relations: { mirrorX: 7, same: 2, mirrorY: 2, rotate180: 3 },
    summary: "轮廓 + 字母数字 · 14 题",
  },
  {
    id: "F4",
    name: "挑战",
    trials: 16,
    categories: ["line", "contour", "alnum", "life"],
    relations: { mirrorX: 8, same: 2, mirrorY: 3, rotate180: 3 },
    summary: "四类混合 · 16 题",
  },
];

const CATEGORY_TEXT = {
  line: "简单线条",
  contour: "复杂轮廓",
  alnum: "字母数字",
  life: "生活图形",
};

const CATEGORY_ORDER = ["line", "contour", "alnum", "life"];

const RELATION_TEXT = {
  mirrorX: "左右镜像",
  same: "完全相同",
  mirrorY: "上下翻转",
  rotate180: "旋转 180°",
};

const ANSWER_TEXT = {
  yes: "是",
  no: "否",
};

const ERROR_TEXT = {
  leftRight: "左右混淆",
  falseMirror: "镜像误判",
  axis: "翻转轴混淆",
  rotation: "旋转误判",
  other: "判断错误",
};

const PROMPT = "右侧图形是左侧图形的左右镜像吗？";

function poly(points, options) {
  const op = { t: "poly", p: points, closed: true, fill: false };
  return Object.assign(op, options || {});
}

function line(points, width) {
  return { t: "line", p: points, width: width || 3.4 };
}

function circle(cx, cy, r, options) {
  const op = { t: "circle", c: [cx, cy], r: r, fill: false };
  return Object.assign(op, options || {});
}

function text(value, size) {
  return { t: "text", s: value, x: 50, y: 52, size: size || 82 };
}

// ---------------- 简单线条 ----------------
const LINE_FIGURES = [
  {
    id: "line-arrow",
    name: "箭头",
    category: "line",
    ops: [
      poly(
        [
          [14, 43],
          [57, 43],
          [57, 28],
          [88, 50],
          [57, 72],
          [57, 57],
          [14, 57],
        ],
        { fill: true }
      ),
    ],
  },
  {
    id: "line-step",
    name: "台阶",
    category: "line",
    ops: [
      line(
        [
          [16, 86],
          [16, 60],
          [41, 60],
          [41, 37],
          [66, 37],
          [66, 14],
        ],
        8
      ),
    ],
  },
  {
    id: "line-flag",
    name: "旗帜",
    category: "line",
    ops: [
      line(
        [
          [28, 10],
          [28, 90],
        ],
        5
      ),
      poly(
        [
          [28, 17],
          [81, 25],
          [66, 38],
          [82, 52],
          [28, 46],
        ],
        { fill: true }
      ),
    ],
  },
  {
    id: "line-hook",
    name: "弯钩",
    category: "line",
    ops: [
      line(
        [
          [25, 16],
          [25, 78],
          [79, 78],
        ],
        7
      ),
      line(
        [
          [53, 54],
          [79, 78],
          [51, 88],
        ],
        7
      ),
    ],
  },
  {
    id: "line-zigzag",
    name: "折线",
    category: "line",
    ops: [
      line(
        [
          [12, 76],
          [30, 26],
          [48, 68],
          [66, 22],
          [88, 70],
        ],
        6
      ),
    ],
  },
  {
    // 注意：不能画成“大”字那种左右对称的三叉，否则镜像后与「相同」无法区分
    id: "line-fork",
    name: "三叉",
    category: "line",
    ops: [
      line(
        [
          [47, 10],
          [49, 57],
        ],
        6
      ),
      line(
        [
          [49, 57],
          [19, 86],
        ],
        6
      ),
      line(
        [
          [49, 57],
          [84, 92],
        ],
        6
      ),
      line(
        [
          [49, 34],
          [75, 22],
        ],
        5
      ),
    ],
  },
  {
    id: "line-spiral",
    name: "螺旋",
    category: "line",
    ops: [
      line(
        [
          [55, 16],
          [73, 25],
          [78, 44],
          [69, 61],
          [52, 68],
          [37, 59],
          [33, 43],
          [40, 30],
          [54, 28],
          [64, 37],
          [61, 49],
          [49, 52],
        ],
        5.5
      ),
    ],
  },
  {
    id: "line-chair",
    name: "座椅",
    category: "line",
    ops: [
      line(
        [
          [29, 12],
          [29, 58],
          [71, 58],
          [71, 88],
        ],
        7
      ),
      line(
        [
          [44, 58],
          [44, 88],
        ],
        6
      ),
    ],
  },
  {
    id: "line-lightning",
    name: "闪电",
    category: "line",
    ops: [
      poly(
        [
          [51, 6],
          [29, 46],
          [46, 46],
          [37, 92],
          [71, 42],
          [52, 42],
          [63, 6],
        ],
        { fill: true }
      ),
    ],
  },
  {
    id: "line-arrow-twist",
    name: "折向箭头",
    category: "line",
    ops: [
      line(
        [
          [13, 72],
          [36, 26],
          [56, 64],
          [76, 24],
          [87, 36],
        ],
        6
      ),
      line(
        [
          [76, 24],
          [68, 30],
        ],
        6
      ),
    ],
  },
];

// ---------------- 复杂轮廓 ----------------
const CONTOUR_FIGURES = [
  {
    id: "contour-leaf",
    name: "叶片",
    category: "contour",
    ops: [
      poly([
        [50, 8],
        [62, 18],
        [70, 34],
        [70, 52],
        [62, 70],
        [52, 86],
        [44, 90],
        [36, 76],
        [28, 60],
        [26, 40],
        [34, 22],
        [42, 12],
      ]),
      line(
        [
          [48, 16],
          [48, 86],
        ],
        3.6
      ),
      line(
        [
          [48, 32],
          [34, 24],
        ],
        2.6
      ),
      line(
        [
          [48, 32],
          [62, 26],
        ],
        2.6
      ),
      line(
        [
          [48, 54],
          [34, 48],
        ],
        2.6
      ),
      line(
        [
          [48, 54],
          [62, 50],
        ],
        2.6
      ),
      line(
        [
          [48, 72],
          [38, 70],
        ],
        2.6
      ),
      line(
        [
          [48, 72],
          [58, 68],
        ],
        2.6
      ),
    ],
  },
  {
    id: "contour-bottle",
    name: "瓶子",
    category: "contour",
    ops: [
      poly([
        [38, 8],
        [48, 8],
        [48, 22],
        [44, 30],
        [44, 42],
        [58, 54],
        [64, 84],
        [34, 84],
        [40, 56],
        [44, 46],
        [44, 30],
      ]),
      line(
        [
          [40, 64],
          [58, 64],
        ],
        2.8
      ),
      line(
        [
          [42, 74],
          [56, 74],
        ],
        2.8
      ),
    ],
  },
  {
    id: "contour-key",
    name: "钥匙",
    category: "contour",
    ops: [
      circle(27, 50, 12),
      circle(27, 50, 4.5),
      poly(
        [
          [39, 45],
          [85, 45],
          [85, 55],
          [39, 55],
        ],
        { fill: true }
      ),
      line(
        [
          [68, 55],
          [68, 69],
        ],
        5
      ),
      line(
        [
          [77, 55],
          [77, 65],
        ],
        5
      ),
    ],
  },
  {
    id: "contour-fish",
    name: "小鱼",
    category: "contour",
    ops: [
      poly([
        [12, 52],
        [24, 36],
        [44, 28],
        [66, 30],
        [82, 40],
        [86, 52],
        [76, 68],
        [54, 74],
        [30, 68],
        [18, 60],
      ]),
      poly(
        [
          [12, 52],
          [2, 34],
          [8, 51],
          [2, 68],
        ],
        { fill: true }
      ),
      circle(27, 48, 2.4, { fill: true }),
      line(
        [
          [44, 58],
          [56, 68],
        ],
        3
      ),
      line(
        [
          [33, 40],
          [33, 62],
        ],
        2.6
      ),
    ],
  },
  {
    id: "contour-house",
    name: "房屋",
    category: "contour",
    ops: [
      poly([
        [18, 82],
        [18, 44],
        [50, 16],
        [82, 44],
        [82, 82],
      ]),
      poly([
        [46, 82],
        [46, 62],
        [58, 62],
        [58, 82],
      ]),
      poly([
        [62, 48],
        [74, 48],
        [74, 60],
        [62, 60],
      ]),
      poly([
        [64, 26],
        [64, 12],
        [72, 12],
        [72, 34],
      ]),
    ],
  },
  {
    id: "contour-mug",
    name: "马克杯",
    category: "contour",
    ops: [
      poly([
        [26, 30],
        [68, 30],
        [64, 80],
        [32, 80],
      ]),
      poly(
        [
          [68, 40],
          [82, 46],
          [84, 60],
          [76, 70],
          [64, 68],
        ],
        { fill: false }
      ),
      line(
        [
          [26, 40],
          [68, 40],
        ],
        2.8
      ),
    ],
  },
  {
    id: "contour-boat",
    name: "帆船",
    category: "contour",
    ops: [
      poly(
        [
          [10, 64],
          [84, 64],
          [72, 84],
          [24, 84],
        ],
        { fill: true }
      ),
      line(
        [
          [46, 64],
          [46, 10],
        ],
        4
      ),
      poly(
        [
          [48, 14],
          [48, 56],
          [80, 56],
        ],
        { fill: true }
      ),
      poly(
        [
          [46, 8],
          [61, 14],
          [46, 20],
        ],
        { fill: true }
      ),
    ],
  },
  {
    id: "contour-cat",
    name: "猫脸",
    category: "contour",
    ops: [
      poly([
        [28, 24],
        [40, 10],
        [52, 22],
        [66, 12],
        [72, 30],
        [82, 46],
        [74, 66],
        [58, 80],
        [40, 76],
        [28, 62],
        [20, 44],
      ]),
      circle(40, 44, 2.6, { fill: true }),
      circle(58, 44, 2.6, { fill: true }),
      poly(
        [
          [48, 52],
          [52, 52],
          [50, 56],
        ],
        { fill: true }
      ),
      line(
        [
          [30, 54],
          [14, 50],
        ],
        2.4
      ),
      line(
        [
          [30, 58],
          [16, 62],
        ],
        2.4
      ),
      line(
        [
          [68, 54],
          [84, 48],
        ],
        2.4
      ),
      line(
        [
          [68, 58],
          [82, 64],
        ],
        2.4
      ),
      line(
        [
          [50, 56],
          [50, 63],
        ],
        2.4
      ),
    ],
  },
  {
    id: "contour-scissors",
    name: "剪刀",
    category: "contour",
    ops: [
      circle(23, 26, 8),
      circle(23, 72, 8),
      line(
        [
          [29, 31],
          [83, 58],
        ],
        5.5
      ),
      line(
        [
          [29, 67],
          [83, 40],
        ],
        5.5
      ),
      circle(48, 50, 2.2, { fill: true }),
    ],
  },
];

// ---------------- 字母数字 ----------------
const ALNUM_FIGURES = [
  "R",
  "J",
  "G",
  "F",
  "P",
  "Q",
  "b",
  "d",
  "p",
  "q",
  "2",
  "5",
  "7",
].map(function (value) {
  return {
    id: "alnum-" + value,
    name: "字符 " + value,
    category: "alnum",
    ops: [text(value, 84)],
  };
});

// ---------------- 生活图形 ----------------
const LIFE_FIGURES = [
  {
    id: "life-umbrella",
    name: "雨伞",
    category: "life",
    ops: [
      poly(
        [
          [14, 44],
          [20, 30],
          [32, 18],
          [46, 12],
          [60, 16],
          [74, 26],
          [84, 42],
          [82, 46],
          [70, 40],
          [58, 44],
          [46, 38],
          [34, 44],
          [22, 40],
          [18, 46],
        ],
        { fill: true }
      ),
      line(
        [
          [50, 44],
          [50, 80],
        ],
        3.6
      ),
      line(
        [
          [50, 80],
          [56, 90],
          [66, 88],
          [70, 82],
        ],
        3.6
      ),
    ],
  },
  {
    id: "life-teapot",
    name: "茶壶",
    category: "life",
    ops: [
      poly([
        [26, 42],
        [70, 42],
        [74, 60],
        [62, 80],
        [34, 80],
        [22, 60],
      ]),
      poly([
        [38, 42],
        [42, 32],
        [60, 32],
        [64, 42],
      ]),
      circle(51, 28, 3, { fill: true }),
      poly([
        [24, 50],
        [10, 42],
        [8, 56],
        [22, 62],
      ]),
      poly([
        [72, 48],
        [86, 52],
        [88, 66],
        [74, 72],
      ]),
    ],
  },
  {
    id: "life-tree",
    name: "树",
    category: "life",
    ops: [
      // 树干与树冠都向左偏，避免近似左右对称
      poly(
        [
          [42, 84],
          [45, 57],
          [38, 52],
          [56, 52],
          [55, 84],
        ],
        { fill: true }
      ),
      poly([
        [46, 9],
        [62, 13],
        [76, 27],
        [74, 43],
        [62, 51],
        [45, 52],
        [29, 44],
        [23, 30],
        [33, 16],
      ]),
      line(
        [
          [47, 52],
          [41, 40],
        ],
        2.6
      ),
      line(
        [
          [52, 52],
          [61, 41],
        ],
        2.6
      ),
      // 左侧果子只长在一边，镜像后明显换到右侧，避免近似对称
      circle(36, 31, 2.8, { fill: true }),
      circle(29, 40, 2.2, { fill: true }),
    ],
  },
  {
    id: "life-shoe",
    name: "鞋子",
    category: "life",
    ops: [
      poly(
        [
          [12, 64],
          [26, 58],
          [36, 44],
          [50, 46],
          [56, 60],
          [64, 64],
          [84, 68],
          [86, 80],
          [14, 80],
        ],
        { fill: true }
      ),
      line(
        [
          [14, 74],
          [86, 74],
        ],
        3
      ),
      line(
        [
          [40, 52],
          [50, 56],
        ],
        2.4
      ),
      line(
        [
          [38, 58],
          [48, 62],
        ],
        2.4
      ),
      line(
        [
          [36, 64],
          [46, 68],
        ],
        2.4
      ),
    ],
  },
  {
    id: "life-car",
    name: "汽车",
    category: "life",
    ops: [
      poly([
        [12, 58],
        [20, 44],
        [44, 38],
        [52, 28],
        [70, 28],
        [80, 40],
        [88, 46],
        [88, 62],
        [12, 62],
      ]),
      circle(30, 64, 9),
      circle(70, 64, 9),
      line(
        [
          [46, 40],
          [52, 32],
          [64, 32],
          [70, 40],
        ],
        2.6
      ),
      line(
        [
          [62, 42],
          [62, 60],
        ],
        2.6
      ),
    ],
  },
  {
    id: "life-clock",
    name: "时钟",
    category: "life",
    ops: [
      circle(50, 50, 34),
      line(
        [
          [50, 50],
          [50, 28],
        ],
        4
      ),
      line(
        [
          [50, 50],
          [68, 60],
        ],
        4
      ),
      line(
        [
          [50, 20],
          [50, 25],
        ],
        2.4
      ),
      line(
        [
          [80, 50],
          [75, 50],
        ],
        2.4
      ),
      line(
        [
          [20, 50],
          [25, 50],
        ],
        2.4
      ),
      circle(50, 50, 2.2, { fill: true }),
    ],
  },
  {
    id: "life-cup",
    name: "热饮杯",
    category: "life",
    ops: [
      poly([
        [32, 46],
        [70, 46],
        [64, 80],
        [38, 80],
      ]),
      poly([
        [70, 52],
        [82, 58],
        [76, 70],
        [66, 70],
      ]),
      line(
        [
          [44, 36],
          [40, 26],
          [48, 18],
        ],
        3
      ),
      line(
        [
          [58, 36],
          [54, 24],
          [62, 16],
        ],
        3
      ),
      line(
        [
          [30, 84],
          [72, 84],
        ],
        4
      ),
    ],
  },
  {
    id: "life-lamp",
    name: "台灯",
    category: "life",
    ops: [
      poly(
        [
          [33, 88],
          [67, 88],
          [61, 82],
          [39, 82],
        ],
        { fill: true }
      ),
      line(
        [
          [50, 82],
          [52, 55],
        ],
        4
      ),
      poly(
        [
          [22, 54],
          [31, 23],
          [69, 27],
          [74, 54],
        ],
        { fill: true }
      ),
      line(
        [
          [28, 62],
          [13, 72],
        ],
        2.4
      ),
      line(
        [
          [53, 63],
          [59, 74],
        ],
        2.4
      ),
      line(
        [
          [70, 57],
          [85, 61],
        ],
        2.4
      ),
    ],
  },
  {
    id: "life-fishbowl",
    name: "鱼缸",
    category: "life",
    ops: [
      circle(50, 58, 28),
      line(
        [
          [22, 52],
          [78, 52],
        ],
        2.6
      ),
      poly(
        [
          [40, 64],
          [50, 58],
          [62, 60],
          [66, 66],
          [56, 72],
          [44, 70],
        ],
        { fill: true }
      ),
      poly(
        [
          [40, 64],
          [34, 58],
          [36, 66],
        ],
        { fill: true }
      ),
      circle(70, 40, 2.2),
      circle(76, 34, 1.6),
    ],
  },
  {
    id: "life-rocket",
    name: "火箭",
    category: "life",
    ops: [
      poly([
        [50, 6],
        [62, 26],
        [62, 60],
        [50, 82],
        [38, 60],
        [38, 26],
      ]),
      poly(
        [
          [38, 50],
          [25, 68],
          [38, 64],
        ],
        { fill: true }
      ),
      poly(
        [
          [62, 50],
          [77, 62],
          [62, 66],
        ],
        { fill: true }
      ),
      circle(46, 35, 6),
      line(
        [
          [38, 30],
          [44, 30],
        ],
        2.4
      ),
      line(
        [
          [45, 82],
          [50, 94],
          [55, 84],
        ],
        3
      ),
    ],
  },
];

const FIGURES = LINE_FIGURES.concat(
  CONTOUR_FIGURES,
  ALNUM_FIGURES,
  LIFE_FIGURES
);

const FIGURE_MAP = {};
FIGURES.forEach(function (figure) {
  FIGURE_MAP[figure.id] = figure;
});

function getFigure(id) {
  return FIGURE_MAP[id] || null;
}

module.exports = {
  LEVELS,
  FIGURES,
  CATEGORY_TEXT,
  CATEGORY_ORDER,
  RELATION_TEXT,
  ANSWER_TEXT,
  ERROR_TEXT,
  PROMPT,
  getFigure,
};
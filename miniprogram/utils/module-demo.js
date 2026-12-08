// utils/module-demo.js
// 规则演示的纯绘制层：每个模块一段 3 秒自播放动画，画在演示组件自己的 canvas 上。
//
// 两条约束（见 docs/ui-child-friendly-checklist.md P1 第 7 点）：
// 1. 演示使用固定的示例数据，不复用本次测试的真实题目——否则孩子会先看到
//    第一题的答案，第一题的反应时就被污染；
// 2. 演示画布是陪伴层，不属于测量层。真实刺激在演示结束、用户点「开始」
//    之后才由各页面呈现，计时也从那一刻起算（沿用各页 _shownAt 约定）。
//
// 所有函数只依赖传入的 2d context，不引用 wx API，可在 Node 冒烟测试中用
// 假 context 驱动。

const { buildPath } = require("./path");
const { drawStage } = require("./figure-draw");

const DURATION_MS = 3000;

// 演示画布配色。它模仿真实任务的观感以便孩子认出题目，但不在测量窗口内，
// 不参与任何标定；真实刺激的标定值仍以各页面/quick-test canvas 常量为准。
const C = {
  bg: "#fbfcfd",
  panel: "#ffffff",
  line: "#e5e8ec",
  track: "#e9edf1",
  ink: "#1f2329",
  muted: "#6b7280",
  faint: "#9aa1a9",
  primary: "#2e7d6b",
  tint: "#e7f5ef",
  tintLine: "#bfe3d6",
  warm: "#d9962b",
  alert: "#c0392b",
};

// 每个模块演示下方的一句话。仍按「具体动作」写，不用题型术语。
const TIPS = {
  "digit-read": "按 1、2、3… 的顺序，一个一个点",
  "digit-read-enhanced": "先找最小的数字，点完再找下一个",
  "track-click": "数字沿轨道走，点中目标数字 5",
  "digit-mirror": "看清数字下面的提示，选出正确读法",
  "figure-mirror": "右边是不是左边的左右镜像？",
  "glyph-mirror": "按上面的指令，选出正确的字符",
};

const TYPES = [
  "digit-read",
  "digit-read-enhanced",
  "track-click",
  "digit-mirror",
  "figure-mirror",
  "glyph-mirror",
];

function tipFor(type) {
  return TIPS[type] || "看一遍演示";
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function setFont(ctx, size, weight) {
  ctx.font =
    (weight || 600) +
    " " +
    Math.round(size) +
    'px "PingFang SC", -apple-system, sans-serif';
}

function centerText(ctx, text, x, y) {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
}

function drawPill(ctx, x, y, w, h, text, options) {
  const opt = options || {};
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = opt.bg || C.panel;
  ctx.fill();
  ctx.lineWidth = opt.borderWidth || 1;
  ctx.strokeStyle = opt.border || C.line;
  if (opt.border !== "none") ctx.stroke();
  ctx.fillStyle = opt.color || C.muted;
  setFont(ctx, opt.size || h * 0.46, opt.weight || 500);
  centerText(ctx, text, x + w / 2, y + h / 2 + 1);
}

// ---------------- 1. 舒尔特方格 ----------------

function drawDigitRead(ctx, width, height, t) {
  const values = [7, 3, 9, 1, 5, 8, 2, 6, 4];
  const cols = 3;
  const rows = 3;
  const gap = Math.max(6, width * 0.022);
  const size = Math.min(width * 0.9, height * 0.94);
  const cell = (size - gap * (cols - 1)) / cols;
  const ox = (width - size) / 2;
  const oy = (height - size) / 2;

  // 200ms 后开始，每 800ms 点中一个，最多演示 3 个
  const completed =
    t < 200 ? 0 : Math.min(3, Math.floor((t - 200) / 800) + 1);
  const nextValue = completed < 3 ? completed + 1 : 0;
  const pulse = 0.5 + 0.5 * Math.sin(t / 160);

  for (let index = 0; index < values.length; index++) {
    const value = values[index];
    const x = ox + (index % cols) * (cell + gap);
    const y = oy + Math.floor(index / cols) * (cell + gap);
    const done = value <= completed;

    roundRect(ctx, x, y, cell, cell, Math.max(6, cell * 0.16));
    ctx.fillStyle = done ? C.tint : C.panel;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = done ? C.tintLine : C.line;
    ctx.stroke();

    ctx.fillStyle = done ? C.primary : C.ink;
    setFont(ctx, cell * 0.42, 600);
    centerText(ctx, String(value), x + cell / 2, y + cell / 2 + 1);

    if (value === nextValue) {
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.45 * pulse;
      ctx.beginPath();
      ctx.arc(x + cell / 2, y + cell / 2, cell * 0.57, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = C.warm;
      ctx.stroke();
      ctx.restore();
    }
  }
}

// ---------------- 2. 数字顺序阅读 ----------------

function drawDigitReadEnhanced(ctx, width, height, t) {
  const items = [
    { text: "930", x: 0.04, y: 0.06, w: 0.3, h: 0.18, value: 930 },
    { text: "82", x: 0.64, y: 0.08, w: 0.26, h: 0.18, value: 82 },
    { text: "54", x: 0.06, y: 0.42, w: 0.26, h: 0.18, value: 54 },
    { text: "19", x: 0.48, y: 0.4, w: 0.26, h: 0.18, value: 19 },
    { text: "3", x: 0.32, y: 0.76, w: 0.2, h: 0.18, value: 3 },
  ];
  const order = [3, 19, 54, 82, 930];
  const completed =
    t < 250 ? 0 : Math.min(5, Math.floor((t - 250) / 480) + 1);
  const nextValue = completed < 5 ? order[completed] : 0;
  const pulse = 0.5 + 0.5 * Math.sin(t / 160);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const x = item.x * width;
    const y = item.y * height;
    const w = item.w * width;
    const h = item.h * height;
    const rank = order.indexOf(item.value) + 1;
    const done = rank > 0 && rank <= completed;

    roundRect(ctx, x, y, w, h, Math.max(8, h * 0.18));
    ctx.fillStyle = done ? C.tint : C.panel;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = done ? C.tintLine : C.line;
    ctx.stroke();

    ctx.fillStyle = done ? C.primary : C.ink;
    setFont(ctx, h * 0.5, 600);
    centerText(ctx, item.text, x + w / 2, y + h / 2 + 1);

    if (item.value === nextValue) {
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.45 * pulse;
      roundRect(ctx, x - 3, y - 3, w + 6, h + 6, Math.max(10, h * 0.2));
      ctx.lineWidth = 3;
      ctx.strokeStyle = C.warm;
      ctx.stroke();
      ctx.restore();
    }
  }
}

// ---------------- 3. 动态数字追踪 ----------------

function drawTrack(ctx, width, height, t) {
  const radius = Math.max(14, Math.min(24, width * 0.06));
  const points = [
    [0.08, 0.26],
    [0.5, 0.2],
    [0.92, 0.26],
    [0.92, 0.74],
    [0.5, 0.8],
    [0.08, 0.74],
  ].map(function (p) {
    return { x: p[0] * width, y: p[1] * height };
  });
  const path = buildPath(points, true, 24);

  // 轨道线
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = C.track;
  ctx.lineWidth = Math.max(14, radius * 1.5);
  ctx.beginPath();
  ctx.moveTo(path.points[0].x, path.points[0].y);
  for (let i = 1; i < path.points.length; i++) {
    ctx.lineTo(path.points[i].x, path.points[i].y);
  }
  ctx.stroke();
  ctx.restore();

  // 速度：约 4.2 秒走完一圈
  const speed = path.length / 4.2;
  const dist = (t / 1000) * speed;
  const digits = [
    { value: 5, isTarget: true },
    { value: 2, isTarget: false },
    { value: 7, isTarget: false },
  ];
  const spacing = path.length / digits.length;
  const positions = digits.map(function (digit, index) {
    const p = path.pointAt(dist + index * spacing);
    return { value: digit.value, isTarget: digit.isTarget, x: p.x, y: p.y };
  });

  // 目标数字的持续呼吸圈
  const target = positions[0];
  const pulse = 0.5 + 0.5 * Math.sin(t / 150);
  ctx.save();
  ctx.globalAlpha = 0.4 + 0.5 * pulse;
  ctx.beginPath();
  ctx.arc(target.x, target.y, radius + 7, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = C.primary;
  ctx.stroke();
  ctx.restore();

  // 两次模拟「点中目标」的扩散环，教孩子动作是点击
  const taps = [800, 2000];
  for (let i = 0; i < taps.length; i++) {
    const progress = (t - taps[i]) / 420;
    if (progress < 0 || progress >= 1) continue;
    const at = path.pointAt((taps[i] / 1000) * speed);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - progress);
    ctx.beginPath();
    ctx.arc(at.x, at.y, radius * (0.7 + progress * 0.9), 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = C.primary;
    ctx.stroke();
    ctx.restore();
  }

  // 数字圆点
  for (let i = 0; i < positions.length; i++) {
    const digit = positions[i];
    ctx.beginPath();
    ctx.arc(digit.x, digit.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = C.panel;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#dfe4ea";
    ctx.stroke();

    ctx.fillStyle = C.ink;
    setFont(ctx, radius * 1.05, 600);
    centerText(ctx, String(digit.value), digit.x, digit.y + 1);
  }

  drawPill(ctx, 10, 8, 86, 26, "目标 5", {
    bg: C.panel,
    border: C.line,
    color: C.muted,
    size: 13,
    weight: 600,
  });
}

// ---------------- 4. 倒序 / 镜像数字 ----------------

const MIRROR_REVERSE_DEMO = {
  display: "7 4 1",
  mirrored: false,
  task: "从右往左读，是哪一个？",
  options: ["1 4 7", "7 4 1", "4 1 7", "1 7 4"],
  correct: 0,
};

const MIRROR_MIRROR_DEMO = {
  display: "3 1 8",
  mirrored: true,
  task: "左右翻回来，是哪一个？",
  options: ["3 1 8", "8 1 3", "3 8 1", "1 3 8"],
  correct: 0,
};

function drawMirrorScene(ctx, width, height, local, demo) {
  const padX = width * 0.06;
  const cardY = height * 0.04;
  const cardH = height * 0.36;
  const cardW = width - padX * 2;

  roundRect(ctx, padX, cardY, cardW, cardH, 14);
  ctx.fillStyle = C.panel;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = C.line;
  ctx.stroke();

  const displaySize = Math.min(width * 0.16, cardH * 0.42);
  ctx.save();
  ctx.fillStyle = C.ink;
  setFont(ctx, displaySize, 700);
  if (demo.mirrored) {
    ctx.translate(width / 2, cardY + cardH * 0.42);
    ctx.scale(-1, 1);
    centerText(ctx, demo.display, 0, 0);
  } else {
    centerText(ctx, demo.display, width / 2, cardY + cardH * 0.42);
  }
  ctx.restore();

  ctx.fillStyle = C.muted;
  setFont(ctx, Math.max(11, Math.min(14, height * 0.06)), 500);
  centerText(ctx, demo.task, width / 2, cardY + cardH * 0.78);

  // 倒序 / 镜像的视觉提示：一条双向箭头
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = C.warm;
  ctx.lineWidth = 2;
  if (typeof ctx.setLineDash === "function") ctx.setLineDash([4, 4]);
  const arrowY = cardY + cardH + Math.max(10, height * 0.05);
  ctx.beginPath();
  ctx.moveTo(width * 0.32, arrowY);
  ctx.lineTo(width * 0.68, arrowY);
  ctx.stroke();
  if (typeof ctx.setLineDash === "function") ctx.setLineDash([]);
  ctx.restore();

  // 四个选项
  const optTop = cardY + cardH + Math.max(22, height * 0.1);
  const gap = width * 0.03;
  const optW = (cardW - gap) / 2;
  const optH = Math.max(26, (height - optTop - height * 0.04 - gap) / 2);
  const reveal = local > 950;
  for (let i = 0; i < demo.options.length; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = padX + col * (optW + gap);
    const y = optTop + row * (optH + gap);
    const correct = i === demo.correct;
    roundRect(ctx, x, y, optW, optH, Math.max(10, optH * 0.3));
    ctx.fillStyle = reveal && correct ? C.tint : C.panel;
    ctx.fill();
    ctx.lineWidth = reveal && correct ? 2 : 1;
    ctx.strokeStyle = reveal && correct ? C.primary : C.line;
    ctx.stroke();

    ctx.fillStyle = reveal && correct ? C.primary : C.ink;
    setFont(ctx, Math.min(optH * 0.42, width * 0.07), 600);
    centerText(ctx, demo.options[i], x + optW / 2, y + optH / 2 + 1);
  }
}

function drawMirror(ctx, width, height, t, variant) {
  // 拆成两个模块后，quick-test 每段演示只讲一种题型（3 秒）；
  // 专业模式仍是混合页，两幕各 3 秒（总 6 秒），看得清再开始。
  if (variant === "reverse") {
    drawMirrorScene(ctx, width, height, t, MIRROR_REVERSE_DEMO);
    return;
  }
  if (variant === "mirror") {
    drawMirrorScene(ctx, width, height, t, MIRROR_MIRROR_DEMO);
    return;
  }
  const firstHalf = t < DURATION_MS;
  drawMirrorScene(
    ctx,
    width,
    height,
    firstHalf ? t : t - DURATION_MS,
    firstHalf ? MIRROR_REVERSE_DEMO : MIRROR_MIRROR_DEMO
  );
}

// ---------------- 5. 镜像图形 ----------------

// 演示专用图形：刻意不在 figure-config 的图形库里，避免孩子先在演示里
// 见过某道真题的图形和答案。左右不对称，镜像后与自身可区分。
const DEMO_FIGURE = {
  id: "demo-only",
  name: "演示图形",
  ops: [
    { t: "line", p: [[22, 84], [48, 84], [48, 18]], width: 7 },
    {
      t: "poly",
      p: [[48, 18], [80, 27], [61, 39], [80, 51], [48, 51]],
      closed: true,
      fill: true,
    },
    { t: "line", p: [[36, 84], [36, 64]], width: 5 },
  ],
};

function drawFigure(ctx, width, height, t) {
  const stageW = width * 0.92;
  const stageH = Math.min(height * 0.66, stageW * 0.64);
  const sx = (width - stageW) / 2;
  const sy = height * 0.03;

  ctx.save();
  ctx.translate(sx, sy);
  drawStage(ctx, {
    width: stageW,
    height: stageH,
    leftFigure: DEMO_FIGURE,
    rightFigure: DEMO_FIGURE,
    rightTransform: "mirrorX",
  });
  ctx.restore();

  // 「是 / 否」两个按钮，后半段点亮「是」
  const reveal = t > 1500;
  const gap = width * 0.06;
  const btnW = (width - sx * 2 - gap) / 2;
  const btnH = Math.max(34, height * 0.13);
  const by = sy + stageH + Math.max(10, height * 0.05);
  const labels = ["是", "否"];
  for (let i = 0; i < labels.length; i++) {
    const x = sx + i * (btnW + gap);
    const active = reveal && i === 0;
    roundRect(ctx, x, by, btnW, btnH, Math.min(btnH / 2, 26));
    ctx.fillStyle = active ? C.primary : C.panel;
    ctx.fill();
    ctx.lineWidth = active ? 0 : 1;
    ctx.strokeStyle = C.line;
    if (!active) ctx.stroke();
    ctx.fillStyle = active ? "#ffffff" : C.ink;
    setFont(ctx, btnH * 0.42, 600);
    centerText(ctx, labels[i], x + btnW / 2, by + btnH / 2 + 1);
  }
}

// ---------------- 6. 镜像字符匹配 ----------------

function drawGlyphOption(ctx, x, y, w, h, option, active) {
  roundRect(ctx, x, y, w, h, Math.max(10, h * 0.16));
  ctx.fillStyle = active ? C.tint : C.panel;
  ctx.fill();
  ctx.lineWidth = active ? 2 : 1;
  ctx.strokeStyle = active ? C.primary : C.line;
  ctx.stroke();

  const size = h * 0.5;
  ctx.save();
  ctx.fillStyle = active ? C.primary : C.ink;
  setFont(ctx, size, 600);
  if (option.mirrored) {
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(-1, 1);
    centerText(ctx, option.char, 0, 1);
  } else {
    centerText(ctx, option.char, x + w / 2, y + h / 2 + 1);
  }
  ctx.restore();
}

function drawGlyph(ctx, width, height, t, variant) {
  const isMirror = variant === "mirror";
  const padX = width * 0.08;
  const cardW = width - padX * 2;
  const cardH = Math.min(height * 0.34, cardW * 0.42);
  const cardY = height * 0.04;

  // 标准字符卡
  roundRect(ctx, padX, cardY, cardW, cardH, 14);
  ctx.fillStyle = C.panel;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = C.line;
  ctx.stroke();

  drawPill(ctx, padX + 10, cardY + 8, 52, 22, "标准", {
    bg: C.tint,
    border: "none",
    color: C.primary,
    size: 12,
    weight: 600,
  });
  ctx.fillStyle = C.ink;
  setFont(ctx, cardH * 0.62, 700);
  centerText(ctx, "R", width / 2, cardY + cardH * 0.58);

  // 指令
  ctx.fillStyle = C.muted;
  setFont(ctx, Math.max(11, Math.min(14, height * 0.06)), 500);
  centerText(
    ctx,
    isMirror ? "找镜像 · 左右翻转" : "找正像 · 字符相同",
    width / 2,
    cardY + cardH + height * 0.06
  );

  // 2 × 2 候选
  const reveal = t > 1500;
  const options = [
    { char: "R", mirrored: false },
    { char: "R", mirrored: true },
    { char: "P", mirrored: false },
    { char: "F", mirrored: false },
  ];
  const correctIndex = isMirror ? 1 : 0;
  const gap = width * 0.04;
  const optW = (cardW - gap) / 2;
  const top = cardY + cardH + height * 0.12;
  const optH = Math.max(38, (height - top - height * 0.05 - gap) / 2);
  for (let i = 0; i < options.length; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = padX + col * (optW + gap);
    const y = top + row * (optH + gap);
    drawGlyphOption(
      ctx,
      x,
      y,
      optW,
      optH,
      options[i],
      reveal && i === correctIndex
    );
  }
}

// ---------------- 入口 ----------------

function drawFallback(ctx, width, height) {
  ctx.fillStyle = C.faint;
  setFont(ctx, Math.min(width, height) * 0.08, 600);
  centerText(ctx, "看一遍演示", width / 2, height / 2);
}

// 演示时长：单一题型 3 秒；倒序 + 镜像的混合演示要两幕，共 6 秒。
function durationFor(type, variant) {
  if (type === "digit-mirror" && !variant) return DURATION_MS * 2;
  return DURATION_MS;
}

/**
 * 画演示动画的某一帧。
 * @param {object} ctx 2d context
 * @param {string} type 模块类型（quick-test-config 的 MODULES[].type）
 * @param {number} width CSS 像素宽度
 * @param {number} height CSS 像素高度
 * @param {number} elapsed 从演示开始经过的毫秒数，自动夹在 [0, DURATION_MS]
 * @param {string} [variant] 可选变体：glyph-mirror 用 "mirror" 演示找镜像指令
 */
function drawFrame(ctx, type, width, height, elapsed, variant) {
  if (!ctx || !width || !height) return;
  const duration = durationFor(type, variant);
  const t = clamp(Number(elapsed) || 0, 0, duration);

  ctx.save();
  ctx.clearRect(0, 0, width, height);
  roundRect(ctx, 0.5, 0.5, width - 1, height - 1, 18);
  ctx.fillStyle = C.bg;
  ctx.fill();

  if (type === "digit-read") drawDigitRead(ctx, width, height, t);
  else if (type === "digit-read-enhanced")
    drawDigitReadEnhanced(ctx, width, height, t);
  else if (type === "track-click") drawTrack(ctx, width, height, t);
  else if (type === "digit-mirror")
    drawMirror(ctx, width, height, t, variant);
  else if (type === "figure-mirror") drawFigure(ctx, width, height, t);
  else if (type === "glyph-mirror")
    drawGlyph(ctx, width, height, t, variant);
  else drawFallback(ctx, width, height);

  ctx.restore();
}

module.exports = {
  DURATION_MS,
  TYPES,
  TIPS,
  tipFor,
  durationFor,
  drawFrame,
};
// utils/figure-draw.js
// 镜像图形判断的 canvas 绘制工具。只依赖传入的 2d context，不引用 wx API，
// 便于在 Node 冒烟测试中用假 context 驱动。

const INK = "#24312d";
const PANEL_BG = "#f8f9fb";
const PANEL_BORDER = "#e6e9ee";
const LABEL = "#9aa1a9";

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arc(x + w - radius, y + radius, radius, -Math.PI / 2, 0);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arc(x + w - radius, y + h - radius, radius, 0, Math.PI / 2);
  ctx.lineTo(x + radius, y + h);
  ctx.arc(x + radius, y + h - radius, radius, Math.PI / 2, Math.PI);
  ctx.lineTo(x, y + radius);
  ctx.arc(x + radius, y + radius, radius, Math.PI, (Math.PI * 3) / 2);
  ctx.closePath();
}

function applyTransform(ctx, transform) {
  if (transform === "mirrorX") ctx.scale(-1, 1);
  else if (transform === "mirrorY") ctx.scale(1, -1);
  else if (transform === "rotate180") ctx.scale(-1, -1);
}

function strokePath(ctx, points, width) {
  if (!points || points.length < 2) return;
  ctx.lineWidth = width || 3.4;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i][0], points[i][1]);
  }
  ctx.stroke();
}

function drawOps(ctx, ops) {
  (ops || []).forEach(function (op) {
    if (!op) return;
    if (op.t === "poly") {
      const points = op.p || [];
      if (points.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i][0], points[i][1]);
      }
      ctx.closePath();
      if (op.fill) {
        ctx.fillStyle = INK;
        ctx.fill();
      } else {
        ctx.lineWidth = op.width || 3.4;
        ctx.strokeStyle = INK;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.stroke();
      }
    } else if (op.t === "line") {
      ctx.strokeStyle = INK;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      strokePath(ctx, op.p, op.width);
    } else if (op.t === "circle") {
      ctx.beginPath();
      ctx.arc(op.c[0], op.c[1], op.r, 0, Math.PI * 2);
      if (op.fill) {
        ctx.fillStyle = INK;
        ctx.fill();
      } else {
        ctx.lineWidth = op.width || 3;
        ctx.strokeStyle = INK;
        ctx.stroke();
      }
    } else if (op.t === "text") {
      ctx.fillStyle = INK;
      ctx.font =
        "700 " +
        (op.size || 80) +
        'px "PingFang SC", "Helvetica Neue", Arial, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(op.s, op.x == null ? 50 : op.x, op.y == null ? 52 : op.y);
    }
  });
}

// 把图形绘制到指定矩形，transform 为 same / mirrorX / mirrorY / rotate180
function drawFigure(ctx, figure, box, transform) {
  if (!figure || !box) return;
  const size = Math.min(box.width, box.height);
  const scale = size / 100;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  ctx.save();
  ctx.translate(cx, cy);
  applyTransform(ctx, transform);
  ctx.scale(scale, scale);
  ctx.translate(-50, -50);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  drawOps(ctx, figure.ops);
  ctx.restore();
}

function drawPanel(ctx, panel, label, figure, transform) {
  roundRect(ctx, panel.x, panel.y, panel.width, panel.height, 14);
  ctx.fillStyle = PANEL_BG;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = PANEL_BORDER;
  ctx.stroke();

  if (label) {
    ctx.fillStyle = LABEL;
    ctx.font = '500 12px "PingFang SC", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(label, panel.x + panel.width / 2, panel.y + 10);
  }

  if (!figure) {
    ctx.fillStyle = "#dfe3e8";
    ctx.font = '700 54px "PingFang SC", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("?", panel.x + panel.width / 2, panel.y + panel.height / 2 + 4);
    return;
  }

  const top = panel.y + 30;
  const box = {
    x: panel.x + 8,
    y: top,
    width: panel.width - 16,
    height: panel.height - 38,
  };
  drawFigure(ctx, figure, box, transform);
}

function drawStage(ctx, options) {
  const width = options.width;
  const height = options.height;
  const left = options.leftFigure;
  const right = options.rightFigure;
  const transform = options.rightTransform || "same";

  ctx.clearRect(0, 0, width, height);

  const pad = 8;
  const gap = 12;
  const panelWidth = (width - pad * 2 - gap) / 2;
  const panelHeight = height - pad * 2;

  drawPanel(
    ctx,
    { x: pad, y: pad, width: panelWidth, height: panelHeight },
    "左",
    left,
    "same"
  );
  drawPanel(
    ctx,
    {
      x: pad + panelWidth + gap,
      y: pad,
      width: panelWidth,
      height: panelHeight,
    },
    "右",
    right,
    transform
  );
}

// 倒计时直接画在 canvas 上：canvas 是原生组件，普通 view 覆盖层可能被其遮挡
function drawCountdown(ctx, options) {
  const width = options.width;
  const height = options.height;
  const text = options.text == null ? "3" : String(options.text);
  const isStart = text.length > 1;

  ctx.clearRect(0, 0, width, height);

  const pad = 8;
  roundRect(ctx, pad, pad, width - pad * 2, height - pad * 2, 14);
  ctx.fillStyle = PANEL_BG;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = PANEL_BORDER;
  ctx.stroke();

  const cx = width / 2;
  const cy = height / 2;
  const numberSize = Math.min(width * 0.24, height * 0.42);
  const labelSize = Math.max(11, Math.min(15, height * 0.07));
  const hintSize = Math.max(11, Math.min(14, height * 0.065));

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = "#6b7280";
  ctx.font = "500 " + labelSize + 'px "PingFang SC", sans-serif';
  ctx.fillText("准备", cx, cy - numberSize * 0.66);

  ctx.fillStyle = "#2e7d6b";
  const displaySize = isStart ? numberSize * 0.64 : numberSize;
  ctx.font =
    "700 " + displaySize + 'px "PingFang SC", "Helvetica Neue", sans-serif';
  ctx.fillText(text, cx, cy - numberSize * 0.04);

  ctx.fillStyle = "#9aa1a9";
  ctx.font = "500 " + hintSize + 'px "PingFang SC", sans-serif';
  ctx.fillText("看到「开始」后作答", cx, cy + numberSize * 0.66);
}

module.exports = {
  drawStage,
  drawCountdown,
  drawFigure,
  roundRect,
};
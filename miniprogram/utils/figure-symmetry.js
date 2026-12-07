// utils/figure-symmetry.js
// 镜像图形判断：几何层面的左右对称自检。
//
// 判据：把图形按 x' = 100 - x 镜像后，与原图逐点比较最远距离。
// 完全左右对称的图形（如“大”字形）该误差约为 0——此时「左右镜像」与「完全相同」
// 呈现出的图像一模一样，题目没有唯一正确答案，必须从图形库中剔除。
//
// 只检查 poly / line / circle 三种几何操作；text 操作无法在没有字体的环境下比对，
// 视为不对称（当前字母数字库 R J G F P Q b d p q 2 5 7 均为左右不对称字符）。

const GRID = 100;
const SAMPLE_STEP = 1; // 采样步长（100 坐标系内的单位）
const MIN_LEFT_RIGHT_ERROR = 4; // 低于该值视为「镜像后看起来一样」，属于无效图形

function sampleOpPoints(op) {
  const points = [];
  if (!op) return points;

  if (op.t === "poly" || op.t === "line") {
    const list = op.p || [];
    if (list.length < 2) return points;
    const closed = op.t === "poly" || !!op.closed;
    const edgeCount = closed ? list.length : list.length - 1;
    for (let i = 0; i < edgeCount; i++) {
      const a = list[i];
      const b = list[(i + 1) % list.length];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const steps = Math.max(1, Math.round(Math.sqrt(dx * dx + dy * dy) / SAMPLE_STEP));
      for (let k = 0; k < steps; k++) {
        points.push([a[0] + (dx * k) / steps, a[1] + (dy * k) / steps]);
      }
    }
    points.push(list[list.length - 1]);
  } else if (op.t === "circle") {
    const r = op.r || 0;
    const steps = Math.max(16, Math.round((2 * Math.PI * r) / SAMPLE_STEP));
    for (let k = 0; k < steps; k++) {
      const angle = (k / steps) * Math.PI * 2;
      points.push([
        op.c[0] + Math.cos(angle) * r,
        op.c[1] + Math.sin(angle) * r,
      ]);
    }
  }
  return points;
}

function sampleFigure(figure) {
  const points = [];
  let uncheckable = false;
  ((figure && figure.ops) || []).forEach(function (op) {
    if (op && op.t === "text") {
      uncheckable = true;
      return;
    }
    const part = sampleOpPoints(op);
    for (let i = 0; i < part.length; i++) points.push(part[i]);
  });
  return { points: points, uncheckable: uncheckable };
}

// 每个点到另一组点的最近距离中的最大值
function farthestNearest(from, to) {
  let farthest = 0;
  for (let i = 0; i < from.length; i++) {
    const p = from[i];
    let best = Infinity;
    for (let j = 0; j < to.length; j++) {
      const dx = p[0] - to[j][0];
      const dy = p[1] - to[j][1];
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    if (best > farthest) farthest = best;
  }
  return Math.sqrt(farthest);
}

// 左右镜像误差：0 表示完全左右对称，数值越大越不对称
// 图形对象是静态的，结果按对象缓存，避免每次出题重复计算。
const errorCache = typeof WeakMap === "function" ? new WeakMap() : null;

function leftRightMirrorError(figure) {
  if (!figure) return 0;
  if (errorCache && errorCache.has(figure)) return errorCache.get(figure);

  const sample = sampleFigure(figure);
  let result;
  if (!sample.points.length) {
    result = sample.uncheckable ? Infinity : 0;
  } else {
    const mirrored = sample.points.map(function (p) {
      return [GRID - p[0], p[1]];
    });
    const forward = farthestNearest(sample.points, mirrored);
    const backward = farthestNearest(mirrored, sample.points);
    result = Math.max(forward, backward);
  }

  if (errorCache) errorCache.set(figure, result);
  return result;
}

// 镜像后是否与原图“看起来一样”（此时镜像题与相同题无法区分）
function isLeftRightAmbiguous(figure, minError) {
  const threshold = minError == null ? MIN_LEFT_RIGHT_ERROR : minError;
  return leftRightMirrorError(figure) < threshold;
}

module.exports = {
  GRID,
  MIN_LEFT_RIGHT_ERROR,
  leftRightMirrorError,
  isLeftRightAmbiguous,
  sampleFigure,
};
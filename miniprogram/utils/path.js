// utils/path.js
// 把一组控制点展开成 Catmull-Rom 曲线，并建立弧长索引，用于匀速取点。
// 纯函数、无小程序 API 依赖，可在 Node 中直接测试。

function crPoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x =
    0.5 *
    (2 * p1.x +
      (-p0.x + p2.x) * t +
      (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
      (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
  const y =
    0.5 *
    (2 * p1.y +
      (-p0.y + p2.y) * t +
      (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
      (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
  return { x, y };
}

function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * @param {{x:number,y:number}[]} points 控制点（已按目标坐标系缩放）
 * @param {boolean} closed 是否闭合
 * @param {number} [samplesPerSegment] 每段采样数
 */
function buildPath(points, closed, samplesPerSegment) {
  if (!points || points.length < 2) {
    throw new Error("path needs at least 2 points");
  }
  const segSamples = samplesPerSegment || 24;
  const n = points.length;
  const sampled = [];
  const segCount = closed ? n : n - 1;

  for (let i = 0; i < segCount; i++) {
    const p0 = closed ? points[(i - 1 + n) % n] : points[Math.max(i - 1, 0)];
    const p1 = points[i % n];
    const p2 = points[(i + 1) % n];
    const p3 = closed
      ? points[(i + 2) % n]
      : points[Math.min(i + 2, n - 1)];
    for (let s = 0; s < segSamples; s++) {
      sampled.push(crPoint(p0, p1, p2, p3, s / segSamples));
    }
  }
  sampled.push(
    closed
      ? { x: sampled[0].x, y: sampled[0].y }
      : { x: points[n - 1].x, y: points[n - 1].y }
  );

  // 去掉重合点，避免零长度区间
  const pts = [sampled[0]];
  for (let i = 1; i < sampled.length; i++) {
    if (distance(sampled[i], pts[pts.length - 1]) > 0.01) {
      pts.push(sampled[i]);
    }
  }

  const cumulative = [0];
  for (let i = 1; i < pts.length; i++) {
    cumulative.push(cumulative[i - 1] + distance(pts[i - 1], pts[i]));
  }
  const length = cumulative[cumulative.length - 1];

  function pointAt(d) {
    if (length <= 0) {
      return { x: pts[0].x, y: pts[0].y, angle: 0 };
    }
    let target = d % length;
    if (target < 0) target += length;

    let lo = 0;
    let hi = cumulative.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid] <= target) lo = mid;
      else hi = mid;
    }
    const segLen = cumulative[hi] - cumulative[lo];
    const r = segLen > 0 ? (target - cumulative[lo]) / segLen : 0;
    const a = pts[lo];
    const b = pts[hi];
    return {
      x: a.x + (b.x - a.x) * r,
      y: a.y + (b.y - a.y) * r,
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  }

  return {
    length,
    closed: !!closed,
    points: pts,
    cumulative,
    pointAt,
  };
}

module.exports = { buildPath };
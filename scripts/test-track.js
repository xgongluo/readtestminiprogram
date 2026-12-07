// scripts/test-track.js
// 纯函数自测：node scripts/test-track.js
// 覆盖路径弧长取点与追踪指标（点击模式 / 跟随模式）。

const assert = require("assert");
const { buildPath } = require("../miniprogram/utils/path");
const { createTracker } = require("../miniprogram/utils/track-metrics");
const {
  followOffsetPx,
  cursorFromTouch,
} = require("../miniprogram/utils/track-input");
const { LEVELS } = require("../miniprogram/utils/track-config");

let passed = 0;

function caseRun(name, fn) {
  try {
    fn();
    passed += 1;
    console.log("ok   " + name);
  } catch (err) {
    console.error("FAIL " + name);
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  }
}

function near(actual, expected, tolerance, message) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    message + " (actual=" + actual + ", expected=" + expected + ")"
  );
}

caseRun("path: 闭合正方形长度与首尾一致", function () {
  const path = buildPath(
    [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ],
    true,
    16
  );
  assert.ok(path.length > 350 && path.length < 450, "length=" + path.length);
  const a = path.pointAt(0);
  const b = path.pointAt(path.length);
  near(a.x, b.x, 1e-6, "closed path start/end x");
  near(a.y, b.y, 1e-6, "closed path start/end y");
});

caseRun("path: 直线中点", function () {
  const path = buildPath(
    [
      { x: 0, y: 50 },
      { x: 100, y: 50 },
    ],
    false,
    16
  );
  near(path.length, 100, 0.5, "line length");
  const mid = path.pointAt(50);
  near(mid.x, 50, 0.5, "mid x");
  near(mid.y, 50, 0.5, "mid y");
});

caseRun("metrics: 点击模式四项指标", function () {
  const tracker = createTracker({
    answerMode: "tap",
    gapThresholdMs: 1000,
    targetRadiusPx: 20,
  });
  tracker.start(0);
  tracker.tap(500, 4, "hit");
  tracker.tap(1300, 6, "hit");
  tracker.tap(2100, 8, "hit");
  tracker.tap(2150, 50, "distractor");
  tracker.tap(2200, 60, "empty");
  const r = tracker.finish(4000);

  assert.strictEqual(r.hitCount, 3);
  assert.strictEqual(r.missCount, 2);
  assert.strictEqual(r.missDistractorCount, 1);
  assert.strictEqual(r.emptyTapCount, 1);
  near(r.hitRate, 0.6, 1e-6, "hitRate");
  near(r.missRate, 0.4, 1e-6, "missRate");

  near(r.meanDeviationPx, 6, 1e-6, "mean deviation");
  near(r.medianDeviationPx, 6, 1e-6, "median deviation");
  near(r.maxDeviationPx, 8, 1e-6, "max deviation");

  near(r.firstCaptureMs, 500, 0, "first capture");
  near(r.meanHitIntervalMs, 800, 0, "mean hit interval");

  assert.strictEqual(r.interruptionCount, 1);
  near(r.interruptionMs, 1900, 0, "interruption ms");
  near(r.longestGapMs, 1900, 0, "longest gap");
  assert.strictEqual(r.directionLagMs, null);
});

caseRun("metrics: 命中间隔超过阈值算中断", function () {
  const tracker = createTracker({
    answerMode: "tap",
    gapThresholdMs: 1000,
    targetRadiusPx: 20,
  });
  tracker.start(0);
  tracker.tap(500, 3, "hit");
  tracker.tap(2600, 3, "hit");
  const r = tracker.finish(2600);
  assert.strictEqual(r.interruptionCount, 1);
  near(r.interruptionMs, 2100, 0, "gap ms");
});

caseRun("metrics: 换向反应", function () {
  const tracker = createTracker({
    answerMode: "tap",
    gapThresholdMs: 1000,
    targetRadiusPx: 20,
  });
  tracker.start(0);
  tracker.directionChange(1000);
  tracker.tap(1400, 3, "hit");
  tracker.tap(2400, 3, "hit");
  const r = tracker.finish(2400);
  near(r.directionLagMs, 400, 0, "direction lag");
});

caseRun("metrics: 跟随模式中断与覆盖率", function () {
  const tracker = createTracker({
    answerMode: "follow",
    gapThresholdMs: 1000,
    targetRadiusPx: 20,
  });
  tracker.start(0);
  let frames = 0;
  let onTargetFrames = 0;
  for (let t = 0; t <= 3000; t += 50) {
    const off = t >= 1000 && t < 1400;
    const target = { x: t * 0.1, y: 100 };
    const pointer = off ? { x: target.x + 60, y: target.y } : target;
    tracker.frame(t, {
      contact: true,
      onTarget: !off,
      dist: off ? 60 : 0,
      pointer: pointer,
      target: target,
    });
    frames += 1;
    if (!off) onTargetFrames += 1;
  }
  const r = tracker.finish(3000);

  assert.strictEqual(r.interruptionCount, 1);
  near(r.interruptionMs, 400, 20, "off ms");
  near(r.coverage, onTargetFrames / frames, 1e-3, "coverage");
  assert.ok(r.meanTrackingErrorPx > 0, "tracking error should be > 0");
});

caseRun("metrics: 跟随滞后约 200ms", function () {
  const tracker = createTracker({
    answerMode: "follow",
    gapThresholdMs: 1000,
    targetRadiusPx: 20,
  });
  tracker.start(0);
  for (let t = 0; t <= 3000; t += 50) {
    const target = { x: t, y: 100 };
    tracker.frame(t, {
      contact: true,
      onTarget: true,
      dist: 200,
      pointer: { x: t - 200, y: 100 },
      target: target,
    });
  }
  const r = tracker.finish(3000);
  near(r.lagMs, 200, 50, "lag");
});

caseRun("metrics: 无操作时不产生 NaN", function () {
  const tracker = createTracker({
    answerMode: "tap",
    gapThresholdMs: 1000,
    targetRadiusPx: 20,
  });
  tracker.start(0);
  const r = tracker.finish(1500);
  assert.strictEqual(r.hitCount, 0);
  assert.strictEqual(r.firstCaptureMs, null);
  assert.strictEqual(r.meanDeviationPx, null);
  assert.strictEqual(r.interruptionCount, 0);
});

caseRun("input: 跟随光标偏移按画布宽度缩放并夹取", function () {
  assert.strictEqual(followOffsetPx(351), 53);
  assert.strictEqual(followOffsetPx(200), 48, "低于下限取 48");
  assert.strictEqual(followOffsetPx(1000), 72, "高于上限取 72");
  assert.strictEqual(followOffsetPx(0), followOffsetPx(375), "非法宽度回退");
  assert.strictEqual(followOffsetPx("x"), followOffsetPx(375), "非法宽度回退");
  assert.strictEqual(followOffsetPx(NaN), followOffsetPx(375), "NaN 回退");
});

caseRun("input: 触点向上偏移为光标并夹取在画布内", function () {
  const size = { width: 351, height: 410 };
  assert.deepStrictEqual(cursorFromTouch({ x: 100, y: 200 }, 49, size), {
    x: 100,
    y: 151,
  });
  assert.deepStrictEqual(cursorFromTouch({ x: 100, y: 20 }, 49, size), {
    x: 100,
    y: 0,
  }, "上沿夹取");
  assert.deepStrictEqual(cursorFromTouch({ x: -5, y: 900 }, 49, size), {
    x: 0,
    y: 410,
  }, "四周夹取");
  assert.deepStrictEqual(cursorFromTouch({ x: 10, y: 10 }, 0, size), {
    x: 10,
    y: 10,
  }, "点击模式不偏移");
  assert.deepStrictEqual(cursorFromTouch({ x: 10, y: 10 }, 49, {}), {
    x: 10,
    y: -39,
  }, "未知画布尺寸时不夹取");
});

caseRun("input: 各画布宽度下跟随触点在画布内可达", function () {
  // 画布高宽比与 pages/track-click/index.wxss 一致（820rpx / 702rpx）
  const RATIO = 820 / 702;
  [300, 351, 414, 718].forEach(function (width) {
    const height = width * RATIO;
    const offset = followOffsetPx(width);
    LEVELS.forEach(function (level) {
      const ys = level.points.map(function (p) {
        return p[1];
      });
      const minY = Math.min.apply(null, ys) * height;
      const maxY = Math.max.apply(null, ys) * height;
      assert.ok(
        minY + offset >= 0 && maxY + offset <= height,
        "level " +
          level.id +
          " width " +
          width +
          " 触点范围 [" +
          (minY + offset).toFixed(1) +
          ", " +
          (maxY + offset).toFixed(1) +
          "] 超出画布高 " +
          height.toFixed(1)
      );
    });
  });
});

console.log("\n" + passed + " checks passed");
// utils/track-motion.js
// 动态数字追踪的换向调度。纯函数，无小程序 API 依赖，可在 Node 中测试。
//
// 为了让折返位置不固定：
// 1. 每次换向的间隔在 reverseEveryMs 的 [MIN, MAX] 倍之间随机；
// 2. 到达换向时刻时有一定概率跳过本次换向，继续向前一小段
//    （[EXTEND_MIN, EXTEND_MAX] 倍基准间隔）再折返。
// 因此数字常常在原定折返点之后继续前进一段才掉头，偶尔连续跳过则会走得更远。

const {
  REVERSE_INTERVAL_MIN_RATIO,
  REVERSE_INTERVAL_MAX_RATIO,
  REVERSE_SKIP_CHANCE,
  REVERSE_EXTEND_MIN_RATIO,
  REVERSE_EXTEND_MAX_RATIO,
} = require("./track-config");

function normalizedBase(baseMs) {
  return typeof baseMs === "number" && isFinite(baseMs) && baseMs > 0
    ? baseMs
    : 0;
}

function randomRatio(minRatio, maxRatio, rng) {
  const random = typeof rng === "function" ? rng : Math.random;
  return minRatio + random() * (maxRatio - minRatio);
}

function delayWithRatios(baseMs, minRatio, maxRatio, rng) {
  const base = normalizedBase(baseMs);
  if (!base) return 0;
  return Math.round(base * randomRatio(minRatio, maxRatio, rng));
}

// 下一次换向距当前时刻的间隔（ms）
function nextReverseDelay(baseMs, rng) {
  return delayWithRatios(
    baseMs,
    REVERSE_INTERVAL_MIN_RATIO,
    REVERSE_INTERVAL_MAX_RATIO,
    rng
  );
}

// 跳过换向时，继续向前多走的时长（ms）
function nextReverseExtendDelay(baseMs, rng) {
  return delayWithRatios(
    baseMs,
    REVERSE_EXTEND_MIN_RATIO,
    REVERSE_EXTEND_MAX_RATIO,
    rng
  );
}

// 本次到达换向时刻是否真的换向（跳过时数字继续向前）
function shouldFlipDirection(rng, skipChance) {
  const random = typeof rng === "function" ? rng : Math.random;
  const chance =
    typeof skipChance === "number" && skipChance >= 0 && skipChance <= 1
      ? skipChance
      : REVERSE_SKIP_CHANCE;
  return random() >= chance;
}

module.exports = {
  nextReverseDelay,
  nextReverseExtendDelay,
  shouldFlipDirection,
};
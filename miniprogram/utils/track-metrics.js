// utils/track-metrics.js
// 动态数字追踪点击的指标计算。纯逻辑，无小程序 API 依赖，可在 Node 中测试。
//
// 时间单位统一为 ms（相对本次试次开始的毫秒数），距离单位为 CSS px。
// 点击模式与跟随模式共用同一套报告字段，不适用的字段返回 null。

function round(value, digits) {
  if (value == null || !isFinite(value)) return null;
  const base = Math.pow(10, digits == null ? 0 : digits);
  return Math.round(value * base) / base;
}

function median(values) {
  if (!values.length) return null;
  const sorted = values.slice().sort(function (a, b) {
    return a - b;
  });
  const mid = sorted.length >> 1;
  return sorted.length % 2
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function mean(values) {
  if (!values.length) return null;
  return values.reduce(function (sum, v) {
    return sum + v;
  }, 0) / values.length;
}

/**
 * @param {object} config
 * @param {'tap'|'follow'} config.answerMode
 * @param {number} config.gapThresholdMs 点击模式判定“追踪中断”的间隔阈值
 * @param {number} [config.targetRadiusPx] 目标半径，用于跟随模式离靶判定
 */
function createTracker(config) {
  const cfg = config || {};
  const answerMode = cfg.answerMode === "follow" ? "follow" : "tap";
  const gapThreshold =
    typeof cfg.gapThresholdMs === "number" ? cfg.gapThresholdMs : 1200;
  const radius = cfg.targetRadiusPx || 20;

  const state = {
    startTs: null,
    endTs: null,

    hits: [],
    deviations: [],
    missCount: 0,
    missDistractorCount: 0,
    emptyTapCount: 0,

    directionChanges: [],
    directionLags: [],

    // 跟随模式
    frameCount: 0,
    contactFrames: 0,
    onTargetFrames: 0,
    errorSum: 0,
    offStart: null,
    offCounted: false,
    offEpisodes: 0,
    offMs: 0,
    samples: [], // {t, px, py, tx, ty, onTarget}
    lastSampleTs: -Infinity,
  };

  function trackOff(ts, isOff) {
    if (isOff) {
      if (state.offStart == null) state.offStart = ts;
      else if (!state.offCounted && ts - state.offStart > 200) {
        state.offCounted = true;
        state.offEpisodes += 1;
      }
    } else if (state.offStart != null) {
      if (state.offCounted) state.offMs += ts - state.offStart;
      state.offStart = null;
      state.offCounted = false;
    }
  }

  function tap(ts, deviationPx, kind) {
    const dev = typeof deviationPx === "number" && isFinite(deviationPx)
      ? deviationPx
      : 0;
    if (kind === "hit") {
      state.hits.push(ts);
      state.deviations.push(dev);
    } else if (kind === "distractor") {
      state.missCount += 1;
      state.missDistractorCount += 1;
    } else {
      state.missCount += 1;
      state.emptyTapCount += 1;
    }
  }

  function frame(ts, info) {
    if (answerMode !== "follow" || !info) return;
    state.frameCount += 1;

    const contact = !!info.contact;
    const onTarget = contact && !!info.onTarget;
    const dist = typeof info.dist === "number" ? info.dist : 0;

    if (contact) {
      state.contactFrames += 1;
      state.errorSum += dist;
      if (onTarget) state.onTargetFrames += 1;
    }
    trackOff(ts, !onTarget);

    // 10Hz 采样，供滞后互相关使用
    if (
      contact &&
      info.pointer &&
      info.target &&
      ts - state.lastSampleTs >= 100
    ) {
      state.lastSampleTs = ts;
      if (state.samples.length < 800) {
        state.samples.push({
          t: ts,
          px: info.pointer.x,
          py: info.pointer.y,
          tx: info.target.x,
          ty: info.target.y,
          onTarget: onTarget,
        });
      }
    }
  }

  function directionChange(ts) {
    state.directionChanges.push(ts);
  }

  // 点击模式：命中间隔构成“追踪中断”
  function tapInterruptions(duration) {
    const hits = state.hits;
    if (!hits.length) {
      return { count: 0, ms: 0, longest: 0 };
    }
    let count = 0;
    let total = 0;
    let longest = 0;
    for (let i = 1; i < hits.length; i++) {
      const gap = hits[i] - hits[i - 1];
      if (gap > gapThreshold) {
        count += 1;
        total += gap;
        if (gap > longest) longest = gap;
      }
    }
    const tail = duration - hits[hits.length - 1];
    if (tail > gapThreshold) {
      count += 1;
      total += tail;
      if (tail > longest) longest = tail;
    }
    return { count: count, ms: total, longest: longest };
  }

  function followInterruptions(duration) {
    let ms = state.offMs;
    let count = state.offEpisodes;
    let longest = 0;

    // 未闭合的离靶段结算到试次结束
    if (state.offStart != null) {
      const len = duration - state.offStart;
      if (state.offCounted) {
        ms += len;
        if (len > longest) longest = len;
      } else if (len > 200) {
        count += 1;
        ms += len;
        if (len > longest) longest = len;
      }
    }

    // 已知段里最长的一段：从 episode 结束时间反推比较麻烦，退化为最大连续离靶时长
    if (state.samples.length > 1) {
      let runStart = null;
      let prevT = null;
      for (let i = 0; i < state.samples.length; i++) {
        const s = state.samples[i];
        if (!s.onTarget) {
          if (runStart == null) runStart = s.t;
          prevT = s.t;
        } else if (runStart != null) {
          const run = prevT - runStart;
          if (run > longest) longest = run;
          runStart = null;
        }
      }
      if (runStart != null && prevT != null) {
        const run = prevT - runStart;
        if (run > longest) longest = run;
      }
    }

    return { count: count, ms: ms, longest: longest };
  }

  function computeLag() {
    const samples = state.samples;
    const usable = samples.filter(function (s) {
      return s.onTarget;
    });
    if (usable.length < 8) return null;

    const lags = [];
    for (let lag = -400; lag <= 400; lag += 50) lags.push(lag);

    let best = null;
    for (let k = 0; k < lags.length; k++) {
      const lag = lags[k];
      let sum = 0;
      let n = 0;
      for (let i = 0; i < usable.length; i++) {
        const s = usable[i];
        const wantT = s.t - lag;
        let nearest = null;
        for (let j = 0; j < samples.length; j++) {
          const sj = samples[j];
          const dt = Math.abs(sj.t - wantT);
          if (dt <= 60 && (!nearest || dt < nearest.dt)) {
            nearest = { dt: dt, sample: sj };
          }
        }
        if (!nearest) continue;
        const dx = s.px - nearest.sample.tx;
        const dy = s.py - nearest.sample.ty;
        sum += Math.sqrt(dx * dx + dy * dy);
        n += 1;
      }
      if (n < 5) continue;
      const err = sum / n;
      if (!best || err < best.err) best = { lag: lag, err: err };
    }
    return best ? best.lag : null;
  }

  function finish(ts) {
    const duration = Math.max(0, ts - (state.startTs == null ? 0 : state.startTs));
    const hitCount = state.hits.length;
    const missCount = state.missCount;
    const totalTaps = hitCount + missCount;

    let interruptions;
    if (answerMode === "follow") {
      interruptions = followInterruptions(duration);
    } else {
      interruptions = tapInterruptions(duration);
    }

    const intervals = [];
    for (let i = 1; i < state.hits.length; i++) {
      intervals.push(state.hits[i] - state.hits[i - 1]);
    }

    const directionLags = [];
    for (let i = 0; i < state.directionChanges.length; i++) {
      const changedAt = state.directionChanges[i];
      for (let j = 0; j < state.hits.length; j++) {
        const lag = state.hits[j] - changedAt;
        if (lag > 0 && lag <= 2000) {
          directionLags.push(lag);
          break;
        }
      }
    }

    return {
      answerMode: answerMode,
      durationMs: Math.round(duration),

      hitCount: hitCount,
      missCount: missCount,
      missDistractorCount: state.missDistractorCount,
      emptyTapCount: state.emptyTapCount,
      hitRate: totalTaps ? round(hitCount / totalTaps, 4) : null,
      missRate: totalTaps ? round(missCount / totalTaps, 4) : null,

      meanDeviationPx: round(mean(state.deviations), 1),
      medianDeviationPx: round(median(state.deviations), 1),
      maxDeviationPx: round(
        state.deviations.length ? Math.max.apply(null, state.deviations) : null,
        1
      ),

      firstCaptureMs:
        hitCount > 0 ? Math.round(state.hits[0] - state.startTs) : null,
      meanHitIntervalMs: round(mean(intervals), 0),
      directionLagMs: round(mean(directionLags), 0),

      interruptionCount: interruptions.count,
      interruptionMs: Math.round(interruptions.ms),
      longestGapMs: Math.round(interruptions.longest),

      meanTrackingErrorPx: state.contactFrames
        ? round(state.errorSum / state.contactFrames, 1)
        : null,
      coverage: state.frameCount
        ? round(state.onTargetFrames / state.frameCount, 4)
        : null,
      lagMs: answerMode === "follow" ? computeLag() : null,

      frameCount: state.frameCount,
      contactFrames: state.contactFrames,
    };
  }

  return {
    start: function (ts) {
      state.startTs = typeof ts === "number" ? ts : 0;
      return state.startTs;
    },
    tap: tap,
    frame: frame,
    directionChange: directionChange,
    finish: finish,
  };
}

module.exports = { createTracker, median, mean, round };
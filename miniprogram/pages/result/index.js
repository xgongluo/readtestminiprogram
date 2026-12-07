// pages/result/index.js
// 展示本次评估结果。当前版本不落库，结果仅从 globalData 读取。
// 支持数字顺序点击（schulte）、数字快速阅读增强版（digit-read-enhanced）、
// 动态数字追踪点击（track-click）、倒序 / 镜像数字阅读（digit-mirror）、
// 镜像图形判断（figure-mirror）与镜像数字 / 字母匹配（glyph-mirror）。

const { TYPE_TEXT } = require("../../utils/mirror-config");
const { ERROR_TEXT } = require("../../utils/figure-config");
const { ERROR_TEXT: GLYPH_ERROR_TEXT } = require("../../utils/glyph-mirror-config");
const {
  ERROR_TEXT: ENHANCED_ERROR_TEXT,
} = require("../../utils/digit-read-enhanced-config");

const SEVERITY = { good: 0, fair: 1, risk: 2 };
const LABELS = { good: "良好", fair: "一般", risk: "需关注" };

// 示例阈值，单位为毫秒 / 次数 / 像素 / 百分比；正式使用前需用常模数据校准
const THRESHOLDS = {
  perCell: { good: 1000, fair: 1800 },
  errors: { good: 0, fair: 2 },
  tracking: { good: 0, fair: 2 },
  // 动态数字追踪 · 点击模式
  missRatePct: { good: 5, fair: 15 },
  deviationPct: { good: 2, fair: 5 },
  firstCaptureMs: { good: 1200, fair: 2200 },
  interruptions: { good: 0, fair: 2 },
  // 动态数字追踪 · 跟随模式
  trackErrorPx: { good: 10, fair: 20 },
  lagMs: { good: 120, fair: 260 },
  // 倒序 / 镜像数字阅读。错误类阈值为百分比，反应时为毫秒
  mirror: {
    accuracyError: { good: 10, fair: 25 },
    rtMs: { good: 2200, fair: 3600 },
    mirrorError: { good: 10, fair: 30 },
    orderError: { good: 10, fair: 30 },
    leftRightError: { good: 5, fair: 15 },
  },
  // 镜像图形判断。错误类阈值为百分比，反应时为毫秒
  figureMirror: {
    accuracyError: { good: 10, fair: 25 },
    leftRightConfusion: { good: 10, fair: 30 },
    falseMirror: { good: 10, fair: 30 },
    orientationError: { good: 10, fair: 30 },
    rtMs: { good: 2400, fair: 3800 },
  },
  // 镜像数字 / 字母匹配。错误类阈值为百分比，反应时为毫秒
  glyphMirror: {
    accuracyError: { good: 10, fair: 25 },
    rtMs: { good: 2200, fair: 3600 },
    sameError: { good: 10, fair: 25 },
    mirrorError: { good: 10, fair: 30 },
  },
  // 数字快速阅读增强版。perItem / launch 为毫秒，其余为百分比
  enhanced: {
    perItem: { good: 900, fair: 1700 },
    errorRate: { good: 3, fair: 8 },
    rhythmCv: { good: 30, fair: 50 },
    launch: { good: 1500, fair: 2500 },
  },
};

function rate(value, threshold) {
  if (value == null || !isFinite(value)) return "risk";
  if (value <= threshold.good) return "good";
  if (value <= threshold.fair) return "fair";
  return "risk";
}

function worstLevel(levels) {
  return levels.reduce(
    (acc, cur) => (SEVERITY[cur] > SEVERITY[acc] ? cur : acc),
    "good"
  );
}

function toSeconds(ms, digits) {
  return (ms / 1000).toFixed(digits);
}

function fmtSec(ms, digits) {
  if (ms == null || !isFinite(ms)) return "—";
  return (ms / 1000).toFixed(digits == null ? 1 : digits) + " s";
}

function fmtPx(value) {
  if (value == null || !isFinite(value)) return "—";
  return value.toFixed(1) + " px";
}

function fmtPct(ratio) {
  if (ratio == null || !isFinite(ratio)) return "—";
  return Math.round(ratio * 100) + "%";
}

function statFor(stats, id) {
  const list = stats || [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i];
  }
  return { id: id, name: "", total: 0, correct: 0, accuracy: null, meanRtMs: null };
}

function statErrorPct(stat) {
  if (!stat || !stat.total || stat.accuracy == null) return null;
  return (1 - stat.accuracy) * 100;
}

function statValue(stat) {
  if (!stat || !stat.total) return "—";
  return (
    stat.correct +
    "/" +
    stat.total +
    "（" +
    fmtPct(stat.accuracy) +
    "） · " +
    fmtSec(stat.meanRtMs, 2)
  );
}

Page({
  data: {
    report: null,
    isTrack: false,
    isMirror: false,
    isFigureMirror: false,
    isGlyphMirror: false,
    timeText: "0.0",
    accuracyPct: "100%",
    metrics: [],
    ratings: [],
    overall: "good",
    overallText: "",
    errorChips: [],
    trackRows: [],
    mirrorRows: [],
    mirrorModeRows: [],
    figureRows: [],
    figureCategoryRows: [],
    figureRelationRows: [],
    glyphRows: [],
    glyphInstructionRows: [],
    glyphPoolRows: [],
    enhancedRows: [],
  },

  onLoad() {
    const app = getApp();
    const report = app.globalData && app.globalData.lastResult;
    if (!report) {
      wx.redirectTo({ url: "/pages/index/index" });
      return;
    }

    if (report.mode === "track-click") {
      this.loadTrackReport(report);
      return;
    }

    if (report.mode === "figure-mirror") {
      this.loadFigureMirrorReport(report);
      return;
    }

    if (report.mode === "glyph-mirror") {
      this.loadGlyphMirrorReport(report);
      return;
    }

    if (report.mode === "digit-read-enhanced") {
      this.loadEnhancedReport(report);
      return;
    }

    if (report.mode === "digit-mirror") {
      this.loadMirrorReport(report);
      return;
    }

    const perCellLevel = rate(report.perCell, THRESHOLDS.perCell);
    const errorLevel = rate(report.errorCount, THRESHOLDS.errors);
    const trackingLevel = rate(
      report.skipCount + report.regressionCount,
      THRESHOLDS.tracking
    );
    const overall = worstLevel([perCellLevel, errorLevel, trackingLevel]);

    this.setData({
      report,
      isTrack: false,
      timeText: toSeconds(report.totalTime, 1),
      accuracyPct: Math.round(report.accuracy * 100) + "%",
      metrics: [
        { label: "平均点击间隔", value: toSeconds(report.avgInterval, 2) + " s" },
        { label: "最长停顿", value: toSeconds(report.maxInterval, 2) + " s" },
        {
          label: "首点反应",
          value:
            report.firstTapLatency != null
              ? toSeconds(report.firstTapLatency, 2) + " s"
              : "—",
        },
        { label: "每格平均用时", value: toSeconds(report.perCell, 2) + " s" },
      ],
      ratings: [
        { label: "搜索效率", level: perCellLevel, text: LABELS[perCellLevel] },
        { label: "顺序定位", level: errorLevel, text: LABELS[errorLevel] },
        {
          label: "视觉追踪稳定性",
          level: trackingLevel,
          text: LABELS[trackingLevel],
        },
      ],
      overall,
      overallText: LABELS[overall],
      errorChips: report.errorList.map((err, index) => ({
        id: index,
        text: "第" + err.row + "行第" + err.col + "列",
        detail: err.type === "skip" ? "跳读" : "回视",
        hint:
          "应点 " +
          (err.expectedValue != null ? err.expectedValue : "?") +
          " · 实点 " +
          (err.actualValue != null ? err.actualValue : "?"),
      })),
    });
  },

  loadTrackReport(report) {
    const isFollow = report.answerMode === "follow";
    const hits = report.hitCount || 0;
    const misses = report.missCount || 0;
    const total = hits + misses;
    const missRatePct = total ? (misses / total) * 100 : 0;
    const hitRatePct = total ? (hits / total) * 100 : 0;
    const coveragePct =
      report.coverage != null ? report.coverage * 100 : null;
    const interruptions = report.interruptionCount || 0;

    let metrics;
    let ratings;
    let overall;

    if (isFollow) {
      const missLevel =
        coveragePct == null
          ? "risk"
          : rate(100 - coveragePct, THRESHOLDS.missRatePct);
      const precisionLevel = rate(
        report.meanTrackingErrorPx,
        THRESHOLDS.trackErrorPx
      );
      const reactionLevel = rate(report.lagMs, THRESHOLDS.lagMs);
      const continuityLevel = rate(interruptions, THRESHOLDS.interruptions);

      metrics = [
        {
          label: "目标覆盖率",
          value: coveragePct != null ? Math.round(coveragePct) + "%" : "—",
        },
        { label: "平均追踪误差", value: fmtPx(report.meanTrackingErrorPx) },
        {
          label: "追踪滞后",
          value: report.lagMs != null ? Math.round(report.lagMs) + " ms" : "—",
        },
        { label: "追踪中断", value: interruptions + " 次" },
      ];
      ratings = [
        { label: "脱靶控制", level: missLevel, text: LABELS[missLevel] },
        {
          label: "追踪精度",
          level: precisionLevel,
          text: LABELS[precisionLevel],
        },
        {
          label: "跟随及时性",
          level: reactionLevel,
          text: LABELS[reactionLevel],
        },
        {
          label: "追踪连续性",
          level: continuityLevel,
          text: LABELS[continuityLevel],
        },
      ];
      overall = worstLevel([
        missLevel,
        precisionLevel,
        reactionLevel,
        continuityLevel,
      ]);
    } else {
      const missLevel = total
        ? rate(missRatePct, THRESHOLDS.missRatePct)
        : "risk";
      const precisionLevel = rate(
        report.deviationPct,
        THRESHOLDS.deviationPct
      );
      const reactionLevel = rate(
        report.firstCaptureMs,
        THRESHOLDS.firstCaptureMs
      );
      const continuityLevel = total
        ? rate(interruptions, THRESHOLDS.interruptions)
        : "risk";

      metrics = [
        {
          label: "命中率",
          value: total ? Math.round(hitRatePct) + "%" : "—",
        },
        { label: "平均点击偏差", value: fmtPx(report.meanDeviationPx) },
        {
          label: "首次捕获",
          value:
            report.firstCaptureMs != null
              ? toSeconds(report.firstCaptureMs, 2) + " s"
              : "—",
        },
        { label: "追踪中断", value: interruptions + " 次" },
      ];
      ratings = [
        { label: "脱靶控制", level: missLevel, text: LABELS[missLevel] },
        {
          label: "点击精度",
          level: precisionLevel,
          text: LABELS[precisionLevel],
        },
        {
          label: "反应速度",
          level: reactionLevel,
          text: LABELS[reactionLevel],
        },
        {
          label: "追踪连续性",
          level: continuityLevel,
          text: LABELS[continuityLevel],
        },
      ];
      overall = worstLevel([
        missLevel,
        precisionLevel,
        reactionLevel,
        continuityLevel,
      ]);
    }

    const rows = [
      { label: "脱靶次数", value: misses + " 次" },
      {
        label: "其中点到干扰数字",
        value: (report.missDistractorCount || 0) + " 次",
      },
      { label: "空点次数", value: (report.emptyTapCount || 0) + " 次" },
      { label: "中断总时长", value: fmtSec(report.interruptionMs) },
      { label: "最长一次中断", value: fmtSec(report.longestGapMs) },
      {
        label: "平均命中间隔",
        value:
          report.meanHitIntervalMs != null
            ? toSeconds(report.meanHitIntervalMs, 2) + " s"
            : "—",
      },
      {
        label: "换向反应",
        value:
          report.directionLagMs != null
            ? Math.round(report.directionLagMs) + " ms"
            : "—",
      },
    ];

    if (isFollow) {
      rows.push({ label: "平均追踪误差", value: fmtPx(report.meanTrackingErrorPx) });
      rows.push({
        label: "目标覆盖率",
        value: coveragePct != null ? Math.round(coveragePct) + "%" : "—",
      });
      rows.push({
        label: "追踪滞后",
        value: report.lagMs != null ? Math.round(report.lagMs) + " ms" : "—",
      });
      rows.push({
        label: "跟随光标",
        value: report.followOffsetPx
          ? "手指上方 " + report.followOffsetPx + " px"
          : "—",
      });
    }

    rows.push({
      label: "采样帧率",
      value: report.fps ? report.fps + " fps" : "—",
    });

    this.setData({
      report,
      isTrack: true,
      timeText: toSeconds(report.durationMs, 1),
      accuracyPct:
        isFollow && coveragePct != null
          ? Math.round(coveragePct) + "%"
          : total
          ? Math.round(hitRatePct) + "%"
          : "—",
      metrics,
      ratings,
      overall,
      overallText: LABELS[overall],
      trackRows: rows,
    });
  },

  loadGlyphMirrorReport(report) {
    const total = report.totalTrials || 0;
    const errorTypes = report.errorTypes || {};
    const same = statFor(report.instructionStats, "same");
    const mirror = statFor(report.instructionStats, "mirror");

    const accuracyLevel = rate(
      total ? (1 - report.accuracy) * 100 : 100,
      THRESHOLDS.glyphMirror.accuracyError
    );
    const speedLevel = rate(report.meanRtMs, THRESHOLDS.glyphMirror.rtMs);

    const ratings = [
      {
        label: "匹配正确率",
        level: accuracyLevel,
        text: LABELS[accuracyLevel],
      },
      { label: "反应速度", level: speedLevel, text: LABELS[speedLevel] },
    ];

    if (same.total) {
      const level = rate(
        statErrorPct(same),
        THRESHOLDS.glyphMirror.sameError
      );
      ratings.push({ label: "正像匹配", level: level, text: LABELS[level] });
    }
    if (mirror.total) {
      const level = rate(
        statErrorPct(mirror),
        THRESHOLDS.glyphMirror.mirrorError
      );
      ratings.push({ label: "镜像辨别", level: level, text: LABELS[level] });
    }

    const overall = worstLevel(
      ratings.map(function (item) {
        return item.level;
      })
    );

    const metrics = [
      { label: "正确率", value: fmtPct(report.accuracy) },
      { label: "平均反应时", value: fmtSec(report.meanRtMs, 2) },
      {
        label: "找正像正确率",
        value: same.total ? fmtPct(same.accuracy) : "—",
      },
      {
        label: "找镜像正确率",
        value: mirror.total ? fmtPct(mirror.accuracy) : "—",
      },
    ];

    const glyphRows = [
      { label: "正确题数", value: report.correctCount + " / " + total },
      { label: "错误题数", value: report.errorCount + " 次" },
      {
        label: "镜像误选",
        value: (errorTypes.mirrorChosen || 0) + " 次",
      },
      {
        label: "正像误选",
        value: (errorTypes.normalChosen || 0) + " 次",
      },
      {
        label: "字符混淆",
        value: (errorTypes.identity || 0) + " 次",
      },
      { label: "平均反应时", value: fmtSec(report.meanRtMs, 2) },
      { label: "中位反应时", value: fmtSec(report.medianRtMs, 2) },
      {
        label: "正确题平均反应",
        value: fmtSec(report.meanCorrectRtMs, 2),
      },
      {
        label: "反应时波动",
        value:
          report.rtCv != null ? Math.round(report.rtCv * 100) + "%" : "—",
      },
      { label: "总用时", value: fmtSec(report.durationMs, 1) },
    ];

    const glyphInstructionRows = (report.instructionStats || [])
      .filter(function (item) {
        return item.total > 0;
      })
      .map(function (item) {
        return { label: item.name, value: statValue(item) };
      });

    const glyphPoolRows = (report.poolStats || []).map(function (item) {
      return { label: item.poolText, value: statValue(item) };
    });

    const errorChips = (report.trials || [])
      .filter(function (trial) {
        return !trial.correct;
      })
      .map(function (trial, index) {
        return {
          id: index,
          text: "第" + trial.index + "题 · " + trial.instructionText,
          detail: GLYPH_ERROR_TEXT[trial.errorType] || "判断错误",
          hint:
            "标准 " +
            trial.target +
            "（正像） · 你选了" +
            trial.chosenText +
            " · 正确为" +
            trial.correctText,
        };
      });

    this.setData({
      report,
      isTrack: false,
      isMirror: false,
      isFigureMirror: false,
      isGlyphMirror: true,
      timeText:
        report.durationMs != null ? toSeconds(report.durationMs, 1) : "—",
      accuracyPct: fmtPct(report.accuracy),
      metrics,
      ratings,
      overall,
      overallText: LABELS[overall],
      errorChips,
      glyphRows,
      glyphInstructionRows,
      glyphPoolRows,
    });
  },

  loadEnhancedReport(report) {
    const total = report.totalItems || 0;
    const errorRatePct = total ? (report.errorCount / total) * 100 : 100;
    const cvPct =
      report.avgInterval > 0
        ? (report.stdInterval / report.avgInterval) * 100
        : null;

    const speedLevel = rate(report.perItem, THRESHOLDS.enhanced.perItem);
    const accuracyLevel = rate(errorRatePct, THRESHOLDS.enhanced.errorRate);
    const rhythmLevel = rate(cvPct, THRESHOLDS.enhanced.rhythmCv);
    const launchLevel = rate(
      report.firstTapLatency == null ? 99999 : report.firstTapLatency,
      THRESHOLDS.enhanced.launch
    );
    const overall = worstLevel([
      speedLevel,
      accuracyLevel,
      rhythmLevel,
      launchLevel,
    ]);

    const metrics = [
      {
        label: "阅读速度",
        value: (report.itemsPerSecond || 0).toFixed(2) + " 个/秒",
      },
      { label: "每个平均用时", value: fmtSec(report.perItem, 2) },
      { label: "阅读准确性", value: fmtPct(report.accuracy) },
      { label: "首个反应", value: fmtSec(report.firstTapLatency, 2) },
    ];

    const ratings = [
      { label: "阅读速度", level: speedLevel, text: LABELS[speedLevel] },
      {
        label: "阅读准确性",
        level: accuracyLevel,
        text: LABELS[accuracyLevel],
      },
      {
        label: "节奏稳定性",
        level: rhythmLevel,
        text: LABELS[rhythmLevel],
      },
      { label: "启动反应", level: launchLevel, text: LABELS[launchLevel] },
    ];

    const rows = [
      { label: "数字总数", value: total + " 个" },
      { label: "正确点读", value: report.correctCount + " / " + total },
      { label: "跳读（点到更大）", value: (report.skipCount || 0) + " 次" },
      { label: "回读（点到更小）", value: (report.regressionCount || 0) + " 次" },
      { label: "跳过数字数", value: (report.skippedItems || 0) + " 个" },
      { label: "总用时", value: fmtSec(report.totalTime, 2) },
      { label: "平均点读间隔", value: fmtSec(report.avgInterval, 2) },
      { label: "最短间隔", value: fmtSec(report.minInterval, 2) },
      { label: "最长停顿", value: fmtSec(report.maxInterval, 2) },
      {
        label: "节奏波动",
        value: cvPct == null ? "—" : Math.round(cvPct) + "%",
      },
    ];

    const errorChips = (report.errorList || []).map(function (err, index) {
      return {
        id: index,
        text: "第 " + err.index + " 个 · 第" + err.row + "行第" + err.col + "列",
        detail: ENHANCED_ERROR_TEXT[err.type] || "点读错误",
        hint:
          "应点 " + err.expectedText + "（第 " + err.expectedRank + " 小） · 实点 " +
          err.actualText,
      };
    });

    this.setData({
      report,
      isTrack: false,
      isMirror: false,
      isFigureMirror: false,
      isGlyphMirror: false,
      timeText: toSeconds(report.totalTime, 1),
      accuracyPct: fmtPct(report.accuracy),
      metrics,
      ratings,
      overall,
      overallText: LABELS[overall],
      errorChips,
      enhancedRows: rows,
    });
  },

  loadMirrorReport(report) {
    const total = report.totalTrials || 0;
    const errorTypes = report.errorTypes || {
      order: 0,
      leftRight: 0,
      mirror: 0,
    };
    const reverseStats = report.reverseStats || {};
    const mirrorStats = report.mirrorStats || {};

    const accuracyErrorPct = total ? (1 - report.accuracy) * 100 : 100;
    const mirrorErrorPct =
      mirrorStats.total && mirrorStats.accuracy != null
        ? (1 - mirrorStats.accuracy) * 100
        : 100;
    const orderErrorPct = total ? (errorTypes.order / total) * 100 : 0;
    const leftRightErrorPct = total
      ? (errorTypes.leftRight / total) * 100
      : 0;

    const accuracyLevel = rate(
      accuracyErrorPct,
      THRESHOLDS.mirror.accuracyError
    );
    const speedLevel = rate(report.meanRtMs, THRESHOLDS.mirror.rtMs);
    const mirrorLevel = rate(
      mirrorErrorPct,
      THRESHOLDS.mirror.mirrorError
    );
    const orderLevel = rate(orderErrorPct, THRESHOLDS.mirror.orderError);
    const leftRightLevel = rate(
      leftRightErrorPct,
      THRESHOLDS.mirror.leftRightError
    );
    const overall = worstLevel([
      accuracyLevel,
      speedLevel,
      mirrorLevel,
      orderLevel,
      leftRightLevel,
    ]);

    const metrics = [
      { label: "正确率", value: fmtPct(report.accuracy) },
      { label: "平均反应时", value: fmtSec(report.meanRtMs, 2) },
      {
        label: "镜像题正确率",
        value: fmtPct(mirrorStats.accuracy),
      },
      {
        label: "倒序题正确率",
        value: fmtPct(reverseStats.accuracy),
      },
    ];

    const ratings = [
      {
        label: "读取正确率",
        level: accuracyLevel,
        text: LABELS[accuracyLevel],
      },
      { label: "反应速度", level: speedLevel, text: LABELS[speedLevel] },
      {
        label: "镜像辨别",
        level: mirrorLevel,
        text: LABELS[mirrorLevel],
      },
      { label: "顺序稳定", level: orderLevel, text: LABELS[orderLevel] },
      {
        label: "左右定向",
        level: leftRightLevel,
        text: LABELS[leftRightLevel],
      },
    ];

    const mirrorRows = [
      { label: "正确题数", value: report.correctCount + " / " + total },
      { label: "错误题数", value: report.errorCount + " 次" },
      { label: "顺序颠倒", value: errorTypes.order + " 次" },
      { label: "左右混淆", value: errorTypes.leftRight + " 次" },
      { label: "镜像误判", value: errorTypes.mirror + " 次" },
      { label: "平均反应时", value: fmtSec(report.meanRtMs, 2) },
      { label: "中位反应时", value: fmtSec(report.medianRtMs, 2) },
      {
        label: "正确题平均反应",
        value: fmtSec(report.meanCorrectRtMs, 2),
      },
      { label: "总用时", value: fmtSec(report.durationMs, 1) },
    ];

    const mirrorModeRows = [
      {
        label: "倒序题",
        value:
          (reverseStats.correct || 0) +
          " / " +
          (reverseStats.total || 0) +
          "（" +
          fmtPct(reverseStats.accuracy) +
          "）",
      },
      {
        label: "镜像题",
        value:
          (mirrorStats.correct || 0) +
          " / " +
          (mirrorStats.total || 0) +
          "（" +
          fmtPct(mirrorStats.accuracy) +
          "）",
      },
    ];

    const errorChips = (report.trials || [])
      .filter(function (trial) {
        return !trial.correct;
      })
      .map(function (trial, index) {
        return {
          id: index,
          text: "第" + trial.index + "题 · " + trial.modeText,
          detail: TYPE_TEXT[trial.chosenType] || "错误",
          hint: "应读 " + trial.target + " · 实选 " + trial.chosenText,
        };
      });

    this.setData({
      report,
      isTrack: false,
      isMirror: true,
      timeText:
        report.durationMs != null ? toSeconds(report.durationMs, 1) : "—",
      accuracyPct: fmtPct(report.accuracy),
      metrics,
      ratings,
      overall,
      overallText: LABELS[overall],
      errorChips,
      mirrorRows,
      mirrorModeRows,
    });
  },

  loadFigureMirrorReport(report) {
    const total = report.totalTrials || 0;
    const errorTypes = report.errorTypes || {};
    const mirrorStats = report.mirrorStats || {};
    const nonMirrorStats = report.nonMirrorStats || {};

    const accuracyErrorPct = total ? (1 - report.accuracy) * 100 : 100;
    const leftRightPct =
      report.leftRightConfusionRate == null
        ? null
        : report.leftRightConfusionRate * 100;
    const falseMirrorPct =
      report.falseMirrorRate == null ? null : report.falseMirrorRate * 100;
    const orientationCount =
      (errorTypes.axis || 0) + (errorTypes.rotation || 0);
    const orientationPct = total ? (orientationCount / total) * 100 : 0;

    const accuracyLevel = rate(
      accuracyErrorPct,
      THRESHOLDS.figureMirror.accuracyError
    );
    const leftRightLevel = rate(
      leftRightPct,
      THRESHOLDS.figureMirror.leftRightConfusion
    );
    const falseMirrorLevel = rate(
      falseMirrorPct,
      THRESHOLDS.figureMirror.falseMirror
    );
    const orientationLevel = rate(
      orientationPct,
      THRESHOLDS.figureMirror.orientationError
    );
    const speedLevel = rate(report.meanRtMs, THRESHOLDS.figureMirror.rtMs);
    const overall = worstLevel([
      accuracyLevel,
      leftRightLevel,
      falseMirrorLevel,
      orientationLevel,
      speedLevel,
    ]);

    const metrics = [
      { label: "正确率", value: fmtPct(report.accuracy) },
      { label: "平均反应时", value: fmtSec(report.meanRtMs, 2) },
      { label: "左右混淆率", value: fmtPct(report.leftRightConfusionRate) },
      { label: "镜像误判率", value: fmtPct(report.falseMirrorRate) },
    ];

    const ratings = [
      {
        label: "镜像辨别",
        level: accuracyLevel,
        text: LABELS[accuracyLevel],
      },
      {
        label: "左右定向",
        level: leftRightLevel,
        text: LABELS[leftRightLevel],
      },
      {
        label: "镜像抑制",
        level: falseMirrorLevel,
        text: LABELS[falseMirrorLevel],
      },
      {
        label: "空间方位",
        level: orientationLevel,
        text: LABELS[orientationLevel],
      },
      { label: "反应速度", level: speedLevel, text: LABELS[speedLevel] },
    ];

    const figureRows = [
      { label: "正确题数", value: report.correctCount + " / " + total },
      { label: "错误题数", value: report.errorCount + " 次" },
      {
        label: "左右混淆（镜像判否）",
        value: (errorTypes.leftRight || 0) + " 次",
      },
      {
        label: "镜像误判（相同判是）",
        value: (errorTypes.falseMirror || 0) + " 次",
      },
      {
        label: "翻转轴混淆",
        value: (errorTypes.axis || 0) + " 次",
      },
      {
        label: "旋转误判",
        value: (errorTypes.rotation || 0) + " 次",
      },
      { label: "平均反应时", value: fmtSec(report.meanRtMs, 2) },
      { label: "中位反应时", value: fmtSec(report.medianRtMs, 2) },
      {
        label: "正确题平均反应",
        value: fmtSec(report.meanCorrectRtMs, 2),
      },
      {
        label: "反应时波动",
        value:
          report.rtCv != null ? Math.round(report.rtCv * 100) + "%" : "—",
      },
      { label: "总用时", value: fmtSec(report.durationMs, 1) },
    ];

    const figureCategoryRows = (report.categoryStats || []).map(
      function (item) {
        return {
          label: item.categoryText,
          value:
            (item.correct || 0) +
            " / " +
            (item.total || 0) +
            "（" +
            fmtPct(item.accuracy) +
            "）",
        };
      }
    );

    const figureRelationRows = [
      {
        label: "左右镜像题",
        value:
          (mirrorStats.correct || 0) +
          " / " +
          (mirrorStats.total || 0) +
          "（" +
          fmtPct(mirrorStats.accuracy) +
          "）",
      },
      {
        label: "非镜像题",
        value:
          (nonMirrorStats.correct || 0) +
          " / " +
          (nonMirrorStats.total || 0) +
          "（" +
          fmtPct(nonMirrorStats.accuracy) +
          "）",
      },
    ];

    const errorChips = (report.trials || [])
      .filter(function (trial) {
        return !trial.correct;
      })
      .map(function (trial, index) {
        return {
          id: index,
          text: "第" + trial.index + "题 · " + (trial.categoryText || "图形"),
          detail: ERROR_TEXT[trial.errorType] || "判断错误",
          hint:
            "实际：" +
            trial.relationText +
            " · 你选了「" +
            (trial.chosenAnswer === "yes" ? "是" : "否") +
            "」",
        };
      });

    this.setData({
      report,
      isTrack: false,
      isMirror: false,
      isFigureMirror: true,
      timeText:
        report.durationMs != null ? toSeconds(report.durationMs, 1) : "—",
      accuracyPct: fmtPct(report.accuracy),
      metrics,
      ratings,
      overall,
      overallText: LABELS[overall],
      errorChips,
      figureRows,
      figureCategoryRows,
      figureRelationRows,
    });
  },

  onRetry() {
    const report = this.data.report;
    if (report && report.mode === "digit-read-enhanced") {
      wx.redirectTo({
        url:
          "/pages/digit-read-enhanced/index" +
          (report.levelId ? "?level=" + report.levelId : ""),
      });
      return;
    }
    if (report && report.mode === "track-click") {
      wx.redirectTo({
        url:
          "/pages/track-click/index" +
          (report.levelId ? "?level=" + report.levelId : ""),
      });
      return;
    }
    if (report && report.mode === "figure-mirror") {
      wx.redirectTo({
        url:
          "/pages/figure-mirror/index" +
          (report.levelId ? "?level=" + report.levelId : ""),
      });
      return;
    }
    if (report && report.mode === "glyph-mirror") {
      const params = [];
      if (report.levelId) params.push("level=" + report.levelId);
      if (report.instructionMode) {
        params.push("instruction=" + report.instructionMode);
      }
      wx.redirectTo({
        url:
          "/pages/glyph-mirror/index" +
          (params.length ? "?" + params.join("&") : ""),
      });
      return;
    }
    if (report && report.mode === "digit-mirror") {
      wx.redirectTo({
        url:
          "/pages/digit-mirror/index" +
          (report.levelId ? "?level=" + report.levelId : ""),
      });
      return;
    }
    const levelId = report ? report.levelId : "";
    wx.redirectTo({
      url: "/pages/digit-read/index" + (levelId ? "?level=" + levelId : ""),
    });
  },

  onHome() {
    wx.reLaunch({ url: "/pages/index/index" });
  },
});
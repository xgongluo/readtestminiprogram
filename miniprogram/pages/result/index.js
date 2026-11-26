// pages/result/index.js
// 展示本次评估结果。当前版本不落库，结果仅从 globalData 读取。

const SEVERITY = { good: 0, fair: 1, risk: 2 };
const LABELS = { good: "良好", fair: "一般", risk: "需关注" };

// 示例阈值，单位为毫秒 / 次数；正式使用前需用常模数据校准
const THRESHOLDS = {
  perCell: { good: 1000, fair: 1800 },
  errors: { good: 0, fair: 2 },
  tracking: { good: 0, fair: 2 },
};

function rate(value, threshold) {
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

Page({
  data: {
    report: null,
    timeText: "0.0",
    accuracyPct: "100%",
    metrics: [],
    ratings: [],
    overall: "good",
    overallText: "",
    errorChips: [],
  },

  onLoad() {
    const app = getApp();
    const report = app.globalData && app.globalData.lastResult;
    if (!report) {
      wx.redirectTo({ url: "/pages/index/index" });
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

  onRetry() {
    const levelId = this.data.report ? this.data.report.levelId : "";
    wx.redirectTo({
      url: "/pages/digit-read/index" + (levelId ? "?level=" + levelId : ""),
    });
  },

  onHome() {
    wx.reLaunch({ url: "/pages/index/index" });
  },
});
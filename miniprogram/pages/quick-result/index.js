// pages/quick-result/index.js
// 普通模式连续测试结果：展示逐题摘要与整体评级。题量由 MODULES[].questions 决定。
// 结果仅从 globalData 读取，不落库。

Page({
  data: {
    report: null,
    durationText: "—",
    correctText: "—",
    averageText: "—",
    doneText: "—",
    invalidText: "",
  },

  onLoad() {
    const app = getApp();
    const report = app.globalData && app.globalData.lastResult;
    if (!report || report.mode !== "quick-test") {
      wx.redirectTo({ url: "/pages/index/index" });
      return;
    }

    // 「有作答但没测到」和「跳关没做」分开说明，两类都不计入综合得分
    const invalidCount = report.invalidCount || 0;
    const skippedCount = report.skippedCount || 0;
    let invalidText = "";
    if (invalidCount > 0) {
      invalidText +=
        "有 " +
        invalidCount +
        " 题未记录到有效作答，未计入综合得分。请确认受试者理解题意后重测该模块。";
    }
    if (skippedCount > 0) {
      invalidText +=
        (invalidText ? " " : "") +
        "有 " +
        skippedCount +
        " 题未作答（跳过的模块），未计入综合得分。";
    }

    this.setData({
      report: report,
      durationText:
        report.durationMs != null
          ? (report.durationMs / 1000).toFixed(1)
          : "—",
      correctText:
        report.choiceTotal > 0
          ? report.correctCount + " / " + report.choiceTotal
          : "—",
      averageText: report.score != null ? report.score + " 分" : "无法计算",
      doneText:
        (report.completedCount != null
          ? report.completedCount
          : report.total) +
        " / " +
        report.total,
      invalidText: invalidText,
    });
  },

  onRetry() {
    const report = this.data.report;
    if (!report) return;
    wx.redirectTo({
      url: "/pages/quick-test/index?level=" + report.difficultyId,
    });
  },

  onHome() {
    wx.reLaunch({ url: "/pages/index/index" });
  },

  onProMode() {
    const app = getApp();
    if (app.globalData) app.globalData.proMode = true;
    wx.navigateTo({ url: "/pages/premium/index" });
  },
});
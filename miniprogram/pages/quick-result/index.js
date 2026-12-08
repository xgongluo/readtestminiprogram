// pages/quick-result/index.js
// 普通模式连续测试结果：展示逐题摘要与整体评级。题量由 MODULES[].questions 决定。
// 结果仅从 globalData 读取，不落库。

Page({
  data: {
    report: null,
    durationText: "—",
    correctText: "—",
    averageText: "—",
    invalidText: "",
  },

  onLoad() {
    const app = getApp();
    const report = app.globalData && app.globalData.lastResult;
    if (!report || report.mode !== "quick-test") {
      wx.redirectTo({ url: "/pages/index/index" });
      return;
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
      invalidText:
        report.invalidCount > 0
          ? "有 " +
            report.invalidCount +
            " 题未记录到有效作答，未计入综合得分。请确认受试者理解题意后重测该模块。"
          : "",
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
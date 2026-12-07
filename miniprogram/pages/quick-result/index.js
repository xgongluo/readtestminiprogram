// pages/quick-result/index.js
// 普通模式连续测试结果：展示 6 道题的逐题摘要与整体评级。
// 结果仅从 globalData 读取，不落库。

Page({
  data: {
    report: null,
    durationText: "—",
    correctText: "—",
    averageText: "—",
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
      averageText: report.score + " 分",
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
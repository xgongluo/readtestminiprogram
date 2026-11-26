// pages/index/index.js
Page({
  data: {
    modules: [
      {
        id: "digit-read",
        name: "数字顺序点击阅读测试",
        desc: "数字随机分布，按 1、2、3… 的顺序快速定位，评估视觉搜索与顺序定位",
        meta: "3×3 – 6×6 · 4 档难度",
        tag: "可开始",
        enabled: true,
      },
      {
        id: "placeholder",
        name: "更多评估模块",
        desc: "词汇识别、阅读流畅度等模块开发中",
        meta: "敬请期待",
        tag: "开发中",
        enabled: false,
      },
    ],
    version: "v0.1.0",
  },

  onModuleTap(e) {
    const id = e.currentTarget.dataset.id;
    if (id === "digit-read") {
      wx.navigateTo({ url: "/pages/digit-read/index" });
      return;
    }
    wx.showToast({ title: "模块开发中", icon: "none" });
  },

  onStart() {
    wx.navigateTo({ url: "/pages/digit-read/index" });
  },
});
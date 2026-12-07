// pages/index/index.js
const ROUTES = {
  "digit-read": "/pages/digit-read/index",
  "digit-read-enhanced": "/pages/digit-read-enhanced/index",
  "track-click": "/pages/track-click/index",
  "digit-mirror": "/pages/digit-mirror/index",
  "figure-mirror": "/pages/figure-mirror/index",
  "glyph-mirror": "/pages/glyph-mirror/index",
};

function routeFor(id) {
  return ROUTES[id] || "";
}

Page({
  data: {
    modules: [
      {
        id: "digit-read",
        name: "数字顺序点击阅读测试",
        enabled: true,
      },
      {
        id: "digit-read-enhanced",
        name: "数字快速阅读（增强版）",
        enabled: true,
      },
      {
        id: "track-click",
        name: "动态数字追踪点击",
        enabled: true,
      },
      {
        id: "digit-mirror",
        name: "倒序与镜像数字阅读",
        enabled: true,
      },
      {
        id: "figure-mirror",
        name: "镜像图形判断",
        enabled: true,
      },
      {
        id: "glyph-mirror",
        name: "镜像数字/字母匹配",
        enabled: true,
      },
      {
        id: "placeholder",
        name: "更多评估模块",
        enabled: false,
      },
    ],
    version: "v0.7.0",
  },

  onNormalMode() {
    wx.reLaunch({ url: "/pages/home/index" });
  },

  onModuleTap(e) {
    const id = e.currentTarget.dataset.id;
    const url = routeFor(id);
    if (url) {
      wx.navigateTo({ url: url });
      return;
    }
    wx.showToast({ title: "模块开发中", icon: "none" });
  },

  onStart() {
    const enabled = this.data.modules.filter(function (item) {
      return item.enabled;
    });
    if (!enabled.length) {
      wx.showToast({ title: "暂无可用模块", icon: "none" });
      return;
    }
    if (enabled.length === 1) {
      wx.navigateTo({ url: routeFor(enabled[0].id) });
      return;
    }
    wx.showActionSheet({
      itemList: enabled.map(function (item) {
        return item.name;
      }),
      success: function (res) {
        const mod = enabled[res.tapIndex];
        if (!mod) return;
        const url = routeFor(mod.id);
        if (url) wx.navigateTo({ url: url });
      },
      fail: function () {},
    });
  },
});
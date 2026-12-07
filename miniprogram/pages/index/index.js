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
        desc: "数字随机分布，按 1、2、3… 的顺序快速定位，评估视觉搜索与顺序定位",
        meta: "3×3 – 6×6 · 4 档难度",
        tag: "可开始",
        enabled: true,
      },
      {
        id: "digit-read-enhanced",
        name: "数字快速阅读（增强版）",
        desc: "0–9 随机组成的 1–3 位数字不规则排布，按数字大小从小到大依次点读，评估阅读速度与阅读准确性",
        meta: "30 / 50 / 80 / 100 个数字 · 取值 0–999 · 4 档难度",
        tag: "可开始",
        enabled: true,
      },
      {
        id: "track-click",
        name: "动态数字追踪点击",
        desc: "数字沿轨道移动，持续点击或按住跟随目标数字，评估视觉追踪与手眼协调",
        meta: "4 档难度 · 点击/跟随",
        tag: "可开始",
        enabled: true,
      },
      {
        id: "digit-mirror",
        name: "倒序与镜像数字阅读",
        desc: "数字串以倒序或左右镜像呈现，判断并选出正确读法，评估方向辨别与数字顺序加工",
        meta: "3–6 位 · 4 档难度 · 8–14 题",
        tag: "可开始",
        enabled: true,
      },
      {
        id: "figure-mirror",
        name: "镜像图形判断",
        desc: "左右两个图形，判断是否为左右镜像关系，评估镜像辨别与空间方位准确性",
        meta: "线条 → 轮廓 → 字母数字 → 生活图形 · 4 档难度",
        tag: "可开始",
        enabled: true,
      },
      {
        id: "glyph-mirror",
        name: "镜像数字/字母匹配",
        desc: "先看标准字符，再按「找正像 / 找镜像」指令点出匹配项，评估镜像辨别与字符身份判断",
        meta: "数字 / 字母 · 4–6 选 1 · 两种指令",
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
    version: "v0.6.0",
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
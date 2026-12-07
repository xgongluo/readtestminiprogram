// pages/index/index.js
// 普通模式首页：只选择一次难度，随后进入连续测试（每个模块 1 题）。
// 题量与模块列表都从 quick-test-config 计算，新增模块后无需改页面。
// 逐模块评估的入口收在「专业模式」中（pages/premium/index）。

const {
  DIFFICULTIES,
  MODULES,
  QUESTION_COUNT,
  DEFAULT_DIFFICULTY_ID,
} = require("../../utils/quick-test-config");

function defaultIndex() {
  for (let i = 0; i < DIFFICULTIES.length; i++) {
    if (DIFFICULTIES[i].id === DEFAULT_DIFFICULTY_ID) return i;
  }
  return 0;
}

Page({
  data: {
    levels: DIFFICULTIES,
    levelIndex: defaultIndex(),
    modules: MODULES,
    moduleCount: MODULES.length,
    questionCount: QUESTION_COUNT,
    version: "v0.8.1",
  },

  onSelectLevel(e) {
    const index = Number(e.currentTarget.dataset.index);
    if (!DIFFICULTIES[index]) return;
    this.setData({ levelIndex: index });
  },

  onStart() {
    const level = DIFFICULTIES[this.data.levelIndex];
    if (!level) return;
    wx.navigateTo({
      url: "/pages/quick-test/index?level=" + level.id,
    });
  },

  onProMode() {
    const app = getApp();
    if (app.globalData) app.globalData.proMode = true;
    wx.navigateTo({ url: "/pages/premium/index" });
  },
});
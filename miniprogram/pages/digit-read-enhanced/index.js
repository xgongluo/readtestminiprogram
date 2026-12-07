// pages/digit-read-enhanced/index.js
// 增强版数字阅读：0–9 随机组成的 1–3 位数字（取值小于 1000）打乱分布在屏幕上，
// 受试者按数值从小到大（0 → 1 → … → 999）依次点出当前最小的未读数字。
// 记录完成时间、每个数字用时、点读间隔、跳读与回读，结果暂存 globalData。

const { LEVELS } = require("../../utils/digit-read-enhanced-config");
const {
  buildTask,
  computeReport,
} = require("../../utils/digit-read-enhanced-engine");

const COUNTDOWN_START = 3;
const COUNTDOWN_STEP = 700;
const RESULT_DELAY_MS = 550;
const TAP_DEBOUNCE = 50; // ms，过滤同一次触摸的重复事件
const DOUBLE_TAP_WINDOW = 350; // ms，刚点过的数字再次触发视为误触

Page({
  data: {
    phase: "intro", // intro | ready | running | done
    levels: LEVELS,
    levelIndex: 0,
    level: LEVELS[0],
    items: [],
    total: 0,
    completed: 0,
    fontSize: LEVELS[0].fontSize,
    stageHeight: 320,
    wrongId: -1,
    errorTip: "",
    countdown: COUNTDOWN_START,
  },

  onLoad(options) {
    this._items = [];
    this.rec = null;
    this._doneAt = {};
    this._lastTapAt = 0;
    this._finished = false;
    this._interrupted = false;
    this._flashTimer = null;
    this._countdownTimer = null;
    this._redirectTimer = null;

    if (options && options.level) {
      const idx = LEVELS.findIndex(function (item) {
        return item.id === options.level;
      });
      if (idx >= 0) {
        this.setData({ levelIndex: idx, level: LEVELS[idx] });
      }
    }
  },

  onUnload() {
    this.clearCountdown();
    if (this._flashTimer) clearTimeout(this._flashTimer);
    if (this._redirectTimer) clearTimeout(this._redirectTimer);
    this._flashTimer = null;
    this._redirectTimer = null;
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });
  },

  onHide() {
    if (this._finished) return;
    if (this.data.phase !== "ready" && this.data.phase !== "running") return;

    // 中途切出会打断计时，本次作废
    this._interrupted = true;
    this._finished = true;
    this.clearCountdown();
    if (this._flashTimer) {
      clearTimeout(this._flashTimer);
      this._flashTimer = null;
    }
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });
  },

  onShow() {
    if (!this._interrupted) return;

    this._interrupted = false;
    this._finished = true;
    this.setData({
      phase: "intro",
      items: [],
      total: 0,
      completed: 0,
      wrongId: -1,
      errorTip: "",
      countdown: COUNTDOWN_START,
    });
    wx.showToast({ title: "本次已中断，请重新开始", icon: "none" });
  },

  onSelectLevel(e) {
    const index = Number(e.currentTarget.dataset.index);
    if (!LEVELS[index]) return;
    this.setData({ levelIndex: index, level: LEVELS[index] });
  },

  onStart() {
    if (this.data.phase === "ready" || this.data.phase === "running") return;

    const level = this.data.level;
    const task = buildTask(level);

    this._items = task.items;
    this._sequence = task.sequence;
    this.rec = null;
    this._doneAt = {};
    this._lastTapAt = 0;
    this._finished = false;
    this._interrupted = false;

    this.setData({
      phase: "ready",
      items: task.items,
      total: task.items.length,
      completed: 0,
      fontSize: level.fontSize,
      stageHeight: task.height,
      wrongId: -1,
      errorTip: "",
      countdown: COUNTDOWN_START,
    });

    wx.setKeepScreenOn({ keepScreenOn: true, fail() {} });
    this.beginCountdown();
  },

  clearCountdown() {
    if (this._countdownTimer) {
      clearInterval(this._countdownTimer);
      this._countdownTimer = null;
    }
  },

  beginCountdown() {
    this.clearCountdown();
    let n = COUNTDOWN_START;
    this.setData({ countdown: COUNTDOWN_START });

    this._countdownTimer = setInterval(() => {
      n -= 1;
      if (n > 0) {
        this.setData({ countdown: n });
      } else if (n === 0) {
        this.setData({ countdown: "开始" });
      } else {
        this.clearCountdown();
        this.beginRun();
      }
    }, COUNTDOWN_STEP);
  },

  beginRun() {
    this.clearCountdown();
    this.rec = {
      startedAt: Date.now(),
      firstTapAt: null,
      lastCorrectAt: null,
      intervals: [],
      errors: [],
      taps: 0,
    };
    this.setData({
      phase: "running",
      completed: 0,
      wrongId: -1,
      errorTip: "",
    });
  },

  onItemTap(e) {
    if (this.data.phase !== "running" || !this.rec || this._finished) return;

    const idx = Number(e.currentTarget.dataset.idx);
    const item = this.data.items[idx];
    if (!item) return;

    const now = Date.now();
    if (now - this._lastTapAt < TAP_DEBOUNCE) return;
    this._lastTapAt = now;

    // 已读数字的近距离重复点击视为误触，不计入回读与总点击
    if (
      item.done &&
      this._doneAt[idx] &&
      now - this._doneAt[idx] < DOUBLE_TAP_WINDOW
    ) {
      return;
    }

    const rec = this.rec;
    const expected = this.data.completed;
    const expectedIdx = this._sequence[expected];

    rec.taps += 1;
    if (rec.firstTapAt === null) rec.firstTapAt = now;

    if (idx === expectedIdx) {
      if (rec.lastCorrectAt !== null) {
        rec.intervals.push(now - rec.lastCorrectAt);
      }
      rec.lastCorrectAt = now;
      this._doneAt[idx] = now;

      const next = expected + 1;
      const items = this.data.items.map(function (current, index) {
        if (index !== idx) return current;
        return Object.assign({}, current, { done: true });
      });

      this.setData({
        items: items,
        completed: next,
        wrongId: -1,
        errorTip: "",
      });

      if (next >= this.data.total) this.finish(now);
      return;
    }

    // 点到更大的数字 = 跳读；点到更小的数字 = 回读
    const type = item.rank > expected ? "skip" : "regression";
    rec.errors.push({
      idx: idx,
      expectedIdx: expectedIdx,
      type: type,
      at: now,
    });

    this.setData({
      wrongId: idx,
      errorTip:
        type === "skip"
          ? "跳读了，先找当前最小的数字"
          : "这个数字已经点过了",
    });

    if (this._flashTimer) clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => {
      this._flashTimer = null;
      this.setData({ wrongId: -1, errorTip: "" });
    }, 420);
  },

  finish(endAt) {
    if (this._finished) return;
    this._finished = true;

    const report = computeReport(this._items, {
      startedAt: this.rec.startedAt,
      finishedAt: endAt,
      firstTapAt: this.rec.firstTapAt,
      intervals: this.rec.intervals,
      errors: this.rec.errors,
      taps: this.rec.taps,
      correctCount: this.data.completed,
    });

    const level = this.data.level;
    report.mode = "digit-read-enhanced";
    report.levelId = level.id;
    report.levelName = level.name;
    report.itemCount = level.count;

    getApp().globalData.lastResult = report;
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });

    this.setData({ phase: "done", wrongId: -1, errorTip: "" });
    this._redirectTimer = setTimeout(() => {
      wx.redirectTo({ url: "/pages/result/index" });
    }, RESULT_DELAY_MS);
  },
});
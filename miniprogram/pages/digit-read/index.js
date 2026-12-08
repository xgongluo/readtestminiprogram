// pages/digit-read/index.js
// 舒尔特方格：数字 1..N 随机分布，受试者按从小到大（1、2、3…）的顺序依次点击。
// 记录完成时间、点击间隔、跳读、回视、错误位置，结果暂存于 globalData。

const { LEVELS } = require("../../utils/digit-read-config");

const GRID_WIDTH = 702; // rpx，对应 .page 左右各 24rpx 内边距
const CELL_GAP = 10; // rpx
const TAP_DEBOUNCE = 40; // ms，过滤同一次触摸的重复事件
const DOUBLE_TAP_WINDOW = 350; // ms，刚点过的格子再次触发视为误触

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

Page({
  data: {
    phase: "intro", // intro | ready | running | done
    levels: LEVELS,
    levelIndex: 1,
    level: LEVELS[1],
    cells: [],
    total: 0,
    expected: 1, // 下一个应点击的数字
    completed: 0, // 已正确找到的数字个数
    cellSize: 0,
    fontSize: 68,
    wrongIdx: -1,
    countdown: 3,
    errorTip: "",
  },

  onLoad(options) {
    this.rec = null;
    this._doneAt = {};
    this._lastTapAt = 0;
    this._flashTimer = null;
    this._countdownTimer = null;
    this._finished = false;
    this._interrupted = false;

    if (options && options.level) {
      const idx = LEVELS.findIndex((item) => item.id === options.level);
      if (idx >= 0) {
        this.setData({ levelIndex: idx, level: LEVELS[idx] });
      }
    }
  },

  onUnload() {
    this.clearCountdown();
    if (this._flashTimer) clearTimeout(this._flashTimer);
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
    this.rec = null;
    this.setData({
      phase: "intro",
      cells: [],
      total: 0,
      expected: 1,
      completed: 0,
      wrongIdx: -1,
      errorTip: "",
      countdown: 3,
    });
    wx.showToast({ title: "本次已中断，请重新开始", icon: "none" });
  },

  onSelectLevel(e) {
    const index = Number(e.currentTarget.dataset.index);
    if (!LEVELS[index]) return;
    this.setData({ levelIndex: index, level: LEVELS[index] });
  },

  onStart() {
    this._finished = false;
    this._interrupted = false;
    this.rec = null;
    this._doneAt = {};
    this._lastTapAt = 0;
    this.buildGrid();
    wx.setKeepScreenOn({ keepScreenOn: true, fail() {} });
    this.beginCountdown();
  },

  buildGrid() {
    const level = this.data.level;
    const total = level.rows * level.cols;
    const values = [];
    for (let i = 1; i <= total; i++) values.push(i);
    shuffle(values);

    const cells = values.map((value, index) => ({
      id: index,
      v: value,
      done: false,
    }));
    const cellSize = Math.floor((GRID_WIDTH - CELL_GAP * level.cols) / level.cols);

    this.setData({
      cells,
      total,
      expected: 1,
      completed: 0,
      cellSize,
      fontSize: level.fontSize,
      wrongIdx: -1,
      errorTip: "",
      phase: "ready",
      countdown: 3,
    });
  },

  clearCountdown() {
    if (this._countdownTimer) {
      clearInterval(this._countdownTimer);
      this._countdownTimer = null;
    }
  },

  beginCountdown() {
    this.clearCountdown();
    let n = 3;
    this.setData({ countdown: 3 });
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
    }, 800);
  },

  beginRun() {
    this._doneAt = {};
    this.rec = {
      startedAt: Date.now(),
      firstTapAt: null,
      lastCorrectAt: null,
      intervals: [],
      errors: [],
      skips: [],
      regressions: 0,
      taps: 0,
    };
    this.setData({
      phase: "running",
      expected: 1,
      completed: 0,
      wrongIdx: -1,
      errorTip: "",
    });
  },

  onCellTap(e) {
    if (this.data.phase !== "running" || !this.rec) return;
    const idx = Number(e.currentTarget.dataset.idx);
    if (Number.isNaN(idx)) return;

    const now = Date.now();
    if (now - this._lastTapAt < TAP_DEBOUNCE) return;
    this._lastTapAt = now;

    const rec = this.rec;
    const expected = this.data.expected;
    const total = this.data.total;
    const cells = this.data.cells;
    const cell = cells[idx];
    if (!cell) return;

    // 已找到数字的近距离重复点击视为误触，不计入回视与总点击
    if (
      cell.done &&
      this._doneAt[idx] &&
      now - this._doneAt[idx] < DOUBLE_TAP_WINDOW
    ) {
      return;
    }

    rec.taps += 1;
    if (rec.firstTapAt === null) rec.firstTapAt = now;

    if (cell.v === expected) {
      if (rec.lastCorrectAt !== null) {
        rec.intervals.push(now - rec.lastCorrectAt);
      }
      rec.lastCorrectAt = now;
      this._doneAt[idx] = now;

      const next = expected + 1;
      const patch = {
        expected: next,
        completed: next - 1,
        wrongIdx: -1,
        errorTip: "",
      };
      patch["cells[" + idx + "].done"] = true;
      this.setData(patch);

      if (next > total) this.finish(now);
      return;
    }

    // 点到大数 = 跳读；点到已找到的小数 = 回视
    const type = cell.v > expected ? "skip" : "regression";
    rec.errors.push({
      idx,
      expected,
      type,
      at: now,
      expectedValue: expected,
      actualValue: cell.v,
    });
    if (type === "skip") {
      rec.skips.push({ from: expected, to: cell.v, skipped: cell.v - expected });
    } else {
      rec.regressions += 1;
    }

    this.setData({
      wrongIdx: idx,
      errorTip:
        type === "skip" ? "点错了，先找下一个数字" : "这个数字已经找过了",
    });
    if (this._flashTimer) clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => {
      this.setData({ wrongIdx: -1, errorTip: "" });
    }, 420);
  },

  finish(endAt) {
    if (this._finished) return;
    this._finished = true;

    const rec = this.rec;
    const level = this.data.level;
    const total = this.data.total;
    const totalTime = Math.max(0, endAt - rec.startedAt);

    const intervals = rec.intervals.slice();
    const avg = intervals.length
      ? intervals.reduce((sum, v) => sum + v, 0) / intervals.length
      : 0;
    const maxInterval = intervals.length ? Math.max.apply(null, intervals) : 0;
    const variance = intervals.length
      ? intervals.reduce((sum, v) => sum + (v - avg) * (v - avg), 0) /
        intervals.length
      : 0;
    const skippedCells = rec.skips.reduce((sum, item) => sum + item.skipped, 0);
    const taps = rec.taps;

    const errorList = rec.errors.map((err) => ({
      idx: err.idx,
      expected: err.expected,
      type: err.type,
      row: Math.floor(err.idx / level.cols) + 1,
      col: (err.idx % level.cols) + 1,
      expectedRow: Math.floor(err.expected / level.cols) + 1,
      expectedCol: (err.expected % level.cols) + 1,
      expectedValue: err.expectedValue,
      actualValue: err.actualValue,
    }));

    const report = {
      mode: "schulte",
      levelId: level.id,
      levelName: level.name,
      rows: level.rows,
      cols: level.cols,
      totalCells: total,
      totalTime: totalTime,
      perCell: total > 0 ? totalTime / total : 0,
      avgInterval: avg,
      maxInterval: maxInterval,
      stdInterval: Math.sqrt(variance),
      firstTapLatency: rec.firstTapAt ? rec.firstTapAt - rec.startedAt : null,
      errorCount: rec.errors.length,
      accuracy: taps > 0 ? total / taps : 1,
      skipCount: rec.skips.length,
      skippedCells: skippedCells,
      regressionCount: rec.regressions,
      errorList: errorList,
      finishedAt: Date.now(),
    };

    getApp().globalData.lastResult = report;
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });

    this.setData({ phase: "done", wrongIdx: -1, errorTip: "" });
    setTimeout(() => {
      wx.redirectTo({ url: "/pages/result/index" });
    }, 600);
  },
});
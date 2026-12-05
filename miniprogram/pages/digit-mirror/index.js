// pages/digit-mirror/index.js
// 倒序 / 镜像数字阅读：呈现倒序排列或左右镜像的数字串，受试者选出正确读法。
// 记录每题反应时、正确率与错误类型（顺序颠倒 / 左右混淆 / 镜像误判），结果暂存 globalData。

const { LEVELS, TYPE_TEXT } = require("../../utils/mirror-config");
const { buildTrials, computeReport } = require("../../utils/mirror-engine");

const COUNTDOWN_START = 3;
const COUNTDOWN_STEP = 700;
const FEEDBACK_CORRECT_MS = 600;
const FEEDBACK_WRONG_MS = 950;
const RESULT_DELAY_MS = 550;
const TAP_DEBOUNCE = 60;

function fontFor(length) {
  if (length <= 3) return 150;
  if (length === 4) return 132;
  if (length === 5) return 112;
  return 96;
}

Page({
  data: {
    phase: "intro", // intro | ready | running | done
    levels: LEVELS,
    levelIndex: 0,
    level: LEVELS[0],

    totalTrials: 0,
    trialIndex: 0,
    trial: null,
    options: [],
    stimulusFontSize: 132,

    correctCount: 0,
    selectedIndex: -1,
    correctIndex: -1,
    answered: false,
    feedbackText: "",
    feedbackTone: "",

    countdown: 3,
    errorTip: "",
  },

  onLoad(options) {
    this._plan = [];
    this._answers = [];
    this._startedAt = 0;
    this._shownAt = null;
    this._lastTapAt = 0;
    this._locked = false;
    this._finished = false;
    this._interrupted = false;
    this._countdownTimer = null;
    this._feedbackTimer = null;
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
    if (this._feedbackTimer) clearTimeout(this._feedbackTimer);
    if (this._redirectTimer) clearTimeout(this._redirectTimer);
    this._feedbackTimer = null;
    this._redirectTimer = null;
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });
  },

  onHide() {
    if (this._finished) return;
    if (this.data.phase !== "ready" && this.data.phase !== "running") return;

    // 中途切出会打断计时，本次作废
    this._interrupted = true;
    this.clearCountdown();
    if (this._feedbackTimer) {
      clearTimeout(this._feedbackTimer);
      this._feedbackTimer = null;
    }
    this._locked = true;
  },

  onShow() {
    if (!this._interrupted) return;

    this._interrupted = false;
    this._finished = true;
    this._locked = true;
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });
    this.setData({
      phase: "intro",
      trial: null,
      options: [],
      answered: false,
      selectedIndex: -1,
      correctIndex: -1,
      feedbackText: "",
      feedbackTone: "",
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

    this._finished = false;
    this._answers = [];
    this._startedAt = 0;
    this._locked = false;
    this._lastTapAt = 0;
    this._plan = buildTrials(this.data.level);

    this.setData({
      phase: "ready",
      countdown: COUNTDOWN_START,
      totalTrials: this._plan.length,
      trialIndex: 0,
      correctCount: 0,
      trial: null,
      options: [],
      selectedIndex: -1,
      correctIndex: -1,
      answered: false,
      feedbackText: "",
      feedbackTone: "",
      errorTip: "",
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
    this._finished = false;
    this._locked = false;
    this._answers = [];
    this._startedAt = Date.now();

    this.setData({
      phase: "running",
      trialIndex: 0,
      correctCount: 0,
      answered: false,
      selectedIndex: -1,
      correctIndex: -1,
      feedbackText: "",
      feedbackTone: "",
      errorTip: "",
    });

    this.showTrial(0);
  },

  showTrial(index) {
    const trial = this._plan[index];
    if (!trial) return;

    this._locked = false;
    this._shownAt = null;

    const options = trial.options.map(function (option, idx) {
      return { id: idx, text: option.text };
    });

    this.setData(
      {
        phase: "running",
        trialIndex: index,
        trial: trial,
        options: options,
        stimulusFontSize: fontFor(trial.target.length),
        selectedIndex: -1,
        correctIndex: trial.correctIndex,
        answered: false,
        feedbackText: "",
        feedbackTone: "",
      },
      () => {
        // setData 回调时题目已经渲染完成，作为反应时起点
        this._shownAt = Date.now();
      }
    );
  },

  onOptionTap(e) {
    if (this.data.phase !== "running" || this._locked || this._finished) {
      return;
    }

    const idx = Number(e.currentTarget.dataset.idx);
    const option = this.data.options[idx];
    const trial = this._plan[this.data.trialIndex];
    if (!option || !trial) return;

    const now = Date.now();
    if (now - this._lastTapAt < TAP_DEBOUNCE) return;
    this._lastTapAt = now;

    const chosen = trial.options[idx];
    if (!chosen) return;

    const isCorrect = chosen.type === "correct";
    const rtMs = this._shownAt ? Math.max(0, now - this._shownAt) : 0;

    this._answers.push({
      mode: trial.mode,
      target: trial.target,
      display: trial.display,
      correct: isCorrect,
      rtMs: rtMs,
      chosenText: chosen.text,
      chosenType: isCorrect ? null : chosen.type,
    });

    this._locked = true;
    this.setData({
      answered: true,
      selectedIndex: idx,
      correctIndex: trial.correctIndex,
      correctCount: this.data.correctCount + (isCorrect ? 1 : 0),
      feedbackText: isCorrect
        ? "正确"
        : "错误 · " + (TYPE_TEXT[chosen.type] || "判断失误"),
      feedbackTone: isCorrect ? "good" : "bad",
    });

    const delay = isCorrect ? FEEDBACK_CORRECT_MS : FEEDBACK_WRONG_MS;
    this._feedbackTimer = setTimeout(() => {
      this._feedbackTimer = null;
      this.nextTrial();
    }, delay);
  },

  nextTrial() {
    if (this._feedbackTimer) {
      clearTimeout(this._feedbackTimer);
      this._feedbackTimer = null;
    }
    if (this._finished) return;

    const next = this.data.trialIndex + 1;
    if (next >= this._plan.length) {
      this.finish();
      return;
    }
    this.showTrial(next);
  },

  finish() {
    if (this._finished) return;
    this._finished = true;

    if (this._feedbackTimer) {
      clearTimeout(this._feedbackTimer);
      this._feedbackTimer = null;
    }

    const finishedAt = Date.now();
    const level = this.data.level;
    const report = computeReport(this._answers, {
      startedAt: this._startedAt,
      finishedAt: finishedAt,
    });

    report.mode = "digit-mirror";
    report.levelId = level.id;
    report.levelName = level.name;
    report.digitLength = level.digits;
    report.finishedAt = finishedAt;

    getApp().globalData.lastResult = report;
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });

    this.setData({ phase: "done", feedbackText: "", feedbackTone: "" });
    this._redirectTimer = setTimeout(() => {
      wx.redirectTo({ url: "/pages/result/index" });
    }, RESULT_DELAY_MS);
  },
});
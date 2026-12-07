// pages/glyph-mirror/index.js
// 镜像数字 / 字母匹配：先呈现一个正像标准字符，再按当前指令从多个候选中点出
// 「正像」或「镜像」。记录每题反应时、正确率、分指令表现与错误类型，
// 结果暂存 globalData。

const {
  LEVELS,
  INSTRUCTIONS,
  INSTRUCTION_MODES,
  ERROR_TEXT,
} = require("../../utils/glyph-mirror-config");
const {
  buildTrials,
  computeReport,
  classifyError,
  candidateText,
} = require("../../utils/glyph-mirror-engine");

const COUNTDOWN_START = 3;
const COUNTDOWN_STEP = 700;
const FEEDBACK_CORRECT_MS = 600;
const FEEDBACK_WRONG_MS = 1000;
const RESULT_DELAY_MS = 550;
const TAP_DEBOUNCE = 120;

function colsFor(count) {
  return count > 4 ? 3 : 2;
}

function fontFor(count) {
  if (count > 4) return 74;
  return 92;
}

Page({
  data: {
    phase: "intro", // intro | ready | running | done
    levels: LEVELS,
    levelIndex: 0,
    level: LEVELS[0],

    instructionModes: INSTRUCTION_MODES,
    instructionModeIndex: 0,
    instructionMode: INSTRUCTION_MODES[0],

    totalTrials: 0,
    trialIndex: 0,
    trial: null,
    options: [],
    optionCols: 2,
    optionFontSize: 92,

    instructionId: "same",
    instructionText: "找正像",
    instructionPrompt: "找出与标准完全相同的正像",
    instructionRule: "方向不变、字符相同",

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

    if (options && options.instruction) {
      const idx = INSTRUCTION_MODES.findIndex(function (item) {
        return item.id === options.instruction;
      });
      if (idx >= 0) {
        this.setData({
          instructionModeIndex: idx,
          instructionMode: INSTRUCTION_MODES[idx],
        });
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
    this._shownAt = null;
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

  onSelectInstruction(e) {
    const index = Number(e.currentTarget.dataset.index);
    if (!INSTRUCTION_MODES[index]) return;
    this.setData({
      instructionModeIndex: index,
      instructionMode: INSTRUCTION_MODES[index],
    });
  },

  onStart() {
    if (
      this.data.phase === "ready" ||
      this.data.phase === "running" ||
      this.data.phase === "done"
    ) {
      return;
    }

    this._finished = false;
    this._interrupted = false;
    this._answers = [];
    this._startedAt = 0;
    this._shownAt = null;
    this._locked = false;
    this._lastTapAt = 0;
    this._plan = buildTrials(
      this.data.level,
      this.data.instructionMode.id
    );

    this.setData({
      phase: "ready",
      countdown: COUNTDOWN_START,
      totalTrials: this._plan.length,
      trialIndex: 0,
      correctCount: 0,
      trial: null,
      options: [],
      answered: false,
      selectedIndex: -1,
      correctIndex: -1,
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
    this._lastTapAt = 0;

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

    const info = INSTRUCTIONS[trial.instruction];
    this._locked = false;
    this._shownAt = null;

    this.setData(
      {
        phase: "running",
        trialIndex: index,
        trial: trial,
        options: trial.options,
        optionCols: colsFor(trial.options.length),
        optionFontSize: fontFor(trial.options.length),
        instructionId: trial.instruction,
        instructionText: info.name,
        instructionPrompt: trial.prompt,
        instructionRule: info.rule,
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
    const trial = this._plan[this.data.trialIndex];
    const chosen = trial && trial.options[idx];
    if (!trial || !chosen) return;
    if (this._shownAt == null) return;

    const now = Date.now();
    if (now - this._lastTapAt < TAP_DEBOUNCE) return;
    this._lastTapAt = now;

    const isCorrect = idx === trial.correctIndex;
    const rtMs = Math.max(0, now - this._shownAt);
    const errorType = isCorrect ? null : classifyError(trial, chosen);
    const correctMirrored = INSTRUCTIONS[trial.instruction].correctMirrored;
    const correctText = candidateText(trial.target, correctMirrored);

    this._answers.push({
      instruction: trial.instruction,
      target: trial.target,
      pool: trial.pool,
      correct: isCorrect,
      rtMs: rtMs,
      correctMirrored: correctMirrored,
      correctText: correctText,
      chosen: {
        char: chosen.char,
        mirrored: chosen.mirrored,
        text: chosen.text,
      },
      errorType: errorType,
    });

    this._locked = true;
    this.setData({
      answered: true,
      selectedIndex: idx,
      correctIndex: trial.correctIndex,
      correctCount: this.data.correctCount + (isCorrect ? 1 : 0),
      feedbackText: isCorrect
        ? "正确"
        : "错误 · " +
          (ERROR_TEXT[errorType] || "判断失误") +
          "（正确项：" +
          correctText +
          "）",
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
    const mode = this.data.instructionMode;
    const report = computeReport(this._answers, {
      startedAt: this._startedAt,
      finishedAt: finishedAt,
    });

    report.mode = "glyph-mirror";
    report.levelId = level.id;
    report.levelName = level.name;
    report.levelOptions = level.options;
    report.instructionMode = mode.id;
    report.instructionModeName = mode.name;
    report.finishedAt = finishedAt;

    getApp().globalData.lastResult = report;
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });

    this.setData({ phase: "done", feedbackText: "", feedbackTone: "" });
    this._redirectTimer = setTimeout(() => {
      wx.redirectTo({ url: "/pages/result/index" });
    }, RESULT_DELAY_MS);
  },
});
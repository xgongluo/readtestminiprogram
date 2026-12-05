// pages/figure-mirror/index.js
// 镜像图形判断：屏幕左右各呈现一个图形，要求判断右侧是否为左侧的左右镜像，
// 点击「是 / 否」。图形由简单线条逐步过渡到复杂轮廓、字母数字与生活图形。
// 记录正确率、反应时、左右混淆率、镜像误判率与错误类型，结果暂存 globalData。

const {
  LEVELS,
  ERROR_TEXT,
  getFigure,
} = require("../../utils/figure-config");
const { buildTrials, computeReport, classifyError } = require("../../utils/figure-engine");
const {
  drawStage,
  drawCountdown,
} = require("../../utils/figure-draw");

const COUNTDOWN_START = 3;
const COUNTDOWN_STEP = 700;
const FEEDBACK_CORRECT_MS = 620;
const FEEDBACK_WRONG_MS = 1050;
const RESULT_DELAY_MS = 550;
const TAP_DEBOUNCE = 220;

Page({
  data: {
    phase: "intro", // intro | ready | running | done
    levels: LEVELS,
    levelIndex: 0,
    level: LEVELS[0],

    totalTrials: 0,
    trialIndex: 0,
    trial: null,
    prompt: "",

    correctCount: 0,
    answered: false,
    selectedAnswer: "",
    correctAnswer: "",
    actualRelationText: "",
    feedbackText: "",
    feedbackTone: "",

    countdown: 3,
    stageW: 320,
    stageH: 205,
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
    this._canvas = null;
    this._ctx = null;
    this._canvasReady = false;
    this._cssW = 0;
    this._cssH = 0;

    let win = null;
    try {
      win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    } catch (err) {
      win = null;
    }
    const windowWidth = (win && win.windowWidth) || 375;
    const stageW = Math.max(270, Math.min(430, windowWidth - 40));
    const stageH = Math.round(stageW * 0.64);
    this.setData({ stageW: stageW, stageH: stageH });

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

    // 返回说明页后 canvas 会被卸载，重置引用以便重新开始时重新查询
    this._canvas = null;
    this._ctx = null;
    this._canvasReady = false;
    this._cssW = 0;
    this._cssH = 0;

    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });
    this.setData({
      phase: "intro",
      trial: null,
      answered: false,
      selectedAnswer: "",
      correctAnswer: "",
      feedbackText: "",
      feedbackTone: "",
      countdown: COUNTDOWN_START,
      errorTip: "",
    });
    wx.showToast({ title: "本次已中断，请重新开始", icon: "none" });
  },

  onSelectLevel(e) {
    const index = Number(e.currentTarget.dataset.index);
    if (!LEVELS[index]) return;
    this.setData({ levelIndex: index, level: LEVELS[index] });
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
    this._canvas = null;
    this._ctx = null;
    this._canvasReady = false;
    this._cssW = 0;
    this._cssH = 0;
    this._plan = buildTrials(this.data.level);

    this.setData({
      phase: "ready",
      countdown: COUNTDOWN_START,
      totalTrials: this._plan.length,
      trialIndex: 0,
      correctCount: 0,
      trial: null,
      prompt: "",
      answered: false,
      selectedAnswer: "",
      correctAnswer: "",
      actualRelationText: "",
      feedbackText: "",
      feedbackTone: "",
      errorTip: "",
    });

    wx.setKeepScreenOn({ keepScreenOn: true, fail() {} });

    const self = this;
    // 等 canvas 节点真正挂载后再查询
    wx.nextTick(function () {
      self
        .prepareCanvas(6)
        .then(function () {
          self.beginCountdown();
        })
        .catch(function () {
          wx.showToast({ title: "画布初始化失败，请重试", icon: "none" });
          self.setData({ phase: "intro" });
        });
    });
  },

  prepareCanvas(retries) {
    const self = this;
    if (this._canvasReady && this._canvas) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      wx.createSelectorQuery()
        .in(self)
        .select("#figureStage")
        .fields({ node: true, size: true })
        .exec(function (res) {
          const info = res && res[0];
          if (!info || !info.node || !info.width || !info.height) {
            if (retries > 0) {
              setTimeout(function () {
                self
                  .prepareCanvas(retries - 1)
                  .then(resolve)
                  .catch(reject);
              }, 80);
            } else {
              reject(new Error("canvas not found"));
            }
            return;
          }
          try {
            const canvas = info.node;
            const win = wx.getWindowInfo
              ? wx.getWindowInfo()
              : wx.getSystemInfoSync();
            const dpr = win.pixelRatio || 2;
            canvas.width = Math.round(info.width * dpr);
            canvas.height = Math.round(info.height * dpr);
            const ctx = canvas.getContext("2d");
            ctx.scale(dpr, dpr);
            self._canvas = canvas;
            self._ctx = ctx;
            self._cssW = info.width;
            self._cssH = info.height;
            self._canvasReady = true;
            resolve();
          } catch (err) {
            reject(err);
          }
        });
    });
  },

  paintCountdown(text) {
    if (!this._ctx) return;
    drawCountdown(this._ctx, {
      width: this._cssW,
      height: this._cssH,
      text: text,
    });
  },

  paintTrial(trial) {
    if (!this._ctx) return;
    const figure = getFigure(trial.figureId);
    drawStage(this._ctx, {
      width: this._cssW,
      height: this._cssH,
      leftFigure: figure,
      rightFigure: figure,
      rightTransform: trial.relation,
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
    let n = COUNTDOWN_START;
    this.setData({ countdown: COUNTDOWN_START });
    this.paintCountdown(COUNTDOWN_START);

    this._countdownTimer = setInterval(() => {
      n -= 1;
      if (n > 0) {
        this.setData({ countdown: n });
        this.paintCountdown(n);
      } else if (n === 0) {
        this.setData({ countdown: "开始" });
        this.paintCountdown("开始");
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
      selectedAnswer: "",
      correctAnswer: "",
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

    this.setData(
      {
        phase: "running",
        trialIndex: index,
        trial: trial,
        prompt: trial.prompt,
        answered: false,
        selectedAnswer: "",
        correctAnswer: "",
        actualRelationText: "",
        feedbackText: "",
        feedbackTone: "",
      },
      () => {
        // 画布绘制完成后再开始计反应时
        this.paintTrial(trial);
        this._shownAt = Date.now();
      }
    );
  },

  onAnswer(e) {
    if (this.data.phase !== "running" || this._locked || this._finished) {
      return;
    }

    const answer = e.currentTarget.dataset.answer;
    if (answer !== "yes" && answer !== "no") return;
    if (this._shownAt == null) return;

    const now = Date.now();
    if (now - this._lastTapAt < TAP_DEBOUNCE) return;
    this._lastTapAt = now;

    const trial = this._plan[this.data.trialIndex];
    if (!trial) return;

    const isCorrect = answer === trial.correctAnswer;
    const rtMs = Math.max(0, now - this._shownAt);
    const errorType = isCorrect
      ? null
      : classifyError(trial.relation, answer);

    this._answers.push({
      figureId: trial.figureId,
      figureName: trial.figureName,
      category: trial.category,
      categoryText: trial.categoryText,
      relation: trial.relation,
      relationText: trial.relationText,
      isMirror: trial.isMirror,
      correctAnswer: trial.correctAnswer,
      chosenAnswer: answer,
      correct: isCorrect,
      errorType: errorType,
      rtMs: rtMs,
    });

    this._locked = true;

    let feedbackText = "正确";
    if (!isCorrect) {
      feedbackText =
        "错误 · " +
        (ERROR_TEXT[errorType] || "判断失误") +
        "（实际：" +
        trial.relationText +
        "）";
    }

    this.setData({
      answered: true,
      selectedAnswer: answer,
      correctAnswer: trial.correctAnswer,
      actualRelationText: trial.relationText,
      correctCount: this.data.correctCount + (isCorrect ? 1 : 0),
      feedbackText: feedbackText,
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

    report.mode = "figure-mirror";
    report.levelId = level.id;
    report.levelName = level.name;
    report.categories = level.categories;
    report.finishedAt = finishedAt;

    getApp().globalData.lastResult = report;
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });

    this.setData({ phase: "done", feedbackText: "", feedbackTone: "" });
    this._redirectTimer = setTimeout(() => {
      wx.redirectTo({ url: "/pages/result/index" });
    }, RESULT_DELAY_MS);
  },
});
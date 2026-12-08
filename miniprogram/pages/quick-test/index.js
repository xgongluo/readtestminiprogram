// pages/quick-test/index.js
// 普通模式：按 quick-test-config 的模块列表连续作答，每个模块的题量由
// 模块列表决定，完成一题后自动进入下一题，最后汇总到结果页。
// 题量、进度与提示文案都从模块列表计算，新增模块后无需改题量。
// 出题与评分在 utils/quick-test-engine.js 中，本页只负责流程与作答交互。

const {
  MODULES,
  QUESTION_COUNT,
  findDifficulty,
  DEFAULT_DIFFICULTY_ID,
} = require("../../utils/quick-test-config");
const {
  buildSession,
  buildStations,
  buildQuickResult,
  describeItem,
} = require("../../utils/quick-test-engine");
const { getFigure } = require("../../utils/figure-config");
const { drawStage } = require("../../utils/figure-draw");
const { buildPath } = require("../../utils/path");
const {
  RADIUS_RATIO,
  RADIUS_MIN,
  RADIUS_MAX,
  TAP_TOLERANCE_RATIO,
  TAP_MOVE_LIMIT,
  TAP_TIME_LIMIT,
  REVERSE_SKIP_CHANCE,
} = require("../../utils/track-config");
// 追踪模块的运动与记账全部复用专业模式同一套纯函数，
// 避免「同一关卡在两套模式里跑出不同的任务」。
const { judgeTapGesture } = require("../../utils/track-input");
const { createTracker } = require("../../utils/track-metrics");
const {
  nextReverseDelay,
  nextReverseExtendDelay,
  shouldFlipDirection,
} = require("../../utils/track-motion");

const COUNTDOWN_START = 3;
const COUNTDOWN_STEP = 700;
const FEEDBACK_CORRECT_MS = 620;
const FEEDBACK_WRONG_MS = 980;
const BETWEEN_MS = 1050;
const LAST_DELAY_MS = 650;
const TAP_DEBOUNCE = 50;
const DOUBLE_TAP_WINDOW = 350;

function mod(value, length) {
  return ((value % length) + length) % length;
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

function dist(x1, y1, x2, y2) {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return Math.sqrt(dx * dx + dy * dy);
}

function mirrorFontFor(length) {
  if (length <= 3) return 150;
  if (length === 4) return 132;
  if (length === 5) return 112;
  return 96;
}

function colsFor(count) {
  return count > 4 ? 3 : 2;
}

function glyphFontFor(count) {
  return count > 4 ? 74 : 92;
}

// 演示变体：倒序 / 镜像模块各只演示自己的题型；字符匹配按本题指令演示。
function demoVariantFor(item) {
  if (!item) return "";
  if (item.type === "digit-mirror") return item.moduleMode || "";
  if (item.type === "glyph-mirror" && item.data && item.data.trial) {
    return item.data.trial.instruction || "";
  }
  return "";
}

function emptyGrid() {
  return {
    cells: [],
    total: 0,
    expected: 1,
    completed: 0,
    cellSize: 0,
    fontSize: 68,
    wrongIdx: -1,
    errorTip: "",
  };
}

function emptyEnhanced() {
  return {
    items: [],
    total: 0,
    completed: 0,
    height: 0,
    fontSize: 42,
    wrongId: -1,
    errorTip: "",
  };
}

function emptyTrack(stageW, stageH) {
  return {
    targetDigit: 0,
    hits: 0,
    misses: 0,
    // 旧规则会丢弃、现在已计入的手势数（按住 / 拖动）
    recovered: 0,
    timeLeft: 0,
    tip: "点中目标数字，不要停",
    errorTip: "",
    stageW: stageW,
    stageH: stageH,
  };
}

function emptyMirror() {
  return {
    trial: null,
    options: [],
    fontSize: 132,
    answered: false,
    selectedIndex: -1,
    correctIndex: -1,
    // reveal：是否揭示正确项。只有答对时为 true；答错时页面不标记正确答案，
    // 孩子档反馈只留一句「下一题」（见 docs/ui-child-friendly-checklist.md 第 8 点）
    reveal: false,
    feedbackText: "",
    feedbackTone: "",
  };
}

function emptyFigure(stageW, stageH) {
  return {
    trial: null,
    stageW: stageW,
    stageH: stageH,
    answered: false,
    selectedAnswer: "",
    correctAnswer: "",
    // reveal 语义同 emptyMirror：答错不揭示正确答案
    reveal: false,
    feedbackText: "",
    feedbackTone: "",
  };
}

function emptyGlyph() {
  return {
    trial: null,
    options: [],
    optionCols: 2,
    optionFontSize: 92,
    instructionText: "",
    answered: false,
    selectedIndex: -1,
    correctIndex: -1,
    // reveal 语义同 emptyMirror：答错不揭示正确项
    reveal: false,
    feedbackText: "",
    feedbackTone: "",
  };
}

Page({
  data: {
    // demo：每个模块第 1 题前的 3 秒规则演示。演示期间不呈现刺激、
    // 不启动任何作答计时；用户点「开始」后才进入 running。
    phase: "ready", // ready | demo | running | between | done | aborted
    difficulty: { id: "", name: "" },
    itemIndex: 0,
    itemTotal: QUESTION_COUNT,
    item: {
      type: "",
      title: "",
      cue: "",
      questionIndex: 0,
      questionTotal: 1,
    },
    demoType: "",
    demoVariant: "",
    route: [],
    countdown: COUNTDOWN_START,
    feedback: { tone: "", title: "", text: "" },

    grid: emptyGrid(),
    enhanced: emptyEnhanced(),
    track: emptyTrack(320, 374),
    mirror: emptyMirror(),
    figure: emptyFigure(320, 205),
    glyph: emptyGlyph(),
  },

  onLoad(options) {
    const fallback = findDifficulty(DEFAULT_DIFFICULTY_ID);
    const difficulty =
      findDifficulty(options && options.level) || fallback;
    this._difficulty = difficulty;

    let win = null;
    try {
      win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    } catch (err) {
      win = null;
    }
    const windowWidth = (win && win.windowWidth) || 375;
    const trackW = Math.max(280, Math.min(430, windowWidth - 24));
    const trackH = Math.round(trackW * 1.168);
    const figureW = Math.max(270, Math.min(430, windowWidth - 40));
    const figureH = Math.round(figureW * 0.64);

    this._trackStageW = trackW;
    this._trackStageH = trackH;
    this._figureStageW = figureW;
    this._figureStageH = figureH;

    this._session = buildSession(difficulty);
    this._resultsMap = {};
    this._itemIndex = 0;
    this._completed = false;
    this._finishedSession = false;
    this._interrupted = false;
    this._sessionStartedAt = 0;
    // 规则演示、跳关确认等等待时间不计入整场用时：_pausedMs 在这些时刻累加，
    // 汇总结果时从 durationMs 中扣掉（单题计时本来就从刺激呈现后起算）。
    this._pausedMs = 0;
    this._demoStartedAt = 0;
    this._modalStartedAt = 0;
    this._jumpResume = null;
    this._demoEnabled = true;

    this._countdownTimer = null;
    this._feedbackTimer = null;
    this._flashTimer = null;
    this._trackTipTimer = null;
    this._trackRaf = 0;
    this._trackStopped = true;

    this._gridRec = null;
    this._gridDoneAt = {};
    this._gridFinished = false;
    this._enhancedRec = null;
    this._enhancedSequence = [];
    this._enhancedDoneAt = {};
    this._enhancedFinished = false;
    this._mirrorShownAt = null;
    this._figureShownAt = null;
    this._glyphShownAt = null;
    this._track = null;
    this._tracker = null;
    this._touch = null;

    this._trackCanvas = null;
    this._trackCtx = null;
    this._trackRect = null;
    this._trackCanvasReady = false;
    this._figureCanvas = null;
    this._figureCtx = null;
    this._figureCanvasReady = false;
    this._figureCssW = 0;
    this._figureCssH = 0;

    this.setData({
      difficulty: { id: difficulty.id, name: difficulty.name },
      itemTotal: this._session.items.length,
      route: this.routeFor(0),
      countdown: COUNTDOWN_START,
      track: emptyTrack(trackW, trackH),
      figure: emptyFigure(figureW, figureH),
    });
  },

  onReady() {
    this.beginCountdown();
  },

  onUnload() {
    this.teardown();
  },

  onHide() {
    if (this._finishedSession) return;
    if (this.data.phase === "aborted") return;
    if (
      this.data.phase !== "ready" &&
      this.data.phase !== "demo" &&
      this.data.phase !== "running" &&
      this.data.phase !== "between"
    ) {
      return;
    }

    this._interrupted = true;
    this.clearCountdown();
    this.clearFeedbackTimer();
    this.stopTrackLoop();
    this._trackStopped = true;
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });
  },

  onShow() {
    if (!this._interrupted) return;

    this._interrupted = false;
    this._finishedSession = true;
    this.stopTrackLoop();
    this.clearCountdown();
    this.clearFeedbackTimer();
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });
    this.setData({ phase: "aborted", countdown: COUNTDOWN_START });
    wx.showToast({ title: "本次测试已中断", icon: "none" });
  },

  teardown() {
    this.stopTrackLoop();
    this.clearCountdown();
    this.clearFeedbackTimer();
    this._jumpResume = null;
    this._modalStartedAt = 0;
    if (this._flashTimer) {
      clearTimeout(this._flashTimer);
      this._flashTimer = null;
    }
    if (this._trackTipTimer) {
      clearTimeout(this._trackTipTimer);
      this._trackTipTimer = null;
    }
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });
  },

  clearCountdown() {
    if (this._countdownTimer) {
      clearInterval(this._countdownTimer);
      this._countdownTimer = null;
    }
  },

  clearFeedbackTimer() {
    if (this._feedbackTimer) {
      clearTimeout(this._feedbackTimer);
      this._feedbackTimer = null;
    }
  },

  beginCountdown() {
    this.clearCountdown();
    let n = COUNTDOWN_START;
    this.setData({ phase: "ready", countdown: COUNTDOWN_START });

    this._countdownTimer = setInterval(() => {
      n -= 1;
      if (n > 0) {
        this.setData({ countdown: n });
      } else if (n === 0) {
        this.setData({ countdown: "开始" });
      } else {
        this.clearCountdown();
        this._sessionStartedAt = Date.now();
        wx.setKeepScreenOn({ keepScreenOn: true, fail() {} });
        this.startItem(0);
      }
    }, COUNTDOWN_STEP);
  },

  onRestart() {
    if (this._restarting) return;
    this._restarting = true;

    this.teardown();
    this._session = buildSession(this._difficulty);
    this._resultsMap = {};
    this._itemIndex = 0;
    this._completed = false;
    this._finishedSession = false;
    this._interrupted = false;
    this._sessionStartedAt = 0;
    this._pausedMs = 0;
    this._demoStartedAt = 0;
    this._modalStartedAt = 0;
    this._jumpResume = null;
    this._trackCanvas = null;
    this._trackCtx = null;
    this._trackCanvasReady = false;
    this._figureCanvas = null;
    this._figureCtx = null;
    this._figureCanvasReady = false;

    this.setData(
      {
        phase: "ready",
        itemIndex: 0,
        demoType: "",
        demoVariant: "",
        route: this.routeFor(0),
        countdown: COUNTDOWN_START,
        feedback: { tone: "", title: "", text: "" },
        grid: emptyGrid(),
        enhanced: emptyEnhanced(),
        track: emptyTrack(this._trackStageW, this._trackStageH),
        mirror: emptyMirror(),
        figure: emptyFigure(this._figureStageW, this._figureStageH),
        glyph: emptyGlyph(),
      },
      () => {
        this._restarting = false;
        this.beginCountdown();
      }
    );
  },

  onBackHome() {
    wx.reLaunch({ url: "/pages/index/index" });
  },

  // ---------------- 进度站点与跳关 ----------------

  // buildStations 只按位置推导 done / current / pending；被跳关绕过的模块
  // 位置已过但没有任何作答，标成 skipped，避免进度条虚报「已完成」。
  routeFor(index) {
    const stations = buildStations(this._session.items, index);
    for (let i = 0; i < stations.length; i++) {
      const station = stations[i];
      if (station.state !== "done") continue;
      if (!this.moduleHasResults(station.moduleIndex)) {
        station.state = "skipped";
      } else if (!this.moduleComplete(station.moduleIndex)) {
        // 模块只做了部分题就被跳走：既不是「已完成」也不是「未作答」
        station.state = "partial";
      }
    }
    return stations;
  },

  moduleHasResults(moduleIndex) {
    const items = this._session.items;
    const keys = Object.keys(this._resultsMap);
    for (let i = 0; i < keys.length; i++) {
      const item = items[Number(keys[i])];
      if (item && item.moduleIndex === moduleIndex) return true;
    }
    return false;
  },

  moduleComplete(moduleIndex) {
    const items = this._session.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].moduleIndex === moduleIndex && !this._resultsMap[i]) {
        return false;
      }
    }
    return true;
  },

  // 点击进度站点跳到某个模块的第 1 题。
  // 向前跳：中间没做过的题在结果里如实记为「未作答」；
  // 向后跳 / 重做已有结果的模块：该模块及之后的结果清除后重做。
  onStationTap(e) {
    const phase = this.data.phase;
    if (phase !== "demo" && phase !== "running" && phase !== "between") {
      return;
    }

    const index = Number(e.currentTarget.dataset.index);
    const station = this.data.route[index];
    if (!station) return;

    const currentItem = this._session.items[this._itemIndex];
    const currentModule = currentItem ? currentItem.moduleIndex : 0;

    if (
      station.moduleIndex === currentModule &&
      !this.moduleComplete(currentModule)
    ) {
      wx.showToast({ title: "当前就是这一关", icon: "none" });
      return;
    }

    const redo =
      station.moduleIndex <= currentModule ||
      this.moduleHasResults(station.moduleIndex);

    // 打开确认框前先冻结当前题：弹窗期间计时与自动跳题不能继续跑，
    // 否则「答案照收」或「自动进入下一题」会发生在用户还在犹豫的时候。
    this._jumpResume = null;
    if (phase === "between") {
      this.clearFeedbackTimer();
      this._jumpResume = { type: "next" };
    } else if (phase === "running") {
      this.clearFeedbackTimer();
      this.stopTrackLoop();
      this._jumpResume = { type: "restart" };
    }

    const self = this;
    this._modalStartedAt = Date.now();
    wx.showModal({
      title: "跳到这一关？",
      content: this.jumpPrompt(station, currentModule, redo),
      confirmText: "跳过去",
      cancelText: "取消",
      success: function (res) {
        self.addPausedSinceModal();
        if (res && res.confirm) {
          self._jumpResume = null;
          self.jumpToModule(station);
          return;
        }
        self.resumeAfterJumpCancel();
      },
      fail: function () {
        self.addPausedSinceModal();
        self.resumeAfterJumpCancel();
      },
    });
  },

  // 取消跳关：恢复弹窗前冻结的流程。
  // 题间取消 → 进入下一题；作答中取消 → 本题从头重新计分（旧的部分作答作废）。
  resumeAfterJumpCancel() {
    const resume = this._jumpResume;
    this._jumpResume = null;
    if (!resume || this._interrupted || this._finishedSession) return;

    if (resume.type === "next") {
      const next = this._itemIndex + 1;
      if (next < this._session.items.length) this.startItem(next);
      return;
    }
    this.restartCurrentItem();
  },

  restartCurrentItem() {
    if (this._finishedSession) return;
    const item = this._session.items[this._itemIndex];
    if (!item) return;
    this._completed = false;
    this.setData(
      {
        phase: "running",
        feedback: { tone: "", title: "", text: "" },
      },
      () => {
        this.beginItem(item);
      }
    );
  },

  addPausedSinceModal() {
    if (!this._modalStartedAt) return;
    this._pausedMs += Math.max(0, Date.now() - this._modalStartedAt);
    this._modalStartedAt = 0;
  },

  jumpPrompt(station, currentModule, redo) {
    const parts = ["跳到「" + station.title + "」？"];
    if (redo) {
      parts.push("这一关及之后的结果会清除，从本关第 1 题重新开始。");
    } else {
      let skipped = 0;
      for (let i = 0; i < this._session.items.length; i++) {
        const item = this._session.items[i];
        if (
          item.moduleIndex > currentModule &&
          item.moduleIndex < station.moduleIndex &&
          !this._resultsMap[i]
        ) {
          skipped += 1;
        }
      }
      if (skipped > 0) {
        parts.push("中间 " + skipped + " 道题会记为「未作答」。");
      }
      if (!this.moduleComplete(currentModule)) {
        parts.push("当前这一关没做完的题也会记为「未作答」。");
      }
    }
    if (this.data.phase === "running") {
      parts.push("当前这道题的作答不会计入结果；取消会从本题开头重新计时。");
    }
    return parts.join("");
  },

  jumpToModule(station) {
    if (!station) return;
    this._jumpResume = null;
    this._modalStartedAt = 0;

    // 丢弃正在进行的计时与反馈：当前题（若有）作废，不写入结果
    this.clearFeedbackTimer();
    if (this._flashTimer) {
      clearTimeout(this._flashTimer);
      this._flashTimer = null;
    }
    if (this._trackTipTimer) {
      clearTimeout(this._trackTipTimer);
      this._trackTipTimer = null;
    }
    this.stopTrackLoop();
    this._trackStopped = true;
    this._track = null;

    // 该模块及之后的结果全部作废；被绕过的中间题不写入结果，汇总时
    // 按「未作答」补齐，所以结果页的题号与整场题量始终一致。
    const items = this._session.items;
    const keys = Object.keys(this._resultsMap);
    for (let i = 0; i < keys.length; i++) {
      const idx = Number(keys[i]);
      const item = items[idx];
      if (!item || item.moduleIndex >= station.moduleIndex) {
        delete this._resultsMap[idx];
      }
    }

    if (this._demoStartedAt) {
      this._pausedMs += Math.max(0, Date.now() - this._demoStartedAt);
      this._demoStartedAt = 0;
    }

    this.startItem(station.firstIndex);
  },

  // ---------------- 流程 ----------------

  startItem(index) {
    if (this._finishedSession) return;
    const item = this._session.items[index];
    if (!item) return;

    this.clearFeedbackTimer();
    if (this._flashTimer) {
      clearTimeout(this._flashTimer);
      this._flashTimer = null;
    }
    if (this._trackTipTimer) {
      clearTimeout(this._trackTipTimer);
      this._trackTipTimer = null;
    }

    this._itemIndex = index;
    this._completed = false;
    this._itemStartedAt = Date.now();

    const route = this.routeFor(index);
    // 每个模块的第 1 题前先播一遍规则演示（多题模块只在第 1 题前播）。
    // 演示本身不计时；用户点「开始」（onDemoStart）后才 beginItem，
    // 各题的 startedAt / _shownAt 都在 beginItem 之后才写入。
    const showDemo = item.questionIndex === 0 && this._demoEnabled !== false;

    this.setData(
      {
        phase: showDemo ? "demo" : "running",
        itemIndex: index,
        item: {
          type: item.type,
          title: item.title,
          cue: item.cue,
          questionIndex: item.questionIndex,
          questionTotal: item.questionTotal,
        },
        demoType: showDemo ? item.type : "",
        demoVariant: showDemo ? demoVariantFor(item) : "",
        route: route,
        feedback: { tone: "", title: "", text: "" },
      },
      () => {
        if (showDemo) {
          this._demoStartedAt = Date.now();
          return;
        }
        this.beginItem(item);
      }
    );
  },

  // 演示结束、用户点「开始」后进入真实作答。计时从这一刻的 beginItem 起算。
  onDemoStart() {
    if (this.data.phase !== "demo") return;

    if (this._demoStartedAt) {
      this._pausedMs += Math.max(0, Date.now() - this._demoStartedAt);
      this._demoStartedAt = 0;
    }

    const item = this._session.items[this._itemIndex];
    if (!item) return;
    this.setData({ phase: "running" }, () => {
      this.beginItem(item);
    });
  },

  beginItem(item) {
    if (item.type === "digit-read") return this.beginGrid(item);
    if (item.type === "digit-read-enhanced") return this.beginEnhanced(item);
    if (item.type === "track-click") return this.beginTrack(item);
    if (item.type === "digit-mirror") return this.beginMirror(item);
    if (item.type === "figure-mirror") return this.beginFigure(item);
    if (item.type === "glyph-mirror") return this.beginGlyph(item);
  },

  completeItem(result) {
    if (this._completed || this._finishedSession) return;
    this._completed = true;
    this.clearFeedbackTimer();
    this.stopTrackLoop();

    result.title = this.data.item.title;
    result.questionIndex = this.data.item.questionIndex;
    result.questionTotal = this.data.item.questionTotal;
    const desc = describeItem(result, this._difficulty);
    // 按题目下标记账：跳关后仍能精确知道哪些题做过、哪些题被绕过
    this._resultsMap[this._itemIndex] = result;

    const index = this._itemIndex;
    const isLast = index >= this._session.items.length - 1;
    const route = this.routeFor(index + 1);

    // 孩子档反馈（第 8 点）：判断题答错时题间遮罩也只说「下一题」，
    // 不在题目之间重提「判断错误」。对错明细仍完整进入结果报告（成人层）。
    const wrongChoice = desc.correct === false;
    this.setData({
      phase: isLast ? "done" : "between",
      route: route,
      feedback: {
        tone: wrongChoice ? "" : "good",
        title: isLast ? "全部完成" : "本题完成",
        text: wrongChoice ? "下一题" : desc.summary,
      },
    });

    const self = this;
    this._feedbackTimer = setTimeout(
      function () {
        self._feedbackTimer = null;
        if (isLast) self.finishSession();
        else self.startItem(index + 1);
      },
      isLast ? LAST_DELAY_MS : BETWEEN_MS
    );
  },

  finishSession() {
    if (this._finishedSession) return;
    this._finishedSession = true;
    this.stopTrackLoop();
    this.clearCountdown();
    this.clearFeedbackTimer();
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });

    // 跳关可能留下没做过的题：按题目顺序补齐「未作答」占位，
  // 让结果页的题号与「共 N 题」始终对应整场测试，而不是只对应做过的题。
    const ordered = this._session.items.map((item, index) => {
      const result = this._resultsMap[index];
      if (result) return result;
      return {
        type: item.type,
        title: item.title,
        questionIndex: item.questionIndex,
        questionTotal: item.questionTotal,
        durationMs: null,
        skipped: true,
        data: {},
      };
    });

    const report = buildQuickResult(ordered, this._difficulty, {
      startedAt: this._sessionStartedAt || this._itemStartedAt || Date.now(),
      finishedAt: Date.now(),
      // 规则演示、跳关确认等等待不算用时
      pausedMs: this._pausedMs || 0,
    });

    getApp().globalData.lastResult = report;
    wx.redirectTo({ url: "/pages/quick-result/index" });
  },

  // ---------------- 第 1 题：舒尔特方格 ----------------

  beginGrid(item) {
    this._gridRec = {
      startedAt: Date.now(),
      firstTapAt: null,
      lastCorrectAt: null,
      intervals: [],
      errors: [],
      taps: 0,
    };
    this._gridDoneAt = {};
    this._gridFinished = false;
    this._lastTapAt = 0;

    this.setData({
      grid: Object.assign({}, item.data, {
        expected: 1,
        completed: 0,
        wrongIdx: -1,
        errorTip: "",
      }),
    });
  },

  onGridTap(e) {
    if (this.data.phase !== "running") return;
    if (this.data.item.type !== "digit-read") return;
    if (!this._gridRec || this._gridFinished) return;

    const idx = Number(e.currentTarget.dataset.idx);
    const grid = this.data.grid;
    const cell = grid.cells[idx];
    if (!cell) return;

    const now = Date.now();
    if (now - this._lastTapAt < TAP_DEBOUNCE) return;
    this._lastTapAt = now;

    if (
      cell.done &&
      this._gridDoneAt[idx] &&
      now - this._gridDoneAt[idx] < DOUBLE_TAP_WINDOW
    ) {
      return;
    }

    const rec = this._gridRec;
    rec.taps += 1;
    if (rec.firstTapAt === null) rec.firstTapAt = now;

    if (cell.v === grid.expected) {
      if (rec.lastCorrectAt !== null) {
        rec.intervals.push(now - rec.lastCorrectAt);
      }
      rec.lastCorrectAt = now;
      this._gridDoneAt[idx] = now;

      const next = grid.expected + 1;
      const cells = grid.cells.map(function (current, cellIndex) {
        if (cellIndex !== idx) return current;
        return Object.assign({}, current, { done: true });
      });

      this.setData({
        grid: Object.assign({}, grid, {
          cells: cells,
          expected: next,
          completed: next - 1,
          wrongIdx: -1,
          errorTip: "",
        }),
      });

      if (next > grid.total) this.finishGrid(now);
      return;
    }

    const type = cell.v > grid.expected ? "skip" : "regression";
    rec.errors.push({ idx: idx, expected: grid.expected, type: type });
    this.setData({
      grid: Object.assign({}, grid, {
        wrongIdx: idx,
        errorTip: type === "skip" ? "先找下一个数字" : "这个数字已经点过了",
      }),
    });

    if (this._flashTimer) clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => {
      this._flashTimer = null;
      this.setData({
        grid: Object.assign({}, this.data.grid, {
          wrongIdx: -1,
          errorTip: "",
        }),
      });
    }, 420);
  },

  finishGrid(endAt) {
    if (this._completed || this._gridFinished) return;
    this._gridFinished = true;
    const rec = this._gridRec;
    const grid = this.data.grid;
    const totalTime = Math.max(0, endAt - rec.startedAt);
    const result = {
      type: "digit-read",
      durationMs: totalTime,
      data: {
        totalCells: grid.total,
        totalTime: totalTime,
        perCell: grid.total ? totalTime / grid.total : 0,
        errorCount: rec.errors.length,
        taps: rec.taps,
      },
    };

    this._feedbackTimer = setTimeout(() => {
      this._feedbackTimer = null;
      this.completeItem(result);
    }, 260);
  },

  // ---------------- 第 2 题：数字顺序阅读 ----------------

  beginEnhanced(item) {
    this._enhancedRec = {
      startedAt: Date.now(),
      firstTapAt: null,
      lastCorrectAt: null,
      intervals: [],
      errors: [],
      taps: 0,
    };
    this._enhancedSequence = item.data.sequence.slice();
    this._enhancedDoneAt = {};
    this._enhancedFinished = false;
    this._lastTapAt = 0;

    this.setData({
      enhanced: {
        items: item.data.items,
        total: item.data.total,
        height: item.data.height,
        fontSize: item.data.fontSize,
        completed: 0,
        wrongId: -1,
        errorTip: "",
      },
    });
  },

  onEnhancedTap(e) {
    if (this.data.phase !== "running") return;
    if (this.data.item.type !== "digit-read-enhanced") return;
    if (!this._enhancedRec || this._enhancedFinished) return;

    const idx = Number(e.currentTarget.dataset.idx);
    const enhanced = this.data.enhanced;
    const item = enhanced.items[idx];
    if (!item) return;

    const now = Date.now();
    if (now - this._lastTapAt < TAP_DEBOUNCE) return;
    this._lastTapAt = now;

    if (
      item.done &&
      this._enhancedDoneAt[idx] &&
      now - this._enhancedDoneAt[idx] < DOUBLE_TAP_WINDOW
    ) {
      return;
    }

    const rec = this._enhancedRec;
    const expected = enhanced.completed;
    const expectedIdx = this._enhancedSequence[expected];

    rec.taps += 1;
    if (rec.firstTapAt === null) rec.firstTapAt = now;

    if (idx === expectedIdx) {
      if (rec.lastCorrectAt !== null) {
        rec.intervals.push(now - rec.lastCorrectAt);
      }
      rec.lastCorrectAt = now;
      this._enhancedDoneAt[idx] = now;

      const next = expected + 1;
      const items = enhanced.items.map(function (current, itemIndex) {
        if (itemIndex !== idx) return current;
        return Object.assign({}, current, { done: true });
      });

      this.setData({
        enhanced: Object.assign({}, enhanced, {
          items: items,
          completed: next,
          wrongId: -1,
          errorTip: "",
        }),
      });

      if (next >= enhanced.total) this.finishEnhanced(now);
      return;
    }

    const type = item.rank > expected ? "skip" : "regression";
    rec.errors.push({ idx: idx, expectedIdx: expectedIdx, type: type });
    this.setData({
      enhanced: Object.assign({}, enhanced, {
        wrongId: idx,
        errorTip:
          type === "skip" ? "先找当前最小的数字" : "这个数字已经点过了",
      }),
    });

    if (this._flashTimer) clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => {
      this._flashTimer = null;
      this.setData({
        enhanced: Object.assign({}, this.data.enhanced, {
          wrongId: -1,
          errorTip: "",
        }),
      });
    }, 420);
  },

  finishEnhanced(endAt) {
    if (this._completed || this._enhancedFinished) return;
    this._enhancedFinished = true;
    const rec = this._enhancedRec;
    const enhanced = this.data.enhanced;
    const totalTime = Math.max(0, endAt - rec.startedAt);
    const result = {
      type: "digit-read-enhanced",
      durationMs: totalTime,
      data: {
        totalTime: totalTime,
        totalItems: enhanced.total,
        perItem: enhanced.total ? totalTime / enhanced.total : 0,
        errorCount: rec.errors.length,
        taps: rec.taps,
        accuracy: rec.taps > 0 ? enhanced.completed / rec.taps : 1,
      },
    };

    this._feedbackTimer = setTimeout(() => {
      this._feedbackTimer = null;
      this.completeItem(result);
    }, 260);
  },

  // ---------------- 第 3 题：动态数字追踪 ----------------

  beginTrack(item) {
    this._trackCanvas = null;
    this._trackCtx = null;
    this._trackCanvasReady = false;
    this._track = null;
    this._tracker = null;

    this.setData(
      {
        track: Object.assign(
          emptyTrack(this._trackStageW, this._trackStageH),
          {
            timeLeft: Math.ceil(item.data.level.durationMs / 1000),
          }
        ),
      },
      () => {
        wx.nextTick(() => {
          this.prepareTrackCanvas(6)
            .then(() => {
              if (this._finishedSession) return;
              if (this.data.item.type !== "track-click") return;
              this.setupTrackItem(item.data.level);
            })
            .catch(() => {
              wx.showToast({ title: "追踪画布初始化失败", icon: "none" });
              this.completeItem({
                type: "track-click",
                durationMs: 0,
                data: { hits: 0, misses: 0 },
              });
            });
        });
      }
    );
  },

  prepareTrackCanvas(retries) {
    const self = this;
    if (this._trackCanvasReady && this._trackCanvas) return Promise.resolve();

    return new Promise(function (resolve, reject) {
      wx.createSelectorQuery()
        .in(self)
        .select("#qtTrackCanvas")
        .fields({ node: true, size: true, rect: true })
        .exec(function (res) {
          const info = res && res[0];
          if (!info || !info.node || !info.width || !info.height) {
            if (retries > 0) {
              setTimeout(function () {
                self
                  .prepareTrackCanvas(retries - 1)
                  .then(resolve)
                  .catch(reject);
              }, 80);
            } else {
              reject(new Error("track canvas not found"));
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
            self._trackCanvas = canvas;
            self._trackCtx = ctx;
            self._trackCanvasReady = true;
            self._trackRect = { left: info.left || 0, top: info.top || 0 };
            if (info.width && Math.abs(info.width - self._trackStageW) > 1) {
              self.setData({
                track: Object.assign({}, self.data.track, {
                  stageW: info.width,
                  stageH: info.height,
                }),
              });
            }
            resolve();
          } catch (err) {
            reject(err);
          }
        });
    });
  },

  setupTrackItem(level) {
    const w = this._trackStageW;
    const h = this._trackStageH;
    const points = level.points.map(function (p) {
      return { x: p[0] * w, y: p[1] * h };
    });

    const path = buildPath(points, level.closed, 24);
    const speed = w / level.travelSeconds;
    const radius = Math.max(
      RADIUS_MIN,
      Math.min(RADIUS_MAX, w * RADIUS_RATIO)
    );
    const tolerance =
      radius + Math.max(6, w * TAP_TOLERANCE_RATIO);

    const values = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const digitCount = Math.min(1 + level.distractors, values.length);
    const digits = values.slice(0, digitCount);

    // 与专业模式同一套记账：命中/脱靶、中断、首次捕获、偏差都出自 createTracker
    this._tracker = createTracker({
      answerMode: "tap",
      gapThresholdMs: level.gapThresholdMs,
      targetRadiusPx: radius,
    });
    this._tracker.start(0);

    this._track = {
      level: level,
      path: path,
      speed: speed,
      radius: radius,
      tolerance: tolerance,
      targetDigit: digits[0],
      digits: digits.map(function (value) {
        return { value: value, isTarget: value === digits[0] };
      }),
      spacing: path.length / digitCount,
      base: Math.random() * path.length,
      dist: 0,
      dir: 1,
      t: 0,
      elapsed: 0,
      preroll: 1200,
      lastTs: null,
      // 首次换向也随机，避免每局都在同一时刻掉头
      nextReverse: level.reverseEveryMs
        ? nextReverseDelay(level.reverseEveryMs)
        : 0,
      duration: level.durationMs,
      positions: [],
      effects: [],
      lastSecLeft: Math.ceil(level.durationMs / 1000),
    };

    this.setData({
      track: Object.assign({}, this.data.track, {
        targetDigit: digits[0],
        hits: 0,
        misses: 0,
        timeLeft: this._track.lastSecLeft,
        tip: "点中目标数字，不要停",
        errorTip: "",
      }),
    });

    this.startTrackLoop();
  },

  startTrackLoop() {
    const self = this;
    const canvas = this._trackCanvas;
    if (!canvas) return;

    this.stopTrackLoop();
    this._trackStopped = false;

    const step = function (ts) {
      if (self._trackStopped || !self._track) return;
      self._trackRaf = canvas.requestAnimationFrame(step);

      if (self._track.lastTs === null) {
        self._track.lastTs = ts;
        self.drawTrack();
        return;
      }

      let dt = ts - self._track.lastTs;
      self._track.lastTs = ts;
      if (dt < 0) dt = 0;
      if (dt > 100) dt = 100;

      self.tickTrack(dt);
      self.drawTrack();
    };

    this._trackRaf = canvas.requestAnimationFrame(step);
  },

  stopTrackLoop() {
    this._trackStopped = true;
    if (this._trackRaf && this._trackCanvas) {
      try {
        this._trackCanvas.cancelAnimationFrame(this._trackRaf);
      } catch (err) {
        // 部分基础库不支持 cancelAnimationFrame，交由 _trackStopped 停止
      }
    }
    this._trackRaf = 0;
  },

  tickTrack(dt) {
    const tr = this._track;
    if (!tr) return;

    // 进入本题后有约 1.2 秒准备时间：数字静止，便于先看清目标
    tr.elapsed += dt;
    if (tr.elapsed < tr.preroll) {
      tr.positions = this.computeTrackPositions();
      return;
    }

    tr.t += dt;

    const length = tr.path.length;
    if (length > 0) {
      let d = tr.dist + (tr.speed * tr.dir * dt) / 1000;
      if (tr.path.closed) {
        tr.dist = mod(d, length);
      } else {
        if (d > length) {
          d = 2 * length - d;
          tr.dir = -1;
        } else if (d < 0) {
          d = -d;
          tr.dir = 1;
        }
        tr.dist = Math.max(0, Math.min(length, d));
      }
    }

    // 换向调度与专业模式一致：间隔本身随机，到达时刻还有一定概率跳过本次换向，
    // 让数字继续向前一小段再折返，折返位置因此不断变化、无法预判。
    if (tr.level.reverseEveryMs) {
      let guard = 0;
      while (tr.t >= tr.nextReverse && guard < 6) {
        guard += 1;
        if (shouldFlipDirection(Math.random, REVERSE_SKIP_CHANCE)) {
          tr.dir *= -1;
          if (this._tracker) this._tracker.directionChange(tr.t);
          tr.nextReverse += nextReverseDelay(tr.level.reverseEveryMs);
        } else {
          tr.nextReverse += nextReverseExtendDelay(tr.level.reverseEveryMs);
        }
      }
    }

    tr.positions = this.computeTrackPositions();

    if (tr.t >= tr.duration) {
      this.finishTrack();
      return;
    }

    const secLeft = Math.max(0, Math.ceil((tr.duration - tr.t) / 1000));
    if (secLeft !== tr.lastSecLeft) {
      tr.lastSecLeft = secLeft;
      this.setData({
        track: Object.assign({}, this.data.track, { timeLeft: secLeft }),
      });
    }
  },

  wrapTrackDistance(value) {
    const tr = this._track;
    const length = tr.path.length;
    if (tr.path.closed) return mod(value, length);
    const span = 2 * length;
    let x = mod(value, span);
    if (x > length) x = span - x;
    return x;
  },

  computeTrackPositions() {
    const tr = this._track;
    const positions = [];
    for (let i = 0; i < tr.digits.length; i++) {
      const d = this.wrapTrackDistance(
        tr.dist + tr.base + i * tr.spacing
      );
      const p = tr.path.pointAt(d);
      positions.push({
        value: tr.digits[i].value,
        isTarget: tr.digits[i].isTarget,
        x: p.x,
        y: p.y,
      });
    }
    return positions;
  },

  onTrackTouchStart(e) {
    if (this.data.phase !== "running") return;
    if (this.data.item.type !== "track-click") return;
    if (!this._track || this._track.elapsed < this._track.preroll) return;

    const p = this.trackTouchPoint(e, false);
    if (!p) return;
    this._touch = {
      x: p.x,
      y: p.y,
      startX: p.x,
      startY: p.y,
      startT: this._track.t,
      moved: 0,
    };
  },

  onTrackTouchMove(e) {
    if (!this._track || !this._touch) return;
    const p = this.trackTouchPoint(e, false);
    if (!p) return;
    const moved = dist(p.x, p.y, this._touch.startX, this._touch.startY);
    if (moved > this._touch.moved) this._touch.moved = moved;
  },

  onTrackTouchEnd(e) {
    if (this.data.phase !== "running") return;
    if (this.data.item.type !== "track-click") return;
    if (!this._track || !this._touch) return;

    const touch = this._touch;
    this._touch = null;
    // 判定走共享规则：按「按下」那一刻的位置算，长按与拖动不再被丢弃
    const gesture = judgeTapGesture(
      touch,
      this.trackTouchPoint(e, true),
      this._track.t - touch.startT,
      { moveLimit: TAP_MOVE_LIMIT, timeLimit: TAP_TIME_LIMIT }
    );
    if (gesture.discardedByOldRule) {
      this.setData({
        track: Object.assign({}, this.data.track, {
          recovered: this.data.track.recovered + 1,
        }),
      });
    }

    this.handleTrackTap(gesture.x, gesture.y);
  },

  onTrackTouchCancel() {
    this._touch = null;
  },

  trackTouchPoint(e, useChanged) {
    let list = null;
    if (useChanged) {
      list =
        e.changedTouches && e.changedTouches.length
          ? e.changedTouches
          : e.touches;
    } else {
      list = e.touches;
    }
    const t = list && list[0];
    if (!t) return null;
    if (typeof t.x === "number" && typeof t.y === "number") {
      return { x: t.x, y: t.y };
    }
    const rect = this._trackRect || { left: 0, top: 0 };
    const clientX = typeof t.clientX === "number" ? t.clientX : t.pageX || 0;
    const clientY = typeof t.clientY === "number" ? t.clientY : t.pageY || 0;
    return { x: clientX - rect.left, y: clientY - rect.top };
  },

  handleTrackTap(x, y) {
    const tr = this._track;
    if (!tr || tr.elapsed < tr.preroll) return;

    let nearest = null;
    for (let i = 0; i < tr.positions.length; i++) {
      const digit = tr.positions[i];
      const d = dist(x, y, digit.x, digit.y);
      if (d <= tr.tolerance && (!nearest || d < nearest.d)) {
        nearest = { d: d, digit: digit };
      }
    }

    const target = tr.positions.filter(function (digit) {
      return digit.isTarget;
    })[0];
    const deviation = target ? dist(x, y, target.x, target.y) : 0;
    const tracker = this._tracker;

    if (nearest && nearest.digit.isTarget) {
      if (tracker) tracker.tap(tr.t, deviation, "hit");
      tr.effects.push({
        x: nearest.digit.x,
        y: nearest.digit.y,
        type: "hit",
        start: tr.t,
        dur: 320,
      });
      this.setData({
        track: Object.assign({}, this.data.track, {
          hits: this.data.track.hits + 1,
          errorTip: "",
        }),
      });
      return;
    }

    if (nearest) {
      if (tracker) tracker.tap(tr.t, deviation, "distractor");
    } else if (tracker) {
      tracker.tap(tr.t, deviation, "empty");
    }

    const point = nearest
      ? { x: nearest.digit.x, y: nearest.digit.y }
      : { x: x, y: y };
    tr.effects.push({
      x: point.x,
      y: point.y,
      type: "miss",
      start: tr.t,
      dur: 320,
    });
    this.setData({
      track: Object.assign({}, this.data.track, {
        misses: this.data.track.misses + 1,
        errorTip: nearest ? "盯住目标数字再点" : "没点到数字",
      }),
    });

    if (this._trackTipTimer) clearTimeout(this._trackTipTimer);
    this._trackTipTimer = setTimeout(() => {
      this._trackTipTimer = null;
      this.setData({
        track: Object.assign({}, this.data.track, { errorTip: "" }),
      });
    }, 500);
  },

  finishTrack() {
    if (this._completed) return;
    const tr = this._track;
    if (!tr) return;

    this.stopTrackLoop();
    const duration = Math.max(0, Math.round(tr.t));
    // 指标取自 createTracker，与专业模式同一套定义；无 tracker 时退回页面计数
    const m = this._tracker ? this._tracker.finish(tr.t) : null;
    const hits = m ? m.hitCount : this.data.track.hits;
    const misses = m ? m.missCount : this.data.track.misses;

    this._feedbackTimer = setTimeout(() => {
      this._feedbackTimer = null;
      this.completeItem({
        type: "track-click",
        durationMs: duration,
        data: {
          hits: hits,
          misses: misses,
          recovered: this.data.track.recovered,
          hitRate: m ? m.hitRate : null,
          missDistractorCount: m ? m.missDistractorCount : null,
          emptyTapCount: m ? m.emptyTapCount : null,
          firstCaptureMs: m ? m.firstCaptureMs : null,
          meanHitIntervalMs: m ? m.meanHitIntervalMs : null,
          meanDeviationPx: m ? m.meanDeviationPx : null,
          directionLagMs: m ? m.directionLagMs : null,
          interruptionCount: m ? m.interruptionCount : null,
          interruptionMs: m ? m.interruptionMs : null,
          longestGapMs: m ? m.longestGapMs : null,
        },
      });
    }, 320);
  },

  roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  },

  // 注意：以下 canvas 配色是测量层的标定值，不是样式值。
  // 它们刻意不放进 app.wxss 的 CSS 变量（--measure-*），批量替换界面
  // 颜色时必须跳过，否则会改变追踪任务的对比度：
  // #fbfcfd 画布底 / #e9edf1 轨道线 / #2e7d6b 与 #6b7280 准备层 /
  // #ffffff 与 #1f2329 数字圆点 / #dfe4ea 圆点描边 / 命中与脱靶环。
  // 第 9 点给命中/脱靶加了形状差异（环 / 叉），但那两个描边颜色没有动。
  drawTrack() {
    const ctx = this._trackCtx;
    const tr = this._track;
    if (!ctx || !tr) return;

    const w = this._trackStageW;
    const h = this._trackStageH;

    ctx.clearRect(0, 0, w, h);
    this.roundRect(ctx, 0, 0, w, h, 18);
    ctx.fillStyle = "#fbfcfd";
    ctx.fill();

    const points = tr.path.points;
    if (points && points.length >= 2) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#e9edf1";
      ctx.lineWidth = Math.max(14, tr.radius * 1.5);
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }

    const digits = tr.positions || [];
    for (let i = 0; i < digits.length; i++) {
      this.drawTrackDigit(ctx, digits[i]);
    }
    this.drawTrackEffects(ctx);

    if (tr.elapsed < tr.preroll) this.drawTrackReady(ctx, w, h);
  },

  drawTrackReady(ctx, w, h) {
    ctx.save();
    ctx.fillStyle = "rgba(251,252,253,0.84)";
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#2e7d6b";
    ctx.font =
      "700 " + Math.round(Math.min(w, h) * 0.12) + "px -apple-system, sans-serif";
    ctx.fillText("准备", w / 2, h / 2 - 18);
    ctx.fillStyle = "#6b7280";
    ctx.font =
      "500 " + Math.round(Math.min(w, h) * 0.055) + "px -apple-system, sans-serif";
    ctx.fillText("目标数字 " + this._track.targetDigit, w / 2, h / 2 + 30);
    ctx.restore();
  },

  drawTrackDigit(ctx, digit) {
    const radius = this._track.radius;
    ctx.save();
    ctx.beginPath();
    ctx.arc(digit.x, digit.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#dfe4ea";
    ctx.stroke();

    ctx.fillStyle = "#1f2329";
    ctx.font = "600 " + Math.round(radius * 1.05) + "px -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(digit.value), digit.x, digit.y + 1);
    ctx.restore();
  },

  // 命中 / 脱靶反馈（清单第 9 点）：不能只靠颜色区分——
  // 受试者男孩偏多，其中约 5% 有色觉异常。命中画向内收拢的环，
  // 脱靶画短叉，两种结果形状不同、颜色也不同。
  // 描边颜色 #2e7d6b / #c0392b 属于标定值，见本文件 drawTrack 上方的
  // 配色护栏注释：这次只加形状，不动颜色。
  drawTrackEffects(ctx) {
    const tr = this._track;
    if (!tr.effects.length) return;
    const alive = [];
    for (let i = 0; i < tr.effects.length; i++) {
      const effect = tr.effects[i];
      const progress = (tr.t - effect.start) / effect.dur;
      if (progress >= 1) continue;
      alive.push(effect);
      if (progress < 0) continue;

      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress);
      if (effect.type === "hit") {
        // 命中：环从外向内收拢到数字上
        ctx.beginPath();
        ctx.arc(
          effect.x,
          effect.y,
          tr.radius * (1.4 - progress * 0.9),
          0,
          Math.PI * 2
        );
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#2e7d6b";
        ctx.stroke();
      } else {
        // 脱靶：短叉
        const arm = tr.radius * 0.55;
        ctx.beginPath();
        ctx.moveTo(effect.x - arm, effect.y - arm);
        ctx.lineTo(effect.x + arm, effect.y + arm);
        ctx.moveTo(effect.x + arm, effect.y - arm);
        ctx.lineTo(effect.x - arm, effect.y + arm);
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.strokeStyle = "#c0392b";
        ctx.stroke();
      }
      ctx.restore();
    }
    tr.effects = alive;
  },

  // ---------------- 第 4 题：倒序 / 镜像数字 ----------------

  beginMirror(item) {
    const trial = item.data.trial;
    const options = trial.options.map(function (option, index) {
      return { id: index, text: option.text };
    });

    this._mirrorTrial = trial;
    this.setData(
      {
        mirror: {
          trial: trial,
          options: options,
          fontSize: mirrorFontFor(trial.target.length),
          answered: false,
          selectedIndex: -1,
          correctIndex: trial.correctIndex,
          reveal: false,
          feedbackText: "",
          feedbackTone: "",
        },
      },
      () => {
        this._mirrorShownAt = Date.now();
      }
    );
  },

  onMirrorOptionTap(e) {
    if (this.data.phase !== "running") return;
    if (this.data.item.type !== "digit-mirror") return;
    if (this.data.mirror.answered) return;

    const idx = Number(e.currentTarget.dataset.idx);
    const trial = this._mirrorTrial;
    const mirror = this.data.mirror;
    const chosen = trial && trial.options[idx];
    if (!chosen || !mirror.options[idx]) return;

    const now = Date.now();
    if (now - (this._lastTapAt || 0) < TAP_DEBOUNCE) return;
    this._lastTapAt = now;

    const isCorrect = chosen.type === "correct";
    const rtMs = this._mirrorShownAt
      ? Math.max(0, now - this._mirrorShownAt)
      : 0;

    this.setData({
      mirror: Object.assign({}, mirror, {
        answered: true,
        selectedIndex: idx,
        // 孩子档反馈：答错只显示「下一题」，不显示「顺序颠倒 / 左右混淆 /
        // 镜像误判」，也不揭示正确项。错误分类术语只保留在结果报告里。
        reveal: isCorrect,
        feedbackText: isCorrect ? "正确" : "下一题",
        feedbackTone: isCorrect ? "good" : "neutral",
      }),
    });
    const result = {
      type: "digit-mirror",
      durationMs: rtMs,
      data: { correct: isCorrect, rtMs: rtMs },
    };
    this._feedbackTimer = setTimeout(
      () => {
        this._feedbackTimer = null;
        this.completeItem(result);
      },
      isCorrect ? FEEDBACK_CORRECT_MS : FEEDBACK_WRONG_MS
    );
  },

  // ---------------- 第 5 题：镜像图形 ----------------

  beginFigure(item) {
    const trial = item.data.trial;
    this._figureTrial = trial;
    this._figureCanvas = null;
    this._figureCtx = null;
    this._figureCanvasReady = false;
    this._figureShownAt = null;

    this.setData(
      {
        figure: {
          trial: trial,
          stageW: this._figureStageW,
          stageH: this._figureStageH,
          answered: false,
          selectedAnswer: "",
          correctAnswer: "",
          reveal: false,
          feedbackText: "",
          feedbackTone: "",
        },
      },
      () => {
        wx.nextTick(() => {
          this.prepareFigureCanvas(6)
            .then(() => {
              if (this._finishedSession) return;
              if (this.data.item.type !== "figure-mirror") return;
              this.paintFigure();
              this._figureShownAt = Date.now();
            })
            .catch(() => {
              wx.showToast({ title: "图形画布初始化失败", icon: "none" });
              this.completeItem({
                type: "figure-mirror",
                durationMs: 0,
                data: { correct: false, rtMs: 0 },
              });
            });
        });
      }
    );
  },

  prepareFigureCanvas(retries) {
    const self = this;
    if (this._figureCanvasReady && this._figureCanvas) {
      return Promise.resolve();
    }

    return new Promise(function (resolve, reject) {
      wx.createSelectorQuery()
        .in(self)
        .select("#qtFigureCanvas")
        .fields({ node: true, size: true })
        .exec(function (res) {
          const info = res && res[0];
          if (!info || !info.node || !info.width || !info.height) {
            if (retries > 0) {
              setTimeout(function () {
                self
                  .prepareFigureCanvas(retries - 1)
                  .then(resolve)
                  .catch(reject);
              }, 80);
            } else {
              reject(new Error("figure canvas not found"));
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
            self._figureCanvas = canvas;
            self._figureCtx = ctx;
            self._figureCssW = info.width;
            self._figureCssH = info.height;
            self._figureCanvasReady = true;
            resolve();
          } catch (err) {
            reject(err);
          }
        });
    });
  },

  paintFigure() {
    const ctx = this._figureCtx;
    const trial = this._figureTrial;
    if (!ctx || !trial) return;
    const figure = getFigure(trial.figureId);
    if (!figure) return;

    drawStage(ctx, {
      width: this._figureCssW,
      height: this._figureCssH,
      leftFigure: figure,
      rightFigure: figure,
      rightTransform: trial.relation,
    });
  },

  onFigureAnswer(e) {
    if (this.data.phase !== "running") return;
    if (this.data.item.type !== "figure-mirror") return;
    if (this.data.figure.answered) return;

    const answer = e.currentTarget.dataset.answer;
    if (answer !== "yes" && answer !== "no") return;
    if (this._figureShownAt == null) return;

    const now = Date.now();
    if (now - (this._lastTapAt || 0) < TAP_DEBOUNCE) return;
    this._lastTapAt = now;

    const trial = this._figureTrial;
    if (!trial) return;

    const isCorrect = answer === trial.correctAnswer;
    const rtMs = Math.max(0, now - this._figureShownAt);

    this.setData({
      figure: Object.assign({}, this.data.figure, {
        answered: true,
        selectedAnswer: answer,
        correctAnswer: trial.correctAnswer,
        // 孩子档反馈：答错只显示「下一题」，不说「实际：镜像/相同」
        reveal: isCorrect,
        feedbackText: isCorrect ? "正确" : "下一题",
        feedbackTone: isCorrect ? "good" : "neutral",
      }),
    });
    const result = {
      type: "figure-mirror",
      durationMs: rtMs,
      data: { correct: isCorrect, rtMs: rtMs },
    };
    this._feedbackTimer = setTimeout(
      () => {
        this._feedbackTimer = null;
        this.completeItem(result);
      },
      isCorrect ? FEEDBACK_CORRECT_MS : FEEDBACK_WRONG_MS
    );
  },

  // ---------------- 镜像字符匹配 ----------------

  beginGlyph(item) {
    const trial = item.data.trial;
    const options = trial.options.map(function (option, index) {
      return {
        id: index,
        char: option.char,
        mirrored: option.mirrored,
        text: option.text,
      };
    });

    this._glyphTrial = trial;
    this.setData(
      {
        glyph: {
          trial: trial,
          options: options,
          optionCols: colsFor(options.length),
          optionFontSize: glyphFontFor(options.length),
          instructionText: trial.instructionText,
          answered: false,
          selectedIndex: -1,
          correctIndex: trial.correctIndex,
          reveal: false,
          feedbackText: "",
          feedbackTone: "",
        },
      },
      () => {
        this._glyphShownAt = Date.now();
      }
    );
  },

  onGlyphOptionTap(e) {
    if (this.data.phase !== "running") return;
    if (this.data.item.type !== "glyph-mirror") return;
    if (this.data.glyph.answered) return;

    const idx = Number(e.currentTarget.dataset.idx);
    const trial = this._glyphTrial;
    const glyph = this.data.glyph;
    const chosen = trial && trial.options[idx];
    if (!chosen || !glyph.options[idx]) return;
    if (this._glyphShownAt == null) return;

    const now = Date.now();
    if (now - (this._lastTapAt || 0) < TAP_DEBOUNCE) return;
    this._lastTapAt = now;

    const isCorrect = idx === trial.correctIndex;
    const rtMs = Math.max(0, now - this._glyphShownAt);

    this.setData({
      glyph: Object.assign({}, glyph, {
        answered: true,
        selectedIndex: idx,
        // 孩子档反馈：答错只显示「下一题」，不揭示正确项
        reveal: isCorrect,
        feedbackText: isCorrect ? "正确" : "下一题",
        feedbackTone: isCorrect ? "good" : "neutral",
      }),
    });
    const result = {
      type: "glyph-mirror",
      durationMs: rtMs,
      data: { correct: isCorrect, rtMs: rtMs },
    };
    this._feedbackTimer = setTimeout(
      () => {
        this._feedbackTimer = null;
        this.completeItem(result);
      },
      isCorrect ? FEEDBACK_CORRECT_MS : FEEDBACK_WRONG_MS
    );
  },
});
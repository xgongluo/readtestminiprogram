// pages/track-click/index.js
// 动态数字追踪点击：数字沿轨道移动，受试者持续点击/按住跟随目标数字。
// 跟随模式用手指上方的“笔尖光标”判定，避免手指遮住目标数字。
// 记录脱靶次数、点击偏差、反应延迟、追踪中断，结果暂存于 globalData。
//
// 说明：本模块只采集触控与时间数据，不打开摄像头、不测量眼球运动。
// 所有指标基于画布 CSS 像素与本次试次内的毫秒时间戳。

const {
  LEVELS,
  ANSWER_MODES,
  RADIUS_RATIO,
  RADIUS_MIN,
  RADIUS_MAX,
  TAP_TOLERANCE_RATIO,
  TAP_MOVE_LIMIT,
  TAP_TIME_LIMIT,
  REVERSE_SKIP_CHANCE,
} = require("../../utils/track-config");
const { buildPath } = require("../../utils/path");
const { createTracker } = require("../../utils/track-metrics");
const {
  followOffsetPx,
  cursorFromTouch,
  judgeTapGesture,
} = require("../../utils/track-input");
const {
  nextReverseDelay,
  nextReverseExtendDelay,
  shouldFlipDirection,
} = require("../../utils/track-motion");

const COUNTDOWN_STEP = 700;
const COUNTDOWN_START = 3;

function mod(d, len) {
  return ((d % len) + len) % len;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function dist(x1, y1, x2, y2) {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return Math.sqrt(dx * dx + dy * dy);
}

Page({
  data: {
    phase: "intro", // intro | ready | running | done
    levels: LEVELS,
    levelIndex: 0,
    level: LEVELS[0],
    answerModes: ANSWER_MODES,
    answerMode: "tap",
    answerModeName: "点击",
    showFollow: true,
    isPC: false,
    debug: false,
    targetDigit: 0,
    hitCount: 0,
    missCount: 0,
    timeLeft: 0,
    errorTip: "",
    countdownText: "",
    followState: "idle", // idle | on | off
    followText: "",
    tapTip: "",
    tapTipState: "idle", // idle | warn | late
  },

  onLoad(options) {
    this._canvas = null;
    this._ctx = null;
    this._rect = null;
    this._raf = 0;
    this._loop = null;
    this._canvasReady = false;
    this._frameDigits = [];
    this._effects = [];
    this._samples = [];
    this._tracker = null;
    this._countdownTimer = null;
    this._tipTimer = null;
    this._running = false;
    this._finished = false;
    this._interrupted = false;
    this._followState = "idle";
    this._onTarget = false;
    this._lastVibrate = 0;
    this._cursorOffsetY = 0;
    this._finger = null;

    const info = wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync();
    const platform = String((info && info.platform) || "").toLowerCase();
    const isPC = platform === "windows" || platform === "mac";

    let levelIndex = 0;
    if (options && options.level) {
      const idx = LEVELS.findIndex(function (item) {
        return item.id === options.level;
      });
      if (idx >= 0) levelIndex = idx;
    }

    this.setData({
      levelIndex: levelIndex,
      level: LEVELS[levelIndex],
      isPC: isPC,
      showFollow: !isPC,
      debug: !!(options && options.debug === "1"),
    });
  },

  onReady() {
    // 画布在 intro 阶段不渲染，改为开始评估时再查询节点
  },

  onUnload() {
    this.teardown();
  },

  onHide() {
    if (this._running || this.data.phase === "ready") {
      this._interrupted = true;
      this._running = false;
      this.stopLoop();
      this.clearCountdown();
    }
  },

  onShow() {
    if (this._interrupted) {
      this._interrupted = false;
      this._finished = true;
      wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });
      this.setData({
        phase: "intro",
        errorTip: "",
        countdownText: "",
        hitCount: 0,
        missCount: 0,
      });
      wx.showToast({ title: "本次已中断，请重新开始", icon: "none" });
    }
  },

  onSelectLevel(e) {
    if (this.data.phase !== "intro") return;
    const index = Number(e.currentTarget.dataset.index);
    if (!LEVELS[index]) return;
    this.setData({ levelIndex: index, level: LEVELS[index] });
  },

  onSelectMode(e) {
    if (this.data.phase !== "intro") return;
    const id = e.currentTarget.dataset.id;
    const mode = ANSWER_MODES.find(function (item) {
      return item.id === id;
    });
    if (!mode) return;
    if (id === "follow" && !this.data.showFollow) return;
    this.setData({ answerMode: mode.id, answerModeName: mode.name });
  },

  onStart() {
    if (this.data.phase === "ready" || this.data.phase === "running") return;

    this._finished = false;
    this._interrupted = false;
    this.setData({
      phase: "ready",
      hitCount: 0,
      missCount: 0,
      errorTip: "",
      countdownText: String(COUNTDOWN_START),
      timeLeft: Math.ceil(this.data.level.durationMs / 1000),
      followState: "idle",
      followText:
        this.data.answerMode === "follow" ? "按住下方虚线圈" : "",
    });

    const self = this;
    // 等 canvas 节点真正挂载后再查询
    wx.nextTick(function () {
      self
        .prepareCanvas(5)
        .then(function () {
          self.setupTrial();
          self.startLoop();
          self.startCountdown();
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
        .select("#trackCanvas")
        .fields({ node: true, size: true, rect: true })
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
            self._dpr = dpr;
            self._rect = { left: info.left || 0, top: info.top || 0 };
            self._canvasReady = true;
            resolve();
          } catch (err) {
            reject(err);
          }
        });
    });
  },

  setupTrial() {
    const level = this.data.level;
    const w = this._cssW;
    const h = this._cssH;

    const points = level.points.map(function (p) {
      return { x: p[0] * w, y: p[1] * h };
    });
    this._path = buildPath(points, level.closed, 24);
    this._speed = w / level.travelSeconds;
    this._radius = Math.max(
      RADIUS_MIN,
      Math.min(RADIUS_MAX, w * RADIUS_RATIO)
    );
    this._hitTolerance = this._radius + Math.max(6, w * TAP_TOLERANCE_RATIO);

    const values = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const digitCount = Math.min(1 + level.distractors, values.length);
    const digits = values.slice(0, digitCount);
    this._targetDigit = digits[0];
    this._digits = digits.map(function (value) {
      return { value: value, isTarget: value === digits[0] };
    });
    this._spacing = this._path.length / digitCount;
    this._base = Math.random() * this._path.length;

    this._dist = 0;
    this._dir = 1;
    this._trialT = 0;
    this._lastTs = null;
    this._started = false;
    this._running = false;
    this._finished = false;
    this._raf = 0;
    this._effects = [];
    this._samples = [];
    this._lastSample = -1000;
    this._lastSecLeft = -1;
    this._lastTip = -1000;
    this._dropped = 0;
    this._frameCount = 0;
    this._startedAtWall = 0;
    this._pointer = { x: w / 2, y: h / 2 };
    // 跟随模式用手指上方的光标判定，避免手指遮住目标数字
    this._cursorOffsetY =
      this.data.answerMode === "follow" ? followOffsetPx(w) : 0;
    this._finger = null;
    this._contact = false;
    this._everContact = false;
    this._followState = "idle";
    this._onTarget = false;
    this._captured = false;
    this._touchedInRun = false;
    this._touch = null;
    this._lastHitT = null;
    this._tapTipState = "";
    this._tapTipText = "";
    // 手势形状统计：hold/drag 在旧规则里会被整条丢弃
    this._gestureShape = { tap: 0, hold: 0, drag: 0 };
    this._recoveredTaps = 0;
    this._reverseEvery = level.reverseEveryMs || 0;
    // 首次换向也随机，避免每局都在同一时刻掉头
    this._nextReverse = this._reverseEvery
      ? nextReverseDelay(this._reverseEvery)
      : 0;

    this._tracker = createTracker({
      answerMode: this.data.answerMode,
      gapThresholdMs: level.gapThresholdMs,
      targetRadiusPx: this._radius,
    });
    this._tracker.start(0);

    this._frameDigits = this.computeDigitPositions();
    this.setData({ targetDigit: this._targetDigit });
  },

  startCountdown() {
    const self = this;
    this.clearCountdown();
    this._countdownLeft = COUNTDOWN_START;
    this._countdownText = String(COUNTDOWN_START);
    this._countdownTimer = setInterval(function () {
      self._countdownLeft -= 1;
      if (self._countdownLeft > 0) {
        self._countdownText = String(self._countdownLeft);
      } else if (self._countdownLeft === 0) {
        self._countdownText = "开始";
      } else {
        self.clearCountdown();
        self._countdownText = "";
        self.beginRun();
      }
    }, COUNTDOWN_STEP);
  },

  clearCountdown() {
    if (this._countdownTimer) {
      clearInterval(this._countdownTimer);
      this._countdownTimer = null;
    }
  },

  beginRun() {
    this._started = true;
    this._running = true;
    this._trialT = 0;
    this._lastTs = null;
    this._startedAtWall = Date.now();
    this._lastSecLeft = Math.ceil(this.data.level.durationMs / 1000);
    // 练习阶段若已套住目标，正式试次直接从「已捕获」继续：
    // 此刻手指确实按在目标上，重置成引导提示反而会显示错误的状态
    this._captured = !!this._onTarget;
    // 正式试次里第一次按住之前，落位提示一直显示
    this._touchedInRun = !!this._contact;
    // 点击模式的节奏提示从“先点中目标”开始
    this._lastHitT = null;
    this._tapTipState = "idle";
    this._tapTipText =
      this.data.answerMode === "tap" ? "点中目标后不要停" : "";
    wx.setKeepScreenOn({ keepScreenOn: true, fail() {} });
    this.setData({
      phase: "running",
      hitCount: 0,
      missCount: 0,
      timeLeft: this._lastSecLeft,
      errorTip: "",
      followState: this._captured ? "on" : "idle",
      followText:
        this.data.answerMode === "follow"
          ? this._captured
            ? "跟住了"
            : "按住数字下方，跟住圆圈"
          : "",
      tapTip:
        this.data.answerMode === "tap" ? "点中目标后不要停" : "",
      tapTipState: "idle",
    });
  },

  startLoop() {
    const self = this;
    this.stopLoop();
    if (!this._canvas) return;
    const step = function (ts) {
      if (self._finished) return;
      self._raf = self._canvas.requestAnimationFrame(step);
      if (!self._started) {
        self.draw();
        return;
      }
      if (self._lastTs === null) self._lastTs = ts;
      let dt = ts - self._lastTs;
      self._lastTs = ts;
      if (dt < 0) dt = 0;
      if (dt > 50) self._dropped += 1;
      if (dt > 100) dt = 100;
      self.tick(dt);
      self.draw();
    };
    this._loop = step;
    this._raf = this._canvas.requestAnimationFrame(step);
  },

  stopLoop() {
    if (this._raf && this._canvas) {
      try {
        this._canvas.cancelAnimationFrame(this._raf);
      } catch (err) {
        // 部分基础库不支持 cancelAnimationFrame，交由 running 标记停止绘制
      }
    }
    this._raf = 0;
  },

  tick(dt) {
    this._trialT += dt;
    this._frameCount += 1;
    this.updateMotion(dt);
    this._frameDigits = this.computeDigitPositions();
    this.sampleFrame();
    if (this.data.answerMode === "tap") this.updateTapPace();

    const duration = this.data.level.durationMs;
    if (this._trialT >= duration) {
      this.finish();
      return;
    }
    const secLeft = Math.max(0, Math.ceil((duration - this._trialT) / 1000));
    if (secLeft !== this._lastSecLeft) {
      this._lastSecLeft = secLeft;
      this.setData({ timeLeft: secLeft });
    }
  },

  updateMotion(dt) {
    const L = this._path.length;
    if (L <= 0) return;
    let d = this._dist + (this._speed * this._dir * dt) / 1000;

    if (this._path.closed) {
      this._dist = mod(d, L);
    } else {
      let guard = 0;
      while ((d > L || d < 0) && guard < 4) {
        guard += 1;
        if (d > L) {
          d = 2 * L - d;
          this._dir = -1;
          this.onReverse();
        } else if (d < 0) {
          d = -d;
          this._dir = 1;
          this.onReverse();
        }
      }
      this._dist = Math.max(0, Math.min(L, d));
    }

    // 换向时刻到了：间隔本身随机；到达时还有一定概率跳过本次换向，
    // 让数字继续向前一小段再折返，折返位置因此不断变化。
    if (this._reverseEvery) {
      let guard = 0;
      while (this._trialT >= this._nextReverse && guard < 6) {
        guard += 1;
        if (shouldFlipDirection(Math.random, REVERSE_SKIP_CHANCE)) {
          this._dir *= -1;
          this.onReverse();
          this._nextReverse += nextReverseDelay(this._reverseEvery);
        } else {
          this._nextReverse += nextReverseExtendDelay(this._reverseEvery);
        }
      }
    }
  },

  onReverse() {
    if (this._tracker) this._tracker.directionChange(this._trialT);
  },

  wrapDistance(d) {
    const L = this._path.length;
    if (this._path.closed) return mod(d, L);
    const span = 2 * L;
    let x = mod(d, span);
    if (x > L) x = span - x;
    return x;
  },

  computeDigitPositions() {
    const L = this._path.length;
    const out = [];
    for (let i = 0; i < this._digits.length; i++) {
      const d = this.wrapDistance(
        this._dist + this._base + i * this._spacing
      );
      const p = this._path.pointAt(d);
      out.push({
        value: this._digits[i].value,
        isTarget: this._digits[i].isTarget,
        x: p.x,
        y: p.y,
      });
    }
    return out;
  },

  sampleFrame() {
    if (!this._frameDigits.length) return;
    const target = this.findTarget();
    if (!target) return;
    const t = this._trialT;

    if (this.data.answerMode === "follow") {
      // 首次落指前不计入跟随指标，避免把“伸手去够”算成中断
      if (!this._everContact && !this._contact) return;
      const d = dist(this._pointer.x, this._pointer.y, target.x, target.y);
      const onTarget = d <= this._hitTolerance;
      this.updateFollowState(onTarget, this._contact);
      this._tracker.frame(t, {
        contact: this._contact,
        onTarget: onTarget,
        dist: d,
        pointer: this._pointer,
        target: target,
      });
    }

    if (t - this._lastSample >= 100 && this._samples.length < 600) {
      this._lastSample = t;
      this._samples.push({
        t: Math.round(t),
        tx: Math.round(target.x),
        ty: Math.round(target.y),
        px: Math.round(this._pointer.x),
        py: Math.round(this._pointer.y),
      });
    }
  },

  findTarget() {
    for (let i = 0; i < this._frameDigits.length; i++) {
      if (this._frameDigits[i].isTarget) return this._frameDigits[i];
    }
    return null;
  },

  // 倒计时试跟：不算指标，只让用户先确认“绿圈 = 跟住”
  practiceFollow() {
    const target = this.findTarget();
    if (!target) return;
    const d = dist(this._pointer.x, this._pointer.y, target.x, target.y);
    this.updateFollowState(d <= this._hitTolerance, this._contact);
  },

  // 点击模式的节奏提示：按距上次命中目标的时间，在“继续点 / 快超时 / 已中断”间切换。
  // 只做实时提示，不改变中断指标（中断仍由相邻命中间隔统计）。
  updateTapPace() {
    const gap = this.data.level.gapThresholdMs || 0;
    if (!gap) return;

    const last = this._lastHitT;
    let state = "idle";
    let text = "点中目标后不要停";

    if (last != null) {
      const elapsed = this._trialT - last;
      if (elapsed >= gap) {
        state = "late";
        text = "中断了，继续点";
      } else if (elapsed >= gap * 0.6) {
        state = "warn";
        text = "快超时，继续点";
      } else {
        text = "继续点，不要停";
      }
    }

    if (state === this._tapTipState && text === this._tapTipText) return;
    this._tapTipState = state;
    this._tapTipText = text;
    this.setData({ tapTipState: state, tapTip: text });
  },

  // 跟随模式的即时反馈：状态条 + 光标圈颜色 + 进入目标时轻振动
  // 状态：idle 未按住 / seek 按住了但还没套住（引导，不报错）/ on 跟住 / off 已捕获后偏离
  updateFollowState(onTarget, contact) {
    this._onTarget = !!onTarget;
    let state;
    if (!contact) state = "idle";
    else if (onTarget) state = "on";
    else if (!this._captured) state = "seek";
    else state = "off";
    if (state === "on") this._captured = true;

    if (state === this._followState) return;
    this._followState = state;

    let text = "按住数字下方，跟住圆圈";
    if (state === "seek") text = "手指下移，让圈套住数字";
    else if (state === "on") text = "跟住了";
    else if (state === "off") text = "偏离了，移到数字下方";

    this.setData({ followState: state, followText: text });

    if (state === "on") {
      const now = Date.now();
      if (now - this._lastVibrate > 500) {
        this._lastVibrate = now;
        try {
          if (wx.vibrateShort) {
            wx.vibrateShort({ type: "light", fail() {} });
          }
        } catch (err) {
          // 不支持振动时忽略
        }
      }
    }
  },

  // 触点 → 判定光标：跟随模式向上偏移，避免手指遮住目标数字；
  // 同时记录手指位置，供绘制「笔尖」连接线与触点圆点。
  placePointer(p) {
    this._finger = { x: p.x, y: p.y };
    this._pointer = cursorFromTouch(p, this._cursorOffsetY, {
      width: this._cssW,
      height: this._cssH,
    });
  },

  touchPoint(e, useChanged) {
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
    const rect = this._rect || { left: 0, top: 0 };
    const clientX = typeof t.clientX === "number" ? t.clientX : t.pageX || 0;
    const clientY = typeof t.clientY === "number" ? t.clientY : t.pageY || 0;
    return { x: clientX - rect.left, y: clientY - rect.top };
  },

  onTouchStart(e) {
    // 倒计时阶段允许试跟：只给反馈，不计入指标
    if (this.data.phase === "ready" && this.data.answerMode === "follow") {
      const p = this.touchPoint(e, false);
      if (!p) return;
      this.placePointer(p);
      this._contact = true;
      this.practiceFollow();
      return;
    }
    if (!this._running) return;
    const p = this.touchPoint(e, false);
    if (!p) return;
    this._touch = {
      x: p.x,
      y: p.y,
      startX: p.x,
      startY: p.y,
      startT: this._trialT,
      moved: 0,
    };
    this.placePointer(p);
    this._contact = true;
    this._everContact = true;
    this._touchedInRun = true;
  },

  onTouchMove(e) {
    if (this.data.phase === "ready" && this.data.answerMode === "follow") {
      const p = this.touchPoint(e, false);
      if (!p) return;
      this.placePointer(p);
      this.practiceFollow();
      return;
    }
    if (!this._running || !this._touch) return;
    const p = this.touchPoint(e, false);
    if (!p) return;
    const moved = dist(p.x, p.y, this._touch.startX, this._touch.startY);
    if (moved > this._touch.moved) this._touch.moved = moved;
    this.placePointer(p);
  },

  onTouchEnd(e) {
    if (this.data.phase === "ready") {
      this._contact = false;
      this._finger = null;
      if (this.data.answerMode === "follow") {
        this.updateFollowState(false, false);
      }
      return;
    }
    if (!this._running) return;
    const touch = this._touch;
    this._contact = false;
    this._finger = null;
    this._touch = null;
    if (!touch) return;
    if (this.data.answerMode !== "tap") return;

    // 判定走共享规则：按「按下」那一刻的位置算，长按与拖动不再被丢弃
    const gesture = judgeTapGesture(
      touch,
      this.touchPoint(e, true),
      this._trialT - touch.startT,
      { moveLimit: TAP_MOVE_LIMIT, timeLimit: TAP_TIME_LIMIT }
    );
    this._gestureShape[gesture.shape] += 1;
    if (gesture.discardedByOldRule) this._recoveredTaps += 1;

    this.handleTap(gesture.x, gesture.y);
  },

  onTouchCancel() {
    this._contact = false;
    this._finger = null;
    this._touch = null;
  },

  handleTap(x, y) {
    const target = this.findTarget();
    if (!target) return;
    const t = this._trialT;

    let nearest = null;
    for (let i = 0; i < this._frameDigits.length; i++) {
      const d = this._frameDigits[i];
      const dd = dist(x, y, d.x, d.y);
      if (dd <= this._hitTolerance && (!nearest || dd < nearest.d)) {
        nearest = { d: dd, digit: d };
      }
    }

    const deviation = dist(x, y, target.x, target.y);

    if (nearest && nearest.digit.isTarget) {
      this._tracker.tap(t, deviation, "hit");
      this._lastHitT = t;
      this._effects.push({
        x: target.x,
        y: target.y,
        type: "hit",
        start: t,
        dur: 320,
      });
      this.setData({ hitCount: this.data.hitCount + 1, errorTip: "" });
      return;
    }

    if (nearest) {
      this._tracker.tap(t, deviation, "distractor");
      this._effects.push({
        x: nearest.digit.x,
        y: nearest.digit.y,
        type: "miss",
        start: t,
        dur: 320,
      });
      this.setData({ missCount: this.data.missCount + 1 });
      this.showTip("点到了干扰数字");
      return;
    }

    this._tracker.tap(t, deviation, "empty");
    this._effects.push({ x: x, y: y, type: "miss", start: t, dur: 280 });
    this.setData({ missCount: this.data.missCount + 1 });
    this.showTip("没点到数字");
  },

  showTip(text) {
    const now = Date.now();
    if (now - this._lastTip < 600) return;
    this._lastTip = now;
    if (this._tipTimer) clearTimeout(this._tipTimer);
    this.setData({ errorTip: text });
    const self = this;
    this._tipTimer = setTimeout(function () {
      self._tipTimer = null;
      self.setData({ errorTip: "" });
    }, 450);
  },

  finish() {
    if (this._finished) return;
    this._finished = true;
    this._running = false;
    this.stopLoop();
    this.clearCountdown();

    const level = this.data.level;
    const m = this._tracker.finish(this._trialT);
    const durationMs = Math.max(0, Math.round(this._trialT));

    const report = {
      mode: "track-click",
      levelId: level.id,
      levelName: level.name,
      trackType: level.trackType,
      trackTypeText: level.trackTypeText,
      answerMode: this.data.answerMode,
      answerModeText: this.data.answerModeName,
      followOffsetPx: this.data.answerMode === "follow" ? this._cursorOffsetY : 0,
      targetDigit: this._targetDigit,
      distractorCount: level.distractors,
      durationMs: durationMs,
      speedPxPerSec: Math.round(this._speed),
      // 手势构成：recoveredTaps 是旧规则会整条丢掉、现在已计入的次数
      gestureShape: this._gestureShape,
      recoveredTaps: this._recoveredTaps,

      hitCount: m.hitCount,
      missCount: m.missCount,
      missDistractorCount: m.missDistractorCount,
      emptyTapCount: m.emptyTapCount,
      hitRate: m.hitRate,
      missRate: m.missRate,

      meanDeviationPx: m.meanDeviationPx,
      medianDeviationPx: m.medianDeviationPx,
      maxDeviationPx: m.maxDeviationPx,
      deviationPct:
        m.meanDeviationPx != null && this._cssW
          ? Math.round((m.meanDeviationPx / this._cssW) * 1000) / 10
          : null,

      firstCaptureMs: m.firstCaptureMs,
      meanHitIntervalMs: m.meanHitIntervalMs,
      directionLagMs: m.directionLagMs,

      interruptionCount: m.interruptionCount,
      interruptionMs: m.interruptionMs,
      longestGapMs: m.longestGapMs,

      meanTrackingErrorPx: m.meanTrackingErrorPx,
      coverage: m.coverage,
      lagMs: m.lagMs,

      eyeMode: "none",
      startedAt: this._startedAtWall,
      finishedAt: Date.now(),
      fps: durationMs > 0 ? Math.round((this._frameCount * 1000) / durationMs) : 0,
      droppedFrames: this._dropped,
      samples: this._samples.slice(),
    };

    getApp().globalData.lastResult = report;
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });

    this.setData({ phase: "done", errorTip: "" });
    this.draw();

    const self = this;
    this._redirectTimer = setTimeout(function () {
      self._redirectTimer = null;
      wx.redirectTo({ url: "/pages/result/index" });
    }, 700);
  },

  teardown() {
    this._finished = true;
    this._running = false;
    this.stopLoop();
    this.clearCountdown();
    if (this._redirectTimer) {
      clearTimeout(this._redirectTimer);
      this._redirectTimer = null;
    }
    if (this._tipTimer) {
      clearTimeout(this._tipTimer);
      this._tipTimer = null;
    }
    wx.setKeepScreenOn({ keepScreenOn: false, fail() {} });
  },

  // ---------- 绘制 ----------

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

  draw() {
    const ctx = this._ctx;
    if (!ctx) return;
    const w = this._cssW;
    const h = this._cssH;

    ctx.clearRect(0, 0, w, h);
    this.roundRect(ctx, 0, 0, w, h, 18);
    ctx.fillStyle = "#fbfcfd";
    ctx.fill();

    if (this._path) {
      this.drawTrack(ctx);
      const digits = this._frameDigits || [];
      for (let i = 0; i < digits.length; i++) this.drawDigit(ctx, digits[i]);
      this.drawEffects(ctx);
    }

    if (!this._running && this.data.phase !== "done" && this._started !== true) {
      this.drawCountdown(ctx, w, h);
    }
    this.drawFollowLanding(ctx);
    if (this.data.phase === "done") this.drawDone(ctx, w, h);
    this.drawFollowFeedback(ctx);
    if (this.data.debug) this.drawDebug(ctx);
  },

  drawTrack(ctx) {
    const pts = this._path.points;
    if (!pts || pts.length < 2) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#e9edf1";
    ctx.lineWidth = Math.max(14, this._radius * 1.5);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.restore();
  },

  // 手指落位提示：目标正下方的虚线圈 + “点住这里”标签。
  // 在用户第一次按住之前一直显示（倒计时与正式试次都显示），按过一次后隐藏，
  // 既讲清偏移关系，又不至于在后续追踪中一直暴露目标位置。
  drawFollowLanding(ctx) {
    if (this.data.answerMode !== "follow") return;
    if (this._contact || this._touchedInRun) return;
    if (this.data.phase !== "ready" && this.data.phase !== "running") return;
    const target = this.findTarget();
    if (!target || !this._cursorOffsetY) return;

    const x = target.x;
    const y = Math.min(this._cssH - 20, target.y + this._cursorOffsetY);
    const r = 17;

    ctx.save();

    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(46,125,107,0.55)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();

    // 手指位置示意
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(46,125,107,0.45)";
    ctx.fill();

    // 与目标的对应关系：这一按，光标就会落在数字上
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = "rgba(46,125,107,0.3)";
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(target.x, target.y + this._radius);
    ctx.stroke();

    this.drawLandingLabel(ctx, x, y, r);

    ctx.restore();
  },

  // “点住这里”标签：优先放在落位圈下方，放不下就放右侧 / 左侧 / 上方，
  // 并夹取在画布内，避免贴边被裁掉。
  drawLandingLabel(ctx, x, y, r) {
    const label = "点住这里";
    const font = '600 11px "PingFang SC", "Helvetica Neue", sans-serif';
    ctx.font = font;
    let textW = 50;
    try {
      const metrics = ctx.measureText ? ctx.measureText(label) : null;
      if (metrics && typeof metrics.width === "number" && metrics.width > 0) {
        textW = metrics.width;
      }
    } catch (err) {
      // 取不到文字宽度时按默认宽度画
    }

    const pillW = textW + 14;
    const pillH = 20;
    const gap = 7;
    const w = this._cssW;
    const h = this._cssH;

    let px;
    let py;
    if (y + r + gap + pillH + 4 <= h) {
      // 下方
      px = x - pillW / 2;
      py = y + r + gap;
    } else if (x + r + gap + pillW + 4 <= w) {
      // 右侧
      px = x + r + gap;
      py = y - pillH / 2;
    } else if (x - r - gap - pillW - 4 >= 0) {
      // 左侧
      px = x - r - gap - pillW;
      py = y - pillH / 2;
    } else {
      // 上方
      px = x - pillW / 2;
      py = y - r - gap - pillH;
    }

    px = Math.max(4, Math.min(w - 4 - pillW, px));
    py = Math.max(4, Math.min(h - 4 - pillH, py));

    this.roundRect(ctx, px, py, pillW, pillH, 10);
    ctx.fillStyle = "rgba(255,255,255,0.94)";
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(46,125,107,0.45)";
    ctx.stroke();

    ctx.fillStyle = "#2e7d6b";
    ctx.font = font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, px + pillW / 2, py + pillH / 2 + 0.5);
  },

  // 跟随模式：手指上方的光标随“是否在目标上”变色；手指触点与光标用细线相连，
  // 目标数字始终位于手指上方，不会被手指遮住。
  drawFollowFeedback(ctx) {
    if (this.data.answerMode !== "follow") return;
    if (this.data.phase === "done" || !this._contact) return;

    const cursor = this._pointer;
    const finger = this._finger;
    const state = this._followState;
    const on = state === "on";
    const seek = state === "seek";
    const color = on ? "#2e7d6b" : seek ? "#b7791f" : "#c0392b";
    const ringFill = on
      ? "rgba(46,125,107,0.10)"
      : seek
      ? "rgba(183,121,31,0.08)"
      : "rgba(192,57,43,0.07)";
    const stemStroke = on
      ? "rgba(46,125,107,0.38)"
      : seek
      ? "rgba(183,121,31,0.35)"
      : "rgba(192,57,43,0.38)";
    const dotFill = on
      ? "rgba(46,125,107,0.22)"
      : seek
      ? "rgba(183,121,31,0.20)"
      : "rgba(192,57,43,0.18)";
    const r = Math.max(this._radius * 1.9, 38);

    ctx.save();

    if (finger && (finger.x !== cursor.x || finger.y !== cursor.y)) {
      // 笔尖隐喻：触点在下，光标在上
      ctx.beginPath();
      ctx.moveTo(finger.x, finger.y);
      ctx.lineTo(cursor.x, cursor.y);
      ctx.strokeStyle = stemStroke;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(finger.x, finger.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = dotFill;
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(cursor.x, cursor.y, r, 0, Math.PI * 2);
    ctx.fillStyle = ringFill;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.restore();
  },

  drawDigit(ctx, digit) {
    const r = this._radius;
    ctx.save();
    ctx.beginPath();
    ctx.arc(digit.x, digit.y, r, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#dfe4ea";
    ctx.stroke();

    ctx.fillStyle = "#1f2329";
    ctx.font = "600 " + Math.round(r * 1.05) + "px -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(digit.value), digit.x, digit.y + 1);
    ctx.restore();
  },

  drawEffects(ctx) {
    if (!this._effects.length) return;
    const now = this._trialT;
    const alive = [];
    for (let i = 0; i < this._effects.length; i++) {
      const fx = this._effects[i];
      const p = (now - fx.start) / fx.dur;
      if (p >= 1) continue;
      alive.push(fx);
      if (p < 0) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p);
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, this._radius * (0.6 + p * 0.8), 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = fx.type === "hit" ? "#2e7d6b" : "#c0392b";
      ctx.stroke();
      ctx.restore();
    }
    this._effects = alive;
  },

  drawCountdown(ctx, w, h) {
    const text = this._countdownText;
    if (!text) return;
    ctx.save();
    ctx.fillStyle = "rgba(251,252,253,0.86)";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#2e7d6b";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font =
      "700 " +
      Math.round(Math.min(w, h) * (text.length > 1 ? 0.14 : 0.3)) +
      "px -apple-system, sans-serif";
    ctx.fillText(text, w / 2, h / 2);
    ctx.restore();
  },

  drawDone(ctx, w, h) {
    ctx.save();
    ctx.fillStyle = "rgba(251,252,253,0.9)";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#16211e";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "600 " + Math.round(Math.min(w, h) * 0.09) + "px -apple-system, sans-serif";
    ctx.fillText("评估完成", w / 2, h / 2 - 10);
    ctx.fillStyle = "#6b7280";
    ctx.font = "400 " + Math.round(Math.min(w, h) * 0.045) + "px -apple-system, sans-serif";
    ctx.fillText("正在生成结果…", w / 2, h / 2 + 36);
    ctx.restore();
  },

  drawDebug(ctx) {
    ctx.save();
    ctx.fillStyle = "rgba(22,33,30,0.62)";
    ctx.font = "12px monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const fps =
      this._trialT > 0
        ? Math.round((this._frameCount * 1000) / this._trialT)
        : 0;
    ctx.fillText(
      "fps " + fps + " · drop " + this._dropped + " · t " + Math.round(this._trialT),
      10,
      10
    );
    ctx.restore();
  },
});
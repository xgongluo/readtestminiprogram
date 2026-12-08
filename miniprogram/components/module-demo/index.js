// components/module-demo/index.js
// 规则演示组件：在介绍页 / 连续测试的模块入口播放一段 3 秒自播放动画，
// 播完后出现「开始」按钮，由页面决定何时呈现真实刺激。
//
// 计时约定（docs/ui-child-friendly-checklist.md P1 第 7 点）：
// 演示与等待时间不属于任何一道题的作答时间；页面在 start 事件之后才
// 呈现刺激并开始计时（mirror / figure / glyph 的 _shownAt、方格与顺序
// 阅读的 startedAt 都放在 beginItem 之后）。
//
// 绘制全部委托给 utils/module-demo.js 的纯函数，组件只负责 canvas、
// 动画循环和按钮。

const {
  DURATION_MS,
  tipFor,
  durationFor,
  drawFrame,
} = require("../../utils/module-demo");

Component({
  options: {
    styleIsolation: "apply-shared",
  },

  properties: {
    // 模块类型：digit-read / digit-read-enhanced / track-click /
    // digit-mirror / figure-mirror / glyph-mirror
    type: {
      type: String,
      value: "digit-read",
    },
    // 画布高度（rpx）
    height: {
      type: Number,
      value: 400,
    },
    startText: {
      type: String,
      value: "我懂了，开始",
    },
    // 可选变体：目前只有 glyph-mirror 用，"mirror" 演示「找镜像」指令
    variant: {
      type: String,
      value: "",
    },
  },

  data: {
    tip: "",
    done: false,
  },

  observers: {
    type: function (type) {
      this.setData({ tip: tipFor(type), done: false });
      if (this._attached) this.restart();
    },
    variant: function () {
      if (this._attached) this.restart();
    },
  },

  lifetimes: {
    attached() {
      this._attached = true;
      this._running = false;
      this._startedAt = null;
      this._raf = 0;
      this._timer = null;
      this._canvas = null;
      this._ctx = null;
      this._cssW = 0;
      this._cssH = 0;

      this.setData({ tip: tipFor(this.data.type), done: false });
      // 等节点挂载后再查询尺寸；用 nextTick 而不是依赖 ready 时机
      wx.nextTick(() => {
        this.setup(6);
      });
    },

    detached() {
      this._attached = false;
      this.stop();
    },
  },

  pageLifetimes: {
    hide() {
      // 切后台时停掉动画与定时器，避免空转
      this.stop();
    },
    show() {
      // 回到前台时若演示还没播完，从头重播，避免停在半帧、按钮永远不出现
      if (this._attached && !this.data.done) this.restart();
    },
  },

  methods: {
    setup(retries) {
      if (this._running) return;
      const self = this;

      wx.createSelectorQuery()
        .in(this)
        .select("#demoCanvas")
        .fields({ node: true, size: true })
        .exec(function (res) {
          const info = res && res[0];
          if (!info || !info.node || !info.width || !info.height) {
            if (retries > 0) {
              setTimeout(function () {
                self.setup(retries - 1);
              }, 60);
              return;
            }
            // 画布不可用时不让流程卡死：直接露出开始按钮
            self.setData({ done: true });
            return;
          }

          try {
            const canvas = info.node;
            const win = wx.getWindowInfo
              ? wx.getWindowInfo()
              : wx.getSystemInfoSync();
            const dpr = (win && win.pixelRatio) || 2;
            canvas.width = Math.round(info.width * dpr);
            canvas.height = Math.round(info.height * dpr);
            const ctx = canvas.getContext("2d");
            ctx.scale(dpr, dpr);
            self._canvas = canvas;
            self._ctx = ctx;
            self._cssW = info.width;
            self._cssH = info.height;
            self.play();
          } catch (err) {
            self.setData({ done: true });
          }
        });
    },

    play() {
      const self = this;
      const canvas = this._canvas;
      if (!canvas) return;

      this.stop();
      this._running = true;
      this._startedAt = null;
      this._duration = durationFor(this.data.type, this.data.variant);
      this.setData({ done: false });

      this.paint(0);

      const step = function (ts) {
        if (!self._running) return;
        if (self._startedAt === null) self._startedAt = ts;
        const elapsed = Math.max(0, ts - self._startedAt);
        self.paint(Math.min(self._duration, elapsed));
        if (elapsed < self._duration) {
          self._raf = canvas.requestAnimationFrame(step);
        }
      };
      this._raf = canvas.requestAnimationFrame(step);

      // 以定时器为准标记演示结束：即使 rAF 被系统降频，按钮也会按时出现
      this._timer = setTimeout(function () {
        self._timer = null;
        self.finish();
      }, this._duration);
    },

    finish() {
      if (this.data.done) return;
      this._running = false;
      this.stopRaf();
      this.paint(this._duration || DURATION_MS);
      this.setData({ done: true });
    },

    paint(elapsed) {
      if (!this._ctx) return;
      drawFrame(
        this._ctx,
        this.data.type,
        this._cssW,
        this._cssH,
        elapsed,
        this.data.variant
      );
    },

    stopRaf() {
      if (this._raf && this._canvas) {
        try {
          this._canvas.cancelAnimationFrame(this._raf);
        } catch (err) {
          // 部分基础库不支持 cancelAnimationFrame，交由 _running 停止
        }
      }
      this._raf = 0;
    },

    stop() {
      this._running = false;
      this.stopRaf();
      if (this._timer) {
        clearTimeout(this._timer);
        this._timer = null;
      }
    },

    restart() {
      this.stop();
      this.setup(6);
    },

    onStartTap() {
      if (!this.data.done) return;
      this.triggerEvent("start");
    },

    // 没看清可以再放一遍；重播同样不计时
    onReplayTap() {
      if (!this.data.done) return;
      this.play();
    },
  },
});
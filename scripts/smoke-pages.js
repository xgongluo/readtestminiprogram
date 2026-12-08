// scripts/smoke-pages.js
// 无微信运行时的冒烟测试：用假 canvas / wx API 驱动页面生命周期，
// 验证动态数字追踪页、倒序 / 镜像数字阅读页与结果页分支的渲染循环、
// 作答判定、报告生成与重测跳转。
// 运行：node scripts/smoke-pages.js

const assert = require("assert");
const path = require("path");
const { classifyError } = require("../miniprogram/utils/figure-engine");
const {
  classifyError: classifyGlyphError,
} = require("../miniprogram/utils/glyph-mirror-engine");

const ROOT = path.join(__dirname, "..");

function noop() {}

function createEnv(platform) {
  const ctx = new Proxy(
    {},
    {
      get(target, key) {
        if (key in target) return target[key];
        return noop;
      },
      set(target, key, value) {
        target[key] = value;
        return true;
      },
    }
  );

  const env = {
    ctx: ctx,
    canvas: null,
    rafCb: null,
    redirects: [],
    toasts: [],
    keepScreenOn: [],
    vibrations: [],
  };

  env.canvas = {
    width: 0,
    height: 0,
    getContext() {
      return ctx;
    },
    requestAnimationFrame(cb) {
      env.rafCb = cb;
      return 1;
    },
    cancelAnimationFrame() {
      env.rafCb = null;
    },
  };

  global.wx = {
    getDeviceInfo() {
      return { platform: platform || "ios" };
    },
    getWindowInfo() {
      return { pixelRatio: 2, windowWidth: 375, windowHeight: 812 };
    },
    getSystemInfoSync() {
      return { pixelRatio: 2, platform: platform || "ios" };
    },
    nextTick(cb) {
      setTimeout(cb, 0);
    },
    createSelectorQuery() {
      const q = {
        in() {
          return q;
        },
        select() {
          return q;
        },
        fields() {
          return q;
        },
        exec(cb) {
          cb([
            {
              node: env.canvas,
              width: 351,
              height: 410,
              left: 0,
              top: 0,
            },
          ]);
        },
      };
      return q;
    },
    setKeepScreenOn(opts) {
      env.keepScreenOn.push(opts);
    },
    vibrateShort(opts) {
      env.vibrations.push(opts);
    },
    showToast(opts) {
      env.toasts.push(opts);
    },
    redirectTo(opts) {
      env.redirects.push(opts);
    },
    reLaunch: noop,
    showActionSheet: noop,
    showModal: noop,
  };

  return env;
}

const app = { globalData: { lastResult: null } };
global.getApp = function () {
  return app;
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createPage(config, extraData) {
  const page = Object.assign({}, config);
  page.data = clone(config.data);
  if (extraData) Object.assign(page.data, extraData);
  page.setData = function (patch, cb) {
    Object.assign(this.data, patch);
    if (cb) cb();
  };
  return page;
}

function sleep(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

function makeDriver(env) {
  const state = { ts: 0 };
  return {
    step(dt) {
      state.ts += dt;
      const cb = env.rafCb;
      if (!cb) return false;
      cb(state.ts);
      return true;
    },
    get ts() {
      return state.ts;
    },
  };
}

function findTarget(page) {
  const digits = page._frameDigits || [];
  for (let i = 0; i < digits.length; i++) {
    if (digits[i].isTarget) return digits[i];
  }
  return null;
}

async function runTapTrial(env, config) {
  const page = createPage(config);
  page.onLoad({});
  assert.strictEqual(page.data.showFollow, true);

  page.onStart();
  await sleep(40);
  assert.ok(page._path, "path should be built");
  assert.ok(page._radius > 0, "radius should be set");

  page.clearCountdown();
  page.beginRun();
  assert.strictEqual(page.data.phase, "running");

  // 点击节奏提示：未命中 → 正常 → 接近超时（黄）→ 已超时（红）
  assert.strictEqual(page.data.tapTip, "点中目标后不要停");
  const tapGap = page.data.level.gapThresholdMs;
  page._lastHitT = 0;
  page._trialT = Math.round(tapGap * 0.8);
  page.updateTapPace();
  assert.strictEqual(page.data.tapTipState, "warn");
  page._trialT = tapGap + 1;
  page.updateTapPace();
  assert.strictEqual(page.data.tapTipState, "late");
  assert.ok(page.data.tapTip.indexOf("中断") >= 0, "超时提示应说明已中断");
  page._trialT = 1;
  page.updateTapPace();
  assert.strictEqual(page.data.tapTipState, "idle");
  assert.strictEqual(page.data.tapTip, "继续点，不要停");
  page._lastHitT = null;
  page._trialT = 0;

  const driver = makeDriver(env);
  let hits = 0;
  let misses = 0;

  for (let i = 0; i < 2200; i++) {
    if (!page._running) break;
    const target = findTarget(page);
    if (!target) break;
    if (i > 5 && i % 90 === 60) {
      page.onTouchStart({ touches: [{ x: target.x, y: target.y }] });
      page.onTouchEnd({ changedTouches: [{ x: target.x, y: target.y }] });
      hits += 1;
    } else if (i > 5 && i % 90 === 30) {
      page.onTouchStart({ touches: [{ x: 4, y: 4 }] });
      page.onTouchEnd({ changedTouches: [{ x: 4, y: 4 }] });
      misses += 1;
    }
    if (!driver.step(16.7)) break;
  }

  await sleep(20);
  const report = app.globalData.lastResult;
  assert.ok(report, "report should be written");
  assert.strictEqual(report.mode, "track-click");
  assert.strictEqual(report.answerMode, "tap");
  assert.ok(report.hitCount > 0, "hitCount should be > 0");
  assert.strictEqual(report.hitCount, hits);
  assert.strictEqual(report.missCount, misses);
  assert.ok(report.fps > 20, "fps should be reasonable, got " + report.fps);
  assert.ok(report.samples.length <= 600);
  assert.ok(report.meanDeviationPx != null);
  assert.ok(report.firstCaptureMs != null);
  assert.ok(report.durationMs >= 30000);
  assert.ok(!Number.isNaN(report.interruptionCount));
  return page;
}

async function runFollowTrial(env, config) {
  const page = createPage(config, { answerMode: "follow", answerModeName: "跟随" });
  page.onLoad({});
  page.onStart();
  await sleep(40);
  const offset = page._cursorOffsetY;
  assert.ok(offset >= 48, "跟随光标偏移应 >= 48，实际 " + offset);

  // 倒计时阶段应画出“手指落位”虚线圈（半径 17），位置在目标正下方 offset 处
  const arcs = [];
  env.ctx.arc = function (x, y, r) {
    arcs.push({ x: x, y: y, r: r });
  };
  makeDriver(env).step(16.7);
  const landing = arcs.filter(function (a) {
    return Math.abs(a.r - 17) < 0.01;
  });
  assert.ok(landing.length > 0, "倒计时应绘制手指落位虚线圈");

  const practiceTarget = findTarget(page);
  assert.ok(
    Math.abs(landing[0].x - practiceTarget.x) < 6 &&
      Math.abs(landing[0].y - (practiceTarget.y + offset)) < 6,
    "落位圈应在目标正下方 offset 处"
  );
  // 直接按在数字上：光标在数字上方，判为“引导中”而不是报错
  page.onTouchStart({
    touches: [{ x: practiceTarget.x, y: practiceTarget.y }],
  });
  assert.strictEqual(page.data.followState, "seek");
  assert.ok(
    page.data.followText.indexOf("套住") >= 0,
    "引导文案应提示用圈套住数字，实际：" + page.data.followText
  );
  // 按在数字下方 offset 处：光标正好落在数字上
  page.onTouchMove({
    touches: [{ x: practiceTarget.x, y: practiceTarget.y + offset }],
  });
  assert.strictEqual(page.data.followState, "on");
  assert.ok(Math.abs(page._pointer.x - practiceTarget.x) < 1e-6, "光标 x");
  assert.ok(Math.abs(page._pointer.y - practiceTarget.y) < 1e-6, "光标 y");
  page.onTouchMove({
    touches: [{ x: practiceTarget.x, y: practiceTarget.y + offset + 120 }],
  });
  assert.strictEqual(page.data.followState, "off");
  page.onTouchEnd({
    changedTouches: [
      { x: practiceTarget.x, y: practiceTarget.y + offset + 120 },
    ],
  });
  assert.strictEqual(page.data.followState, "idle");

  page.clearCountdown();
  page.beginRun();

  // 正式试次开始、还未按住：落位圈与「点住这里」标签应继续显示
  const texts = [];
  env.ctx.fillText = function (text) {
    texts.push(text);
  };
  arcs.length = 0;
  page.draw();
  assert.ok(
    arcs.filter(function (a) {
      return Math.abs(a.r - 17) < 0.01;
    }).length > 0,
    "正式试次未按住时应继续显示落位圈"
  );
  assert.ok(texts.indexOf("点住这里") >= 0, "落位圈应带「点住这里」标签");

  // 按住过一次之后（即使已抬手）不再显示落位提示
  const firstRunTarget = findTarget(page);
  page.onTouchStart({
    touches: [{ x: firstRunTarget.x, y: firstRunTarget.y + offset }],
  });
  page.onTouchEnd({
    changedTouches: [{ x: firstRunTarget.x, y: firstRunTarget.y + offset }],
  });
  arcs.length = 0;
  texts.length = 0;
  page.draw();
  assert.strictEqual(
    arcs.filter(function (a) {
      return Math.abs(a.r - 17) < 0.01;
    }).length,
    0,
    "按住过之后不应再显示落位圈"
  );
  assert.strictEqual(texts.indexOf("点住这里"), -1, "按住过之后不应再显示标签");

  const driver = makeDriver(env);
  let started = false;

  for (let i = 0; i < 2200; i++) {
    if (!page._running) break;
    const target = findTarget(page);
    if (!target) break;
    if (!started) {
      page.onTouchStart({
        touches: [{ x: target.x, y: target.y + offset }],
      });
      started = true;
    } else {
      page.onTouchMove({
        touches: [{ x: target.x, y: target.y + offset }],
      });
    }
    if (!driver.step(16.7)) break;
  }

  await sleep(20);
  const report = app.globalData.lastResult;
  assert.strictEqual(report.answerMode, "follow");
  assert.strictEqual(report.followOffsetPx, offset);
  assert.strictEqual(page.data.followState, "on");
  assert.strictEqual(page.data.followText, "跟住了");
  assert.ok(report.coverage > 0.8, "coverage should be high, got " + report.coverage);
  assert.strictEqual(report.interruptionCount, 0);
  assert.ok(report.meanTrackingErrorPx != null);
  assert.ok(report.lagMs != null);

  page.updateFollowState(false, true);
  assert.strictEqual(page.data.followState, "off");
  assert.ok(page.data.followText.indexOf("偏离") >= 0);
  page.updateFollowState(true, true);
  assert.strictEqual(page.data.followState, "on");
  return page;
}

async function runResultPage(env, report) {
  let captured = null;
  global.Page = function (cfg) {
    captured = cfg;
  };
  const modPath = path.join(
    ROOT,
    "miniprogram",
    "pages",
    "result",
    "index.js"
  );
  delete require.cache[require.resolve(modPath)];
  require(modPath);

  app.globalData.lastResult = report;
  const page = createPage(captured);
  page.onLoad();

  assert.strictEqual(page.data.isTrack, true);
  assert.strictEqual(page.data.ratings.length, 4);
  assert.ok(["good", "fair", "risk"].indexOf(page.data.overall) >= 0);
  assert.ok(page.data.trackRows.length >= 7);
  const cursorRow = page.data.trackRows.filter(function (row) {
    return row.label === "跟随光标";
  })[0];
  assert.ok(cursorRow && cursorRow.value.indexOf("px") > 0, "结果页应展示跟随光标偏移");
  assert.strictEqual(page.data.accuracyPct.indexOf("%") > 0, true);

  page.onRetry();
  const last = env.redirects[env.redirects.length - 1];
  assert.ok(last.url.indexOf("/pages/track-click/index") === 0);
}

async function runPCGuard(config) {
  createEnv("windows");
  const page = createPage(config);
  page.onLoad({});
  assert.strictEqual(page.data.showFollow, false);
  page.onSelectMode({ currentTarget: { dataset: { id: "follow" } } });
  assert.strictEqual(page.data.answerMode, "tap");
}

function loadPageConfig(relativePath) {
  let captured = null;
  global.Page = function (cfg) {
    captured = cfg;
  };
  const modPath = path.join(ROOT, relativePath);
  delete require.cache[require.resolve(modPath)];
  require(modPath);
  return captured;
}

async function runMirrorTrial(env) {
  const config = loadPageConfig(
    path.join("miniprogram", "pages", "digit-mirror", "index.js")
  );
  const page = createPage(config);
  page.onLoad({ level: "M2" });
  assert.strictEqual(page.data.level.id, "M2");

  page.onStart();
  page.clearCountdown();
  page.beginRun();
  assert.strictEqual(page.data.phase, "running");

  const plan = page._plan;
  assert.ok(plan.length > 0, "mirror plan should not be empty");

  let expectedCorrect = 0;
  const expectedTypes = { order: 0, leftRight: 0, mirror: 0 };

  for (let i = 0; i < plan.length; i++) {
    assert.strictEqual(page.data.trialIndex, i);
    assert.strictEqual(page.data.trial.target, plan[i].target);

    const trial = plan[i];
    let idx;
    if (i % 4 === 1) {
      idx = trial.options.findIndex(function (option) {
        return option.type === "mirror";
      });
      expectedTypes.mirror += 1;
    } else if (i % 4 === 3) {
      idx = trial.options.findIndex(function (option) {
        return option.type === "leftRight";
      });
      expectedTypes.leftRight += 1;
    } else {
      idx = trial.correctIndex;
      expectedCorrect += 1;
    }

    page._lastTapAt = 0;
    page.onOptionTap({ currentTarget: { dataset: { idx: idx } } });
    assert.strictEqual(page.data.answered, true);
    assert.strictEqual(page.data.selectedIndex, idx);
    if (page._feedbackTimer) {
      clearTimeout(page._feedbackTimer);
      page._feedbackTimer = null;
    }
    page.nextTrial();
  }

  await sleep(20);
  const report = app.globalData.lastResult;
  assert.ok(report, "mirror report should be written");
  assert.strictEqual(report.mode, "digit-mirror");
  assert.strictEqual(report.levelId, "M2");
  assert.strictEqual(report.digitLength, 4);
  assert.strictEqual(report.totalTrials, plan.length);
  assert.strictEqual(report.correctCount, expectedCorrect);
  assert.strictEqual(report.errorCount, plan.length - expectedCorrect);
  assert.deepStrictEqual(report.errorTypes, expectedTypes);
  assert.ok(report.meanRtMs != null && report.meanRtMs >= 0);
  assert.strictEqual(report.trials.length, plan.length);
  assert.ok(report.durationMs >= 0);

  page.onUnload();
  return report;
}

async function runMirrorInterrupt(env) {
  const config = loadPageConfig(
    path.join("miniprogram", "pages", "digit-mirror", "index.js")
  );
  const page = createPage(config);
  page.onLoad({});
  page.onStart();
  page.clearCountdown();
  page.beginRun();
  assert.strictEqual(page.data.phase, "running");

  page.onHide();
  assert.strictEqual(page._interrupted, true);
  page.onShow();
  assert.strictEqual(page.data.phase, "intro");
  assert.strictEqual(page.data.trial, null);
  assert.strictEqual(page._finished, true);

  const toast = env.toasts[env.toasts.length - 1];
  assert.ok(toast && toast.title.indexOf("中断") >= 0, "应提示本次已中断");
  page.onUnload();
}

async function runMirrorResult(env, report) {
  const config = loadPageConfig(
    path.join("miniprogram", "pages", "result", "index.js")
  );

  app.globalData.lastResult = report;
  const page = createPage(config);
  page.onLoad();

  assert.strictEqual(page.data.isMirror, true);
  assert.strictEqual(page.data.isTrack, false);
  assert.strictEqual(page.data.ratings.length, 5);
  assert.ok(page.data.accuracyPct.indexOf("%") > 0);
  assert.ok(page.data.mirrorRows.length >= 8);
  assert.strictEqual(page.data.mirrorModeRows.length, 2);
  assert.strictEqual(page.data.errorChips.length, report.errorCount);
  assert.ok(page.data.metrics.length === 4);

  page.onRetry();
  const last = env.redirects[env.redirects.length - 1];
  assert.ok(
    last && last.url.indexOf("/pages/digit-mirror/index") === 0,
    "unexpected retry redirect: " + JSON.stringify(last)
  );
  assert.ok(last.url.indexOf("level=M2") > 0);
}

async function runFigureTrial(env) {
  const config = loadPageConfig(
    path.join("miniprogram", "pages", "figure-mirror", "index.js")
  );
  const page = createPage(config);
  page.onLoad({ level: "F2" });
  assert.strictEqual(page.data.level.id, "F2");
  assert.ok(page.data.stageW > 0 && page.data.stageH > 0);

  page.onStart();
  await sleep(40);
  page.clearCountdown();
  page.beginRun();
  assert.strictEqual(page.data.phase, "running");
  assert.ok(page._canvasReady, "canvas should be ready");
  assert.ok(page._plan.length > 0, "figure plan should not be empty");

  const plan = page._plan;
  let expectedCorrect = 0;
  const expectedTypes = {
    leftRight: 0,
    falseMirror: 0,
    axis: 0,
    rotation: 0,
    other: 0,
  };
  let mirrorTotal = 0;
  let missMirror = 0;
  let nonMirrorTotal = 0;
  let falseAlarm = 0;

  for (let i = 0; i < plan.length; i++) {
    const trial = plan[i];
    assert.strictEqual(page.data.trialIndex, i);
    assert.strictEqual(page.data.trial.figureId, trial.figureId);
    assert.strictEqual(page.data.correctAnswer, "");

    // 每 5 题中答对 3 题，错题在「是 / 否」之间交替，覆盖各类错误
    let answer = trial.correctAnswer;
    if (i % 5 === 1 || i % 5 === 3) {
      answer = trial.correctAnswer === "yes" ? "no" : "yes";
    }

    const ok = answer === trial.correctAnswer;
    if (ok) expectedCorrect += 1;
    if (!ok) {
      const type = classifyError(trial.relation, answer);
      expectedTypes[type] += 1;
    }
    if (trial.isMirror) {
      mirrorTotal += 1;
      if (!ok && answer === "no") missMirror += 1;
    } else {
      nonMirrorTotal += 1;
      if (!ok && answer === "yes") falseAlarm += 1;
    }

    page._lastTapAt = 0;
    page.onAnswer({ currentTarget: { dataset: { answer: answer } } });
    assert.strictEqual(page.data.answered, true);
    assert.strictEqual(page.data.selectedAnswer, answer);
    if (page._feedbackTimer) {
      clearTimeout(page._feedbackTimer);
      page._feedbackTimer = null;
    }
    page.nextTrial();
  }

  await sleep(20);
  const report = app.globalData.lastResult;
  assert.ok(report, "figure report should be written");
  assert.strictEqual(report.mode, "figure-mirror");
  assert.strictEqual(report.levelId, "F2");
  assert.strictEqual(report.totalTrials, plan.length);
  assert.strictEqual(report.correctCount, expectedCorrect);
  assert.strictEqual(report.errorCount, plan.length - expectedCorrect);
  assert.deepStrictEqual(report.errorTypes, expectedTypes);
  assert.strictEqual(report.trials.length, plan.length);
  assert.ok(report.meanRtMs != null && report.meanRtMs >= 0);
  assert.ok(report.durationMs >= 0);
  assert.strictEqual(report.mirrorStats.total, mirrorTotal);
  assert.strictEqual(report.nonMirrorStats.total, nonMirrorTotal);
  assert.ok(
    Math.abs(report.leftRightConfusionRate - missMirror / mirrorTotal) < 1e-9,
    "left-right confusion rate"
  );
  assert.ok(
    Math.abs(report.falseMirrorRate - falseAlarm / nonMirrorTotal) < 1e-9,
    "false mirror rate"
  );
  assert.strictEqual(report.categoryStats.length, 2);
  assert.strictEqual(page.data.phase, "done");

  page.onUnload();
  return report;
}

async function runFigureInterrupt(env) {
  const config = loadPageConfig(
    path.join("miniprogram", "pages", "figure-mirror", "index.js")
  );
  const page = createPage(config);
  page.onLoad({});
  page.onStart();
  await sleep(40);
  page.clearCountdown();
  page.beginRun();
  assert.strictEqual(page.data.phase, "running");

  page.onHide();
  assert.strictEqual(page._interrupted, true);
  page.onShow();
  assert.strictEqual(page.data.phase, "intro");
  assert.strictEqual(page.data.trial, null);
  assert.strictEqual(page._finished, true);

  const toast = env.toasts[env.toasts.length - 1];
  assert.ok(toast && toast.title.indexOf("中断") >= 0, "应提示本次已中断");

  // 中断后重新开始，canvas 引用应重新初始化
  page.onStart();
  await sleep(40);
  page.clearCountdown();
  page.beginRun();
  assert.strictEqual(page.data.phase, "running");
  assert.ok(page._canvasReady, "restart should re-init canvas");
  page.onUnload();
}

async function runFigureResult(env, report) {
  const config = loadPageConfig(
    path.join("miniprogram", "pages", "result", "index.js")
  );

  app.globalData.lastResult = report;
  const page = createPage(config);
  page.onLoad();

  assert.strictEqual(page.data.isFigureMirror, true);
  assert.strictEqual(page.data.isMirror, false);
  assert.strictEqual(page.data.isTrack, false);
  assert.strictEqual(page.data.ratings.length, 5);
  assert.strictEqual(page.data.metrics.length, 4);
  assert.ok(page.data.accuracyPct.indexOf("%") > 0);
  assert.ok(page.data.figureRows.length >= 10);
  assert.strictEqual(page.data.figureCategoryRows.length, 2);
  assert.strictEqual(page.data.figureRelationRows.length, 2);
  assert.strictEqual(page.data.errorChips.length, report.errorCount);

  page.onRetry();
  const last = env.redirects[env.redirects.length - 1];
  assert.ok(
    last && last.url.indexOf("/pages/figure-mirror/index") === 0,
    "unexpected retry redirect: " + JSON.stringify(last)
  );
  assert.ok(last.url.indexOf("level=F2") > 0);
}

async function runGlyphTrial(env) {
  const config = loadPageConfig(
    path.join("miniprogram", "pages", "glyph-mirror", "index.js")
  );
  const page = createPage(config);
  page.onLoad({ level: "G4", instruction: "mixed" });
  assert.strictEqual(page.data.level.id, "G4");
  assert.strictEqual(page.data.instructionMode.id, "mixed");
  assert.strictEqual(page.data.level.options, 6);

  page.onStart();
  page.clearCountdown();
  page.beginRun();
  assert.strictEqual(page.data.phase, "running");
  assert.ok(page._plan.length > 0, "glyph plan should not be empty");

  const plan = page._plan;
  let expectedCorrect = 0;
  const expectedTypes = {
    mirrorChosen: 0,
    normalChosen: 0,
    identity: 0,
  };

  for (let i = 0; i < plan.length; i++) {
    const trial = plan[i];
    assert.strictEqual(page.data.trialIndex, i);
    assert.strictEqual(page.data.trial.target, trial.target);
    assert.strictEqual(page.data.options.length, 6);
    assert.strictEqual(page.data.instructionText, trial.instructionText);

    let idx = trial.correctIndex;
    if (i % 4 === 1 || i % 4 === 3) {
      const wrongIndexes = [];
      trial.options.forEach(function (option, optionIndex) {
        if (optionIndex !== trial.correctIndex) wrongIndexes.push(optionIndex);
      });
      // 交替选择「标准本身的镜像 / 正像」与普通干扰项，覆盖各类错误
      const trap = wrongIndexes.filter(function (optionIndex) {
        const option = trial.options[optionIndex];
        return option.char === trial.target;
      });
      idx =
        i % 4 === 1 && trap.length
          ? trap[0]
          : wrongIndexes[wrongIndexes.length - 1];
    }

    if (idx === trial.correctIndex) {
      expectedCorrect += 1;
    } else {
      const type = classifyGlyphError(trial, trial.options[idx]);
      assert.ok(type, "wrong option should have an error type");
      expectedTypes[type] += 1;
    }

    page._shownAt = Date.now() - (320 + i * 7);
    page._lastTapAt = 0;
    page.onOptionTap({ currentTarget: { dataset: { idx: idx } } });
    assert.strictEqual(page.data.answered, true);
    assert.strictEqual(page.data.selectedIndex, idx);
    if (page._feedbackTimer) {
      clearTimeout(page._feedbackTimer);
      page._feedbackTimer = null;
    }
    page.nextTrial();
  }

  await sleep(20);
  const report = app.globalData.lastResult;
  assert.ok(report, "glyph report should be written");
  assert.strictEqual(report.mode, "glyph-mirror");
  assert.strictEqual(report.levelId, "G4");
  assert.strictEqual(report.levelOptions, 6);
  assert.strictEqual(report.instructionMode, "mixed");
  assert.strictEqual(report.instructionModeName, "混合指令");
  assert.strictEqual(report.totalTrials, plan.length);
  assert.strictEqual(report.correctCount, expectedCorrect);
  assert.strictEqual(report.errorCount, plan.length - expectedCorrect);
  assert.deepStrictEqual(report.errorTypes, expectedTypes);
  assert.strictEqual(report.instructionStats.length, 2);
  assert.strictEqual(report.poolStats.length, 2);
  assert.strictEqual(report.trials.length, plan.length);
  assert.ok(report.meanRtMs != null && report.meanRtMs > 0);
  assert.ok(report.durationMs >= 0);
  assert.strictEqual(page.data.phase, "done");

  page.onUnload();
  return report;
}

async function runGlyphInterrupt(env) {
  const config = loadPageConfig(
    path.join("miniprogram", "pages", "glyph-mirror", "index.js")
  );
  const page = createPage(config);
  page.onLoad({});
  page.onStart();
  page.clearCountdown();
  page.beginRun();
  assert.strictEqual(page.data.phase, "running");

  page.onHide();
  assert.strictEqual(page._interrupted, true);
  page.onShow();
  assert.strictEqual(page.data.phase, "intro");
  assert.strictEqual(page.data.trial, null);
  assert.strictEqual(page._finished, true);

  const toast = env.toasts[env.toasts.length - 1];
  assert.ok(toast && toast.title.indexOf("中断") >= 0, "应提示本次已中断");
  page.onUnload();
}

async function runGlyphResult(env, report) {
  const config = loadPageConfig(
    path.join("miniprogram", "pages", "result", "index.js")
  );

  app.globalData.lastResult = report;
  const page = createPage(config);
  page.onLoad();

  assert.strictEqual(page.data.isGlyphMirror, true);
  assert.strictEqual(page.data.isMirror, false);
  assert.strictEqual(page.data.isFigureMirror, false);
  assert.strictEqual(page.data.isTrack, false);
  assert.strictEqual(page.data.metrics.length, 4);
  assert.strictEqual(page.data.ratings.length, 4);
  assert.ok(page.data.accuracyPct.indexOf("%") > 0);
  assert.strictEqual(page.data.glyphInstructionRows.length, 2);
  assert.strictEqual(page.data.glyphPoolRows.length, 2);
  assert.ok(page.data.glyphRows.length >= 10);
  assert.strictEqual(page.data.errorChips.length, report.errorCount);

  page.onRetry();
  const last = env.redirects[env.redirects.length - 1];
  assert.ok(
    last && last.url.indexOf("/pages/glyph-mirror/index") === 0,
    "unexpected retry redirect: " + JSON.stringify(last)
  );
  assert.ok(last.url.indexOf("level=G4") > 0);
  assert.ok(last.url.indexOf("instruction=mixed") > 0);
}

async function runEnhancedTrial(env) {
  const config = loadPageConfig(
    path.join("miniprogram", "pages", "digit-read-enhanced", "index.js")
  );
  const page = createPage(config);
  page.onLoad({ level: "E1" });
  assert.strictEqual(page.data.level.id, "E1");
  assert.strictEqual(page.data.level.count, 30);
  assert.strictEqual(page.data.fontSize, 50);

  page.onStart();
  assert.strictEqual(page.data.phase, "ready");
  assert.strictEqual(page.data.items.length, 30);
  assert.ok(page.data.stageHeight > 0, "stage height should be set");
  assert.strictEqual(page.data.total, 30);

  page.clearCountdown();
  page.beginRun();
  assert.strictEqual(page.data.phase, "running");

  // 先误点第 4 小的数字（跳读），再按数值从小到大读完全部数字
  const sequence = page._sequence;
  assert.strictEqual(sequence.length, 30);
  const skipIdx = sequence[3];
  page._lastTapAt = 0;
  page.onItemTap({ currentTarget: { dataset: { idx: skipIdx } } });
  assert.strictEqual(page.data.completed, 0);
  assert.ok(page.data.errorTip.length > 0);
  assert.strictEqual(page.data.wrongId, skipIdx);
  if (page._flashTimer) {
    clearTimeout(page._flashTimer);
    page._flashTimer = null;
  }

  for (let rank = 0; rank < 30; rank++) {
    page._lastTapAt = 0;
    page.onItemTap({ currentTarget: { dataset: { idx: sequence[rank] } } });
    assert.strictEqual(page.data.completed, rank + 1);
  }

  await sleep(20);
  const report = app.globalData.lastResult;
  assert.ok(report, "enhanced report should be written");
  assert.strictEqual(report.mode, "digit-read-enhanced");
  assert.strictEqual(report.levelId, "E1");
  assert.strictEqual(report.totalItems, 30);
  assert.strictEqual(report.itemCount, 30);
  assert.strictEqual(report.correctCount, 30);
  assert.strictEqual(report.errorCount, 1);
  assert.strictEqual(report.skipCount, 1);
  assert.strictEqual(report.regressionCount, 0);
  assert.strictEqual(report.taps, 31);
  assert.ok(report.accuracy > 0.9 && report.accuracy < 1);
  assert.ok(report.perItem >= 0);
  assert.ok(report.itemsPerSecond >= 0);
  assert.ok(report.errorList.length === 1);
  assert.strictEqual(report.errorList[0].type, "skip");
  assert.strictEqual(report.errorList[0].expectedRank, 1);
  assert.strictEqual(page.data.phase, "done");

  page.onUnload();
  return report;
}

async function runSchulteInterrupt(env) {
  const config = loadPageConfig(
    path.join("miniprogram", "pages", "digit-read", "index.js")
  );
  const page = createPage(config);
  const before = app.globalData.lastResult;

  page.onLoad({});
  page.onStart();
  page.clearCountdown();
  page.beginRun();
  assert.strictEqual(page.data.phase, "running");
  assert.strictEqual(page.data.total, page.data.level.rows * page.data.level.cols);

  // 先点对一个数字，确认有进度后再切后台
  const firstIdx = page.data.cells.findIndex(function (cell) {
    return cell.v === 1;
  });
  page._lastTapAt = 0;
  page.onCellTap({ currentTarget: { dataset: { idx: firstIdx } } });
  assert.strictEqual(page.data.completed, 1);

  page.onHide();
  assert.strictEqual(page._interrupted, true);
  page.onShow();
  assert.strictEqual(page.data.phase, "intro");
  assert.strictEqual(page.data.cells.length, 0);
  assert.strictEqual(page.data.completed, 0);
  assert.strictEqual(page._finished, true);
  assert.strictEqual(page.rec, null);

  const toast = env.toasts[env.toasts.length - 1];
  assert.ok(toast && toast.title.indexOf("中断") >= 0, "应提示本次已中断");

  // 作废后残留的点击不应再生成结果
  page.onCellTap({ currentTarget: { dataset: { idx: firstIdx } } });
  assert.strictEqual(page.data.completed, 0);
  assert.strictEqual(app.globalData.lastResult, before);

  // 重新开始应恢复正常
  page.onStart();
  assert.strictEqual(page._interrupted, false);
  assert.strictEqual(page._finished, false);
  assert.strictEqual(page.data.phase, "ready");
  page.clearCountdown();
  page.onUnload();
}

async function runEnhancedInterrupt(env) {
  const config = loadPageConfig(
    path.join("miniprogram", "pages", "digit-read-enhanced", "index.js")
  );
  const page = createPage(config);
  page.onLoad({});
  page.onStart();
  page.clearCountdown();
  page.beginRun();
  assert.strictEqual(page.data.phase, "running");

  page.onHide();
  assert.strictEqual(page._interrupted, true);
  page.onShow();
  assert.strictEqual(page.data.phase, "intro");
  assert.strictEqual(page.data.items.length, 0);
  assert.strictEqual(page._finished, true);

  const toast = env.toasts[env.toasts.length - 1];
  assert.ok(toast && toast.title.indexOf("中断") >= 0, "应提示本次已中断");
  page.onUnload();
}

async function runEnhancedResult(env, report) {
  const config = loadPageConfig(
    path.join("miniprogram", "pages", "result", "index.js")
  );

  app.globalData.lastResult = report;
  const page = createPage(config);
  page.onLoad();

  assert.strictEqual(page.data.isMirror, false);
  assert.strictEqual(page.data.isTrack, false);
  assert.strictEqual(page.data.isFigureMirror, false);
  assert.strictEqual(page.data.isGlyphMirror, false);
  assert.strictEqual(page.data.metrics.length, 4);
  assert.strictEqual(page.data.ratings.length, 4);
  assert.ok(page.data.accuracyPct.indexOf("%") > 0);
  assert.strictEqual(page.data.enhancedRows.length, 10);
  assert.ok(page.data.overall);
  assert.strictEqual(page.data.errorChips.length, 1);

  page.onRetry();
  const last = env.redirects[env.redirects.length - 1];
  assert.ok(
    last && last.url.indexOf("/pages/digit-read-enhanced/index") === 0,
    "unexpected retry redirect: " + JSON.stringify(last)
  );
  assert.ok(last.url.indexOf("level=E1") > 0);
}

async function main() {
  const env = createEnv("ios");

  let trackConfig = null;
  global.Page = function (cfg) {
    trackConfig = cfg;
  };
  require(path.join(
    ROOT,
    "miniprogram",
    "pages",
    "track-click",
    "index.js"
  ));

  await runTapTrial(env, trackConfig);
  console.log("ok   tap trial");

  await runFollowTrial(env, trackConfig);
  console.log("ok   follow trial");

  await runResultPage(env, app.globalData.lastResult);
  console.log("ok   result page");

  await runPCGuard(trackConfig);
  console.log("ok   pc follow guard");

  const mirrorEnv = createEnv("ios");
  const mirrorReport = await runMirrorTrial(mirrorEnv);
  console.log("ok   mirror trial");

  await runMirrorInterrupt(mirrorEnv);
  console.log("ok   mirror interrupt");

  await runMirrorResult(mirrorEnv, mirrorReport);
  console.log("ok   mirror result page");

  const figureEnv = createEnv("ios");
  const figureReport = await runFigureTrial(figureEnv);
  console.log("ok   figure mirror trial");

  await runFigureInterrupt(figureEnv);
  console.log("ok   figure mirror interrupt");

  await runFigureResult(figureEnv, figureReport);
  console.log("ok   figure mirror result page");

  const glyphEnv = createEnv("ios");
  const glyphReport = await runGlyphTrial(glyphEnv);
  console.log("ok   glyph mirror trial");

  await runGlyphInterrupt(glyphEnv);
  console.log("ok   glyph mirror interrupt");

  await runGlyphResult(glyphEnv, glyphReport);
  console.log("ok   glyph mirror result page");

  await runSchulteInterrupt(createEnv("ios"));
  console.log("ok   schulte interrupt");

  const enhancedEnv = createEnv("ios");
  const enhancedReport = await runEnhancedTrial(enhancedEnv);
  console.log("ok   enhanced digit read trial");

  await runEnhancedInterrupt(enhancedEnv);
  console.log("ok   enhanced digit read interrupt");

  await runEnhancedResult(enhancedEnv, enhancedReport);
  console.log("ok   enhanced digit read result page");

  console.log("\nsmoke tests passed");
}

main().catch(function (err) {
  console.error("FAIL", err && err.stack ? err.stack : err);
  process.exitCode = 1;
});
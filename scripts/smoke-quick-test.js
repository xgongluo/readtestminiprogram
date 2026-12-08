// scripts/smoke-quick-test.js
// 无微信运行时的连续测试页面冒烟测试：用假 canvas / wx API 驱动 6 道题，
// 验证题目衔接、作答判定、结果汇总与结果页跳转。
// 运行：node scripts/smoke-quick-test.js

const assert = require("assert");
const path = require("path");
const {
  MODULES,
  QUESTION_COUNT,
  findDifficulty,
} = require("../miniprogram/utils/quick-test-config");
const { LEVELS: TRACK_LEVELS } = require("../miniprogram/utils/track-config");
const appJson = require("../miniprogram/app.json");

const ROOT = path.join(__dirname, "..");

function noop() {}

function createEnv() {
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
    navigations: [],
    relaunches: [],
    toasts: [],
    modals: [],
    vibrations: [],
    // 跳关确认默认自动点「跳过去」；置 false 可模拟取消
    modalConfirm: true,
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
      return { platform: "ios" };
    },
    getWindowInfo() {
      return { pixelRatio: 2, windowWidth: 375, windowHeight: 812 };
    },
    getSystemInfoSync() {
      return { pixelRatio: 2, windowWidth: 375, windowHeight: 812 };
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
    setKeepScreenOn: noop,
    vibrateShort(opts) {
      env.vibrations.push(opts || {});
    },
    showToast(opts) {
      env.toasts.push(opts);
    },
    redirectTo(opts) {
      env.redirects.push(opts);
    },
    navigateTo(opts) {
      env.navigations.push(opts);
    },
    reLaunch(opts) {
      env.relaunches.push(opts);
    },
    showModal(opts) {
      env.modals.push(opts);
      if (opts && typeof opts.success === "function") {
        const confirm = env.modalConfirm !== false;
        opts.success({ confirm: confirm, cancel: !confirm });
      }
    },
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

function createPage(config) {
  const page = Object.assign({}, config);
  page.data = clone(config.data);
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

function indexByValue(cells) {
  const map = {};
  cells.forEach(function (cell, index) {
    map[cell.v] = index;
  });
  return map;
}

function tapGrid(page) {
  const grid = page.data.grid;
  const map = indexByValue(grid.cells);
  for (let value = 1; value <= grid.total; value++) {
    page._lastTapAt = 0;
    page.onGridTap({ currentTarget: { dataset: { idx: map[value] } } });
  }
}

function tapEnhanced(page) {
  const sequence = page._enhancedSequence;
  for (let rank = 0; rank < sequence.length; rank++) {
    page._lastTapAt = 0;
    page.onEnhancedTap({
      currentTarget: { dataset: { idx: sequence[rank] } },
    });
  }
}

function stepTrack(env, times) {
  for (let i = 0; i < times; i++) {
    const cb = env.rafCb;
    if (!cb) return;
    cb((i + 1) * 16.7);
  }
}

async function main() {
  assert.strictEqual(appJson.entryPagePath, "pages/index/index");
  assert.strictEqual(appJson.pages[0], "pages/index/index");
  assert.ok(appJson.pages.indexOf("pages/premium/index") >= 0);
  assert.ok(appJson.pages.indexOf("pages/home/index") < 0);

  const env = createEnv();
  const config = loadPageConfig(
    path.join("miniprogram", "pages", "quick-test", "index.js")
  );
  const page = createPage(config);

  const difficulty = findDifficulty("D1");
  page.onLoad({ level: "D1" });
  assert.strictEqual(page.data.difficulty.id, "D1");
  assert.strictEqual(page.data.itemTotal, QUESTION_COUNT);
  const route = page.data.route;
  assert.strictEqual(route.length, MODULES.length, "进度应为按模块分组的站点");
  assert.deepStrictEqual(
    route.map(function (station) {
      return station.count;
    }),
    MODULES.map(function (module) {
      return module.questions || 1;
    }),
    "站点应记录模块题量"
  );
  assert.strictEqual(route[0].state, "current");
  assert.strictEqual(route[1].state, "pending");

  page.onReady();
  page.clearCountdown();
  page._sessionStartedAt = Date.now();
  page.startItem(0);

  // 每个模块第 1 题前先播规则演示：演示期间不呈现刺激、不开始计时
  assert.strictEqual(page.data.phase, "demo");
  assert.strictEqual(page.data.demoType, "digit-read");
  assert.strictEqual(page.data.grid.cells.length, 0);
  assert.strictEqual(page._gridRec, null, "演示期间不应写入 startedAt");
  page.onGridTap({ currentTarget: { dataset: { idx: 0 } } });
  assert.strictEqual(page.data.phase, "demo", "演示期间点击不应进入作答");
  page.onDemoStart();
  assert.strictEqual(page.data.phase, "running");
  assert.strictEqual(page.data.item.type, "digit-read");
  assert.ok(page._gridRec, "点「开始」后才开始计时");
  assert.strictEqual(page.data.grid.cells.length, 9);

  // 第 1 题：舒尔特方格
  tapGrid(page);
  await sleep(340);
  assert.strictEqual(Object.keys(page._resultsMap).length, 1);
  assert.strictEqual(page.data.phase, "between");
  page.clearFeedbackTimer();
  page.startItem(1);

  // 第 2 题：数字顺序阅读
  assert.strictEqual(page.data.phase, "demo");
  assert.strictEqual(page.data.demoType, "digit-read-enhanced");
  page.onDemoStart();
  assert.strictEqual(page.data.item.type, "digit-read-enhanced");
  assert.strictEqual(page.data.enhanced.total, difficulty.enhanced.count);
  tapEnhanced(page);
  await sleep(340);
  assert.strictEqual(Object.keys(page._resultsMap).length, 2);
  page.clearFeedbackTimer();
  page.startItem(2);

  // 第 3 题：动态数字追踪
  assert.strictEqual(page.data.phase, "demo");
  assert.strictEqual(page.data.demoType, "track-click");
  page.onDemoStart();
  assert.strictEqual(page.data.item.type, "track-click");
  await sleep(30);
  assert.ok(page._track, "track item should be set up");
  assert.strictEqual(page._track.duration, TRACK_LEVELS[0].durationMs);
  // 前 1.2 秒为准备阶段，驱动足够帧后再作答
  stepTrack(env, 90);
  assert.ok(page._track.positions.length > 0);

  const target = page._track.positions.filter(function (digit) {
    return digit.isTarget;
  })[0];
  assert.ok(target, "track target should exist");
  for (let i = 0; i < 4; i++) {
    page.onTrackTouchStart({
      touches: [{ x: target.x, y: target.y }],
    });
    page.onTrackTouchEnd({
      changedTouches: [{ x: target.x, y: target.y }],
    });
  }
  page.onTrackTouchStart({ touches: [{ x: 2, y: 2 }] });
  page.onTrackTouchEnd({ changedTouches: [{ x: 2, y: 2 }] });
  assert.strictEqual(page.data.track.hits, 4);
  assert.strictEqual(page.data.track.misses, 1);

  // 按住跟随与抬手漂移：旧规则会整条丢弃，现在应按按下位置计入
  const held = page._track.positions.filter(function (digit) {
    return digit.isTarget;
  })[0];
  page.onTrackTouchStart({ touches: [{ x: held.x, y: held.y }] });
  page._track.t += 620; // 按住时长超过 TAP_TIME_LIMIT
  page.onTrackTouchEnd({ changedTouches: [{ x: held.x, y: held.y }] });

  const drifted = page._track.positions.filter(function (digit) {
    return digit.isTarget;
  })[0];
  page.onTrackTouchStart({ touches: [{ x: drifted.x, y: drifted.y }] });
  page.onTrackTouchEnd({
    changedTouches: [{ x: drifted.x + 40, y: drifted.y + 30 }],
  });

  assert.strictEqual(page.data.track.hits, 6, "按住与漂移不应再被丢弃");
  assert.strictEqual(
    page.data.track.recovered,
    2,
    "应记下两次在旧规则下会被丢弃的手势"
  );

  page.finishTrack();
  await sleep(380);
  assert.strictEqual(Object.keys(page._resultsMap).length, 3);
  page.clearFeedbackTimer();

  // 倒序数字：连续 3 题（独立模块，只出倒序题）
  for (let q = 0; q < 3; q++) {
    page.startItem(3 + q);
    if (q === 0) {
      assert.deepStrictEqual(
        page.data.route.map(function (station) {
          return station.state;
        }),
        ["done", "done", "done", "current", "pending", "pending", "pending"],
        "前三站完成，倒序数字站为当前站"
      );
      // 多题模块只在第 1 题前演示，后续题直接进入作答
      assert.strictEqual(page.data.phase, "demo");
      assert.strictEqual(page.data.demoType, "digit-mirror");
      assert.strictEqual(page.data.demoVariant, "reverse");
      assert.strictEqual(page._mirrorShownAt, null, "演示期间不应开始计时");
      page.onDemoStart();
      assert.strictEqual(page.data.phase, "running");
    } else {
      assert.strictEqual(page.data.phase, "running", "同模块后续题不再演示");
    }
    assert.strictEqual(page.data.item.type, "digit-mirror");
    assert.strictEqual(page.data.item.title, "倒序数字");
    assert.strictEqual(page.data.item.questionIndex, q);
    assert.strictEqual(page.data.item.questionTotal, 3);
    assert.strictEqual(page.data.mirror.trial.mode, "reverse");
    assert.strictEqual(page.data.mirror.options.length, 4);
    page._lastTapAt = 0;
    page.onMirrorOptionTap({
      currentTarget: { dataset: { idx: page.data.mirror.correctIndex } },
    });
    await sleep(700);
    assert.strictEqual(Object.keys(page._resultsMap).length, 4 + q);
    assert.strictEqual(page._resultsMap[3 + q].data.correct, true);
    page.clearFeedbackTimer();
  }

  // 镜像数字：连续 3 题（另一个独立模块，只出镜像题）
  for (let q = 0; q < 3; q++) {
    page.startItem(6 + q);
    if (q === 0) {
      assert.deepStrictEqual(
        page.data.route.map(function (station) {
          return station.state;
        }),
        ["done", "done", "done", "done", "current", "pending", "pending"],
        "倒序站完成，镜像数字站为当前站"
      );
      assert.strictEqual(page.data.phase, "demo");
      assert.strictEqual(page.data.demoType, "digit-mirror");
      assert.strictEqual(page.data.demoVariant, "mirror");
      page.onDemoStart();
    } else {
      assert.strictEqual(page.data.phase, "running", "同模块后续题不再演示");
    }
    assert.strictEqual(page.data.item.type, "digit-mirror");
    assert.strictEqual(page.data.item.title, "镜像数字");
    assert.strictEqual(page.data.item.questionIndex, q);
    assert.strictEqual(page.data.item.questionTotal, 3);
    assert.strictEqual(page.data.mirror.trial.mode, "mirror");
    page._lastTapAt = 0;
    page.onMirrorOptionTap({
      currentTarget: { dataset: { idx: page.data.mirror.correctIndex } },
    });
    await sleep(700);
    assert.strictEqual(Object.keys(page._resultsMap).length, 7 + q);
    assert.strictEqual(page._resultsMap[6 + q].data.correct, true);
    page.clearFeedbackTimer();
  }

  // 镜像图形判断：连续 3 题
  for (let q = 0; q < 3; q++) {
    page.startItem(9 + q);
    assert.strictEqual(page.data.item.type, "figure-mirror");
    assert.strictEqual(page.data.item.questionIndex, q);
    if (q === 0) {
      assert.strictEqual(page.data.phase, "demo");
      assert.strictEqual(page.data.demoType, "figure-mirror");
      assert.strictEqual(page._figureShownAt, null, "演示期间不应开始计时");
      page.onDemoStart();
    } else {
      assert.strictEqual(page.data.phase, "running", "同模块后续题不再演示");
    }
    await sleep(30);
    assert.ok(page.data.figure.trial, "figure trial should exist");
    page._lastTapAt = 0;
    page.onFigureAnswer({
      currentTarget: {
        dataset: { answer: page.data.figure.trial.correctAnswer },
      },
    });
    await sleep(700);
    assert.strictEqual(Object.keys(page._resultsMap).length, 10 + q);
    assert.strictEqual(page._resultsMap[9 + q].data.correct, true);
    page.clearFeedbackTimer();
  }

  // 镜像字符匹配：连续 3 题，最后一题完成后汇总
  for (let q = 0; q < 3; q++) {
    page.startItem(12 + q);
    assert.strictEqual(page.data.item.type, "glyph-mirror");
    assert.strictEqual(page.data.item.questionIndex, q);
    assert.strictEqual(page.data.item.questionTotal, 3);
    if (q === 0) {
      assert.strictEqual(page.data.phase, "demo");
      assert.strictEqual(page.data.demoType, "glyph-mirror");
      assert.ok(page.data.demoVariant === "same" || page.data.demoVariant === "mirror");
      assert.strictEqual(page._glyphShownAt, null, "演示期间不应开始计时");
      page.onDemoStart();
    } else {
      assert.strictEqual(page.data.phase, "running", "同模块后续题不再演示");
    }
    page._lastTapAt = 0;
    page.onGlyphOptionTap({
      currentTarget: { dataset: { idx: page.data.glyph.correctIndex } },
    });
    await sleep(q === 2 ? 1500 : 700);
    if (q < 2) {
      assert.strictEqual(Object.keys(page._resultsMap).length, 13 + q);
      page.clearFeedbackTimer();
    }
  }

  const report = app.globalData.lastResult;
  assert.ok(report, "quick test report should be written");
  assert.strictEqual(report.mode, "quick-test");
  assert.strictEqual(report.total, QUESTION_COUNT);
  assert.strictEqual(report.items.length, QUESTION_COUNT);
  assert.ok(
    page.data.route.every(function (station) {
      return station.state === "done";
    }),
    "全部完成后所有站点应为完成态"
  );
  assert.strictEqual(report.correctCount, 12);
  assert.strictEqual(report.choiceTotal, 12);
  assert.strictEqual(report.difficultyId, "D1");
  assert.ok(report.durationMs >= 0);
  assert.ok(report.overallText);
  assert.ok(report.items[3].questionLabel.indexOf("1 / 3") > 0);

  const redirect = env.redirects[env.redirects.length - 1];
  assert.ok(redirect, "should redirect to result page");
  assert.strictEqual(redirect.url, "/pages/quick-result/index");
  console.log("ok   quick test flow");

  // 答错反馈（清单 P1 第 8 点）：孩子档只显示「下一题」，
  // 不揭示正确项、不显示错误类型术语，题间遮罩也不重提对错。
  const quietPage = createPage(config);
  quietPage.onLoad({ level: "D1" });
  quietPage.onReady();
  quietPage.clearCountdown();
  quietPage._sessionStartedAt = Date.now();

  // 倒序数字：答错
  quietPage.startItem(3);
  assert.strictEqual(quietPage.data.phase, "demo");
  quietPage.onDemoStart();
  assert.strictEqual(quietPage.data.item.type, "digit-mirror");
  const mirrorWrongIdx = (quietPage.data.mirror.correctIndex + 1) % 4;
  const vibBeforeWrong = env.vibrations.length;
  quietPage._lastTapAt = 0;
  quietPage.onMirrorOptionTap({
    currentTarget: { dataset: { idx: mirrorWrongIdx } },
  });
  assert.strictEqual(
    quietPage.data.mirror.feedbackText,
    "下一题",
    "答错只显示「下一题」"
  );
  assert.strictEqual(
    quietPage.data.mirror.feedbackTone,
    "neutral",
    "答错反馈应为中性色"
  );
  assert.strictEqual(
    quietPage.data.mirror.reveal,
    false,
    "答错不应揭示正确项"
  );
  assert.strictEqual(
    env.vibrations.length,
    vibBeforeWrong,
    "答错不应振动（第 10 点）"
  );
  await sleep(1050);
  assert.strictEqual(quietPage.data.phase, "between");
  assert.strictEqual(
    quietPage.data.feedback.text,
    "下一题",
    "题间遮罩不应公开「判断错误」等结论"
  );
  assert.strictEqual(quietPage._resultsMap[3].data.correct, false);
  quietPage.clearFeedbackTimer();

  // 镜像图形：答错
  quietPage.startItem(9);
  assert.strictEqual(quietPage.data.phase, "demo");
  quietPage.onDemoStart();
  await sleep(30);
  const figureWrongAnswer =
    quietPage.data.figure.trial.correctAnswer === "yes" ? "no" : "yes";
  quietPage._lastTapAt = 0;
  quietPage.onFigureAnswer({
    currentTarget: { dataset: { answer: figureWrongAnswer } },
  });
  assert.strictEqual(quietPage.data.figure.feedbackText, "下一题");
  assert.strictEqual(quietPage.data.figure.reveal, false);
  assert.ok(
    quietPage.data.figure.feedbackText.indexOf("实际") < 0,
    "答错不应透露实际关系"
  );
  quietPage.clearFeedbackTimer();

  // 镜像字符匹配：答错
  quietPage.startItem(12);
  assert.strictEqual(quietPage.data.phase, "demo");
  quietPage.onDemoStart();
  const glyphWrongIdx =
    (quietPage.data.glyph.correctIndex + 1) %
    quietPage.data.glyph.options.length;
  quietPage._lastTapAt = 0;
  quietPage.onGlyphOptionTap({
    currentTarget: { dataset: { idx: glyphWrongIdx } },
  });
  assert.strictEqual(quietPage.data.glyph.feedbackText, "下一题");
  assert.strictEqual(quietPage.data.glyph.reveal, false);
  assert.ok(
    quietPage.data.glyph.feedbackText.indexOf("正确项") < 0,
    "答错不应揭示正确项"
  );
  quietPage.clearFeedbackTimer();

  // 第 10 点最终决策：普通模式不引入震动，答对答错都保持安静
  const vibBeforeCorrect = env.vibrations.length;
  quietPage.startItem(13);
  assert.strictEqual(quietPage.data.phase, "running", "同模块后续题不再演示");
  quietPage._lastTapAt = 0;
  quietPage.onGlyphOptionTap({
    currentTarget: { dataset: { idx: quietPage.data.glyph.correctIndex } },
  });
  assert.strictEqual(
    env.vibrations.length,
    vibBeforeCorrect,
    "答对也不应振动（普通模式全程无震动）"
  );
  quietPage.clearFeedbackTimer();
  quietPage.teardown();
  console.log("ok   wrong-answer feedback stays kid-safe");

  // 命中 / 脱靶反馈的形状差异（清单第 9 点）：不能只靠颜色区分
  const fxPage = createPage(config);
  function recordingCtx() {
    const calls = [];
    const ctx = new Proxy(
      {},
      {
        get(target, key) {
          return function () {
            calls.push({
              fn: key,
              args: Array.prototype.slice.call(arguments),
            });
          };
        },
        set(target, key, value) {
          calls.push({ fn: "set:" + key, args: [value] });
          return true;
        },
      }
    );
    return { ctx: ctx, calls: calls };
  }

  fxPage._track = {
    radius: 20,
    t: 160,
    effects: [
      { x: 100, y: 100, type: "hit", start: 0, dur: 320 },
      { x: 200, y: 100, type: "miss", start: 0, dur: 320 },
    ],
  };
  const rec = recordingCtx();
  fxPage.drawTrackEffects(rec.ctx);
  const callsOf = function (list, fn) {
    return list.filter(function (call) {
      return call.fn === fn;
    });
  };
  const arcs = callsOf(rec.calls, "arc");
  const moves = callsOf(rec.calls, "moveTo");
  const lines = callsOf(rec.calls, "lineTo");
  assert.strictEqual(arcs.length, 1, "命中应用圆环表达");
  assert.strictEqual(moves.length, 2, "脱靶短叉应有两笔起点");
  assert.strictEqual(lines.length, 2, "脱靶短叉应有两段线");
  const strokes = callsOf(rec.calls, "set:strokeStyle").map(function (call) {
    return call.args[0];
  });
  assert.ok(
    strokes.indexOf("#2e7d6b") >= 0 && strokes.indexOf("#c0392b") >= 0,
    "命中 / 脱靶描边颜色应保持标定值"
  );

  // 命中环随时间向内收拢：进度越大半径越小
  const hitMidProgress = arcs[0].args[2];
  fxPage._track = {
    radius: 20,
    t: 20,
    effects: [{ x: 100, y: 100, type: "hit", start: 0, dur: 320 }],
  };
  const recEarly = recordingCtx();
  fxPage.drawTrackEffects(recEarly.ctx);
  const hitEarly = callsOf(recEarly.calls, "arc")[0].args[2];
  assert.ok(hitEarly > hitMidProgress, "命中环应向内收拢");
  console.log("ok   hit / miss feedback differs in shape, not only color");

  // 跳关：向前跳过未开始的模块 → 报告中如实标记「未作答」
  const jumpPage = createPage(config);
  jumpPage.onLoad({ level: "D1" });
  jumpPage.onReady();
  jumpPage.clearCountdown();
  jumpPage._sessionStartedAt = Date.now();
  jumpPage.startItem(0);
  jumpPage.onDemoStart();
  tapGrid(jumpPage);
  await sleep(340);
  assert.strictEqual(jumpPage.data.phase, "between");
  jumpPage.clearFeedbackTimer();

  const modalBefore = env.modals.length;
  jumpPage.onStationTap({ currentTarget: { dataset: { index: 2 } } });
  assert.strictEqual(env.modals.length, modalBefore + 1, "跳关前应二次确认");
  assert.ok(
    env.modals[env.modals.length - 1].content.indexOf("未作答") >= 0,
    "向前跳应说明未作答"
  );
  assert.strictEqual(jumpPage.data.item.type, "track-click");
  assert.strictEqual(jumpPage.data.phase, "demo");
  assert.strictEqual(jumpPage.data.route[0].state, "done");
  assert.strictEqual(jumpPage.data.route[1].state, "skipped");
  assert.strictEqual(jumpPage.data.route[2].state, "current");

  jumpPage.finishSession();
  const jumped = app.globalData.lastResult;
  assert.strictEqual(jumped.total, QUESTION_COUNT);
  assert.strictEqual(jumped.skippedCount, QUESTION_COUNT - 1);
  assert.strictEqual(jumped.completedCount, 1);
  assert.strictEqual(jumped.invalidCount, 0, "跳关不应混入 invalid");
  assert.strictEqual(jumped.items[1].ratingText, "未作答");
  assert.strictEqual(jumped.items.length, QUESTION_COUNT);
  console.log("ok   station jump marks skipped items");

  // 向后重做：清除该模块及之后的结果；running 中的跳转要提示当前题作废
  const redoPage = createPage(config);
  redoPage.onLoad({ level: "D1" });
  redoPage.onReady();
  redoPage.clearCountdown();
  redoPage._sessionStartedAt = Date.now();
  redoPage.startItem(0);
  redoPage.onDemoStart();
  tapGrid(redoPage);
  await sleep(340);
  redoPage.clearFeedbackTimer();
  redoPage.startItem(1);
  redoPage.onDemoStart();
  tapEnhanced(redoPage);
  await sleep(340);
  redoPage.clearFeedbackTimer();
  assert.strictEqual(Object.keys(redoPage._resultsMap).length, 2);

  const redoModalBefore = env.modals.length;
  redoPage.onStationTap({ currentTarget: { dataset: { index: 0 } } });
  assert.strictEqual(env.modals.length, redoModalBefore + 1);
  assert.ok(
    env.modals[env.modals.length - 1].content.indexOf("清除") >= 0,
    "向后跳应提示清除旧结果"
  );
  assert.strictEqual(redoPage.data.itemIndex, 0);
  assert.strictEqual(redoPage.data.item.type, "digit-read");
  assert.strictEqual(redoPage.data.phase, "demo");
  assert.strictEqual(
    Object.keys(redoPage._resultsMap).length,
    0,
    "重做模块及之后的结果应被清除"
  );

  // 作答中点站点：先测取消（本题从头重开），再测确认跳转
  redoPage.onDemoStart();
  assert.strictEqual(redoPage.data.phase, "running");
  const startedBefore = redoPage._gridRec.startedAt;
  env.modalConfirm = false;
  redoPage.onStationTap({ currentTarget: { dataset: { index: 3 } } });
  env.modalConfirm = true;
  assert.strictEqual(redoPage.data.phase, "running", "取消后继续作答");
  assert.strictEqual(redoPage.data.itemIndex, 0);
  assert.strictEqual(redoPage.data.grid.completed, 0, "取消后本题从头开始");
  assert.ok(redoPage._gridRec.startedAt >= startedBefore);

  redoPage.onStationTap({ currentTarget: { dataset: { index: 3 } } });
  assert.ok(
    env.modals[env.modals.length - 1].content.indexOf("当前这道题") >= 0,
    "running 中跳转应提示当前题作废"
  );
  assert.strictEqual(redoPage.data.phase, "demo");
  assert.strictEqual(redoPage.data.item.type, "digit-mirror");

  // 只做 3 题模块的第 1 题就跳走：站点应标成「部分完成」
  redoPage.onDemoStart();
  assert.strictEqual(redoPage.data.item.questionIndex, 0);
  redoPage._lastTapAt = 0;
  redoPage.onMirrorOptionTap({
    currentTarget: { dataset: { idx: redoPage.data.mirror.correctIndex } },
  });
  await sleep(700);
  redoPage.clearFeedbackTimer();
  assert.strictEqual(redoPage.data.phase, "between");
  redoPage.onStationTap({ currentTarget: { dataset: { index: 4 } } });
  assert.strictEqual(
    redoPage.data.route[3].state,
    "partial",
    "只做部分题的模块应为部分完成"
  );
  assert.strictEqual(redoPage.data.route[2].state, "skipped");
  redoPage.teardown();

  // 题间取消跳关：恢复到下一题，而不是卡住
  const cancelPage = createPage(config);
  cancelPage.onLoad({ level: "D1" });
  cancelPage.onReady();
  cancelPage.clearCountdown();
  cancelPage._sessionStartedAt = Date.now();
  cancelPage.startItem(0);
  cancelPage.onDemoStart();
  tapGrid(cancelPage);
  await sleep(340);
  cancelPage.clearFeedbackTimer();
  env.modalConfirm = false;
  cancelPage.onStationTap({ currentTarget: { dataset: { index: 2 } } });
  env.modalConfirm = true;
  assert.strictEqual(cancelPage.data.phase, "demo", "取消跳关后应进入下一题");
  assert.strictEqual(cancelPage.data.itemIndex, 1);
  assert.strictEqual(cancelPage.data.item.type, "digit-read-enhanced");
  cancelPage.teardown();
  console.log("ok   station jump redo clears later results");

  // 结果页
  const resultConfig = loadPageConfig(
    path.join("miniprogram", "pages", "quick-result", "index.js")
  );
  app.globalData.lastResult = report;
  const resultPage = createPage(resultConfig);
  resultPage.onLoad();
  assert.strictEqual(resultPage.data.report.mode, "quick-test");
  assert.ok(resultPage.data.durationText.indexOf(".") > 0);
  assert.strictEqual(resultPage.data.correctText, "12 / 12");
  assert.strictEqual(resultPage.data.doneText, QUESTION_COUNT + " / " + QUESTION_COUNT);
  assert.strictEqual(resultPage.data.report.items.length, QUESTION_COUNT);

  // 跳关报告：完成数按实际作答显示，跳过题有「未作答」说明
  app.globalData.lastResult = jumped;
  const skippedResultPage = createPage(resultConfig);
  skippedResultPage.onLoad();
  assert.strictEqual(
    skippedResultPage.data.doneText,
    "1 / " + QUESTION_COUNT,
    "跳关报告不应把未作答算进完成数"
  );
  assert.ok(
    skippedResultPage.data.invalidText.indexOf("未作答") >= 0,
    "跳关报告应说明有题未作答"
  );

  resultPage.onRetry();
  const retry = env.redirects[env.redirects.length - 1];
  assert.strictEqual(retry.url, "/pages/quick-test/index?level=D1");

  resultPage.onProMode();
  assert.strictEqual(
    env.navigations[env.navigations.length - 1].url,
    "/pages/premium/index"
  );

  resultPage.onHome();
  assert.strictEqual(
    env.relaunches[env.relaunches.length - 1].url,
    "/pages/index/index"
  );
  console.log("ok   quick result page");

  // 普通模式首页 / 专业模式页
  const homeConfig = loadPageConfig(
    path.join("miniprogram", "pages", "index", "index.js")
  );
  const homePage = createPage(homeConfig);
  assert.strictEqual(homePage.data.levels.length, 4);
  assert.strictEqual(homePage.data.questionCount, QUESTION_COUNT);
  homePage.onSelectLevel({ currentTarget: { dataset: { index: 2 } } });
  assert.strictEqual(homePage.data.levelIndex, 2);
  homePage.onStart();
  assert.strictEqual(
    env.navigations[env.navigations.length - 1].url,
    "/pages/quick-test/index?level=D3"
  );
  homePage.onProMode();
  assert.strictEqual(
    env.navigations[env.navigations.length - 1].url,
    "/pages/premium/index"
  );
  console.log("ok   normal mode home");

  const proConfig = loadPageConfig(
    path.join("miniprogram", "pages", "premium", "index.js")
  );
  const proPage = createPage(proConfig);
  assert.strictEqual(proPage.data.modules.length, 7);

  // 直接打开专业模式页（没有从首页显式进入）会被送回首页
  app.globalData.proMode = false;
  const directPro = createPage(proConfig);
  directPro.onLoad();
  assert.strictEqual(
    env.relaunches[env.relaunches.length - 1].url,
    "/pages/index/index"
  );

  // 从首页进入专业模式后允许停留在模块列表
  app.globalData.proMode = true;
  const allowedPro = createPage(proConfig);
  allowedPro.onLoad();
  allowedPro.onUnload();
  assert.strictEqual(app.globalData.proMode, false);

  proPage.onNormalMode();
  assert.strictEqual(
    env.relaunches[env.relaunches.length - 1].url,
    "/pages/index/index"
  );
  console.log("ok   professional mode hub");

  console.log("\nsmoke quick tests passed");
}

main().catch(function (err) {
  console.error("FAIL", err && err.stack ? err.stack : err);
  process.exitCode = 1;
});
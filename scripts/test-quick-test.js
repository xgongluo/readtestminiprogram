// scripts/test-quick-test.js
// 纯函数自测：node scripts/test-quick-test.js
// 覆盖普通模式连续测试的题目计划（每个模块 1 题，题量由模块列表决定）、
// 单题评分与结果汇总。

const assert = require("assert");
const {
  DIFFICULTIES,
  MODULES,
  findDifficulty,
} = require("../miniprogram/utils/quick-test-config");
const {
  buildSession,
  describeItem,
  buildQuickResult,
} = require("../miniprogram/utils/quick-test-engine");

let passed = 0;

function caseRun(name, fn) {
  try {
    fn();
    passed += 1;
    console.log("ok   " + name);
  } catch (err) {
    console.error("FAIL " + name);
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  }
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EXPECTED_TYPES = MODULES.map(function (module) {
  return module.type;
});

caseRun("config: 四档难度与模块列表", function () {
  assert.strictEqual(DIFFICULTIES.length, 4);
  assert.ok(MODULES.length > 0);
  assert.deepStrictEqual(
    MODULES.map(function (module) {
      return module.type;
    }),
    EXPECTED_TYPES
  );
  assert.strictEqual(findDifficulty("D3").name, "进阶");
  assert.strictEqual(findDifficulty("missing"), null);
});

caseRun("session: 题量跟随模块数量且顺序一致", function () {
  DIFFICULTIES.forEach(function (difficulty, index) {
    for (let seed = 1; seed <= 15; seed++) {
      const session = buildSession(difficulty, mulberry32(seed * 97 + index));
      assert.strictEqual(
        session.items.length,
        MODULES.length,
        difficulty.id + " 题量"
      );
      assert.strictEqual(session.difficultyId, difficulty.id);
      assert.deepStrictEqual(
        session.items.map(function (item) {
          return item.type;
        }),
        EXPECTED_TYPES,
        difficulty.id + " 题目顺序"
      );
      session.items.forEach(function (item) {
        assert.ok(item.title, item.type + " 应有标题");
        assert.ok(item.cue, item.type + " 应有作答提示");
      });
    }
  });
});

caseRun("session: 数字顺序板为 1..N 且不重复", function () {
  DIFFICULTIES.forEach(function (difficulty) {
    const session = buildSession(difficulty, mulberry32(11));
    const grid = session.items[0].data;
    const total = difficulty.digitRead.rows * difficulty.digitRead.cols;
    assert.strictEqual(grid.total, total);
    assert.strictEqual(grid.cells.length, total);
    const values = grid.cells
      .map(function (cell) {
        return cell.v;
      })
      .sort(function (a, b) {
        return a - b;
      });
    for (let i = 0; i < total; i++) {
      assert.strictEqual(values[i], i + 1);
    }
  });
});

caseRun("session: 增强阅读数量与点击顺序正确", function () {
  DIFFICULTIES.forEach(function (difficulty) {
    const session = buildSession(difficulty, mulberry32(23));
    const enhanced = session.items[1].data;
    assert.strictEqual(enhanced.total, difficulty.enhanced.count);
    assert.strictEqual(enhanced.items.length, difficulty.enhanced.count);
    assert.strictEqual(
      enhanced.sequence.length,
      difficulty.enhanced.count
    );
    // sequence[rank] 必须指向数值第 rank 小的数字
    let lastValue = -1;
    enhanced.sequence.forEach(function (id) {
      const value = enhanced.items[id].value;
      assert.ok(value > lastValue, "sequence 应按数值升序");
      lastValue = value;
    });
    assert.ok(enhanced.height > 0);
  });
});

caseRun("session: 追踪时长随难度递增且不超过 16 秒", function () {
  const durations = DIFFICULTIES.map(function (difficulty) {
    const session = buildSession(difficulty, mulberry32(31));
    const level = session.items[2].data.level;
    assert.strictEqual(level.durationMs, difficulty.track.durationMs);
    assert.ok(level.points.length >= 6);
    return level.durationMs;
  });
  assert.deepStrictEqual(durations, [10000, 12000, 14000, 16000]);
});

caseRun("session: 三类判断题都有唯一正确项", function () {
  DIFFICULTIES.forEach(function (difficulty, index) {
    for (let seed = 1; seed <= 20; seed++) {
      const session = buildSession(
        difficulty,
        mulberry32(seed * 41 + index)
      );

      const mirror = session.items[3].data.trial;
      assert.strictEqual(mirror.options.length, 4);
      assert.ok(mirror.correctIndex >= 0);
      assert.strictEqual(mirror.options[mirror.correctIndex].type, "correct");

      const figure = session.items[4].data.trial;
      assert.ok(difficulty.figure.relations.indexOf(figure.relation) >= 0);
      assert.strictEqual(
        figure.correctAnswer,
        figure.relation === "mirrorX" ? "yes" : "no"
      );

      const glyph = session.items[5].data.trial;
      assert.strictEqual(
        glyph.options.length,
        difficulty.glyph.options
      );
      assert.ok(glyph.correctIndex >= 0);
      assert.strictEqual(
        glyph.options[glyph.correctIndex].relation,
        "correct"
      );
    }
  });
});

caseRun("describeItem: 各题型都能给出评级与摘要", function () {
  const difficulty = findDifficulty("D2");
  const samples = [
    {
      type: "digit-read",
      durationMs: 20000,
      data: { totalTime: 20000, perCell: 1250, errorCount: 1 },
    },
    {
      type: "digit-read-enhanced",
      durationMs: 18000,
      data: {
        totalTime: 18000,
        totalItems: 18,
        perItem: 1000,
        errorCount: 1,
        accuracy: 17 / 18,
      },
    },
    {
      type: "track-click",
      durationMs: 12000,
      data: { hits: 12, misses: 1 },
    },
    {
      type: "digit-mirror",
      durationMs: 1600,
      data: { correct: true, rtMs: 1600 },
    },
    {
      type: "figure-mirror",
      durationMs: 2100,
      data: { correct: false, rtMs: 2100 },
    },
    {
      type: "glyph-mirror",
      durationMs: 1800,
      data: { correct: true, rtMs: 1800 },
    },
  ];

  samples.forEach(function (result) {
    const desc = describeItem(result, difficulty);
    assert.ok(["good", "fair", "risk"].indexOf(desc.rating) >= 0);
    assert.ok(desc.summary.length > 0);
    assert.ok(desc.score > 0);
  });

  const wrong = describeItem(samples[4], difficulty);
  assert.strictEqual(wrong.correct, false);
  assert.strictEqual(wrong.rating, "risk");
  assert.ok(wrong.summary.indexOf("判断错误") >= 0);
});

caseRun("buildQuickResult: 全对为良好且得分 100", function () {
  const difficulty = findDifficulty("D1");
  const results = [
    {
      type: "digit-read",
      title: "数字顺序点击",
      durationMs: 12000,
      data: { totalTime: 12000, perCell: 500, errorCount: 0 },
    },
    {
      type: "digit-read-enhanced",
      title: "数字快速阅读",
      durationMs: 8000,
      data: {
        totalTime: 8000,
        totalItems: 12,
        perItem: 400,
        errorCount: 0,
        accuracy: 1,
      },
    },
    {
      type: "track-click",
      title: "动态数字追踪",
      durationMs: 10000,
      data: { hits: 15, misses: 0 },
    },
    {
      type: "digit-mirror",
      title: "倒序与镜像数字",
      durationMs: 1200,
      data: { correct: true, rtMs: 1200 },
    },
    {
      type: "figure-mirror",
      title: "镜像图形判断",
      durationMs: 1500,
      data: { correct: true, rtMs: 1500 },
    },
    {
      type: "glyph-mirror",
      title: "镜像字符匹配",
      durationMs: 1400,
      data: { correct: true, rtMs: 1400 },
    },
  ];

  const report = buildQuickResult(results, difficulty, {
    startedAt: 1000,
    finishedAt: 41000,
  });
  assert.strictEqual(report.mode, "quick-test");
  assert.strictEqual(report.total, 6);
  assert.strictEqual(report.correctCount, 3);
  assert.strictEqual(report.choiceTotal, 3);
  assert.strictEqual(report.overall, "good");
  assert.strictEqual(report.overallText, "良好");
  assert.strictEqual(report.score, 100);
  assert.strictEqual(report.durationMs, 40000);
  assert.strictEqual(report.items.length, 6);
  assert.strictEqual(report.items[0].index, 1);
});

caseRun("buildQuickResult: 选择题出错会拉低综合评级", function () {
  const difficulty = findDifficulty("D2");
  const results = [
    {
      type: "digit-read",
      title: "数字顺序点击",
      durationMs: 15000,
      data: { totalTime: 15000, perCell: 900, errorCount: 0 },
    },
    {
      type: "digit-read-enhanced",
      title: "数字快速阅读",
      durationMs: 9000,
      data: {
        totalTime: 9000,
        totalItems: 18,
        perItem: 500,
        errorCount: 0,
        accuracy: 1,
      },
    },
    {
      type: "track-click",
      title: "动态数字追踪",
      durationMs: 12000,
      data: { hits: 20, misses: 0 },
    },
    {
      type: "digit-mirror",
      title: "倒序与镜像数字",
      durationMs: 1800,
      data: { correct: false, rtMs: 1800 },
    },
    {
      type: "figure-mirror",
      title: "镜像图形判断",
      durationMs: 1600,
      data: { correct: true, rtMs: 1600 },
    },
    {
      type: "glyph-mirror",
      title: "镜像字符匹配",
      durationMs: 1500,
      data: { correct: true, rtMs: 1500 },
    },
  ];

  const report = buildQuickResult(results, difficulty, {
    startedAt: 0,
    finishedAt: 50000,
  });
  assert.strictEqual(report.correctCount, 2);
  assert.strictEqual(report.overall, "risk");
  assert.strictEqual(report.overallText, "需关注");
  assert.ok(report.score < 100 && report.score > 0);
  assert.strictEqual(report.items[3].correct, false);
});

if (!process.exitCode) {
  console.log("\n" + passed + " cases passed");
}
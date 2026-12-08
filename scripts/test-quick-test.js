// scripts/test-quick-test.js
// 纯函数自测：node scripts/test-quick-test.js
// 覆盖普通模式连续测试的题目计划（每个模块可配置多题，题量由模块列表决定）、
// 单题评分与结果汇总。

const assert = require("assert");
const {
  DIFFICULTIES,
  MODULES,
  QUESTION_COUNT,
  countQuestions,
  findDifficulty,
} = require("../miniprogram/utils/quick-test-config");
const {
  buildSession,
  buildStations,
  describeItem,
  buildQuickResult,
} = require("../miniprogram/utils/quick-test-engine");
const { LEVELS: SCHULTE_LEVELS } = require("../miniprogram/utils/digit-read-config");
const {
  LEVELS: ENHANCED_LEVELS,
} = require("../miniprogram/utils/digit-read-enhanced-config");
const { LEVELS: TRACK_LEVELS } = require("../miniprogram/utils/track-config");
const { LEVELS: MIRROR_LEVELS } = require("../miniprogram/utils/mirror-config");
const { LEVELS: FIGURE_LEVELS } = require("../miniprogram/utils/figure-config");
const {
  LEVELS: GLYPH_LEVELS,
} = require("../miniprogram/utils/glyph-mirror-config");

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

const EXPECTED_TYPES = [];
MODULES.forEach(function (module) {
  const total = module.questions || 1;
  for (let i = 0; i < total; i++) EXPECTED_TYPES.push(module.type);
});

caseRun("config: 四档难度与模块列表", function () {
  assert.strictEqual(DIFFICULTIES.length, 4);
  assert.ok(MODULES.length > 0);
  // 倒序 / 镜像是同一题型的两个模块，模块键由 type + mode 唯一确定
  const moduleKeys = MODULES.map(function (module) {
    return module.type + ":" + (module.mode || "-");
  });
  assert.deepStrictEqual(moduleKeys, [
    "digit-read:-",
    "digit-read-enhanced:-",
    "track-click:-",
    "digit-mirror:reverse",
    "digit-mirror:mirror",
    "figure-mirror:-",
    "glyph-mirror:-",
  ]);
  assert.strictEqual(
    new Set(moduleKeys).size,
    moduleKeys.length,
    "模块键应唯一"
  );
  assert.strictEqual(findDifficulty("D3").name, "进阶");
  assert.strictEqual(findDifficulty("missing"), null);
  assert.strictEqual(QUESTION_COUNT, countQuestions(MODULES));
  assert.strictEqual(
    QUESTION_COUNT,
    EXPECTED_TYPES.length,
    "总题量应等于各模块题量之和"
  );
  assert.deepStrictEqual(
    MODULES.slice(-4).map(function (module) {
      return module.questions;
    }),
    [3, 3, 3, 3],
    "倒序 / 镜像 / 图形 / 字符四个判断题模块各 3 题"
  );
});

caseRun("difficulty: 普通模式与专业模块四档关卡一一对应", function () {
  const levelLists = [
    ["舒尔特方格", SCHULTE_LEVELS],
    ["数字顺序阅读", ENHANCED_LEVELS],
    ["动态数字追踪", TRACK_LEVELS],
    ["倒序与镜像数字", MIRROR_LEVELS],
    ["镜像图形判断", FIGURE_LEVELS],
    ["镜像字符匹配", GLYPH_LEVELS],
  ];
  levelLists.forEach(function (entry) {
    assert.strictEqual(entry[1].length, 4, entry[0] + " 应有四档关卡");
  });

  DIFFICULTIES.forEach(function (difficulty, index) {
    const schulte = SCHULTE_LEVELS[index];
    const enhanced = ENHANCED_LEVELS[index];
    const track = TRACK_LEVELS[index];
    const mirror = MIRROR_LEVELS[index];
    const figure = FIGURE_LEVELS[index];
    const glyph = GLYPH_LEVELS[index];

    assert.strictEqual(difficulty.name, schulte.name, "难度名称应一致");
    assert.strictEqual(difficulty.digitRead.rows, schulte.rows);
    assert.strictEqual(difficulty.digitRead.cols, schulte.cols);
    assert.strictEqual(difficulty.digitRead.fontSize, schulte.fontSize);
    assert.strictEqual(difficulty.enhanced.count, enhanced.count);
    assert.strictEqual(difficulty.enhanced.fontSize, enhanced.fontSize);
    assert.strictEqual(difficulty.track.levelId, track.id);
    assert.strictEqual(difficulty.mirror.digits, mirror.digits);
    assert.deepStrictEqual(
      difficulty.figure.categories,
      figure.categories
    );
    assert.deepStrictEqual(
      difficulty.figure.relations,
      Object.keys(figure.relations)
    );
    assert.strictEqual(difficulty.glyph.options, glyph.options);
    assert.deepStrictEqual(difficulty.glyph.pools, glyph.pools);
    assert.deepStrictEqual(difficulty.levelIds, {
      schulte: schulte.id,
      enhanced: enhanced.id,
      track: track.id,
      mirror: mirror.id,
      figure: figure.id,
      glyph: glyph.id,
    });
  });
});

caseRun("session: 题量跟随模块数量且顺序一致", function () {
  DIFFICULTIES.forEach(function (difficulty, index) {
    for (let seed = 1; seed <= 15; seed++) {
      const session = buildSession(difficulty, mulberry32(seed * 97 + index));
      assert.strictEqual(
        session.items.length,
        QUESTION_COUNT,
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
      session.items.forEach(function (item, itemIndex) {
        assert.strictEqual(item.index, itemIndex);
        assert.ok(item.title, item.type + " 应有标题");
        assert.ok(item.cue, item.type + " 应有作答提示");
        assert.strictEqual(
          item.questionTotal,
          MODULES[item.moduleIndex].questions || 1,
          "模块内题量"
        );
        assert.ok(item.questionIndex >= 0);
        assert.ok(item.questionIndex < item.questionTotal);
      });
    }
  });
});

caseRun("session: 舒尔特方格数字为 1..N 且不重复", function () {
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

caseRun("buildStations: 按模块折叠题目，站点三态随当前题推进", function () {
  const difficulty = findDifficulty("D1");
  const items = buildSession(difficulty, mulberry32(7)).items;

  const start = buildStations(items, 0);
  assert.strictEqual(start.length, MODULES.length, "站点数应等于模块数");
  assert.deepStrictEqual(
    start.map(function (station) {
      return station.count;
    }),
    MODULES.map(function (module) {
      return module.questions || 1;
    }),
    "站点应记录模块题量"
  );
  assert.strictEqual(start[0].state, "current");
  assert.strictEqual(start[1].state, "pending");

  // 第 4 题是倒序数字模块的第一题：前三站完成，该站当前
  const mid = buildStations(items, 3);
  assert.deepStrictEqual(
    mid.map(function (station) {
      return station.state;
    }),
    ["done", "done", "done", "current", "pending", "pending", "pending"]
  );

  // 模块内多题时，站点在最后一题完成前都保持当前态
  const inModule = buildStations(items, 5);
  assert.strictEqual(inModule[3].state, "current");
  assert.strictEqual(inModule[4].state, "pending");

  // 第 7 题进入镜像数字模块：倒序站完成，镜像站当前
  const nextModule = buildStations(items, 6);
  assert.strictEqual(nextModule[3].state, "done");
  assert.strictEqual(nextModule[4].state, "current");
  assert.strictEqual(nextModule[5].state, "pending");

  const tail = buildStations(items, items.length - 1);
  assert.strictEqual(tail[tail.length - 1].state, "current");

  const finished = buildStations(items, items.length);
  assert.ok(
    finished.every(function (station) {
      return station.state === "done";
    }),
    "全部完成后所有站点应为完成态"
  );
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

caseRun("session: 追踪时长沿用专业模式关卡", function () {
  const durations = DIFFICULTIES.map(function (difficulty, index) {
    const session = buildSession(difficulty, mulberry32(31));
    const level = session.items[2].data.level;
    assert.strictEqual(level.durationMs, TRACK_LEVELS[index].durationMs);
    assert.ok(level.points.length >= 6);
    return level.durationMs;
  });
  assert.deepStrictEqual(
    durations,
    TRACK_LEVELS.map(function (level) {
      return level.durationMs;
    })
  );
});

caseRun("session: 三类判断题都有唯一正确项", function () {
  DIFFICULTIES.forEach(function (difficulty, index) {
    for (let seed = 1; seed <= 20; seed++) {
      const session = buildSession(
        difficulty,
        mulberry32(seed * 41 + index)
      );

      const byType = function (type) {
        return session.items.filter(function (item) {
          return item.type === type;
        });
      };

      const mirrorItems = byType("digit-mirror");
      const figureItems = byType("figure-mirror");
      const glyphItems = byType("glyph-mirror");
      assert.strictEqual(mirrorItems.length, 6);
      assert.strictEqual(figureItems.length, 3);
      assert.strictEqual(glyphItems.length, 3);

      // 倒序 / 镜像各占一个模块、各 3 题，题型由模块固定
      const reverseItems = mirrorItems.filter(function (item) {
        return item.data.trial.mode === "reverse";
      });
      const mirroredItems = mirrorItems.filter(function (item) {
        return item.data.trial.mode === "mirror";
      });
      assert.strictEqual(reverseItems.length, 3);
      assert.strictEqual(mirroredItems.length, 3);
      mirrorItems.forEach(function (item) {
        assert.strictEqual(
          item.data.trial.mode,
          MODULES[item.moduleIndex].mode,
          "模块内题型应固定"
        );
      });

      mirrorItems.forEach(function (item) {
        const mirror = item.data.trial;
        assert.strictEqual(mirror.options.length, 4);
        assert.ok(mirror.correctIndex >= 0);
        assert.strictEqual(
          mirror.options[mirror.correctIndex].type,
          "correct"
        );
      });

      figureItems.forEach(function (item) {
        const figure = item.data.trial;
        assert.ok(difficulty.figure.relations.indexOf(figure.relation) >= 0);
        assert.strictEqual(
          figure.correctAnswer,
          figure.relation === "mirrorX" ? "yes" : "no"
        );
      });

      glyphItems.forEach(function (item) {
        const glyph = item.data.trial;
        assert.strictEqual(
          glyph.options.length,
          difficulty.glyph.options
        );
        assert.ok(glyph.correctIndex >= 0);
        assert.strictEqual(
          glyph.options[glyph.correctIndex].relation,
          "correct"
        );
      });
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
      title: "舒尔特方格",
      durationMs: 12000,
      data: { totalTime: 12000, perCell: 500, errorCount: 0 },
    },
    {
      type: "digit-read-enhanced",
      title: "数字顺序阅读",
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

caseRun("describeItem: 跳关未作答与无效作答分开标记", function () {
  const difficulty = findDifficulty("D2");
  const desc = describeItem(
    {
      type: "glyph-mirror",
      title: "镜像字符匹配",
      skipped: true,
      durationMs: null,
      data: {},
    },
    difficulty
  );
  assert.strictEqual(desc.rating, "invalid");
  assert.strictEqual(desc.ratingText, "未作答");
  assert.strictEqual(desc.score, null);
  assert.strictEqual(desc.correct, null);
  assert.ok(desc.summary.indexOf("未作答") >= 0);
});

caseRun("buildQuickResult: 跳关的题如实计数且不参与评级", function () {
  const difficulty = findDifficulty("D2");
  const results = [
    {
      type: "digit-read",
      title: "舒尔特方格",
      durationMs: 12000,
      data: { totalTime: 12000, perCell: 500, errorCount: 0 },
    },
    {
      type: "digit-mirror",
      title: "倒序与镜像数字",
      questionIndex: 0,
      questionTotal: 3,
      skipped: true,
      durationMs: null,
      data: {},
    },
    {
      type: "digit-mirror",
      title: "倒序与镜像数字",
      questionIndex: 1,
      questionTotal: 3,
      skipped: true,
      durationMs: null,
      data: {},
    },
    {
      type: "digit-mirror",
      title: "倒序与镜像数字",
      questionIndex: 2,
      questionTotal: 3,
      skipped: true,
      durationMs: null,
      data: {},
    },
  ];

  const report = buildQuickResult(results, difficulty, {
    startedAt: 1000,
    finishedAt: 41000,
  });
  assert.strictEqual(report.total, 4);
  assert.strictEqual(report.skippedCount, 3);
  assert.strictEqual(report.completedCount, 1);
  assert.strictEqual(report.invalidCount, 0, "跳关不应计入 invalid");
  assert.strictEqual(report.items[1].skipped, true);
  assert.strictEqual(report.items[1].ratingText, "未作答");
  // 只有真正做过的题参与综合评级
  assert.strictEqual(report.overall, "good");
});

caseRun("buildQuickResult: 演示等待不计入整场用时", function () {
  const difficulty = findDifficulty("D2");
  const report = buildQuickResult([], difficulty, {
    startedAt: 1000,
    finishedAt: 41000,
    pausedMs: 12000,
  });
  assert.strictEqual(report.durationMs, 28000, "演示等待应从整场用时中扣除");

  // 防御：扣除量大于总时长时不出现负时长
  const clamped = buildQuickResult([], difficulty, {
    startedAt: 1000,
    finishedAt: 6000,
    pausedMs: 9000,
  });
  assert.strictEqual(clamped.durationMs, 0);
});

caseRun("buildQuickResult: 选择题出错会拉低综合评级", function () {
  const difficulty = findDifficulty("D2");
  const results = [
    {
      type: "digit-read",
      title: "舒尔特方格",
      durationMs: 15000,
      data: { totalTime: 15000, perCell: 900, errorCount: 0 },
    },
    {
      type: "digit-read-enhanced",
      title: "数字顺序阅读",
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

caseRun("describeItem: 零有效点击判为未产生有效作答，不是需关注", function () {
  const difficulty = findDifficulty("D2");
  const desc = describeItem(
    { type: "track-click", durationMs: 35000, data: { hits: 0, misses: 0 } },
    difficulty
  );
  assert.strictEqual(desc.rating, "invalid");
  assert.strictEqual(desc.ratingText, "未产生有效作答");
  assert.strictEqual(desc.score, null);
  assert.ok(desc.summary.indexOf("未记录到有效点击") >= 0);

  // 「一次都没记录到」和「记录了但全脱靶」必须区分开
  const allMiss = describeItem(
    { type: "track-click", durationMs: 35000, data: { hits: 0, misses: 6 } },
    difficulty
  );
  assert.strictEqual(allMiss.rating, "risk");
});

caseRun("buildQuickResult: invalid 不参与综合评级与得分", function () {
  const difficulty = findDifficulty("D1");
  const results = [
    {
      type: "digit-read",
      title: "舒尔特方格",
      durationMs: 12000,
      data: { totalTime: 12000, perCell: 500, errorCount: 0 },
    },
    {
      type: "track-click",
      title: "动态数字追踪",
      durationMs: 35000,
      data: { hits: 0, misses: 0 },
    },
    {
      type: "digit-mirror",
      title: "倒序与镜像数字",
      durationMs: 1200,
      data: { correct: true, rtMs: 1200 },
    },
  ];

  const report = buildQuickResult(results, difficulty, {
    startedAt: 0,
    finishedAt: 60000,
  });
  assert.strictEqual(report.total, 3);
  assert.strictEqual(report.invalidCount, 1);
  assert.strictEqual(report.overall, "good", "无效题不应把综合评级拖成需关注");
  assert.strictEqual(report.score, 100);
});

caseRun("buildQuickResult: 全部无效时不给分数", function () {
  const report = buildQuickResult(
    [
      {
        type: "track-click",
        title: "动态数字追踪",
        durationMs: 0,
        data: { hits: 0, misses: 0 },
      },
    ],
    findDifficulty("D1"),
    { startedAt: 0, finishedAt: 1000 }
  );
  assert.strictEqual(report.score, null);
  assert.strictEqual(report.overall, "invalid");
  assert.strictEqual(report.overallText, "未产生有效作答");
});

if (!process.exitCode) {
  console.log("\n" + passed + " cases passed");
}
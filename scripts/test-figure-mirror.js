// scripts/test-figure-mirror.js
// 纯函数自测：node scripts/test-figure-mirror.js
// 覆盖镜像图形判断的图形库、出题配比、错误分类与结果统计。

const assert = require("assert");
const {
  LEVELS,
  FIGURES,
  CATEGORY_TEXT,
  RELATION_TEXT,
  ERROR_TEXT,
  getFigure,
} = require("../miniprogram/utils/figure-config");
const {
  buildRelations,
  buildTrials,
  classifyError,
  computeReport,
} = require("../miniprogram/utils/figure-engine");
const {
  MIN_LEFT_RIGHT_ERROR,
  leftRightMirrorError,
  isLeftRightAmbiguous,
} = require("../miniprogram/utils/figure-symmetry");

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

function near(actual, expected, message) {
  assert.strictEqual(
    actual,
    expected,
    message + " (actual=" + actual + ", expected=" + expected + ")"
  );
}

// 固定种子，保证测试可复现
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

caseRun("config: 四个关卡、关系配比与题量一致", function () {
  near(LEVELS.length, 4, "关卡数量");
  near(LEVELS[0].categories.join(","), "line", "入门仅线条");
  assert.deepStrictEqual(LEVELS[3].categories, [
    "line",
    "contour",
    "alnum",
    "life",
  ]);

  LEVELS.forEach(function (level) {
    const sum = Object.keys(level.relations).reduce(function (acc, key) {
      return acc + level.relations[key];
    }, 0);
    near(sum, level.trials, level.id + " 关系配比总和");
    near(
      level.relations.mirrorX,
      level.trials / 2,
      level.id + " 镜像题应占一半"
    );
    level.categories.forEach(function (category) {
      assert.ok(CATEGORY_TEXT[category], "缺少分类文案: " + category);
      assert.ok(
        FIGURES.filter(function (figure) {
          return figure.category === category;
        }).length >= 4,
        "分类图形不足: " + category
      );
    });
  });
});

caseRun("config: 图形库 id 唯一、操作合法、分类文案完整", function () {
  const ids = {};
  FIGURES.forEach(function (figure) {
    assert.ok(figure.id && !ids[figure.id], "图形 id 重复: " + figure.id);
    ids[figure.id] = true;
    assert.ok(CATEGORY_TEXT[figure.category], "未知分类: " + figure.category);
    assert.ok(figure.ops && figure.ops.length > 0, "图形没有绘制操作");
    figure.ops.forEach(function (op) {
      assert.ok(
        ["poly", "line", "circle", "text"].indexOf(op.t) >= 0,
        "未知操作: " + op.t
      );
    });
    assert.strictEqual(getFigure(figure.id), figure, "getFigure 返回不一致");
  });

  Object.keys(RELATION_TEXT).forEach(function (key) {
    assert.ok(RELATION_TEXT[key].length > 0);
  });
  assert.deepStrictEqual(Object.keys(ERROR_TEXT).sort(), [
    "axis",
    "falseMirror",
    "leftRight",
    "other",
    "rotation",
  ]);
});

caseRun("symmetry: 图形左右不对称，镜像后与「相同」可区分", function () {
  FIGURES.forEach(function (figure) {
    const error = leftRightMirrorError(figure);
    assert.ok(
      error >= MIN_LEFT_RIGHT_ERROR,
      figure.id +
        " 左右过于对称（镜像误差 " +
        error.toFixed(2) +
        "，阈值 " +
        MIN_LEFT_RIGHT_ERROR +
        "），镜像题与相同题无法区分"
    );
  });

  // 曾经的“大”字形三叉、台灯、火箭均完全左右对称，已重绘，防止回归
  ["line-fork", "life-lamp", "life-rocket"].forEach(function (id) {
    assert.ok(!isLeftRightAmbiguous(getFigure(id)), id + " 又变回左右对称图形");
  });
});

caseRun("symmetry: 判定器能识别“大”字这类左右对称图形", function () {
  const symmetric = {
    id: "synthetic-da",
    ops: [
      { t: "line", p: [[50, 10], [50, 60]] },
      { t: "line", p: [[50, 60], [20, 88]] },
      { t: "line", p: [[50, 60], [80, 88]] },
      { t: "line", p: [[30, 34], [70, 34]] },
    ],
  };
  assert.ok(isLeftRightAmbiguous(symmetric), "左右对称图形应被判为无效");
  assert.ok(leftRightMirrorError(symmetric) < 1e-6, "对称图形镜像误差应接近 0");
  assert.ok(!isLeftRightAmbiguous(getFigure("line-arrow")), "箭头不应被判为对称");
});

caseRun("engine: 出题从不挑选左右对称图形", function () {
  LEVELS.forEach(function (level) {
    for (let seed = 1; seed <= 20; seed++) {
      const trials = buildTrials(level, mulberry32(seed * 977 + level.trials));
      trials.forEach(function (trial) {
        const figure = getFigure(trial.figureId);
        assert.ok(figure, "找不到图形: " + trial.figureId);
        assert.ok(
          !isLeftRightAmbiguous(figure),
          level.id + " 使用了左右对称图形: " + trial.figureId
        );
      });
    }
  });
});

caseRun("engine: 各关卡稳定生成合规题目", function () {
  LEVELS.forEach(function (level) {
    for (let seed = 1; seed <= 30; seed++) {
      const rng = mulberry32(seed * 131 + level.trials);
      const trials = buildTrials(level, rng);

      near(trials.length, level.trials, "题量 " + level.id);
      const relations = {};
      const figures = {};
      let mirrorCount = 0;

      trials.forEach(function (trial, index) {
        near(trial.index, index, "题号");
        assert.ok(trial.figureId, "缺少图形 id");
        assert.ok(!figures[trial.figureId], "同关图形重复: " + trial.figureId);
        figures[trial.figureId] = true;
        assert.ok(trial.figureName.length > 0, "缺少图形名称");
        assert.ok(level.categories.indexOf(trial.category) >= 0, "分类越界");
        assert.ok(trial.prompt.length > 0, "题干为空");
        assert.strictEqual(trial.correctAnswerText, trial.isMirror ? "是" : "否");
        assert.strictEqual(trial.correctAnswer, trial.isMirror ? "yes" : "no");
        assert.strictEqual(
          trial.correctAnswer,
          trial.relation === "mirrorX" ? "yes" : "no",
          "正确答案与关系不一致"
        );

        relations[trial.relation] = (relations[trial.relation] || 0) + 1;
        if (trial.isMirror) mirrorCount += 1;
      });

      near(mirrorCount, level.trials / 2, "镜像题数量 " + level.id);
      Object.keys(level.relations).forEach(function (relation) {
        near(
          relations[relation] || 0,
          level.relations[relation],
          level.id + " " + relation + " 数量"
        );
      });
    }
  });
});

caseRun("engine: 关系配比打乱且总数正确", function () {
  const level = LEVELS[3];
  for (let seed = 1; seed <= 10; seed++) {
    const relations = buildRelations(level, mulberry32(seed));
    near(relations.length, level.trials, "关系数量");
    near(
      relations.filter(function (item) {
        return item === "mirrorX";
      }).length,
      level.trials / 2,
      "镜像关系数量"
    );
  }
});

caseRun("engine: 同一随机种子生成一致题目", function () {
  const level = LEVELS[2];
  const a = buildTrials(level, mulberry32(2024));
  const b = buildTrials(level, mulberry32(2024));
  assert.deepStrictEqual(
    a.map(function (trial) {
      return trial.figureId + ":" + trial.relation;
    }),
    b.map(function (trial) {
      return trial.figureId + ":" + trial.relation;
    })
  );
});

caseRun("engine: 错误分类覆盖四种主要类型", function () {
  assert.strictEqual(classifyError("mirrorX", "no"), "leftRight");
  assert.strictEqual(classifyError("same", "yes"), "falseMirror");
  assert.strictEqual(classifyError("mirrorY", "yes"), "axis");
  assert.strictEqual(classifyError("rotate180", "yes"), "rotation");
  assert.strictEqual(classifyError("mirrorX", "yes"), null);
  assert.strictEqual(classifyError("same", "no"), null);
  assert.strictEqual(classifyError("mirrorY", "no"), null);
});

caseRun("engine: 正确率、反应时、左右混淆率与分类统计", function () {
  const answers = [
    {
      figureId: "line-arrow",
      figureName: "箭头",
      category: "line",
      categoryText: "简单线条",
      relation: "mirrorX",
      relationText: "左右镜像",
      isMirror: true,
      correctAnswer: "yes",
      chosenAnswer: "yes",
      correct: true,
      errorType: null,
      rtMs: 1000,
    },
    {
      figureId: "line-step",
      figureName: "台阶",
      category: "line",
      categoryText: "简单线条",
      relation: "mirrorX",
      relationText: "左右镜像",
      isMirror: true,
      correctAnswer: "yes",
      chosenAnswer: "no",
      correct: false,
      errorType: "leftRight",
      rtMs: 2000,
    },
    {
      figureId: "contour-key",
      figureName: "钥匙",
      category: "contour",
      categoryText: "复杂轮廓",
      relation: "same",
      relationText: "完全相同",
      isMirror: false,
      correctAnswer: "no",
      chosenAnswer: "yes",
      correct: false,
      errorType: "falseMirror",
      rtMs: 1500,
    },
    {
      figureId: "contour-fish",
      figureName: "小鱼",
      category: "contour",
      categoryText: "复杂轮廓",
      relation: "mirrorY",
      relationText: "上下翻转",
      isMirror: false,
      correctAnswer: "no",
      chosenAnswer: "yes",
      correct: false,
      errorType: "axis",
      rtMs: 2500,
    },
    {
      figureId: "life-clock",
      figureName: "时钟",
      category: "life",
      categoryText: "生活图形",
      relation: "rotate180",
      relationText: "旋转 180°",
      isMirror: false,
      correctAnswer: "no",
      chosenAnswer: "yes",
      correct: false,
      errorType: "rotation",
      rtMs: 2000,
    },
    {
      figureId: "line-flag",
      figureName: "旗帜",
      category: "line",
      categoryText: "简单线条",
      relation: "mirrorX",
      relationText: "左右镜像",
      isMirror: true,
      correctAnswer: "yes",
      chosenAnswer: "yes",
      correct: true,
      errorType: null,
      rtMs: 3000,
    },
    {
      figureId: "contour-house",
      figureName: "房屋",
      category: "contour",
      categoryText: "复杂轮廓",
      relation: "same",
      relationText: "完全相同",
      isMirror: false,
      correctAnswer: "no",
      chosenAnswer: "no",
      correct: true,
      errorType: null,
      rtMs: 1200,
    },
    {
      figureId: "life-teapot",
      figureName: "茶壶",
      category: "life",
      categoryText: "生活图形",
      relation: "rotate180",
      relationText: "旋转 180°",
      isMirror: false,
      correctAnswer: "no",
      chosenAnswer: "no",
      correct: true,
      errorType: null,
      rtMs: 1800,
    },
  ];

  const report = computeReport(answers, {
    startedAt: 10000,
    finishedAt: 30000,
  });

  near(report.totalTrials, 8, "总题数");
  near(report.correctCount, 4, "正确题数");
  near(report.errorCount, 4, "错误题数");
  near(report.accuracy, 0.5, "正确率");
  near(report.meanRtMs, 1875, "平均反应时");
  near(report.medianRtMs, 1900, "中位反应时");
  near(report.meanCorrectRtMs, 1750, "正确题平均反应时");
  near(report.durationMs, 20000, "总用时");
  assert.ok(report.rtCv > 0, "反应时波动应为正数");

  near(report.mirrorStats.total, 3, "镜像题数");
  near(report.mirrorStats.correct, 2, "镜像正确数");
  near(report.nonMirrorStats.total, 5, "非镜像题数");
  near(report.nonMirrorStats.correct, 2, "非镜像正确数");
  assert.ok(Math.abs(report.leftRightConfusionRate - 1 / 3) < 1e-9, "左右混淆率");
  assert.ok(Math.abs(report.falseMirrorRate - 3 / 5) < 1e-9, "镜像误判率");

  near(report.errorTypes.leftRight, 1, "左右混淆计数");
  near(report.errorTypes.falseMirror, 1, "同图误判计数");
  near(report.errorTypes.axis, 1, "翻转轴混淆计数");
  near(report.errorTypes.rotation, 1, "旋转误判计数");
  near(report.errorTypes.other, 0, "其他错误计数");

  near(report.categoryStats.length, 3, "分类统计数量");
  const line = report.categoryStats.find(function (item) {
    return item.category === "line";
  });
  near(line.total, 3, "线条分类题数");
  near(line.correct, 2, "线条分类正确数");

  near(report.trials[0].index, 1, "题目序号从 1 开始");
  assert.strictEqual(report.trials[0].errorType, null, "正确题无错误类型");
  assert.strictEqual(report.trials[1].errorType, "leftRight", "错误类型保留");
  assert.strictEqual(report.trials[1].chosenAnswer, "no", "所选答案保留");
});

caseRun("engine: 无作答时不产生 NaN", function () {
  const report = computeReport([], {});
  near(report.totalTrials, 0, "总题数");
  near(report.accuracy, 0, "正确率");
  assert.strictEqual(report.meanRtMs, null);
  assert.strictEqual(report.medianRtMs, null);
  assert.strictEqual(report.durationMs, null);
  assert.strictEqual(report.leftRightConfusionRate, null);
  assert.strictEqual(report.falseMirrorRate, null);
  assert.deepStrictEqual(report.errorTypes, {
    leftRight: 0,
    falseMirror: 0,
    axis: 0,
    rotation: 0,
    other: 0,
  });
  assert.deepStrictEqual(report.categoryStats, []);
});

console.log("\n" + passed + " checks passed");
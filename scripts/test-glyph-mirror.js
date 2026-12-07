// scripts/test-glyph-mirror.js
// 纯函数自测：node scripts/test-glyph-mirror.js
// 覆盖镜像数字 / 字母匹配的指令计划、候选构造、错误分类与结果统计。

const assert = require("assert");
const {
  LEVELS,
  INSTRUCTIONS,
  INSTRUCTION_MODES,
  INSTRUCTION_ORDER,
  GLYPH_POOLS,
  ERROR_TEXT,
} = require("../miniprogram/utils/glyph-mirror-config");
const {
  buildInstructionPlan,
  buildTrials,
  classifyError,
  computeReport,
} = require("../miniprogram/utils/glyph-mirror-engine");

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

function key(option) {
  return option.char + (option.mirrored ? ":m" : ":n");
}

function isCorrectOption(trial, option) {
  const info = INSTRUCTIONS[trial.instruction];
  return (
    option.char === trial.target &&
    option.mirrored === info.correctMirrored
  );
}

function checkTrial(level, trial) {
  assert.ok(INSTRUCTIONS[trial.instruction], "未知指令");
  assert.strictEqual(trial.options.length, level.options, "候选数量");
  assert.strictEqual(trial.prompt, INSTRUCTIONS[trial.instruction].prompt);
  assert.ok(
    (GLYPH_POOLS[trial.pool] || []).indexOf(trial.target) >= 0,
    "标准字符不在关卡字符池：" + trial.target
  );

  const seen = {};
  let correctCount = 0;
  trial.options.forEach(function (option) {
    assert.ok(option.char.length === 1, "候选应为单个字符");
    assert.strictEqual(typeof option.mirrored, "boolean", "mirrored 应为布尔值");
    assert.ok(!seen[key(option)], "候选重复：" + key(option));
    seen[key(option)] = true;
    if (isCorrectOption(trial, option)) correctCount += 1;
  });
  assert.strictEqual(correctCount, 1, "每题必须恰有一个正确项");
  assert.ok(trial.options[trial.correctIndex], "correctIndex 越界");
  assert.ok(
    isCorrectOption(trial, trial.options[trial.correctIndex]),
    "correctIndex 未指向正确项"
  );

  if (trial.instruction === "same") {
    const uprightTarget = trial.options.filter(function (option) {
      return option.char === trial.target && !option.mirrored;
    });
    assert.strictEqual(uprightTarget.length, 1, "找正像题应只有一个标准正像");
    const mirrorTrap = trial.options.filter(function (option) {
      return option.char === trial.target && option.mirrored;
    });
    assert.strictEqual(mirrorTrap.length, 1, "找正像题应包含标准镜像干扰");
  }

  if (trial.instruction === "mirror") {
    const mirrorTarget = trial.options.filter(function (option) {
      return option.char === trial.target && option.mirrored;
    });
    assert.strictEqual(mirrorTarget.length, 1, "找镜像题应只有一个标准镜像");
    const normalTrap = trial.options.filter(function (option) {
      return option.char === trial.target && !option.mirrored;
    });
    assert.strictEqual(normalTrap.length, 1, "找镜像题应包含标准正像干扰");
  }
}

caseRun("config: 关卡、指令与字符池配置完整", function () {
  assert.strictEqual(LEVELS.length, 4);
  assert.deepStrictEqual(INSTRUCTION_ORDER, ["same", "mirror"]);
  assert.strictEqual(INSTRUCTION_MODES.length, 3);
  assert.strictEqual(INSTRUCTION_MODES[0].id, "mixed");
  assert.deepStrictEqual(
    Object.keys(ERROR_TEXT).sort(),
    ["identity", "mirrorChosen", "normalChosen"].sort()
  );

  LEVELS.forEach(function (level) {
    assert.ok(level.trials > 0);
    assert.ok(level.options === 4 || level.options === 6);
    assert.ok(level.pools.length >= 1);
    level.pools.forEach(function (pool) {
      assert.ok(GLYPH_POOLS[pool], "未知字符池：" + pool);
    });
  });

  ["digit", "letter"].forEach(function (pool) {
    const chars = GLYPH_POOLS[pool];
    assert.ok(chars.length >= 6, pool + " 字符池过小");
    assert.strictEqual(
      chars.filter(function (char, index) {
        return chars.indexOf(char) === index;
      }).length,
      chars.length,
      pool + " 字符池存在重复"
    );
    // 对称字符无法构成「正像 / 镜像」二分，不应进入字符池
    ["0", "1", "8", "A", "H", "I", "M", "O", "T", "U", "V", "W", "X", "Y"].forEach(
      function (char) {
        assert.strictEqual(chars.indexOf(char), -1, pool + " 不应包含 " + char);
      }
    );
  });
});

caseRun("engine: 四个关卡在全部指令下都能稳定生成合规题目", function () {
  LEVELS.forEach(function (level) {
    ["mixed", "same", "mirror"].forEach(function (mode) {
      for (let seed = 1; seed <= 15; seed++) {
        const rng = mulberry32(seed * 131 + level.trials * 7 + mode.length);
        const trials = buildTrials(level, mode, rng);
        assert.strictEqual(trials.length, level.trials, "题量 " + level.id);

        trials.forEach(function (trial, index) {
          assert.strictEqual(trial.index, index, "题号");
          checkTrial(level, trial);
        });

        if (mode === "mixed") {
          const counts = { same: 0, mirror: 0 };
          trials.forEach(function (trial) {
            counts[trial.instruction] += 1;
          });
          const values = Object.keys(counts).map(function (id) {
            return counts[id];
          });
          assert.ok(Math.max.apply(null, values) - Math.min.apply(null, values) <= 1);
          assert.ok(counts.same > 0 && counts.mirror > 0);
        } else {
          trials.forEach(function (trial) {
            assert.strictEqual(trial.instruction, mode);
          });
        }
      }
    });
  });
});

caseRun("engine: 混合指令中两种指令均衡分布", function () {
  const level = LEVELS[3];
  for (let seed = 1; seed <= 10; seed++) {
    const plan = buildInstructionPlan(level, "mixed", mulberry32(seed));
    assert.strictEqual(plan.length, level.trials);
    assert.strictEqual(plan.filter(function (id) { return id === "same"; }).length, 6);
    assert.strictEqual(plan.filter(function (id) { return id === "mirror"; }).length, 6);
  }
});

caseRun("engine: 同一随机种子生成一致题目", function () {
  const level = LEVELS[2];
  const a = buildTrials(level, "mixed", mulberry32(2024));
  const b = buildTrials(level, "mixed", mulberry32(2024));
  function signature(trials) {
    return trials.map(function (trial) {
      return (
        trial.instruction +
        ":" +
        trial.target +
        ":" +
        trial.options.map(key).join(",")
      );
    });
  }
  assert.deepStrictEqual(signature(a), signature(b));
});

caseRun("engine: 错误类型分类", function () {
  const level = LEVELS[0];
  const trials = buildTrials(level, "mixed", mulberry32(55));
  const same = trials.filter(function (trial) {
    return trial.instruction === "same";
  })[0];
  const mirror = trials.filter(function (trial) {
    return trial.instruction === "mirror";
  })[0];

  const sameCorrect = same.options[same.correctIndex];
  assert.strictEqual(classifyError(same, sameCorrect), null);

  const sameMirrorTrap = same.options.filter(function (option) {
    return option.char === same.target && option.mirrored;
  })[0];
  assert.strictEqual(classifyError(same, sameMirrorTrap), "mirrorChosen");

  const sameUprightFoil = same.options.filter(function (option) {
    return option.char !== same.target && !option.mirrored;
  })[0];
  assert.strictEqual(classifyError(same, sameUprightFoil), "identity");

  const mirrorNormalTrap = mirror.options.filter(function (option) {
    return option.char === mirror.target && !option.mirrored;
  })[0];
  assert.strictEqual(classifyError(mirror, mirrorNormalTrap), "normalChosen");

  const mirrorFoil = mirror.options.filter(function (option) {
    return option.char !== mirror.target;
  })[0];
  assert.strictEqual(classifyError(mirror, mirrorFoil), "identity");
});

caseRun("engine: 正确率、反应时、分指令与分字符类型统计", function () {
  const answers = [
    {
      instruction: "same",
      target: "R",
      pool: "digit",
      correct: true,
      rtMs: 1000,
      correctMirrored: false,
      correctText: "正像 R",
      chosen: { char: "R", mirrored: false, text: "正像 R" },
      errorType: null,
    },
    {
      instruction: "same",
      target: "R",
      pool: "digit",
      correct: false,
      rtMs: 2000,
      correctMirrored: false,
      correctText: "正像 R",
      chosen: { char: "R", mirrored: true, text: "镜像 R" },
      errorType: "mirrorChosen",
    },
    {
      instruction: "mirror",
      target: "K",
      pool: "letter",
      correct: true,
      rtMs: 1200,
      correctMirrored: true,
      correctText: "镜像 K",
      chosen: { char: "K", mirrored: true, text: "镜像 K" },
      errorType: null,
    },
    {
      instruction: "mirror",
      target: "K",
      pool: "letter",
      correct: false,
      rtMs: 2200,
      correctMirrored: true,
      correctText: "镜像 K",
      chosen: { char: "K", mirrored: false, text: "正像 K" },
      errorType: "normalChosen",
    },
  ];

  const report = computeReport(answers, {
    startedAt: 10000,
    finishedAt: 26000,
  });

  assert.strictEqual(report.totalTrials, 4);
  assert.strictEqual(report.correctCount, 2);
  assert.strictEqual(report.errorCount, 2);
  assert.strictEqual(report.accuracy, 0.5);
  assert.strictEqual(report.meanRtMs, 1600);
  assert.strictEqual(report.medianRtMs, 1600);
  assert.strictEqual(report.meanCorrectRtMs, 1100);
  assert.strictEqual(report.durationMs, 16000);
  assert.ok(report.rtCv > 0);

  const byId = {};
  report.instructionStats.forEach(function (item) {
    byId[item.id] = item;
  });
  assert.strictEqual(report.instructionStats.length, 2);
  assert.strictEqual(byId.same.total, 2);
  assert.strictEqual(byId.same.correct, 1);
  assert.strictEqual(byId.same.accuracy, 0.5);
  assert.strictEqual(byId.same.meanRtMs, 1500);
  assert.strictEqual(byId.mirror.total, 2);
  assert.strictEqual(byId.mirror.correct, 1);
  assert.strictEqual(byId.mirror.meanRtMs, 1700);

  assert.deepStrictEqual(report.poolStats.map(function (item) {
    return item.pool;
  }), ["digit", "letter"]);
  assert.strictEqual(report.poolStats[0].total, 2);
  assert.strictEqual(report.poolStats[0].correct, 1);
  assert.strictEqual(report.poolStats[1].total, 2);
  assert.strictEqual(report.poolStats[1].correct, 1);

  assert.strictEqual(report.errorTypes.mirrorChosen, 1);
  assert.strictEqual(report.errorTypes.normalChosen, 1);
  assert.strictEqual(report.errorTypes.identity, 0);

  assert.strictEqual(report.trials[0].index, 1);
  assert.strictEqual(report.trials[0].chosenText, "正像 R");
  assert.strictEqual(report.trials[1].errorType, "mirrorChosen");
  assert.strictEqual(report.trials[1].chosenText, "镜像 R");
});

caseRun("engine: 无作答时不产生 NaN", function () {
  const report = computeReport([], {});
  assert.strictEqual(report.totalTrials, 0);
  assert.strictEqual(report.accuracy, 0);
  assert.strictEqual(report.meanRtMs, null);
  assert.strictEqual(report.medianRtMs, null);
  assert.strictEqual(report.durationMs, null);
  assert.deepStrictEqual(report.poolStats, []);
  report.instructionStats.forEach(function (item) {
    assert.strictEqual(item.total, 0);
    assert.strictEqual(item.accuracy, null);
    assert.strictEqual(item.meanRtMs, null);
  });
});

console.log("\n" + passed + " checks passed");
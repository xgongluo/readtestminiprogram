// scripts/test-mirror.js
// 纯函数自测：node scripts/test-mirror.js
// 覆盖倒序 / 镜像题目生成与结果统计。

const assert = require("assert");
const { LEVELS, MIRROR_PAIRS, TASK_TEXT, TYPE_TEXT } = require("../miniprogram/utils/mirror-config");
const {
  reverseText,
  halfSwap,
  buildTrials,
  computeReport,
} = require("../miniprogram/utils/mirror-engine");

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
  assert.strictEqual(actual, expected, message + " (actual=" + actual + ", expected=" + expected + ")");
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

function typeList(trial) {
  return trial.options
    .map(function (option) {
      return option.type;
    })
    .sort()
    .join(",");
}

caseRun("engine: 逆序与左右对调", function () {
  assert.strictEqual(reverseText("3864"), "4683");
  assert.strictEqual(halfSwap("3864"), "6438");
  assert.strictEqual(halfSwap("38645"), "64538");
});

caseRun("engine: 四个关卡均能稳定生成合规题目", function () {
  assert.strictEqual(LEVELS.length, 4);

  LEVELS.forEach(function (level) {
    for (let seed = 1; seed <= 20; seed++) {
      const rng = mulberry32(seed * 97 + level.digits);
      const trials = buildTrials(level, rng);

      near(trials.length, level.trials, "题量 " + level.id);
      const modes = { reverse: 0, mirror: 0 };
      trials.forEach(function (trial, index) {
        modes[trial.mode] += 1;
        near(trial.index, index, "题号");
        assert.ok(trial.prompt.length > 0, "题干为空");
        assert.strictEqual(
          trial.taskText,
          TASK_TEXT[trial.mode],
          "题下提示应与题型对应"
        );

        // 目标串：位数正确、数字不重复、无 0
        near(trial.target.length, level.digits, "位数");
        assert.ok(/^[1-9]+$/.test(trial.target), "含非法数字: " + trial.target);
        assert.strictEqual(
          trial.target.split("").filter(function (d, i, arr) {
            return arr.indexOf(d) === i;
          }).length,
          level.digits,
          "数字重复: " + trial.target
        );

        // 题型呈现方式
        if (trial.mode === "reverse") {
          assert.strictEqual(trial.display, reverseText(trial.target), "倒序显示");
          assert.strictEqual(trial.mirrored, false, "倒序不应镜像");
        } else {
          assert.strictEqual(trial.display, trial.target, "镜像题内容");
          assert.strictEqual(trial.mirrored, true, "镜像题应翻转");
        }

        // 四个互不相同的选项，且干扰项与错误类型一一对应
        near(trial.options.length, 4, "选项数");
        const texts = trial.options.map(function (option) {
          return option.text;
        });
        assert.strictEqual(
          texts.filter(function (text, i) {
            return texts.indexOf(text) === i;
          }).length,
          4,
          "选项重复: " + texts.join("|")
        );
        near(typeList(trial), "correct,leftRight,mirror,order", "干扰项类型");

        const correct = trial.options[trial.correctIndex];
        assert.ok(correct, "正确项下标越界");
        assert.strictEqual(correct.type, "correct", "正确项类型");
        assert.strictEqual(correct.text, trial.target, "正确项内容");

        // 每个干扰项都对应其声明的错误类型
        const byType = {};
        trial.options.forEach(function (option) {
          byType[option.type] = option;
        });
        assert.strictEqual(byType.order.text, reverseText(trial.target), "顺序颠倒干扰项");
        assert.strictEqual(byType.leftRight.text, halfSwap(trial.target), "左右混淆干扰项");

        const mirrorText = byType.mirror.text;
        assert.notStrictEqual(mirrorText, trial.target, "镜像干扰项不能与正确答案相同");
        let diff = 0;
        for (let i = 0; i < mirrorText.length; i++) {
          if (mirrorText[i] === trial.target[i]) continue;
          diff += 1;
          assert.strictEqual(
            MIRROR_PAIRS[trial.target[i]],
            mirrorText[i],
            "镜像干扰项第 " + i + " 位不是镜像数字"
          );
        }
        assert.ok(diff >= 1, "镜像干扰项未替换任何数字");
      });

      // 两种题型各占一半
      near(modes.reverse, level.trials / 2, "倒序题数量 " + level.id);
      near(modes.mirror, level.trials / 2, "镜像题数量 " + level.id);
    }
  });
});

caseRun("engine: 同一随机种子生成一致题目", function () {
  const level = LEVELS[1];
  const a = buildTrials(level, mulberry32(123));
  const b = buildTrials(level, mulberry32(123));
  assert.deepStrictEqual(
    a.map(function (trial) {
      return trial.target + ":" + trial.mode;
    }),
    b.map(function (trial) {
      return trial.target + ":" + trial.mode;
    })
  );
});

caseRun("engine: 正确率、反应时与错误类型统计", function () {
  const answers = [
    {
      mode: "reverse",
      target: "123",
      display: "321",
      correct: true,
      rtMs: 1000,
      chosenText: "123",
      chosenType: null,
    },
    {
      mode: "reverse",
      target: "246",
      display: "642",
      correct: false,
      rtMs: 2000,
      chosenText: "642",
      chosenType: "order",
    },
    {
      mode: "mirror",
      target: "318",
      display: "318",
      correct: true,
      rtMs: 1500,
      chosenText: "318",
      chosenType: null,
    },
    {
      mode: "mirror",
      target: "269",
      display: "269",
      correct: false,
      rtMs: 2500,
      chosenText: "259",
      chosenType: "mirror",
    },
    {
      mode: "reverse",
      target: "147",
      display: "741",
      correct: true,
      rtMs: 3000,
      chosenText: "147",
      chosenType: null,
    },
    {
      mode: "mirror",
      target: "583",
      display: "583",
      correct: false,
      rtMs: 3500,
      chosenText: "835",
      chosenType: "leftRight",
    },
  ];

  const report = computeReport(answers, {
    startedAt: 10000,
    finishedAt: 26000,
  });

  near(report.totalTrials, 6, "总题数");
  near(report.correctCount, 3, "正确题数");
  near(report.errorCount, 3, "错误题数");
  near(report.accuracy, 0.5, "正确率");
  near(report.meanRtMs, 2250, "平均反应时");
  near(report.medianRtMs, 2250, "中位反应时");
  near(report.durationMs, 16000, "总用时");

  near(report.reverseStats.total, 3, "倒序题数");
  near(report.reverseStats.correct, 2, "倒序正确数");
  near(report.reverseStats.meanRtMs, 2000, "倒序平均反应时");
  near(report.mirrorStats.total, 3, "镜像题数");
  near(report.mirrorStats.correct, 1, "镜像正确数");
  near(report.mirrorStats.meanRtMs, 2500, "镜像平均反应时");

  near(report.errorTypes.order, 1, "顺序颠倒计数");
  near(report.errorTypes.leftRight, 1, "左右混淆计数");
  near(report.errorTypes.mirror, 1, "镜像误判计数");

  near(report.trials[0].index, 1, "题目序号从 1 开始");
  assert.strictEqual(report.trials[0].chosenType, null, "正确题不应有错误类型");
  assert.strictEqual(report.trials[1].chosenType, "order", "错误类型保留");
  assert.strictEqual(report.trials[1].chosenText, "642", "所选答案保留");
});

caseRun("engine: 无作答时不产生 NaN", function () {
  const report = computeReport([], {});
  near(report.totalTrials, 0, "总题数");
  near(report.accuracy, 0, "正确率");
  assert.strictEqual(report.meanRtMs, null);
  assert.strictEqual(report.medianRtMs, null);
  assert.strictEqual(report.durationMs, null);
  assert.deepStrictEqual(report.errorTypes, {
    order: 0,
    leftRight: 0,
    mirror: 0,
  });
});

caseRun("config: 错误类型文案完整", function () {
  assert.deepStrictEqual(Object.keys(TYPE_TEXT).sort(), [
    "leftRight",
    "mirror",
    "order",
  ]);
  assert.strictEqual(TYPE_TEXT.order, "顺序颠倒");
  assert.strictEqual(TYPE_TEXT.leftRight, "左右混淆");
  assert.strictEqual(TYPE_TEXT.mirror, "镜像误判");
});

console.log("\n" + passed + " checks passed");
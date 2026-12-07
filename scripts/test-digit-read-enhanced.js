// scripts/test-digit-read-enhanced.js
// 纯函数自测：node scripts/test-digit-read-enhanced.js
// 覆盖数字顺序阅读的出题（按数值大小点读）、方格排版与结果统计。

const assert = require("assert");
const {
  LEVELS,
  ERROR_TEXT,
} = require("../miniprogram/utils/digit-read-enhanced-config");
const {
  GRID_WIDTH,
  GRID_GAP,
  pickValues,
  buildTask,
  computeReport,
} = require("../miniprogram/utils/digit-read-enhanced-engine");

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
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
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

function fakeRecord(total, stepMs) {
  const startedAt = 1000;
  const intervals = [];
  for (let i = 1; i < total; i++) intervals.push(stepMs);
  return {
    startedAt: startedAt,
    finishedAt: startedAt + total * stepMs,
    firstTapAt: startedAt + stepMs,
    intervals: intervals,
    errors: [],
    taps: total,
  };
}

caseRun("config: 四档难度与数字数量", function () {
  assert.strictEqual(LEVELS.length, 4);
  assert.deepStrictEqual(
    LEVELS.map(function (level) {
      return level.count;
    }),
    [30, 50, 80, 100]
  );
  assert.deepStrictEqual(ERROR_TEXT, { skip: "跳读", regression: "回读" });
});

caseRun("engine: 数字互不重复且在 1 千以内", function () {
  LEVELS.forEach(function (level) {
    for (let seed = 1; seed <= 20; seed++) {
      const values = pickValues(level.count, mulberry32(seed * 131 + level.count));
      assert.strictEqual(values.length, level.count, level.id + " 数量");

      const seen = {};
      values.forEach(function (value) {
        assert.ok(
          typeof value === "number" && value >= 0 && value <= 999,
          "超出 0–999: " + value
        );
        assert.ok(!seen[value], "数字重复: " + value);
        seen[value] = true;
      });
    }
  });
});

caseRun("engine: 各关卡题目、大小顺序与排版", function () {
  LEVELS.forEach(function (level) {
    for (let seed = 1; seed <= 15; seed++) {
      const rand = mulberry32(seed * 89 + level.count);
      const task = buildTask(level, rand);

      assert.strictEqual(task.items.length, level.count, level.id + " 数量");
      assert.strictEqual(task.sequence.length, level.count);
      assert.ok(task.columns >= 1);
      assert.ok(task.rowCount >= 1);
      assert.ok(task.cellWidth > 0 && task.cellHeight > 0);
      assert.strictEqual(task.rowHeight, task.cellHeight);
      assert.strictEqual(
        task.height,
        32 +
          task.rowCount * task.cellHeight +
          Math.max(0, task.rowCount - 1) * GRID_GAP,
        "题目区高度"
      );

      // 点击顺序：数值从小到大
      task.sequence.forEach(function (id, rank) {
        const item = task.items[id];
        assert.strictEqual(item.rank, rank, "rank 应与点击顺序一致");
        assert.strictEqual(item.text, String(item.value));
        assert.strictEqual(item.done, false);
        if (rank > 0) {
          const prev = task.items[task.sequence[rank - 1]];
          assert.ok(
            item.value > prev.value,
            "点击顺序必须严格按数值递增"
          );
        }
      });

      // 排版：全部在屏幕内，同一行列号连续
      let prevItem = null;
      task.items.forEach(function (item, index) {
        assert.strictEqual(item.id, index);
        assert.ok(item.row >= 1 && item.col >= 1);
        assert.ok(item.x >= 0, "x 溢出左侧 " + item.x);
        assert.ok(
          item.x + item.width <= GRID_WIDTH,
          "x 溢出右侧 " + (item.x + item.width)
        );
        assert.ok(item.y >= 0, "y 溢出顶部");
        assert.ok(
          item.y + item.height <= task.height,
          "y 溢出底部 " + (item.y + item.height)
        );
        assert.strictEqual(item.width, task.cellWidth, "格子宽度应一致");
        assert.strictEqual(item.height, task.cellHeight, "格子高度应一致");

        if (prevItem) {
          if (item.row === prevItem.row) {
            assert.strictEqual(item.col, prevItem.col + 1);
            assert.ok(item.x > prevItem.x);
          } else {
            assert.strictEqual(item.row, prevItem.row + 1);
            assert.strictEqual(item.col, 1);
          }
        }
        prevItem = item;
      });

      // 排布不应恰好按数值从小到大显示
      const displayValues = task.items.map(function (item) {
        return item.value;
      });
      const ascending = displayValues.every(function (value, index) {
        return index === 0 || value > displayValues[index - 1];
      });
      assert.strictEqual(ascending, false, "显示顺序不应按数值排序");
    }
  });
});

caseRun("engine: 全部按大小顺序读完时速度与准确性", function () {
  const level = LEVELS[0];
  const task = buildTask(level, mulberry32(7));
  const report = computeReport(task.items, fakeRecord(level.count, 500));

  assert.strictEqual(report.totalItems, level.count);
  assert.strictEqual(report.totalTime, level.count * 500);
  near(report.perItem, 500, "每个用时");
  near(report.itemsPerSecond, 2, "阅读速度");
  near(report.avgInterval, 500, "平均间隔");
  near(report.maxInterval, 500, "最长间隔");
  near(report.minInterval, 500, "最短间隔");
  near(report.stdInterval, 0, "间隔波动");
  assert.strictEqual(report.firstTapLatency, 500);
  assert.strictEqual(report.taps, level.count);
  assert.strictEqual(report.errorCount, 0);
  near(report.accuracy, 1, "准确性");
  assert.deepStrictEqual(report.errorList, []);
  assert.strictEqual(report.skipCount, 0);
  assert.strictEqual(report.regressionCount, 0);
});

caseRun("engine: 跳读与回读的计数和错误明细", function () {
  const level = LEVELS[0];
  const task = buildTask(level, mulberry32(11));
  const items = task.items;
  const sequence = task.sequence;
  const total = items.length;

  // 期望第 2 小（rank 1）时点到第 4 小（rank 3）→ 跳读；
  // 随后点回 rank 1、再点 rank 0 → 回读
  const errors = [
    { idx: sequence[3], expectedIdx: sequence[1], type: "skip", at: 1000 },
    { idx: sequence[0], expectedIdx: sequence[2], type: "regression", at: 2000 },
  ];

  // 正确点读 30 次，穿插 1 次跳读与 1 次回读
  const taps = total + errors.length;
  let finishedAt = 1500;
  let lastCorrectAt = 1500;
  const intervals = [];
  for (let i = 1; i < total; i++) {
    finishedAt += i === 1 ? 1000 : 500;
    intervals.push(finishedAt - lastCorrectAt);
    lastCorrectAt = finishedAt;
  }

  const report = computeReport(items, {
    startedAt: 1000,
    finishedAt: finishedAt,
    firstTapAt: 1500,
    intervals: intervals,
    errors: errors,
    taps: taps,
    correctCount: total,
  });

  near(report.accuracy, total / taps, "准确性");
  assert.strictEqual(report.skipCount, 1);
  assert.strictEqual(report.regressionCount, 1);
  assert.strictEqual(report.errorCount, 2);
  assert.strictEqual(report.skippedItems, 2); // 跳过了 rank 1、2 两个数字
  assert.strictEqual(report.errorList.length, 2);

  const skip = report.errorList[0];
  assert.strictEqual(skip.type, "skip");
  assert.strictEqual(skip.index, sequence[3] + 1);
  assert.strictEqual(skip.expectedRank, 2);
  assert.strictEqual(skip.actualRank, 4);
  assert.strictEqual(skip.actualText, items[sequence[3]].text);
  assert.strictEqual(skip.expectedText, items[sequence[1]].text);

  const regression = report.errorList[1];
  assert.strictEqual(regression.type, "regression");
  assert.strictEqual(regression.expectedRank, 3);
  assert.strictEqual(regression.expectedText, items[sequence[2]].text);
  assert.strictEqual(regression.actualText, items[sequence[0]].text);
});

caseRun("engine: 未完成时按已读数量统计", function () {
  const level = LEVELS[1];
  const task = buildTask(level, mulberry32(13));
  const sequence = task.sequence;
  const report = computeReport(task.items, {
    startedAt: 2000,
    finishedAt: 12000,
    firstTapAt: 2400,
    intervals: [800, 900, 700],
    errors: [
      { idx: sequence[4], expectedIdx: sequence[1], type: "skip", at: 6000 },
      { idx: sequence[0], expectedIdx: sequence[4], type: "regression", at: 6500 },
    ],
    taps: 6,
    correctCount: 4,
  });

  assert.strictEqual(report.totalItems, 50);
  assert.strictEqual(report.correctCount, 4);
  near(report.accuracy, 4 / 6, "准确性按已读数量 / 总点击");
  assert.strictEqual(report.errorCount, 2);
  assert.strictEqual(report.skipCount, 1);
  assert.strictEqual(report.regressionCount, 1);
});

console.log("\ndigit-read-enhanced pure tests passed (" + passed + " groups)");
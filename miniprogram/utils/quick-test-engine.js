// utils/quick-test-engine.js
// 普通模式「连续测试」的纯函数层：按 quick-test-config.js 中的模块列表，
// 按 MODULES[].questions 为每个模块生成相应题量的题目，并把作答结果汇总为可展示的连续测试报告。
// 模块数量由配置决定，新增模块时这里会自动计算，无需改题量。
// 出题与统计都可直接在 Node 中测试。

const { MODULES } = require("./quick-test-config");
const { buildTask } = require("./digit-read-enhanced-engine");
const { buildTrial: buildMirrorTrial } = require("./mirror-engine");
const { buildTrials: buildFigureTrials } = require("./figure-engine");
const { buildTrial: buildGlyphTrial } = require("./glyph-mirror-engine");
const { LEVELS: TRACK_LEVELS } = require("./track-config");

const GRID_WIDTH = 702; // rpx，与舒尔特方格页一致
const CELL_GAP = 10; // rpx

// invalid 表示「这道题没有记录到可评定的作答」。
// 它不参与综合评级、不计入得分平均——没测到不等于测出差结果。
const RATING_TEXT = {
  good: "良好",
  fair: "一般",
  risk: "需关注",
  invalid: "未产生有效作答",
};
const RATING_SCORE = { good: 100, fair: 72, risk: 45, invalid: null };
const SEVERITY = { good: 0, fair: 1, risk: 2, invalid: -1 };
const UNSCORED = "invalid";

function toRandom(rng) {
  return typeof rng === "function" ? rng : Math.random;
}

function shuffle(list, rng) {
  const rand = toRandom(rng);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

function pickOne(list, rng) {
  return list[Math.floor(toRandom(rng)() * list.length)];
}

function findTrackLevel(id) {
  for (let i = 0; i < TRACK_LEVELS.length; i++) {
    if (TRACK_LEVELS[i].id === id) return TRACK_LEVELS[i];
  }
  return TRACK_LEVELS[0];
}

// ---------------- 出题 ----------------

function buildGridItem(config, rng) {
  const total = config.rows * config.cols;
  const values = [];
  for (let i = 1; i <= total; i++) values.push(i);
  shuffle(values, rng);

  const cells = values.map(function (value, index) {
    return { id: index, v: value, done: false };
  });
  const cellSize = Math.floor(
    (GRID_WIDTH - CELL_GAP * config.cols) / config.cols
  );

  return {
    cells: cells,
    total: total,
    rows: config.rows,
    cols: config.cols,
    cellSize: cellSize,
    fontSize: config.fontSize,
  };
}

function buildEnhancedItem(config, rng) {
  const task = buildTask(
    { count: config.count, fontSize: config.fontSize },
    rng
  );
  return {
    items: task.items,
    sequence: task.sequence,
    total: task.items.length,
    height: task.height,
    fontSize: config.fontSize,
  };
}

function buildTrackItem(config) {
  const base = findTrackLevel(config.levelId);
  const level = Object.assign({}, base);
  // 默认沿用专业模式该关卡的时长；只有显式传入 durationMs 时才覆盖。
  if (config.durationMs != null) level.durationMs = config.durationMs;
  return { level: level };
}

function buildMirrorItem(config, rng, module) {
  // 倒序 / 镜像是两个独立模块，题型由模块配置固定；
  // 未配置 mode 的旧调用（如直接测试）仍随机抽一种。
  const mode =
    module && module.mode ? module.mode : pickOne(["reverse", "mirror"], rng);
  return {
    trial: buildMirrorTrial(config.digits, mode, rng, 0),
  };
}

function buildFigureItem(config, rng) {
  const relation = pickOne(config.relations, rng);
  const level = {
    id: "QT",
    name: "连续测试",
    trials: 1,
    categories: config.categories,
    relations: {},
  };
  level.relations[relation] = 1;
  return {
    trial: buildFigureTrials(level, rng)[0],
  };
}

function buildGlyphItem(config, rng) {
  const instruction = pickOne(["same", "mirror"], rng);
  const pool = pickOne(config.pools, rng);
  return {
    trial: buildGlyphTrial(
      { options: config.options },
      instruction,
      pool,
      rng,
      0
    ),
  };
}

function cueFor(type, data) {
  if (type === "digit-read") return "按 1 → 2 → 3… 顺序点";
  if (type === "digit-read-enhanced") return "从小到大点数字";
  if (type === "track-click") return "点中目标数字，不要停";
  if (type === "digit-mirror") return "选出正确读法";
  if (type === "figure-mirror") return "右图是左图的左右镜像吗？";
  if (type === "glyph-mirror" && data && data.trial) {
    return data.trial.instructionText + " · " + data.trial.rule;
  }
  return "";
}

// 每个模块的出题器。新增模块时，在 quick-test-config.js 的 MODULES 中加一项，
// 并在这里补一个同类型的出题器即可；题量与页面进度会自动跟着模块列表变化。
const ITEM_BUILDERS = {
  "digit-read": function (difficulty, rng) {
    return buildGridItem(difficulty.digitRead, rng);
  },
  "digit-read-enhanced": function (difficulty, rng) {
    return buildEnhancedItem(difficulty.enhanced, rng);
  },
  "track-click": function (difficulty) {
    return buildTrackItem(difficulty.track);
  },
  "digit-mirror": function (difficulty, rng, module) {
    return buildMirrorItem(difficulty.mirror, rng, module);
  },
  "figure-mirror": function (difficulty, rng) {
    return buildFigureItem(difficulty.figure, rng);
  },
  "glyph-mirror": function (difficulty, rng) {
    return buildGlyphItem(difficulty.glyph, rng);
  },
};

// 一次连续测试的完整题目计划。每个模块的题量由 MODULES[].questions 决定，
// 模块内的多道题连续出现，最后按整场测试的题目顺序统一编号。
function buildSession(difficulty, rng) {
  if (!difficulty) throw new Error("缺少难度配置");
  const random = toRandom(rng);
  const items = [];

  MODULES.forEach(function (module, moduleIndex) {
    const builder = ITEM_BUILDERS[module.type];
    if (!builder) {
      throw new Error("连续测试缺少模块出题器：" + module.type);
    }

    const total = module.questions || 1;
    for (let questionIndex = 0; questionIndex < total; questionIndex++) {
      const data = builder(difficulty, random, module);
      items.push({
        index: items.length,
        moduleIndex: moduleIndex,
        type: module.type,
        title: module.title,
        short: module.short,
        // 模块级题型（倒序 / 镜像）；其他模块为 null
        moduleMode: module.mode || null,
        questionIndex: questionIndex,
        questionTotal: total,
        cue: cueFor(module.type, data),
        data: data,
      });
    }
  });

  return {
    difficultyId: difficulty.id,
    difficultyName: difficulty.name,
    items: items,
  };
}

// 把题目计划折叠成「按模块分组的站点」：同一 moduleIndex 的多道题共用一个
// 站点，count 记录该模块的题量（页面上标 ×N）。currentIndex 是当前正在
// 作答的题目下标；传 items.length 表示整场已结束（全部站点完成）。
// 进度装置的四处构造点都调用本函数，不要再各自推导，否则多题模块会错位。
function buildStations(items, currentIndex) {
  const list = items || [];
  const stations = [];

  list.forEach(function (item, index) {
    const last = stations[stations.length - 1];
    if (!last || last.moduleIndex !== item.moduleIndex) {
      stations.push({
        // 同一题型可能拆成多个模块（倒序 / 镜像），站点 id 必须唯一
        id: item.type + ":" + item.moduleIndex,
        moduleIndex: item.moduleIndex,
        title: item.title,
        short: item.short,
        count: 0,
        firstIndex: index,
        lastIndex: index,
        state: "pending",
      });
    }
    const station = stations[stations.length - 1];
    station.count += 1;
    station.lastIndex = index;
  });

  const at = typeof currentIndex === "number" ? currentIndex : 0;
  stations.forEach(function (station) {
    if (at >= list.length || at > station.lastIndex) {
      station.state = "done";
    } else if (at >= station.firstIndex) {
      station.state = "current";
    }
  });

  return stations;
}

// ---------------- 评分 ----------------

function rateAtMost(value, good, fair) {
  if (value == null || !isFinite(value)) return "risk";
  if (value <= good) return "good";
  if (value <= fair) return "fair";
  return "risk";
}

function worstLevel(levels) {
  return levels.reduce(function (acc, cur) {
    return SEVERITY[cur] > SEVERITY[acc] ? cur : acc;
  }, "good");
}

function fmtSec(ms) {
  if (ms == null || !isFinite(ms)) return "—";
  return (ms / 1000).toFixed(1) + " s";
}

function fmtPct(ratio) {
  if (ratio == null || !isFinite(ratio)) return "—";
  return Math.round(ratio * 100) + "%";
}

function ratingBlock(rating, summary, correct) {
  return {
    rating: rating,
    ratingText: RATING_TEXT[rating],
    score: RATING_SCORE[rating],
    summary: summary,
    correct: correct == null ? null : !!correct,
  };
}

// 把单题原始结果转成结果页可直接展示的摘要与评级。
function describeItem(result, difficulty) {
  const data = result.data || {};

  // 跳关时未作答的题：必须如实标成「未作答」，不能默认成完成或需关注。
  // 它和「有作答但没测到」（invalid）是两种不同的缺失。
  if (result.skipped) {
    return {
      rating: UNSCORED,
      ratingText: "未作答",
      score: null,
      summary: "跳过，未作答",
      correct: null,
    };
  }

  if (result.type === "digit-read") {
    const speed = rateAtMost(data.perCell, 1000, 1800);
    const accuracy = rateAtMost(data.errorCount, 0, 2);
    const rating = worstLevel([speed, accuracy]);
    return ratingBlock(
      rating,
      "用时 " +
        fmtSec(data.totalTime) +
        " · 错误 " +
        (data.errorCount || 0) +
        " 次",
      null
    );
  }

  if (result.type === "digit-read-enhanced") {
    const errorRate =
      data.totalItems > 0 ? (data.errorCount / data.totalItems) * 100 : 100;
    const speed = rateAtMost(data.perItem, 900, 1700);
    const accuracy = rateAtMost(errorRate, 3, 8);
    const rating = worstLevel([speed, accuracy]);
    return ratingBlock(
      rating,
      "用时 " +
        fmtSec(data.totalTime) +
        " · 正确率 " +
        fmtPct(data.accuracy),
      null
    );
  }

  if (result.type === "track-click") {
    const total = (data.hits || 0) + (data.misses || 0);
    if (total === 0) {
      // 一次有效点击都没有：这题没测出结果，不能当成「100% 脱靶」判需关注
      return ratingBlock(
        UNSCORED,
        "未记录到有效点击 · 用时 " + fmtSec(result.durationMs),
        null
      );
    }
    const missRate = ((data.misses || 0) / total) * 100;
    const rating = rateAtMost(missRate, 5, 15);
    let summary =
      "命中 " +
      (data.hits || 0) +
      " 次 · 脱靶 " +
      (data.misses || 0) +
      " 次 · 用时 " +
      fmtSec(result.durationMs);
    if (data.interruptionCount > 0) {
      summary += " · 中断 " + data.interruptionCount + " 次";
    }
    return ratingBlock(rating, summary, null);
  }

  if (
    result.type === "digit-mirror" ||
    result.type === "figure-mirror" ||
    result.type === "glyph-mirror"
  ) {
    const correct = !!data.correct;
    return ratingBlock(
      correct ? "good" : "risk",
      (correct ? "判断正确" : "判断错误") +
        " · 反应 " +
        fmtSec(data.rtMs),
      correct
    );
  }

  return ratingBlock("fair", "已完成", null);
}

function average(list) {
  if (!list.length) return 0;
  let sum = 0;
  for (let i = 0; i < list.length; i++) sum += list[i];
  return sum / list.length;
}

// 汇总全部题目结果。results 按题目顺序传入，每项形如
// { type, durationMs, data }，data 为各题型自己的原始记录。
function buildQuickResult(results, difficulty, meta) {
  const list = results || [];
  const info = meta || {};
  const finishedAt = info.finishedAt || Date.now();
  const startedAt = info.startedAt || null;
  // 演示 / 等待时间不计入整场用时（单题计时由页面在刺激呈现后才开始）
  const pausedMs = Math.max(0, info.pausedMs || 0);

  const items = list.map(function (result, index) {
    const desc = describeItem(result, difficulty);
    const questionTotal = result.questionTotal || 1;
    const questionIndex = result.questionIndex || 0;
    return {
      index: index + 1,
      type: result.type,
      title: result.title || "",
      questionIndex: questionIndex,
      questionTotal: questionTotal,
      questionLabel:
        questionTotal > 1
          ? " · 第 " + (questionIndex + 1) + " / " + questionTotal + " 题"
          : "",
      durationMs: result.durationMs == null ? null : result.durationMs,
      skipped: !!result.skipped,
      rating: desc.rating,
      ratingText: desc.ratingText,
      score: desc.score,
      summary: desc.summary,
      correct: desc.correct,
    };
  });

  // 未产生有效作答的题目不参与综合评级，也不拉低得分平均值
  const scored = items.filter(function (item) {
    return item.rating !== UNSCORED;
  });
  // 跳关留下的「未作答」与「有作答但没测到」分开计数：
  // 前者是没做，后者是做了但记录无效，结果页的说明不同。
  const skippedCount = items.filter(function (item) {
    return item.skipped;
  }).length;
  const invalidCount = items.length - scored.length - skippedCount;
  const completedCount = items.length - skippedCount;

  const overall = scored.length
    ? worstLevel(
        scored.map(function (item) {
          return item.rating;
        })
      )
    : items.length
      ? UNSCORED
      : "risk";
  const choiceItems = items.filter(function (item) {
    return item.correct != null;
  });

  return {
    mode: "quick-test",
    difficultyId: difficulty ? difficulty.id : "",
    difficultyName: difficulty ? difficulty.name : "",
    total: items.length,
    items: items,
    correctCount: choiceItems.filter(function (item) {
      return item.correct;
    }).length,
    choiceTotal: choiceItems.length,
    invalidCount: invalidCount,
    skippedCount: skippedCount,
    completedCount: completedCount,
    overall: overall,
    overallText: RATING_TEXT[overall],
    score: scored.length
      ? Math.round(
          average(
            scored.map(function (item) {
              return item.score;
            })
          )
        )
      : null,
    durationMs:
      startedAt != null ? Math.max(0, finishedAt - startedAt - pausedMs) : null,
    startedAt: startedAt,
    finishedAt: finishedAt,
  };
}

module.exports = {
  GRID_WIDTH,
  CELL_GAP,
  RATING_TEXT,
  buildSession,
  buildStations,
  describeItem,
  buildQuickResult,
};
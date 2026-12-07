// utils/glyph-mirror-engine.js
// 镜像数字 / 字母匹配：出题与结果统计（纯函数，可在 Node 中直接测试）。
//
// 每题包含一个正像标准字符和 4 / 6 个候选。候选由字符与是否左右翻转共同决定，
// 只按指令放置一个正确项：
// - 找正像：正确项 = 标准正像；干扰项含标准镜像和多个相似正像；
// - 找镜像：正确项 = 标准镜像；干扰项含标准正像和正像 / 镜像相似字符。
// 由于字符池不含「镜像后等于另一个标准字符」的字符，每题都有唯一解。

const {
  INSTRUCTIONS,
  INSTRUCTION_ORDER,
  GLYPH_POOLS,
  POOL_TEXT,
  CONFUSABLE,
  ERROR_ORDER,
} = require("./glyph-mirror-config");

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

function randomInt(max, rng) {
  return Math.floor(rng() * max);
}

function candidateKey(char, mirrored) {
  return char + (mirrored ? ":m" : ":n");
}

function candidateText(char, mirrored) {
  return (mirrored ? "镜像 " : "正像 ") + char;
}

// 混合指令时两种指令尽量均分；单指令时全部使用该指令。
function buildInstructionPlan(level, instructionMode, rng) {
  const random = typeof rng === "function" ? rng : Math.random;

  if (instructionMode !== "mixed") {
    if (!INSTRUCTIONS[instructionMode]) {
      throw new Error("未知指令：" + instructionMode);
    }
    const list = [];
    for (let i = 0; i < level.trials; i++) list.push(instructionMode);
    return list;
  }

  const list = [];
  for (let i = 0; i < level.trials; i++) {
    list.push(INSTRUCTION_ORDER[i % INSTRUCTION_ORDER.length]);
  }
  return shuffle(list, random);
}

// 多字符池关卡中让数字与字母尽量均衡。
function buildPoolPlan(level, rng) {
  const random = typeof rng === "function" ? rng : Math.random;
  const list = [];
  for (let i = 0; i < level.trials; i++) {
    list.push(level.pools[i % level.pools.length]);
  }
  return shuffle(list, random);
}

function pickTarget(pool, rng, avoid) {
  const chars = GLYPH_POOLS[pool] || [];
  if (!chars.length) throw new Error("字符池为空：" + pool);
  const candidates = chars.filter(function (char) {
    return char !== avoid;
  });
  const source = candidates.length ? candidates : chars;
  return source[randomInt(source.length, rng)];
}

// 优先选取视觉相似的字符，不足时从同一字符池补齐。
function pickFoils(target, pool, count, rng) {
  const poolChars = GLYPH_POOLS[pool] || [];
  const table = CONFUSABLE[pool] || {};
  const preferred = shuffle(
    (table[target] || []).filter(function (char) {
      return char !== target && poolChars.indexOf(char) >= 0;
    }),
    rng
  );
  const rest = shuffle(
    poolChars.filter(function (char) {
      return char !== target && preferred.indexOf(char) < 0;
    }),
    rng
  );
  const merged = preferred.concat(rest);
  if (merged.length < count) {
    throw new Error(
      "字符池 " + pool + " 不足以生成 " + count + " 个不同干扰项"
    );
  }
  return merged.slice(0, count);
}

function buildOptions(target, pool, instruction, count, rng) {
  const correctMirrored = INSTRUCTIONS[instruction].correctMirrored;
  const options = [];
  const seen = {};

  function add(char, mirrored, relation) {
    const key = candidateKey(char, mirrored);
    if (seen[key]) return;
    seen[key] = true;
    options.push({
      char: char,
      mirrored: !!mirrored,
      relation: relation,
      text: candidateText(char, mirrored),
    });
  }

  add(target, correctMirrored, "correct");

  if (instruction === "mirror") {
    // 找镜像：放入标准正像作为最强干扰，其余相似字符正像 / 镜像各半。
    add(target, !correctMirrored, "normalTrap");
    pickFoils(target, pool, count - 2, rng).forEach(function (char, index) {
      add(char, index % 2 === 1, "foil");
    });
  } else {
    // 找正像：放入标准镜像作为干扰，其余为相似字符的正像，考察字符身份辨别。
    add(target, !correctMirrored, "mirrorTrap");
    pickFoils(target, pool, count - 2, rng).forEach(function (char) {
      add(char, false, "foil");
    });
  }

  if (options.length !== count) {
    throw new Error(
      "候选数不足：期望 " + count + "，实际 " + options.length
    );
  }

  const shuffled = shuffle(options, rng);
  let correctIndex = -1;
  shuffled.forEach(function (option, index) {
    option.id = index;
    if (option.relation === "correct") correctIndex = index;
  });

  return {
    options: shuffled,
    correctIndex: correctIndex,
  };
}

function buildTrial(level, instruction, pool, rng, index, avoid) {
  const target = pickTarget(pool, rng, avoid);
  const built = buildOptions(target, pool, instruction, level.options, rng);
  const info = INSTRUCTIONS[instruction];

  return {
    index: index,
    instruction: instruction,
    instructionText: info.name,
    prompt: info.prompt,
    rule: info.rule,
    relationText: info.relationText,
    target: target,
    pool: pool,
    poolText: POOL_TEXT[pool] || "",
    options: built.options,
    correctIndex: built.correctIndex,
  };
}

function buildTrials(level, instructionMode, rng) {
  const random = typeof rng === "function" ? rng : Math.random;
  const mode = instructionMode || "mixed";
  const instructions = buildInstructionPlan(level, mode, random);
  const pools = buildPoolPlan(level, random);
  const trials = [];
  let lastTarget = "";

  instructions.forEach(function (instruction, index) {
    const trial = buildTrial(
      level,
      instruction,
      pools[index],
      random,
      index,
      lastTarget
    );
    lastTarget = trial.target;
    trials.push(trial);
  });

  return trials;
}

function classifyError(trial, chosen) {
  const correctMirrored = INSTRUCTIONS[trial.instruction].correctMirrored;
  if (chosen.char === trial.target) {
    if (chosen.mirrored === correctMirrored) return null;
    return chosen.mirrored ? "mirrorChosen" : "normalChosen";
  }
  return "identity";
}

function average(list) {
  if (!list.length) return null;
  let sum = 0;
  for (let i = 0; i < list.length; i++) sum += list[i];
  return sum / list.length;
}

function median(list) {
  if (!list.length) return null;
  const sorted = list.slice().sort(function (a, b) {
    return a - b;
  });
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function stdDev(list) {
  const avg = average(list);
  if (avg == null) return null;
  let sum = 0;
  for (let i = 0; i < list.length; i++) {
    sum += (list[i] - avg) * (list[i] - avg);
  }
  return Math.sqrt(sum / list.length);
}

function roundMs(value) {
  return value == null ? null : Math.round(value);
}

function rtListOf(list) {
  return list
    .map(function (item) {
      return item.rtMs;
    })
    .filter(function (value) {
      return value != null && isFinite(value);
    });
}

function statBlock(list) {
  const correct = list.filter(function (item) {
    return item.correct;
  }).length;
  return {
    total: list.length,
    correct: correct,
    accuracy: list.length ? correct / list.length : null,
    meanRtMs: roundMs(average(rtListOf(list))),
  };
}

function computeReport(answers, meta) {
  const list = (answers || []).slice();
  const total = list.length;
  const correctCount = list.filter(function (item) {
    return item.correct;
  }).length;
  const allRt = rtListOf(list);
  const correctRt = rtListOf(
    list.filter(function (item) {
      return item.correct;
    })
  );
  const meanRtMs = roundMs(average(allRt));
  const stdRtMs = roundMs(stdDev(allRt));

  const errorTypes = {};
  ERROR_ORDER.forEach(function (type) {
    errorTypes[type] = 0;
  });
  list.forEach(function (item) {
    if (item.correct) return;
    const type = item.errorType || "identity";
    if (errorTypes[type] == null) errorTypes[type] = 0;
    errorTypes[type] += 1;
  });

  const instructionStats = INSTRUCTION_ORDER.map(function (id) {
    const items = list.filter(function (item) {
      return item.instruction === id;
    });
    return Object.assign(
      {
        id: id,
        name: INSTRUCTIONS[id].name,
      },
      statBlock(items)
    );
  });

  const poolStats = ["digit", "letter"]
    .map(function (pool) {
      const items = list.filter(function (item) {
        return item.pool === pool;
      });
      if (!items.length) return null;
      return Object.assign(
        {
          pool: pool,
          poolText: POOL_TEXT[pool] || pool,
        },
        statBlock(items)
      );
    })
    .filter(Boolean);

  const info = meta || {};
  const durationMs =
    info.startedAt && info.finishedAt
      ? Math.max(0, info.finishedAt - info.startedAt)
      : null;

  return {
    totalTrials: total,
    correctCount: correctCount,
    errorCount: total - correctCount,
    accuracy: total ? correctCount / total : 0,
    meanRtMs: meanRtMs,
    medianRtMs: roundMs(median(allRt)),
    stdRtMs: stdRtMs,
    rtCv: meanRtMs && stdRtMs != null ? stdRtMs / meanRtMs : null,
    meanCorrectRtMs: roundMs(average(correctRt)),
    errorTypes: errorTypes,
    instructionStats: instructionStats,
    poolStats: poolStats,
    durationMs: durationMs,
    trials: list.map(function (item, index) {
      const chosen = item.chosen || {};
      return {
        index: index + 1,
        instruction: item.instruction,
        instructionText: INSTRUCTIONS[item.instruction]
          ? INSTRUCTIONS[item.instruction].name
          : "",
        target: item.target,
        pool: item.pool,
        poolText: POOL_TEXT[item.pool] || "",
        correctText:
          item.correctText ||
          candidateText(
            item.target,
            INSTRUCTIONS[item.instruction]
              ? INSTRUCTIONS[item.instruction].correctMirrored
              : false
          ),
        chosenText: chosen.text || candidateText(chosen.char, chosen.mirrored),
        chosenChar: chosen.char || "",
        chosenMirrored: !!chosen.mirrored,
        correct: !!item.correct,
        errorType: item.errorType || null,
        rtMs: item.rtMs == null ? null : Math.round(item.rtMs),
      };
    }),
  };
}

module.exports = {
  buildInstructionPlan,
  buildTrials,
  buildTrial,
  classifyError,
  computeReport,
  candidateKey,
  candidateText,
};
// utils/mirror-engine.js
// 倒序 / 镜像数字阅读：题目生成与结果统计（纯函数，可在 Node 中直接测试）。
//
// 出题方式：
// - 倒序题：屏幕呈现目标数字串的逆序，正确选项为目标数字串；
// - 镜像题：屏幕呈现左右翻转（CSS scaleX(-1)）的目标数字串，正确选项仍为目标数字串。
// 每题的 3 个干扰项分别对应一种错误类型：
// - 顺序颠倒：整串直接逆序（看到什么就读什么）；
// - 左右混淆：把数字串左右两半对调；
// - 镜像误判：把其中的 2/5、6/9 等镜像对数字读反。

const {
  DIGIT_POOL,
  MIRROR_PAIRS,
  MODE_TEXT,
  TASK_TEXT,
  PROMPTS,
} = require("./mirror-config");

function reverseText(text) {
  return String(text).split("").reverse().join("");
}

// 左右两半对调，用于构造「左右混淆」干扰项
function halfSwap(text) {
  const cut = Math.floor(text.length / 2);
  return text.slice(cut) + text.slice(0, cut);
}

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

// 保证目标串中至少含有一个可镜像配对的数字，使「镜像误判」干扰项一定可构造
function ensureMirrorAnchor(digits, rng) {
  for (let i = 0; i < digits.length; i++) {
    if (MIRROR_PAIRS[digits[i]]) return;
  }
  const candidates = Object.keys(MIRROR_PAIRS).filter(function (digit) {
    return digits.indexOf(digit) < 0;
  });
  if (!candidates.length) return;
  const pos = randomInt(digits.length, rng);
  digits[pos] = candidates[randomInt(candidates.length, rng)];
}

function makeTarget(length, rng) {
  const digits = shuffle(DIGIT_POOL.split(""), rng).slice(0, length);
  ensureMirrorAnchor(digits, rng);
  return digits.join("");
}

// 枚举所有「把镜像对数字读反」的候选串（先单个替换，再两个同时替换）
function mirrorCandidates(text) {
  const positions = [];
  for (let i = 0; i < text.length; i++) {
    if (MIRROR_PAIRS[text[i]]) positions.push(i);
  }

  const result = [];
  positions.forEach(function (pos) {
    const chars = text.split("");
    chars[pos] = MIRROR_PAIRS[chars[pos]];
    result.push(chars.join(""));
  });

  for (let a = 0; a < positions.length; a++) {
    for (let b = a + 1; b < positions.length; b++) {
      const chars = text.split("");
      chars[positions[a]] = MIRROR_PAIRS[chars[positions[a]]];
      chars[positions[b]] = MIRROR_PAIRS[chars[positions[b]]];
      result.push(chars.join(""));
    }
  }
  return result;
}

function buildOptionSet(target, rng) {
  const options = [{ text: target, type: "correct" }];
  const seen = {};
  seen[target] = true;

  function push(text, type) {
    if (!text || seen[text]) return false;
    seen[text] = true;
    options.push({ text: text, type: type });
    return true;
  }

  push(reverseText(target), "order");
  push(halfSwap(target), "leftRight");

  const candidates = shuffle(mirrorCandidates(target), rng);
  for (let i = 0; i < candidates.length; i++) {
    if (push(candidates[i], "mirror")) break;
  }

  return options;
}

function buildTrial(length, mode, rng, index) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const target = makeTarget(length, rng);
    const optionSet = buildOptionSet(target, rng);
    if (optionSet.length !== 4) continue;

    const options = shuffle(optionSet.slice(), rng);
    let correctIndex = -1;
    for (let i = 0; i < options.length; i++) {
      if (options[i].type === "correct") {
        correctIndex = i;
        break;
      }
    }

    return {
      index: index,
      mode: mode,
      modeText: MODE_TEXT[mode],
      taskText: TASK_TEXT[mode],
      prompt: PROMPTS[mode],
      target: target,
      display: mode === "mirror" ? target : reverseText(target),
      mirrored: mode === "mirror",
      options: options,
      correctIndex: correctIndex,
    };
  }
  throw new Error("倒序/镜像题目生成失败：无法生成四个互不相同的选项");
}

function buildTrials(level, rng) {
  const random = typeof rng === "function" ? rng : Math.random;
  const count = level.trials;
  const half = Math.floor(count / 2);
  const modes = [];

  for (let i = 0; i < count; i++) {
    modes.push(i < half ? "reverse" : "mirror");
  }
  shuffle(modes, random);

  return modes.map(function (mode, index) {
    return buildTrial(level.digits, mode, random, index);
  });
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

function modeStats(list, mode) {
  const items = list.filter(function (item) {
    return item.mode === mode;
  });
  const correct = items.filter(function (item) {
    return item.correct;
  }).length;
  const rtList = items
    .map(function (item) {
      return item.rtMs;
    })
    .filter(function (value) {
      return value != null && isFinite(value);
    });

  return {
    total: items.length,
    correct: correct,
    accuracy: items.length ? correct / items.length : null,
    meanRtMs: roundMs(average(rtList)),
  };
}

function computeReport(answers, meta) {
  const list = (answers || []).slice();
  const total = list.length;
  const correctCount = list.filter(function (item) {
    return item.correct;
  }).length;
  const rtList = list
    .map(function (item) {
      return item.rtMs;
    })
    .filter(function (value) {
      return value != null && isFinite(value);
    });
  const correctRtList = list
    .filter(function (item) {
      return item.correct;
    })
    .map(function (item) {
      return item.rtMs;
    })
    .filter(function (value) {
      return value != null && isFinite(value);
    });

  const errorTypes = { order: 0, leftRight: 0, mirror: 0 };
  list.forEach(function (item) {
    if (item.correct || !item.chosenType) return;
    if (errorTypes[item.chosenType] != null) {
      errorTypes[item.chosenType] += 1;
    }
  });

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
    meanRtMs: roundMs(average(rtList)),
    medianRtMs: roundMs(median(rtList)),
    stdRtMs: roundMs(stdDev(rtList)),
    meanCorrectRtMs: roundMs(average(correctRtList)),
    reverseStats: modeStats(list, "reverse"),
    mirrorStats: modeStats(list, "mirror"),
    errorTypes: errorTypes,
    durationMs: durationMs,
    trials: list.map(function (item, index) {
      return {
        index: index + 1,
        mode: item.mode,
        modeText: MODE_TEXT[item.mode] || "",
        target: item.target,
        display: item.display,
        chosenText: item.chosenText,
        chosenType: item.chosenType || null,
        correct: !!item.correct,
        rtMs: item.rtMs == null ? null : Math.round(item.rtMs),
      };
    }),
  };
}

module.exports = {
  reverseText,
  halfSwap,
  mirrorCandidates,
  buildTrial,
  buildTrials,
  computeReport,
};
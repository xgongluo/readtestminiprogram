// utils/figure-engine.js
// 镜像图形判断：出题与结果统计（纯函数，可在 Node 中直接测试）。
//
// 每题的左侧图形固定为正方向，右侧图形按 relation 变换：
// - mirrorX：左右镜像（正确答案「是」）
// - same：完全相同（正确答案「否」）
// - mirrorY：上下翻转（正确答案「否」，考察翻转轴混淆）
// - rotate180：旋转 180°（正确答案「否」，考察旋转误判）
// 左右镜像题恰好占一半，保证「是 / 否」按键比例平衡。

const {
  FIGURES,
  CATEGORY_TEXT,
  CATEGORY_ORDER,
  RELATION_TEXT,
  ANSWER_TEXT,
  ERROR_TEXT,
  PROMPT,
  getFigure,
} = require("./figure-config");
const { isLeftRightAmbiguous } = require("./figure-symmetry");

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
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

// 按关卡的关系配比生成一组打乱后的 relation
function buildRelations(level, rng) {
  const plan = level.relations || {};
  const relations = [];
  Object.keys(plan).forEach(function (relation) {
    const count = plan[relation] || 0;
    for (let i = 0; i < count; i++) relations.push(relation);
  });
  if (relations.length !== level.trials) {
    throw new Error(
      "关卡 " + level.id + " 的关系配比与题量不一致：" + relations.length
    );
  }
  return shuffle(relations, rng);
}

// 可取用的图形池：剔除左右对称、镜像后与原图一样的图形。
// 否则「左右镜像」与「相同」两种题呈现的图像完全一致，题目没有唯一答案。
function figurePoolOf(category) {
  return FIGURES.filter(function (figure) {
    return figure.category === category && !isLeftRightAmbiguous(figure);
  });
}

// 各分类平均取题，保证难度过渡；分类内随机且同一关不重复
function pickFigures(categories, count, rng) {
  const groups = categories
    .map(function (category) {
      return {
        category: category,
        pool: shuffle(figurePoolOf(category), rng),
      };
    })
    .filter(function (group) {
      return group.pool.length > 0;
    });

  if (!groups.length) throw new Error("图形分类为空或图形数量不足");

  const result = [];
  const base = Math.floor(count / groups.length);
  let extra = count % groups.length;

  groups.forEach(function (group) {
    let need = base + (extra > 0 ? 1 : 0);
    if (extra > 0) extra -= 1;
    while (need > 0 && result.length < count) {
      if (!group.pool.length) {
        // 分类图形不足时循环使用，避免与前一张相同
        group.pool = shuffle(figurePoolOf(group.category), rng);
        const last = result[result.length - 1];
        if (group.pool.length > 1 && last && group.pool[0].id === last.id) {
          group.pool.push(group.pool.shift());
        }
      }
      result.push(group.pool.shift());
      need -= 1;
    }
  });

  return result;
}

function classifyError(relation, chosenAnswer) {
  if (relation === "mirrorX" && chosenAnswer === "no") return "leftRight";
  if (relation !== "mirrorX" && chosenAnswer === "yes") {
    if (relation === "same") return "falseMirror";
    if (relation === "mirrorY") return "axis";
    if (relation === "rotate180") return "rotation";
    return "other";
  }
  return null;
}

function buildTrial(figure, relation, index) {
  const isMirror = relation === "mirrorX";
  const correctAnswer = isMirror ? "yes" : "no";
  return {
    index: index,
    figureId: figure.id,
    figureName: figure.name,
    category: figure.category,
    categoryText: CATEGORY_TEXT[figure.category] || "",
    relation: relation,
    relationText: RELATION_TEXT[relation] || "",
    isMirror: isMirror,
    correctAnswer: correctAnswer,
    correctAnswerText: ANSWER_TEXT[correctAnswer],
    prompt: PROMPT,
  };
}

function buildTrials(level, rng) {
  const random = typeof rng === "function" ? rng : Math.random;
  const figures = pickFigures(level.categories, level.trials, random);
  const relations = buildRelations(level, random);

  return figures.map(function (figure, index) {
    return buildTrial(figure, relations[index], index);
  });
}

function relationStats(list, mirror) {
  const items = list.filter(function (item) {
    return !!item.isMirror === mirror;
  });
  const correct = items.filter(function (item) {
    return item.correct;
  }).length;
  return {
    total: items.length,
    correct: correct,
    accuracy: items.length ? correct / items.length : null,
    meanRtMs: roundMs(average(rtListOf(items))),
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

  const errorTypes = {
    leftRight: 0,
    falseMirror: 0,
    axis: 0,
    rotation: 0,
    other: 0,
  };

  list.forEach(function (item) {
    if (item.correct) return;
    const type =
      item.errorType || classifyError(item.relation, item.chosenAnswer) || "other";
    if (errorTypes[type] == null) errorTypes[type] = 0;
    errorTypes[type] += 1;
  });

  const mirror = relationStats(list, true);
  const nonMirror = relationStats(list, false);
  const missMirror = list.filter(function (item) {
    return item.isMirror && !item.correct && item.chosenAnswer === "no";
  }).length;
  const falseAlarm = list.filter(function (item) {
    return !item.isMirror && !item.correct && item.chosenAnswer === "yes";
  }).length;

  const categoryStats = CATEGORY_ORDER.map(function (category) {
    const items = list.filter(function (item) {
      return item.category === category;
    });
    if (!items.length) return null;
    const correct = items.filter(function (item) {
      return item.correct;
    }).length;
    return {
      category: category,
      categoryText: CATEGORY_TEXT[category] || category,
      total: items.length,
      correct: correct,
      accuracy: correct / items.length,
      meanRtMs: roundMs(average(rtListOf(items))),
    };
  }).filter(Boolean);

  const info = meta || {};
  const durationMs =
    info.startedAt && info.finishedAt
      ? Math.max(0, info.finishedAt - info.startedAt)
      : null;

  const mean = average(allRt);

  return {
    totalTrials: total,
    correctCount: correctCount,
    errorCount: total - correctCount,
    accuracy: total ? correctCount / total : 0,
    meanRtMs: meanRtMs,
    medianRtMs: roundMs(median(allRt)),
    stdRtMs: stdRtMs,
    rtCv: mean && stdRtMs != null ? stdRtMs / mean : null,
    meanCorrectRtMs: roundMs(average(correctRt)),
    leftRightConfusionRate: mirror.total ? missMirror / mirror.total : null,
    falseMirrorRate: nonMirror.total ? falseAlarm / nonMirror.total : null,
    errorTypes: errorTypes,
    mirrorStats: mirror,
    nonMirrorStats: nonMirror,
    categoryStats: categoryStats,
    durationMs: durationMs,
    trials: list.map(function (item, index) {
      return {
        index: index + 1,
        figureId: item.figureId || "",
        figureName: item.figureName || "",
        category: item.category || "",
        categoryText: item.categoryText || "",
        relation: item.relation,
        relationText: item.relationText || "",
        isMirror: !!item.isMirror,
        correctAnswer: item.correctAnswer,
        chosenAnswer: item.chosenAnswer,
        correct: !!item.correct,
        errorType: item.errorType || null,
        rtMs: item.rtMs == null ? null : Math.round(item.rtMs),
      };
    }),
  };
}

module.exports = {
  buildRelations,
  buildTrial,
  buildTrials,
  classifyError,
  computeReport,
  getFigure,
  ERROR_TEXT,
};
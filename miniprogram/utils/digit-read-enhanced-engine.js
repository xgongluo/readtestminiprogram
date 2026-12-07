// utils/digit-read-enhanced-engine.js
// 增强版数字阅读：出题、不规则排版与结果统计。
//
// 屏幕上的数字由 0–9 随机组成，每个 1–3 位（取值小于 1000），位置完全打乱。
// 受试者按数值从小到大（0 → 1 → … → 999）依次点出当前最小的未读数字；
// 点到更大的数字记为跳读，点到更小的数字记为回读，用于评估阅读速度与准确性。

const GRID_WIDTH = 702; // rpx，对应页面左右各 24rpx 内边距
const STAGE_PADDING = 16; // rpx，题目区上下留白
const ROW_RESERVED = 8; // rpx，为行内抖动预留的右侧安全边距

function toRandom(rng) {
  return typeof rng === "function" ? rng : Math.random;
}

function shuffle(list, rand) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const temp = list[i];
    list[i] = list[j];
    list[j] = temp;
  }
  return list;
}

// 在 [min, max] 内不重复抽取 count 个数
function sampleRange(min, max, count, rand) {
  const pool = [];
  for (let value = min; value <= max; value++) pool.push(value);
  shuffle(pool, rand);
  return pool.slice(0, count);
}

// 生成互不重复的数字：数量多时保留少量一位、两位数字，其余为三位数
function pickValues(count, rand) {
  const n1 = Math.min(count, Math.max(1, Math.round(count * 0.2)), 10);
  const remain = count - n1;
  const n2 = Math.min(remain, Math.max(1, Math.round(count * 0.3)), 90);
  const n3 = count - n1 - n2;

  const values = sampleRange(0, 9, n1, rand)
    .concat(sampleRange(10, 99, n2, rand))
    .concat(sampleRange(100, 999, n3, rand));

  return shuffle(values, rand);
}

// 估算数字在屏幕上的宽度（rpx），用于不规则排版
function measureText(text, fontSize) {
  const charWidth = fontSize * 0.6;
  return Math.max(text.length * charWidth + 10, fontSize * 0.9);
}

// 把数字在屏幕上排成宽窄不一的若干行，位置与数值大小无关
function layoutItems(items, level, rand) {
  const fontSize = level.fontSize;
  const rowHeight = Math.round(fontSize * 1.6 + Math.max(6, fontSize * 0.25));
  const rows = [];

  items.forEach(function (item) {
    item.width = Math.round(measureText(item.text, fontSize));
    item.height = Math.round(fontSize * 1.35);

    let row = rows.length ? rows[rows.length - 1] : null;
    let gap = row && row.items.length
      ? Math.round(fontSize * 0.42 + rand() * fontSize * 0.55)
      : 0;

    if (
      row &&
      row.items.length &&
      row.width + gap + item.width > GRID_WIDTH - ROW_RESERVED
    ) {
      row = null;
      gap = 0;
    }

    if (!row) {
      row = { items: [], width: 0 };
      rows.push(row);
    }

    item.gap = gap;
    row.width += gap + item.width;
    row.items.push(item);
  });

  rows.forEach(function (row, rowIndex) {
    const room = Math.max(0, GRID_WIDTH - row.width);
    const jitter = Math.round((rand() * 2 - 1) * Math.min(14, room / 2));
    let x = Math.max(0, Math.round(room / 2) + jitter);

    row.items.forEach(function (item, colIndex) {
      x += item.gap;
      item.x = x;
      item.y =
        STAGE_PADDING +
        rowIndex * rowHeight +
        Math.round((rowHeight - item.height) / 2);
      item.row = rowIndex + 1;
      item.col = colIndex + 1;
      x += item.width;
    });
  });

  return {
    rowCount: rows.length,
    rowHeight: rowHeight,
    height: STAGE_PADDING * 2 + rows.length * rowHeight,
  };
}

// 生成一次完整任务：题目、排版，以及按数值升序排列的点击顺序
function buildTask(level, rng) {
  const rand = toRandom(rng);
  const values = pickValues(level.count, rand);

  const items = values.map(function (value, index) {
    return {
      id: index,
      value: value,
      text: String(value),
      done: false,
    };
  });

  const layout = layoutItems(items, level, rand);

  // sequence[rank] = 按数值从小到大排序后的题目 id
  const sequence = items
    .slice()
    .sort(function (a, b) {
      return a.value - b.value;
    })
    .map(function (item) {
      return item.id;
    });

  sequence.forEach(function (id, rank) {
    items[id].rank = rank;
  });

  return {
    items: items,
    sequence: sequence,
    rowCount: layout.rowCount,
    rowHeight: layout.rowHeight,
    height: layout.height,
  };
}

function mean(list) {
  if (!list.length) return 0;
  let sum = 0;
  for (let i = 0; i < list.length; i++) sum += list[i];
  return sum / list.length;
}

// 根据点读记录统计阅读速度与准确性
function computeReport(items, record) {
  const total = items.length;
  const startedAt = record.startedAt || 0;
  const finishedAt = record.finishedAt || startedAt;
  const totalTime = Math.max(0, finishedAt - startedAt);
  const taps = record.taps || 0;
  const errors = record.errors || [];
  const correctCount =
    record.correctCount != null ? record.correctCount : total;

  const intervals = (record.intervals || []).slice();
  const avgInterval = mean(intervals);
  let maxInterval = 0;
  let minInterval = 0;
  if (intervals.length) {
    maxInterval = Math.max.apply(null, intervals);
    minInterval = Math.min.apply(null, intervals);
  }

  let variance = 0;
  if (intervals.length) {
    for (let i = 0; i < intervals.length; i++) {
      variance += (intervals[i] - avgInterval) * (intervals[i] - avgInterval);
    }
    variance /= intervals.length;
  }

  let skipCount = 0;
  let regressionCount = 0;
  let skippedItems = 0;

  const errorList = errors.map(function (err) {
    const actual = items[err.idx];
    const expected = items[err.expectedIdx];
    const actualRank = actual ? actual.rank : 0;
    const expectedRank = expected ? expected.rank : 0;
    const type =
      err.type || (actualRank > expectedRank ? "skip" : "regression");

    if (type === "skip") {
      skipCount += 1;
      skippedItems += Math.max(0, actualRank - expectedRank);
    } else {
      regressionCount += 1;
    }

    return {
      index: err.idx + 1,
      row: actual ? actual.row : 0,
      col: actual ? actual.col : 0,
      actualRank: actualRank + 1,
      expectedRank: expectedRank + 1,
      expectedText: expected ? expected.text : "—",
      actualText: actual ? actual.text : "—",
      type: type,
    };
  });

  return {
    totalItems: total,
    totalTime: totalTime,
    perItem: total ? totalTime / total : 0,
    itemsPerSecond: totalTime > 0 ? total / (totalTime / 1000) : 0,
    avgInterval: avgInterval,
    maxInterval: maxInterval,
    minInterval: minInterval,
    stdInterval: Math.sqrt(variance),
    firstTapLatency:
      record.firstTapAt != null ? record.firstTapAt - startedAt : null,
    taps: taps,
    correctCount: correctCount,
    errorCount: errors.length,
    accuracy: taps > 0 ? Math.min(1, correctCount / taps) : 1,
    skipCount: skipCount,
    regressionCount: regressionCount,
    skippedItems: skippedItems,
    errorList: errorList,
    finishedAt: finishedAt,
  };
}

module.exports = {
  GRID_WIDTH,
  shuffle,
  sampleRange,
  pickValues,
  measureText,
  buildTask,
  computeReport,
};
// utils/digit-read-enhanced-engine.js
// 数字顺序阅读：出题、不规则排版与结果统计。
//
// 屏幕上的数字由 0–9 随机组成，每个 1–3 位（取值小于 1000），位置完全打乱。
// 受试者按数值从小到大（0 → 1 → … → 999）依次点出当前最小的未读数字；
// 点到更大的数字记为跳读，点到更小的数字记为回读，用于评估阅读速度与准确性。

const GRID_WIDTH = 702; // rpx，对应页面左右各 24rpx 内边距
const STAGE_PADDING = 16; // rpx，题目区上下留白
const GRID_GAP = 8; // rpx，方格之间的间距
const MIN_COLUMNS = 5;
const MAX_COLUMNS = 10;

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

// 选择列数：保证三位数在方格内放得下，同时让整体接近方形
function chooseColumns(count, fontSize) {
  const minCellWidth = measureText("999", fontSize) + 10;
  const maxByWidth = Math.max(
    1,
    Math.floor((GRID_WIDTH + GRID_GAP) / (minCellWidth + GRID_GAP))
  );
  const ideal = Math.ceil(Math.sqrt(count * 0.9));
  return Math.max(
    1,
    Math.min(MAX_COLUMNS, maxByWidth, Math.max(MIN_COLUMNS, ideal))
  );
}

// 把数字放进等大的方格中；数值与位置无关，每个格子样式统一
function layoutItems(items, level) {
  const fontSize = level.fontSize;
  const columns = chooseColumns(items.length, fontSize);
  const rows = Math.ceil(items.length / columns);
  const cellWidth = Math.floor(
    (GRID_WIDTH - GRID_GAP * (columns - 1)) / columns
  );
  const cellHeight = Math.max(
    56,
    Math.round(fontSize * 1.5),
    Math.round(cellWidth * 0.68)
  );
  const gridWidth = columns * cellWidth + GRID_GAP * (columns - 1);
  const offsetX = Math.max(0, Math.floor((GRID_WIDTH - gridWidth) / 2));

  items.forEach(function (item, index) {
    const row = Math.floor(index / columns);
    const col = index % columns;
    item.width = cellWidth;
    item.height = cellHeight;
    item.x = offsetX + col * (cellWidth + GRID_GAP);
    item.y = STAGE_PADDING + row * (cellHeight + GRID_GAP);
    item.row = row + 1;
    item.col = col + 1;
  });

  return {
    columns: columns,
    rowCount: rows,
    rowHeight: cellHeight,
    cellWidth: cellWidth,
    cellHeight: cellHeight,
    height:
      STAGE_PADDING * 2 +
      rows * cellHeight +
      Math.max(0, rows - 1) * GRID_GAP,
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

  const layout = layoutItems(items, level);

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
    columns: layout.columns,
    rowCount: layout.rowCount,
    rowHeight: layout.rowHeight,
    cellWidth: layout.cellWidth,
    cellHeight: layout.cellHeight,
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
  GRID_GAP,
  shuffle,
  sampleRange,
  pickValues,
  measureText,
  buildTask,
  computeReport,
};
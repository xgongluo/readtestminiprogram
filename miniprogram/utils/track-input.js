// utils/track-input.js
// 动态数字追踪点击的输入映射。纯函数，无小程序 API 依赖，可在 Node 中测试。
//
// 跟随模式采用「笔尖光标」：手指按住画布后，判定光标固定在手指正上方，
// 用户用光标去跟住目标数字，数字不会被手指遮住。
// 点击模式不做偏移，触点即光标。
//
// 另外提供点击手势判定 judgeTapGesture：专业模式与连续测试模式共用同一条规则，
// 避免「同一种操作在两套模式里算出不一致的命中数」。

const {
  FOLLOW_OFFSET_RATIO,
  FOLLOW_OFFSET_MIN,
  FOLLOW_OFFSET_MAX,
  TAP_MOVE_LIMIT,
  TAP_TIME_LIMIT,
} = require("./track-config");

const DEFAULT_WIDTH = 375;

// 跟随光标相对手指的垂直偏移（px），按画布 CSS 宽度缩放并夹取
function followOffsetPx(width) {
  const w =
    typeof width === "number" && isFinite(width) && width > 0
      ? width
      : DEFAULT_WIDTH;
  const raw = Math.round(w * FOLLOW_OFFSET_RATIO);
  return Math.max(FOLLOW_OFFSET_MIN, Math.min(FOLLOW_OFFSET_MAX, raw));
}

// 触点 → 光标：向上偏移 offsetY，并夹取在画布范围内（手指贴近上沿时防止光标越界）
function cursorFromTouch(point, offsetY, size) {
  const p = point || { x: 0, y: 0 };
  const offset =
    typeof offsetY === "number" && isFinite(offsetY) ? offsetY : 0;
  const box = size || {};
  let x = p.x;
  let y = p.y - offset;
  if (typeof box.width === "number" && box.width > 0) {
    x = Math.max(0, Math.min(box.width, x));
  }
  if (typeof box.height === "number" && box.height > 0) {
    y = Math.max(0, Math.min(box.height, y));
  }
  return { x: x, y: y };
}

// 一次「按下 → 抬起」的点击判定。纯函数，点击模式与跟随模式共用同一条规则。
//
// 两条约定，都是为了让认真跟的孩子不会被记成「一次都没做」：
// 1. 判定位置取**按下**时的触点。按下那一刻才是受试者声称「目标在这里」的时刻；
//    目标一直在动，抬手时的位置已经不代表他的判断（旧实现用抬手位置，
//    于是「按准了但抬手时手指漂了一点」会把一次命中整条丢掉）。
// 2. 手势**一律计入**，不再因按得久或手指滑动画得多而静默丢弃。
//    旧规则里 `moved > TAP_MOVE_LIMIT || held > TAP_TIME_LIMIT` 直接 return，
//    hits 和 misses 都不加，导致习惯按住手指跟随的孩子整局记录为 0。
//    按住与拖动改为记成 shape 供诊断，而不是当作无效。
//
// shape 取值：tap 短按 / drag 位移超过 moveLimit / hold 按压超过 timeLimit
//（同时超限时记 hold，因为「按住跟」正是跟随策略的信号）。
function judgeTapGesture(touch, releasePoint, heldMs, limits) {
  const t = touch || {};
  const cfg = limits || {};
  const moveLimit =
    typeof cfg.moveLimit === "number" ? cfg.moveLimit : TAP_MOVE_LIMIT;
  const timeLimit =
    typeof cfg.timeLimit === "number" ? cfg.timeLimit : TAP_TIME_LIMIT;

  const startX = typeof t.x === "number" ? t.x : 0;
  const startY = typeof t.y === "number" ? t.y : 0;
  const held = typeof heldMs === "number" && isFinite(heldMs) ? heldMs : 0;

  let moved = typeof t.moved === "number" && isFinite(t.moved) ? t.moved : 0;
  if (releasePoint) {
    const dx = releasePoint.x - startX;
    const dy = releasePoint.y - startY;
    const tail = Math.sqrt(dx * dx + dy * dy);
    if (tail > moved) moved = tail;
  }

  const isHold = held > timeLimit;
  const isDrag = moved > moveLimit;

  return {
    // 判定位置：按下那一刻的触点
    x: startX,
    y: startY,
    heldMs: Math.round(held),
    movedPx: Math.round(moved),
    shape: isHold ? "hold" : isDrag ? "drag" : "tap",
    // 这一次在旧规则下会被丢弃——用来观察改动的影响面
    discardedByOldRule: isHold || isDrag,
  };
}

module.exports = {
  followOffsetPx,
  cursorFromTouch,
  judgeTapGesture,
};

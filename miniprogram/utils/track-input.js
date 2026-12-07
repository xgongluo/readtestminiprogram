// utils/track-input.js
// 动态数字追踪点击的输入映射。纯函数，无小程序 API 依赖，可在 Node 中测试。
//
// 跟随模式采用「笔尖光标」：手指按住画布后，判定光标固定在手指正上方，
// 用户用光标去跟住目标数字，数字不会被手指遮住。
// 点击模式不做偏移，触点即光标。

const {
  FOLLOW_OFFSET_RATIO,
  FOLLOW_OFFSET_MIN,
  FOLLOW_OFFSET_MAX,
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

module.exports = {
  followOffsetPx,
  cursorFromTouch,
};

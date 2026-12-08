// scripts/test-module-demo.js
// 规则演示绘制层（utils/module-demo.js）的纯函数冒烟：
// 六种模块在任意时间点都能画出帧、同一时间点的绘制完全确定、
// 演示时长固定为 3 秒、超出时长的帧被夹到最后一帧。
// 运行：node scripts/test-module-demo.js

const assert = require("assert");
const {
  DURATION_MS,
  TYPES,
  TIPS,
  tipFor,
  durationFor,
  drawFrame,
} = require("../miniprogram/utils/module-demo");

function fakeContext(record) {
  const state = {};
  return new Proxy(state, {
    get(target, key) {
      if (typeof key === "string" && key in target) return target[key];
      return function () {
        if (typeof key === "symbol") return undefined;
        record.push([key].concat(Array.prototype.slice.call(arguments)));
      };
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    },
  });
}

function draw(type, elapsed, variant) {
  const record = [];
  const ctx = fakeContext(record);
  drawFrame(ctx, type, 320, 240, elapsed, variant);
  return record;
}

let checks = 0;
function check(name, fn) {
  fn();
  checks += 1;
  console.log("ok   " + name);
}

check("演示时长固定 3 秒、六种模块都有文案", function () {
  assert.strictEqual(DURATION_MS, 3000);
  assert.strictEqual(TYPES.length, 6);
  TYPES.forEach(function (type) {
    assert.ok(TIPS[type], type + " 缺少演示文案");
    assert.ok(tipFor(type).length >= 4, type + " 文案过短");
  });
  assert.ok(tipFor("unknown-type").length > 0, "未知类型应有兜底文案");
});

check("演示时长：单题型 3 秒，倒序+镜像混合 6 秒", function () {
  assert.strictEqual(durationFor("digit-read"), DURATION_MS);
  assert.strictEqual(durationFor("digit-mirror"), DURATION_MS * 2);
  assert.strictEqual(durationFor("digit-mirror", "reverse"), DURATION_MS);
  assert.strictEqual(durationFor("digit-mirror", "mirror"), DURATION_MS);
  assert.strictEqual(durationFor("glyph-mirror", "mirror"), DURATION_MS);
});

check("六种模块在演示全程都能稳定出帧", function () {
  const times = [0, 400, 1200, 2200, 2999, 3000, 5000];
  TYPES.forEach(function (type) {
    times.forEach(function (t) {
      const record = draw(type, t);
      assert.ok(record.length > 0, type + " @" + t + " 没有任何绘制调用");
      assert.ok(
        record.some(function (call) {
          return call[0] === "fillText" || call[0] === "fill";
        }),
        type + " @" + t + " 没有画出内容"
      );
    });
  });
});

check("同一时间点的绘制完全确定（演示不依赖随机数）", function () {
  TYPES.forEach(function (type) {
    [600, 1500, 2600].forEach(function (t) {
      assert.deepStrictEqual(draw(type, t), draw(type, t), type + " @" + t);
    });
  });
});

check("超过演示时长的帧夹到最后一帧", function () {
  TYPES.forEach(function (type) {
    const duration = durationFor(type);
    assert.deepStrictEqual(draw(type, duration + 9000), draw(type, duration), type);
  });
  assert.deepStrictEqual(
    draw("digit-mirror", 9000, "reverse"),
    draw("digit-mirror", DURATION_MS, "reverse"),
    "单题型倒序"
  );
  assert.deepStrictEqual(
    draw("digit-mirror", 9000, "mirror"),
    draw("digit-mirror", DURATION_MS, "mirror"),
    "单题型镜像"
  );
});

check("倒序/镜像单题型演示互不相同，混合演示各占前/后 3 秒", function () {
  const reverse = draw("digit-mirror", 2600, "reverse");
  const mirror = draw("digit-mirror", 2600, "mirror");
  assert.notDeepStrictEqual(reverse, mirror, "两种题型演示应不同");

  assert.deepStrictEqual(
    draw("digit-mirror", 2600),
    reverse,
    "混合演示前 3 秒应为倒序"
  );
  assert.deepStrictEqual(
    draw("digit-mirror", 5600),
    mirror,
    "混合演示后 3 秒应为镜像"
  );
});

check("字符匹配支持找镜像变体", function () {
  const same = draw("glyph-mirror", 2000, "same");
  const mirror = draw("glyph-mirror", 2000, "mirror");
  assert.notDeepStrictEqual(same, mirror, "两种指令的演示应不同");
  const mirror2 = draw("glyph-mirror", 2000, "mirror");
  assert.deepStrictEqual(mirror, mirror2, "找镜像演示应确定");
});

check("未知类型不抛错，画兜底提示", function () {
  const record = draw("no-such-module", 1000);
  assert.ok(
    record.some(function (call) {
      return call[0] === "fillText";
    })
  );
});

console.log("\nmodule demo pure tests passed (" + checks + " groups)");
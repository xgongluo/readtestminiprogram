# 阅读基础视觉评估

面向阅读能力基础视觉功能的评估类微信小程序。

## 两种模式

- **普通模式**（默认首页）：只选择一次难度，系统按模块配置连续出题（倒序、镜像、图形、字符四个判断题模块各 3 题，其余各 1 题，共 15 题），完成一题自动进入下一题，最后给出逐题摘要与综合评级。
- **专业模式**：逐模块单独评估，可选择每个模块自己的难度与作答方式，并查看该模块的完整指标。

两种模式共用各模块的四档关卡参数（入门 / 标准 / 进阶 / 挑战），普通模式按模块配置选题量，避免同一难度在两套模式里使用不同的刺激参数。

## 技术栈

- 原生微信小程序（WXML / WXSS / JS）
- 微信云开发（云函数 + 云数据库 + 云存储）
- 云环境 ID：`cloud1-d3g55igg66d435fc1`（配置于 `miniprogram/app.js`）

## 目录结构

```
miniprogram/            小程序前端
  app.js                云开发初始化、全局数据
  app.json              页面注册、全局窗口样式
  pages/index/           普通模式首页（选择难度 + 连续测试入口）
  pages/quick-test/     连续测试页（模块内可配置多题；进度站点可点击跳关，未作答题如实标记）
  pages/quick-result/   连续测试结果（逐题摘要 + 综合评级）
  pages/premium/        专业模式首页（逐模块入口）
  pages/digit-read/     舒尔特方格（按 1、2、3… 顺序点击）评估模块
  pages/digit-read-enhanced/ 数字顺序阅读（0–9 随机数字不规则排布，按数值大小点读）评估模块
  pages/track-click/    动态数字追踪点击（数字沿轨道移动并随机折返，点击/跟随目标；跟随模式用手指上方的笔尖光标判定）评估模块
  pages/digit-mirror/   倒序与镜像数字阅读（选正确读法，记录反应时与错误类型）评估模块
  pages/figure-mirror/  镜像图形判断（左右图形是否为镜像，记录正确率/反应时/左右混淆率）评估模块
  pages/glyph-mirror/   镜像数字/字母匹配（按找正像/找镜像指令点选，记录正确率与反应时）评估模块
  pages/result/         单次评估结果报告（按题型分支展示）
  pages/example/        QuickStart 演示页（已从 app.json 移除，可删除）
  utils/path.js         轨道曲线展开与弧长取点
  utils/track-metrics.js 追踪指标计算（点击模式 / 跟随模式）
  utils/track-config.js 关卡与全局参数
  utils/track-input.js  跟随模式的笔尖光标偏移计算（触点 → 判定光标）
  utils/track-motion.js 换向间隔与折返随机化（随机间隔 + 概率跳过换向）
  utils/quick-test-config.js 连续测试难度与模块列表，难度直接复用各模块关卡参数
  utils/quick-test-engine.js 连续测试出题、单题评分与结果汇总（纯函数）
  utils/digit-read-config.js 舒尔特方格关卡与格子/字号参数
  utils/digit-read-enhanced-config.js 数字顺序阅读关卡与错误文案
  utils/digit-read-enhanced-engine.js 数字顺序阅读出题、不规则排版与结果统计
  utils/mirror-config.js 倒序 / 镜像关卡、数字池与题型文案
  utils/mirror-engine.js 倒序 / 镜像出题、干扰项与结果统计
  utils/figure-config.js 镜像图形关卡、图形库（线条/轮廓/字母数字/生活图形）与文案
  utils/figure-engine.js 镜像图形出题、关系配比、错误分类与结果统计
  utils/figure-draw.js  镜像图形的 canvas 绘制（面板、变换与归一化坐标）
  utils/glyph-mirror-config.js 镜像数字/字母匹配关卡、字符池、指令与文案
  utils/glyph-mirror-engine.js 镜像数字/字母匹配出题、候选构造、错误分类与结果统计
  utils/module-demo.js 规则演示的 3 秒自播放动画（固定示例数据，不泄露真实题目）
  components/
    module-demo/        规则演示组件（canvas 播放 + 播完后出示「开始」按钮）
cloudfunctions/         云函数
  quickstartFunctions/  云函数示例（当前业务未使用）
scripts/                本地纯函数自测与页面冒烟测试（不参与小程序打包）
```

## 开发说明

1. 用微信开发者工具打开本目录，AppID 为 `wx109df86be943f8a9`
2. `cloudfunctions/quickstartFunctions` 右键 → 上传并部署（云端安装依赖）
3. 云开发控制台：https://tcb.cloud.tencent.com/dev

## 本地自测

```bash
node scripts/test-track.js    # 轨道与追踪指标纯函数
node scripts/test-mirror.js   # 倒序 / 镜像出题与统计纯函数
node scripts/test-figure-mirror.js  # 镜像图形出题、错误分类与统计纯函数
node scripts/test-glyph-mirror.js   # 镜像数字/字母匹配出题、候选构造与统计纯函数
node scripts/test-digit-read-enhanced.js  # 数字顺序阅读出题、排版与统计纯函数
node scripts/test-quick-test.js  # 连续测试出题、单题评分与结果汇总纯函数
node scripts/test-module-demo.js  # 规则演示的六种动画、确定性与时长纯函数
node scripts/smoke-pages.js   # 追踪页、倒序/镜像页、镜像图形页、字形匹配页、舒尔特方格页、数字顺序阅读页与结果页冒烟测试
node scripts/smoke-quick-test.js  # 连续测试全流程、结果页与普通/专业模式入口冒烟测试
```

## 参考文档

- [微信小程序开发文档](https://developers.weixin.qq.com/miniprogram/dev/framework/)
- [云开发文档](https://developers.weixin.qq.com/miniprogram/dev/wxcloud/basis/getting-started.html)
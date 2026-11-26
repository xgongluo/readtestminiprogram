# 阅读基础视觉评估

面向阅读能力基础视觉功能的评估类微信小程序。

## 技术栈

- 原生微信小程序（WXML / WXSS / JS）
- 微信云开发（云函数 + 云数据库 + 云存储）
- 云环境 ID：`cloud1-d3g55igg66d435fc1`（配置于 `miniprogram/app.js`）

## 目录结构

```
miniprogram/            小程序前端
  app.js                云开发初始化、全局数据
  app.json              页面注册、全局窗口样式
  pages/index/          首页（模块入口）
  pages/digit-read/     数字顺序点击阅读测试（按 1、2、3… 顺序点击）评估模块
  pages/result/         单次评估结果报告
  pages/example/        QuickStart 演示页（已从 app.json 移除，可删除）
  components/           自定义组件
cloudfunctions/         云函数
  quickstartFunctions/  云函数示例（当前业务未使用）
```

## 开发说明

1. 用微信开发者工具打开本目录，AppID 为 `wx109df86be943f8a9`
2. `cloudfunctions/quickstartFunctions` 右键 → 上传并部署（云端安装依赖）
3. 云开发控制台：https://tcb.cloud.tencent.com/dev

## 参考文档

- [微信小程序开发文档](https://developers.weixin.qq.com/miniprogram/dev/framework/)
- [云开发文档](https://developers.weixin.qq.com/miniprogram/dev/wxcloud/basis/getting-started.html)
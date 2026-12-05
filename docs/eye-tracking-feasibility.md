# 眼动追踪可行性说明

本文说明“动态数字追踪点击”模块在微信小程序内获取眼球运动方向的可行性、限制与推荐路线。结论用于决定是否投入摄像头方案。

## 结论

小程序官方能力**不能直接给出“眼球运动方向 / 视线向量”**。可获取的是人脸框、106 个关键点、头部姿态（pitch/yaw/roll）与置信度；要得到方向必须自建估计模型并做屏幕标定，且精度只适合粗粒度区域判断，不适合精确追踪一个移动的小数字。

## 能力对照

| 能力 | 是否可得 | 说明 |
| --- | --- | --- |
| 人脸框、106 关键点、头部姿态 | 是 | VisionKit `wx.createVKSession` 人脸检测，基础库 2.25.0，微信 ≥8.0.24/8.0.25；实时模式上限 30fps |
| 虹膜/瞳孔中心 | 取决于点位体系 | 106 点体系通常含每眼眼球中心点，但微信返回的点位索引与语义需真机核对，官方未承诺 |
| 摄像头原始帧 | 是 | `CameraContext.onCameraFrame`（2.7.0），`frame-size` 小/中/大，分辨率与帧率随机型变化 |
| 端侧自训练模型 | 可以 | `wx.createInferenceSession`（2.30.0）支持 ONNX，可跑 gaze 回归模型，但需自行训练与标定 |
| 外接眼动仪 | 是 | BLE 或离线时间戳对齐；精度与采样率远高于摄像头方案 |

## 三条硬约束

1. **空间精度**：距屏 35cm 时 1° ≈ 6mm；手机竖屏宽约 70mm，全屏仅约 11°。摄像头视线估计误差常见 3–4°（WebGazer 原论文平均 4.17°），约等于屏宽 30%–40%，无法稳定锁定直径 2–3mm 的移动目标。
2. **时间精度**：30fps 每 33ms 采样一次；扫视持续 30–80ms，仅落 1–2 帧，无法测扫视速度/潜伏期，只能得到注视点序列。
3. **合规**：官方要求涉及采集、存储人脸等生物特征时使用微信原生人脸识别接口。可行做法是端上处理、不落盘、不上传，仅保留派生坐标；视频回传云端分析风险高。

## 推荐路线

- **P0（已实现）**：触控/手指追踪，产出脱靶、点击偏差、反应延迟、中断四类行为学指标；不打开摄像头，不做眼动宣称。
- **P1（验证型，默认关闭）**：VK 106 点 + 头部姿态 + 9 点标定 → 岭回归输出屏幕注视点/区域。通过门槛再考虑上线：
  - ≥2 台真机，中位角误差 ≤2.5°；
  - 有效帧率 ≥20fps，掉帧 <10%；
  - 画面不落盘、不上传，会话结束销毁；
  - 结果页标注“实验性、非诊断”。
- **P2（金标准）**：外接眼动仪（Tobii、七鑫易维等）或 PC 网页版 WebGazer。小程序只负责题目呈现与时间戳同步（开局/结束闪烁标记）。

## 参考

- [VKSession 人脸检测](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/visionkit/face.html)
- [VKSession.detectFace](https://developers.weixin.qq.com/miniprogram/dev/api/ai/visionkit/VKSession.detectFace.html)
- [CameraContext.onCameraFrame](https://developers.weixin.qq.com/miniprogram/dev/api/media/camera/CameraContext.onCameraFrame.html)
- [wx.createInferenceSession](https://developers.weixin.qq.com/miniprogram/dev/api/ai/inference/wx.createInferenceSession.html)
- [WebGazer 精度评测（MDPI）](https://www.mdpi.com/1995-8692/19/5/99)
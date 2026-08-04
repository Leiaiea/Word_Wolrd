# Word Dream · 词的梦境

词语在画布上如粒子般漂浮、相遇、建立联系、变形、消散——这是一个由语义驱动的梦境画布。

用户是梦境的旁观者与轻柔的扰动者。每一个念头都会扰动整个语义场，LLM 作为"潜意识"在后台运作，而本地物理引擎则让词语持续呼吸、漂移、生长。

## 核心特性

**四层物理引擎**

- **基础行为层**：六种 archetype（天气/地点/物体/记忆/情绪/思绪）各有独立运动模式——雨垂直下落、地点几乎不动、记忆向上浮起
- **语义引力层**：语义邻居之间相互吸引，相关词在画布上聚拢
- **梦境扰动层**：多频率噪声场扰动粒子，strangeness 越高扰动越强
- **生命周期层**：粒子会 merge（融合）、mutate（变形）、split（联想分裂）、replicate（繁殖）、消散、bond（建立持久关系）

**八种梦境模式**

每种模式有独立的物理参数（bond 强度、噪声水平、时间流速、衰减率、繁殖率），改变模式会让整个画布的"质感"变化：

| 模式 | bond 强度 | 噪声 | 时间流速 | 衰减率 |
|---|---|---|---|---|
| 忧郁梦 | 0.4 | 0.6 | 2.5× | 0.08 |
| 治愈梦 | 0.8 | 0.3 | 0.5× | -0.1（生长）|
| 奇幻梦 | 0.6 | 1.2 | 1.0× | 0 |
| 宇宙梦 | 0.1 | 0.8 | 0.1× | 0 |
| 童年梦 | 0.9 | 0.7 | 0.8× | -0.2（生长）|
| 荒诞梦 | 0.2 | 1.5 | 1.5× | 0.5 |
| 噩梦 | 0.9 | 1.0 | 0.3× | 0.5 |
| 美梦 | 1.0 | 0.2 | 0.1× | -0.3（生长）|

**LLM 作为潜意识**

后端通过 SSE 推送变化指令，MiniMax M3 作为"潜意识"推断词语的 archetype、语义邻居、潜在含义，驱动变形与联想。本地物理引擎独立运行，即使没有 LLM 也能维持画布的呼吸感。

## 技术栈

- **前端**：React 18 + TypeScript + Canvas 2D + Zustand + Vite
- **后端**：Express + SSE + MiniMax M3（OpenAI 兼容接口）
- **共享**：monorepo workspace，类型定义与配置在 `shared/`

## 快速开始

```bash
# 安装依赖（root 目录）
npm install

# 配置环境变量
cp .env.example .env
# 编辑 .env 填入 MINIMAX_API_KEY（可选，不填则使用 mock 模式）

# 同时启动前端 + 后端
npm run dev
```

前端运行在 `http://localhost:5173`，后端在 `http://localhost:3001`。

也可以分别启动：

```bash
npm run dev:client   # 仅前端
npm run dev:server   # 仅后端
```

## 交互方式

- **全局输入**（底部输入框）：输入一个念头，扰动整个语义场
- **浮动输入**（点击空白处）：在画布指定位置种下一个词
- **点击粒子**：高亮并增加其梦境压力，加速变形
- **拖拽 / 滚轮**：平移和缩放画布
- **右上角按钮**：暂停 / 继续、重新开始
- **D 键或烧瓶按钮**：进入 Debug Scene（独立画布，可注入测试粒子验证物理效果）

## 项目结构

```
Word_Dream/
├── client/
│   └── src/
│       ├── canvas/          # 渲染引擎
│       │   ├── animationEngine.ts   # rAF 循环 + 四层物理调度
│       │   ├── renderer.ts          # Canvas 2D 绘制
│       │   ├── physics.ts           # 基础行为 / 语义引力 / 噪声 / bond
│       │   ├── lifecycle.ts         # merge/mutate/split/replicate/消散
│       │   ├── instructionExecutor.ts  # LLM 指令 → 动画
│       │   └── viewport.ts          # 平移缩放
│       ├── interaction/     # 交互组件
│       └── stores/          # Zustand 状态
├── server/
│   ├── routes/              # SSE / disturb / seed / state / reset / pause
│   ├── services/
│   │   ├── llmService.ts    # MiniMax M3 调用（含 mock 回退）
│   │   ├── semanticField.ts # 语义场状态管理
│   │   └── scheduler.ts     # 15s tick 调度
│   └── prompts/             # 系统提示词
├── shared/
│   ├── types.ts             # Particle 等类型定义
│   ├── archetypeDefaults.ts # 六种 archetype 默认物理参数
│   └── dreamModes.ts        # 八种梦境模式参数
├── 概念设计.md               # 项目愿景与核心设计
├── 梦境框架.md               # 物理参数矩阵与元素行为规范
└── 开发计划.md               # 开发进度与架构树
```

## 环境变量

| 变量 | 说明 | 必填 |
|---|---|---|
| `MINIMAX_API_KEY` | MiniMax M3 API 密钥 | 否（不填则使用 mock 模式，本地物理仍可运行）|
| `PORT` | 后端端口 | 否（默认 3001）|

## 设计文档

- [概念设计.md](概念设计.md) — 项目愿景、四层物理引擎、archetype 体系、长期方向
- [梦境框架.md](梦境框架.md) — 物理参数 schema、八种模式完整矩阵、30 种元素行为覆盖
- [开发计划.md](开发计划.md) — 开发进度、架构树、启动方式

<p align="center">
  <img src="aibleton-logo-gray-orange.svg" alt="AIbleton" width="420">
</p>

<h1 align="center">AIbleton</h1>

<p align="center">
  <b>运行在 Ableton Live 中的 AI 音乐制作 Agent。</b><br>
  直接在 Live 中创作、理解、分析、编曲、编辑和优化音乐。
</p>

<p align="center">
  <b>Chat · Create · Analyze · Reason · Arrange · Edit · Control</b>
</p>

<p align="center">
  支持 <b>Codex、Claude、Gemini、DeepSeek Harness 及其他兼容的 AI 模型</b>，直接融入你的音乐制作流程。
</p>

<p align="center">
  <a href="../README.md">English</a> · <b>中文</b>
</p>

<p align="center">
  <a href="https://github.com/freddyzhangxu/aibleton/releases"><img src="https://img.shields.io/github/v/release/freddyzhangxu/aibleton?include_prereleases&label=version" alt="Version"></a>
  <a href="https://github.com/freddyzhangxu/aibleton/releases"><img src="https://img.shields.io/github/downloads/freddyzhangxu/aibleton/total" alt="Downloads"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License"></a>
</p>

---

## 下载

**当前版本：v1.0.0**

| 文件 | 说明 |
|---|---|
| [下载 AIbleton-1.0.0.ablx](https://github.com/freddyzhangxu/aibleton/releases/download/v1.0.0/AIbleton-1.0.0.ablx) | Live 扩展，**必需**。通过 **Live → 设置 → 扩展** 安装。 |
| [下载 AIbletonBar-macOS.zip](https://github.com/freddyzhangxu/aibleton/releases/download/v1.0.0/AIbletonBar-macOS.zip) | 可选的浮动侧边栏。**需先安装上面的 `.ablx` 扩展才能使用**——它只是加载扩展提供的界面。**无需更新**——把 `.ablx` 保持最新即可。⚠️ **首次打开会被 macOS 拦截**（应用未公证）：在终端执行一次 `xattr -cr /Applications/AIbletonBar.app`——或右键点击 App → **打开** → **打开**。之后即可正常双击启动。 |
| [下载 AIbletonBar-Windows.zip](https://github.com/freddyzhangxu/aibleton/releases/download/v1.0.0/AIbletonBar-Windows.zip) | 可选的浮动侧边栏。**需先安装上面的 `.ablx` 扩展才能使用**——它只是加载扩展提供的界面。**无需更新**——更新 `.ablx` 即可。 |

> **为什么有侧边栏**？在 Live 界面内打开 AIbleton 面板时，受扩展 SDK 限制，你将无法同时操作 Live 本身。AIbletonBar 悬浮在 Live 之上，聊天时可以继续操作 Live。

## 什么是 AIbleton？

大多数 AI 音乐工具可以生成音乐，或者给你提供建议。

**AIbleton 是一个运行在 Ableton Live 中的 AI 音乐制作 Agent，可以直接创作、理解、分析、编曲、编辑和优化音乐。**

你可以让它从零开始创作，也可以让它改进已有作品、分析编曲，或者直接修改当前的 Live Set。

例如：

> “在 A 小调创建一个 4 小节的 Bassline。”

> “让 Bass 简洁一些，不要这么密集。”

> “分析一下这个编曲，告诉我现在还缺什么。”

> “给这个 Synth 加一个 Auto Filter，并做一个 Cutoff Sweep。”

> “创建一个受经典 909 Groove 启发的鼓组。”

AIbleton 可以读取你的 Live Set，理解音乐上下文，对音乐进行推理，并直接在 Live 中执行操作。

## 截图

| Live 内界面 | AIbletonBar 侧边栏 |
|:---:|:---:|
| <img src="screenshots/aibleton-dialog.png" alt="AIbleton Live 中的 AI Agent 对话框" width="450"> | <img src="screenshots/aibletonbar-sidebar-desktop.png" alt="AIbletonBar 侧边栏" width="450"> |

## 核心能力

### Create — 创作

- 生成 MIDI Clip 和音乐片段
- 创建鼓组 Groove 和乐器声部
- 使用支持的 AI Provider 生成新音频（需明确要求 AI 生成；sample 和 loop 请求会先搜索本地素材）
- 加载 Drum Kit 和乐器
- 将自然语言创意直接转化为音乐内容

### Understand — 理解

- 分析当前 Live Set
- 检查 Track、Clip、MIDI、Device 和参数
- 理解调性、速度、Track 角色和音乐上下文
- 分析编曲结构和音乐段落
- 分析音频源文件的响度（LUFS）、真峰值、动态、立体声相关性及潜在相位问题

### Reason — 推理

- 从 Live Set 中提取结构化音乐特征
- 理解 Track 与 Section 之间的关系
- 分析不同段落之间的对比与相似性
- 理解音乐角色和编曲发展
- 给出基于音乐证据的分析
- 使用 Reference Track 进行音乐比较

### Arrange — 编曲

- 创建和修改编曲
- 处理不同音乐段落
- 生成和编辑 Clip
- 根据 Section 上下文进行修改
- 在执行前规划音乐制作任务

### Edit & Control — 编辑与控制

- 创建和管理 Track、Scene
- 插入和控制 Device
- 修改 Mixer 和 Device 参数
- 批量执行 Sound Design 修改
- 直接控制 Ableton Live

### Refine — 优化

AIbleton 可以利用音频分析形成迭代式音乐制作闭环：

```text
生成
 ↓
导入
 ↓
分析
 ↓
评估
 ↓
优化
 ↓
再次分析
```

生成的音乐可以根据可量化的音乐目标进行评估，并通过多轮迭代不断优化。

### Vocal Assist — 人声辅助

- 将录制人声与另一条 Live 音频轨道或本地文件中的独立参考人声进行比较
- 查看电平、动态、频谱差异，以及可能的齿音和喷麦线索
- 检查和调整人声效果器；用户要求音高校正且 Live 提供相应设备时，可调整 Auto Shift

比较结果测量的是经过 Warp、增益和效果器处理之前的源文件，不包含逐音符音高或节奏判断，也无法验证处理后的人声听感。请在 Live 中试听两段人声，再判断效果。

### Search & Remember — 搜索与记忆

- 搜索本地 Sample Library
- 在启用后搜索 Web
- 记住 Artist 偏好和音乐上下文
- 重用 Reference 和分析结果

### Skills — 技能扩展

浏览仓库中的 [Skills 入门模板](../skills/)，并参阅[用户指南](USER_GUIDE_CN.md)了解安装方法。

### Max for Live

- 读取和调整已加载设备暴露的参数
- 新建或编辑支持的 Max for Live 设备文件，并进行静态结构检查
- 通过 Max 桥接尝试实时编辑已加载的设备

文件编辑目前仅支持简单 AMXD 容器及顶层对象。桥接功能尚未经过真实 Live/Max 环境的端到端验证；请使用设备副本，并在 Live 或 Max 中测试修改。设置方法和限制详见 [Max for Live 指南](max-for-live.zh-CN.md)。

### Ableton Move

有关设置、路由、配对和故障排查，请参阅 [Ableton Move 操作手册](ableton-move.zh-CN.md)。

- 分析 Move Set
- 传输 Samples
- 处理 Move MIDI 和 Project
- 将 Live Samples 上传到 Move
- 将 Move 融入 AI 音乐制作流程

## 工作方式

```text
用户意图
    ↓
AI Agent
    ↓
理解 Live Set
    ↓
Music Intelligence
    ├─ 音乐特征
    ├─ 音乐关系
    ├─ 音乐分析
    └─ 音乐推理
    ↓
规划
    ↓
Creative Actions
    ↓
Ableton Live
    ↓
分析与验证
    ↓
必要时继续优化
```

AIbleton 将 **AI 模型** 与 **音乐制作运行时** 分离，因此可以使用不同的 AI Provider，同时保持一致的 Live 集成和音乐制作工具。

**DeepSeek Harness：**在 AIbleton 的 AI 设置中选择 **DeepSeek**。AIbleton 可以读取本地 Harness 配置中的所选模型及账号凭据或官方 API Key（默认位于 `~/.dsh`，也可通过 `DSH_HOME` 指定）。

## Music Intelligence — 音乐智能

AIbleton 建立在对 Live Set 音乐状态的结构化理解之上。

```text
Live Set
   ↓
Music State
   ↓
Musical Features
   ↓
Relationships
   ↓
Reasoning
   ↓
Creative Actions
   ↓
Agent
   ↓
Live
```

这意味着 AIbleton 不只是执行单个指令。

它可以在执行操作前后理解和分析：

- 音乐上下文
- 音乐结构
- Track 与 Section 之间的关系
- 用户意图
- 可量化的音乐结果

从而让 Agent 不只是“执行命令”，而是能够**理解音乐、制定计划、执行操作并验证结果**。

## Agent Runtime

AIbleton 使用 Agent Runtime 协调：

- 自然语言意图
- 任务规划与执行
- Tool Calls
- Goal Tracking
- 执行结果验证
- Retry 与 Replanning
- 音乐分析
- Audio Feedback
- 与 AI Provider 无关的模型访问

目标不是简单地生成一个回答，而是：

**完成一个音乐制作任务，并在 Ableton Live 中验证结果。**

## 安装

### 系统要求

- Ableton Live 12.4.15b1+
- Ableton Live 13.0b25+
- 支持 Ableton Extensions SDK
- 一个 AI Provider

从 [Releases](https://github.com/freddyzhangxu/aibleton/releases) 下载最新的 `.ablx` 文件，然后在：

**Ableton Live → 设置 → 扩展**

中安装。

AIbleton 同时提供可选的 **AIbletonBar** 浮动界面，支持 macOS 和 Windows。

## 开发

```bash
git clone https://github.com/freddyzhangxu/aibleton.git
cd aibleton/AIbleton
npm install
npm start
```

先打开目标版本的 Live 并启用扩展开发者模式。`npm start` 会在 macOS 和 Windows 上检测当前运行的 Live，并优先使用它的 Extension Host，无需在 `.env` 中反复切换版本。也可以明确要求使用某一版：

```bash
npm run start:12
npm run start:13
```

开发时一次运行一个 Live 和一个开发进程。Live 12 和 13 共用开发连接通道，`--live` 只选择宿主程序，无法把两个同时运行的 Live 分开连接。切换时先 Ctrl+C 停止开发进程，关闭旧版 Live、打开另一版，再运行 `npm start`。

自定义安装路径可使用 `npm start -- --live "/path/to/Live.app"`（Windows 传入 Live 可执行文件路径）。未检测到运行中的 Live 时，才使用 `.env` 中的 `EXTENSION_HOST_PATH`。这些开发配置不会打入 `.ablx` 安装包。

## Roadmap

### 1.0 — AI 音乐制作

AIbleton 1.0 的目标，是让 AI 音乐制作在 Ableton Live 中变得**可靠、实用并真正可用于生产环境**。

1.0 的核心范围包括：

- 可靠的 Live Set 理解
- 音乐推理与任务规划
- MIDI 和音频创作
- 编曲与 Section 编辑
- Sound Design 与 Device 控制
- 基于 Reference 的音乐分析
- Audio Feedback 与迭代优化
- 可靠的 Agent 执行与结果验证
- 稳定的 Provider-agnostic AI 工作流
- Production-ready 的 UX 与可靠性

### Beyond 1.0 — 未来方向

未来版本可能进一步扩展：

- 更深入的实时交互
- AI 辅助 Live Performance
- 面向现场演出的智能控制
- 更高级的实时音乐决策
- 更深入的硬件与现场演出工作流集成

## 项目状态

AIbleton 是一个基于 Ableton Extensions SDK 构建的开源 **AI 音乐制作 Agent**。

后续开发将重点关注：

- 稳定性
- Agent Quality
- Music Intelligence
- Audio Feedback 与迭代优化
- Provider 稳定性
- 产品体验与整体打磨

Ableton Extensions SDK 仍在持续演进，相关 API 和能力可能发生变化。

> AIbleton 与 Ableton AG 无隶属、合作或官方背书关系。  
> “Ableton” 和 “Live” 是 Ableton AG 的商标。

## License

[MIT](../LICENSE)

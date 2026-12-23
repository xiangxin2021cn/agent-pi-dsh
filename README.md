<p align="center">
  <img src="docs/assets/hero-flow-light.webp" alt="Agent Pi DSH — 亮色工程流场循环动画" width="100%">
</p>

<p align="center">
  <img src="docs/assets/logo.png" alt="Agent Pi" width="140">
</p>

<h1 align="center">Agent Pi DSH</h1>

Apple Silicon 3.9.7 本地版沿用 Windows 3.9.6 hotfix.1 的工程工作台，内核已同版推进至 [DSH 0.4.0-alpha.1（master 同步 0.3.0-rc.5）](https://github.com/deepseek-ai/deepseek-harness/commit/c6539ebc8944965a06ebcc78df817f79feaea9fb)（上一构建基线为 `0.3.0-rc.4` / `140960b1`），已迁移 `agent-pi-compaction` 至 `agent/request-finish` 与新版引用式检查点配置并更新 Cordis `4.2.2-alpha.1` / Schemastery `3.20.2-alpha.1` 适配。内置插件市场 1.88.8、AnySearch 0.2.0、Unlimited Effort 0.5.0、Super Injector 0.3.5 与 Router Standard 0.3.0。按需安装的官方 Office 0.8.2 仍声明 `^0.3.0-rc.1` peer，需等待上游发布 `0.4.0` 兼容版本后启用。本版本仅供本机测试，未发布至 GitHub。

Windows x64 主线版为 [3.9.6 hotfix.1](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/tag/v3.9.6)，基于官方 DSH 0.3.0-rc.1（bb6cdc38）。Univer Office 由用户在官方插件管理页按需安装。Apple Silicon 和 Linux 继续使用 3.9.3，Intel Mac 继续使用 3.8.9。[各平台下载](https://www.agent-pi.app/#download)

历史主线版 3.8.7 升级到经审核的官方 DSH master 快照 `ce7073d51254c26cd63b22a60835b8f948deb447`（上游包版本仍为 `0.2.2-alpha.2`）、完整 Univer Office 0.3.9、Electron 45.2.0 与 Node.js 24.22.2。修复跨项目 DWG 预览的来源目录和会话关联，以及新版 DSH 历史消息渲染适配；保留工作区边界、模板 DNA、知识库、技能与后台执行，新增定时任务 v1 升级前备份。下载见 [GitHub v3.8.7 Release](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/tag/v3.8.7)，改动及边界见 [3.8.7 说明](release/github-notes-3.8.7.md)与[组件记录](release/3.8.7-core-components.json)。该次公开发行仅包含主线版，投标专版保持独立。

自 3.8.5 起，主线与投标专版拆为独立产品分支，共享升级后的官方 DSH 内核。主线保留专业工作台、知识库、技能和按需安装的 Univer Office；投标专版提供项目、章节、正文及评分证据操作界面。安装标识、用户数据目录及更新通道相互独立，分支与迁移方式见 [3.8.5 双版本说明](release/3.8.5-product-editions.md)。公开下载以实际已发布 Release 为准。

历史 3.8.6 主线版升级官方 DSH 0.2.2-alpha.2 和完整 Univer Office 0.3.8，继续使用原生 DSH 主界面，保留专业工作台、知识库、技能与原项目会话。新增知识库“用户模板 DNA”：本地提取或主动选择配置模型蒸馏语言、结构、内容范围、证据、深度和格式约束，绑定当前会话任务，并核验实际导出 DOCX。下载与改动见 [GitHub v3.8.6 Release](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/tag/v3.8.6)、[3.8.6 主线说明](release/github-notes-3.8.6.md)、[模板设计](docs/3.8.6-template-dna-design.md)及[验收记录](docs/3.8.6-template-dna-validation.md)。该次公开发行仅包含主线，投标专版独立保留。

历史版本 3.8.2 整合官方 DSH 0.2.1-alpha.2、大 DWG 磁盘读取、块名修复、内嵌图像及工程缺口与任务联动，并更新核心插件。安装包和分发材料见 [GitHub v3.8.2 Release](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/tag/v3.8.2)，具体改动及用法见 [3.8.2 升级说明](release/github-notes-3.8.2.md)和[使用指南](docs/3.8.2-user-guide.md)。

保留 3.8.0 的九个工程插件，覆盖 CAD/PDF 图纸、钢筋与平法、道路市政及土建算量、IFC/BIM、中国招投标与计算书。Windows 3.9.6 hotfix.1 提供轻量 IFC4 导出，完整几何计算需要另配兼容的 IFC 引擎。历史 Windows 3.8.0 内置官方 CPython 3.13.7 与经核验的 conda-forge IfcOpenShell 0.8.5，保留 CGAL/OCCT；macOS、Linux 仍需外接兼容 IFC 引擎。历史 3.8.7 使用官方 DSH master 快照（上游包版本 `0.2.2-alpha.2`，固定 `ce7073d51254c26cd63b22a60835b8f948deb447`）、AnySearch 0.1.8 与完整 Univer Office 0.3.9，来源见[核心组件记录](release/3.8.7-core-components.json)。能力范围与分发材料详见[3.8.0 说明](release/github-notes-3.8.0.md)。OfficeCLI 与 Univer Office 载体的评估见[专项评估](docs/office-carrier-evaluation-3.7.7.md)。

新增功能怎么用：参见 [3.8.0 使用指南](docs/3.8.0-user-guide.md)，包含 BIM 对话示例、九插件入口、专业工作台联动、能力边界和问题排查。

3.7.5 新增专业任务引导、项目国别与依据评估、BOQ 成本/资源推导和实际递交清单检查，沿用原生 DSH 执行机制。见[使用说明](docs/professional-task-guide.md)、[实施计划](docs/implementation-plan-3.7.5.md)和[验证记录](docs/verification-3.7.5.md)。

<p align="center">由 Always π AI studio 独立开发和维护<br>Independently developed and maintained by Always π AI studio.</p>

<p align="center">
  工程企业的垂直智能体<br>
  <strong>长程任务，一次跑完</strong>
</p>

<p align="center">
  The vertical agent for engineering enterprises.<br>
  Tender · delivery · investment — long-horizon jobs, finished in one run.
</p>

<p align="center">
  <a href="https://www.agent-pi.app"><img src="https://img.shields.io/badge/官网-agent--pi.app-2f6df0?style=flat-square" alt="Website"></a>
  <a href="https://github.com/deepseek-ai/deepseek-harness/commit/ce7073d51254c26cd63b22a60835b8f948deb447"><img src="https://img.shields.io/badge/source-DSH%200.2.2--alpha.2%20master%20ce7073d5-2f6df0?style=flat-square" alt="DSH 0.2.2-alpha.2, official master snapshot ce7073d5"></a>
  <a href="https://www.agent-pi.app/docs.html"><img src="https://img.shields.io/badge/文档-Docs-0fb5c9?style=flat-square" alt="Docs"></a>
</p>

<p align="center">
  <a href="https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.6/Agent-Pi-DSH-3.9.6-x64.exe"><b>Windows x64</b></a>
  ·
  <a href="https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.3/Agent-Pi-DSH-3.9.3-mac-arm64.dmg"><b>macOS Apple Silicon</b></a>
  ·
  <a href="https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.8.9/Agent-Pi-DSH-3.8.9-mac-x64.dmg"><b>macOS Intel</b></a>
  ·
  <a href="https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.3/Agent-Pi-DSH-3.9.3-linux-x86_64.AppImage"><b>Linux AppImage</b></a>
  ·
  <a href="https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.3/Agent-Pi-DSH-3.9.3-linux-amd64.deb"><b>Linux DEB</b></a>
  ·
  <a href="https://www.agent-pi.app">官网</a>
  ·
  <a href="https://www.agent-pi.app/docs.html">文档</a>
</p>

3.8.9 的 macOS 系统要求：Apple Silicon 与 Intel 均为 macOS 15 及以上；本版不提供 Monterey 兼容包。

历史 3.8.7 应用源码固定在公开标签 `v3.8.7`（`63815f174216f3d41a26b1c31516bc554400c5e1`）；全平台使用该不可变标签及经核验的发行载荷。后续发布 CI 与官网维护提交不改变应用来源，安装包及 SHA256 以 Release 的实际发布资产为准。

稳定版 3.8.9 应用源码固定在公开标签 `v3.8.9`（`c71c4f90bb51a4e7ac4892e464affc9dd6420417`）。各平台使用同一不可变来源和已核验的运行时载荷，发布日期为 2026-11-10（Africa/Windhoek）。

历史 3.8.8 应用源码固定在公开标签 `v3.8.8`（`28888149e1249661945e17c29d9baf8a725712e1`）；Windows、macOS Apple Silicon / Intel 和 Linux 使用同一不可变来源及经核验的运行时载荷。23 项全平台发行资源及校验文件已公开，下载以实际 Release 资产为准；发布日期为 2026-11-03（Africa/Windhoek）。后续 README、发行说明与官网维护提交不移动应用标签，也不改变已发布安装包字节及 SHA256。

历史 3.8.6 应用源码固定在公开标签 `v3.8.6`（`ba909b19d63bba4276569928f84cf209e23bb777`）；全平台使用该标签与经核验的发行载荷，安装包及 SHA256 以 Release 的实际发布资产为准。

历史 3.8.5 应用源码固定在公开标签 `v3.8.5`（`d8b8e6d1a55ff3e383b340f09cca44d2e38478cf`）；后续提交只维护发布 CI、Mach-O 扫描器及发行说明，不移动标签或变更应用、运行时与核心组件。Windows、Linux 沿用已通过验证的原资产；全平台发行状态以 Release 的实际发布状态与资产门禁为准。

通用办公助手陪你聊天，**Agent Pi DSH 替你干活**：吃透投标、实施、投资的垂直作业系统。长程任务不断档、目标不偏离、证据可追溯——数十份标书文件一次搞定，数千条 BOQ 逐项推导，成果直接落盘为正式文档。

> [!NOTE]
> **3.7.4**：工作台和知识库拆分为原生 DSH 插件，支持自主新建、复制、修改流程及启停模块；既有项目保留流程快照。MPXJ 项目计划改为层级任务表与同步甘特图，支持筛选、定位、详情编辑、撤销重做和另存校验。核心保持 DSH 0.1.7-rc.2，安装包包含官方 `dsh-univer-office` 0.3.5 完整插件，保留 CAD、资源文件栏、可选 Agent Teams、Codex、专业深度、手动模板及报告技能。没有自动排程，不合入 RSI 实验功能。最新已发布版本以 [GitHub Latest Release](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/tag/v3.8.9) 为准。

> [!IMPORTANT]
> **3.7.4**：投标流程保持“DSH 唯一执行、工作台轻量控制、一次点击一次派发”；核心依赖固定到 **`dsh-v0.1.7-rc.2`**（`477b4f4205`）。Agent Pi 适配继续位于产品层启动迁移、profile overlay 和 bundle，DSH 官方源码保持干净。DWG 预览由固定源码与工具链重建，并随 Release 提供对应源码归档。
>
> 本仓库是 **3.x DSH 版源码**，与 [2.6.5 经典版（Craft Agents OSS）](https://github.com/xiangxin2021cn/agent-pi) 分库维护。安装包见 [DSH Releases](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/tag/v3.8.9)。完整产品页：[www.agent-pi.app](https://www.agent-pi.app)

<p align="center">
  <img src="docs/assets/screenshot-market.jpg" alt="Agent Pi DSH 插件市场 · 亮色工作台" width="92%">
</p>

---

## 不是又一个聊天助手

豆包、通义办公、WorkBuddy 面向所有人的日常事务。Agent Pi DSH 只为工程企业的重活而生。

| 维度 | 通用办公助手 | Agent Pi DSH |
| --- | --- | --- |
| 任务尺度 | 几十轮对话就断片、跑题 | 小时级长程任务一次跑完；崩溃只救未完工的部分 |
| 目标控制 | 聊到哪算哪 | 阶段门禁 + 成果树锁定目标 |
| 事实可靠性 | 凭模型记忆编 | 证据门禁：查不到出处就不放行 |
| 专业深度 | 通用模板 | 投标 / 实施 / 投资垂直技能；规范、FIDIC 进知识库 |
| 数据处理 | 长文档读不动，大表格丢行 | 数千条 BOQ 逐项处理，每条带规范出处 |
| 成果形态 | 一段聊天记录 | 落盘的正式成果：版式、带公式报表、出处芯片 |

---

## 投标全流程

一次长程任务，从标书到标稿。中间材料全程不丢，每一步都可核对出处。

1. **标书全量解析，规范入库存起来** — 规范、FIDIC 与特别条款修订逐条对照
2. **数千条 BOQ，逐项界定工作范围** — 不靠印象，每条都有出处芯片
3. **五步推导，算出每一条单价** — 企业数据 + 工法工效 + 实地资源价格
4. **资源汇总与成本推定** — 带公式的组价测算表可以直接改
5. **按项目特征做施工推演** — 可执行的施工策划稿，不是套话
6. **照你的模板编制正式投标文档** — 复刻版式与深度，项目事实永远来自本项目

中标之后，投标阶段的详尽基础资料直接服务实施——成本策划有据可依。

---

## 核心能力

| | |
| --- | --- |
| **内核原生并行工人** | 工具、子任务、会话、权限由 DeepSeek Harness 直接跑，不隔一层自研调度器 |
| **官方本地智能体外派** | 本机 Codex 或 Claude CLI 完成原生安装、登录后，DSH 按独立任务需要通过官方 `subagent_oar` 外派；以实际可用性和当前权限为准 |
| **证据门禁** | 项目特征缺口不能用模型记忆填：找到出处，或由你尽调后授权放行 |
| **Official Outputs** | 统一成果树与阶段总报告写回 `Agent Pi Outputs`；已落盘的成果重启后不再重做 |
| **出处芯片** | 只显示源文件、页或行、题目；证据正文不贴进正式稿 |
| **本地知识库** | 两条入库路、按文档章节切条款、MinerU 转可读表、用户模板、`.apkb` 传递包 |
| **用户模板 DNA** | Writing DNA 技能辅助提取六层约束并绑定当前任务；项目事实取自本项目，实际 DOCX 格式另行核验，复杂排版保留人工复核 |
| **崩溃只救没递交的工人** | 已完工任务不重读、不重派；只找回还没递交成果的工人 |
| **企业级插件** | 技能、工具、工作台页、验收门禁都可以加；官方 Univer Office 0.4.0 随安装包提供，支持软件内 Office 编辑与预览 |

---

## 三个业务域，一套工作台

| 01 / TENDER | 02 / DELIVERY | 03 / INVESTMENT |
| --- | --- | --- |
| **投标** | **实施交付** | **投资研究** |
| 招标解析 · 项目边界 | 合同范围 · 计划进度 | 任务筛选 · 市场承购 |
| BOQ 五步组价 · 量价核对 | 成本商务 · 现金流 | 技术尽调 · 法务 ESG |
| 评审策略 · 正式写作 | 资源采购 · 风险变更 | 财务估值 |
| 递交文件与递交前审计 | 报告审计 · 工期计划器 | 交易决策 |

---

## 架构

发动机是 **DeepSeek Harness**，工作台是 **Agent Pi**。从 3.0 起，循环交给内核；投标 / 实施 / 投资、证据门禁、正式成果仍是本产品的工作台。

```mermaid
flowchart LR
    U["打开项目下任务"] --> W["工作台 tender-host"]
    W --> K["DeepSeek Harness 内核"]
    K --> S["subagent / workflow"]
    S --> O["Official Outputs"]
    O --> C["出处芯片"]
    W --> G["证据门禁"]
    K --> B["本地知识库"]
```

| 层 | 做什么 |
| --- | --- |
| 对话、模型、权限、技能目录 | dsh Web |
| 投标 / 实施 / 投资工作台 | 对话页页签 + 建项目 |
| 阶段准备、证据门禁、成果树 | 工作台插件 |
| 并行拆活 | 内核原生 `subagent` / `workflow` |
| 桌面壳 | Windows 3.9.6 使用 Electron 45.4.1 |

---

## 下载与安装

| 平台 | 文件 |
| --- | --- |
| Windows x64 | [Agent-Pi-DSH-3.9.6-x64.exe (hotfix.1)](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.6/Agent-Pi-DSH-3.9.6-x64.exe) |
| macOS Apple Silicon | [Agent-Pi-DSH-3.9.3-mac-arm64.dmg](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.3/Agent-Pi-DSH-3.9.3-mac-arm64.dmg) |
| macOS Intel | [Agent-Pi-DSH-3.8.9-mac-x64.dmg](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.8.9/Agent-Pi-DSH-3.8.9-mac-x64.dmg) · [zip](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.8.9/Agent-Pi-DSH-3.8.9-mac-x64.zip) |
| Linux x64 | [AppImage](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.3/Agent-Pi-DSH-3.9.3-linux-x86_64.AppImage) · [deb](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.3/Agent-Pi-DSH-3.9.3-linux-amd64.deb) |
| 2.6.5 经典版 | [可与 3.x 并存](https://github.com/xiangxin2021cn/agent-pi/releases/tag/v2.6.5) |

国内加速（Windows）：[gh-proxy.org](https://gh-proxy.org/https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.6/Agent-Pi-DSH-3.9.6-x64.exe)。由第三方提供；不可用时请使用 GitHub 原站。

Windows 3.9.6 hotfix.1 使用兼容旧客户端的安装包文件名。[SHA-256 校验文件](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.6/Agent-Pi-DSH-3.9.6-x64.exe.sha256) · [构建回执](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.6/Agent-Pi-DSH-3.9.6-x64.exe.build.json)

1. 下载对应平台安装包
2. 核对对应安装包的 SHA256。Windows 安装包未签名，SmartScreen 可能提示风险。
3. 打开 **Agent Pi DSH**，选择项目工作区
4. 配置 DeepSeek；看图请用带图片输入的视觉模型
5. 可选：在本机安装 Codex 或 Claude CLI，并完成各自原生登录；实际可用且权限允许时，DSH 可通过官方 `subagent_oar` 委派独立任务
6. 回形针上传资料后直接下任务

覆盖安装前请**完全退出**（不要只关到托盘）。工作目录和 `Agent Pi Outputs` 接着用。会话不从 2.x 迁移。

---

## 版本沿革

| 版本 | 一句话 |
| --- | --- |
| [原 3.9.0 构建记录](./release/github-notes-3.9.0.md) | 历史构建记录。请按平台选择上方下载链接。 |
| [3.8.9](./release/github-notes-3.8.9.md) | DSH rc.1、核心组件升级，macOS DMG 改为 APFS 并加入签名、公证及挂载门禁 |
| [3.8.8](./release/github-notes-3.8.8.md) | 官方 OAR 外派、精简运行时、完整 Office 0.4.0；侧栏恢复、市场独立自检、历史结果标识与受控插件布局迁移 |
| [3.8.7](./release/github-notes-3.8.7.md) | 官方 DSH 0.2.2-alpha.2 master 快照、完整 Univer Office 0.3.9；跨项目 DWG 来源修复与历史消息兼容，保留模板 DNA、知识库、技能与后台执行 |
| [3.8.6](./release/github-notes-3.8.6.md) | 官方 DSH 0.2.2-alpha.2、完整 Univer Office 0.3.8；用户模板 DNA 六层约束、会话任务绑定与实际文稿格式核验 |
| [3.8.5](./release/github-notes-3.8.5.md) | 主线与投标专版独立；官方 DSH rc.3 快照、Electron 45，保留原会话与完整专业工作台 |
| [3.8.2](./release/github-notes-3.8.2.md) | DSH 0.2.1-alpha.2；大 DWG 流式转换、磁盘分页与修复版预览；核心插件更新及工程任务联动 |
| [3.8.0](./release/github-notes-3.8.0.md) | 九个工程插件；图纸与算量、中国招投标工作台；Windows 内置 IFC/BIM 引擎 |
| [3.7.9](./release/github-notes-3.7.9.md) | DSH 0.2.1-alpha.1；pi-ai/Cordis 升级；专业证据判断与主动纠错 |
| [3.7.8](./release/github-notes-3.7.8.md) | DSH 0.2.0-rc.2；CAD 自动导出 DXF；完整文件预览 |
| [3.7.7](./release/github-notes-3.7.7.md) | DSH 0.2.0-rc.1；保留 Univer Office 并评估 OfficeCLI |
| [3.7.6](./release/github-notes-3.7.6.md) | 官方 DSH 主干升级；英文界面修正 |
| [3.7.5](./release/github-notes-3.7.5.md) | 专业任务引导与投标工作流 |
| [3.7.4](./release/github-notes-3.7.4.md) | 用户自主工作台、原生插件架构、专业任务表与甘特图 |
| [3.7.3](./release/github-notes-3.7.3.md) | DSH 0.1.7-rc.2；快捷键、工具热启用、插件与长对话稳定性 |
| [3.7.2](./release/github-notes-3.7.2.md) | DSH 0.1.7-rc.1；附件消息兼容性与显示修复 |
| [3.7.1](./release/github-notes-3.7.1.md) | DSH 0.1.7；项目计划预览编辑；插件与设置迁移 |
| [3.7.0](./release/github-notes-3.7.0.md) | DSH 0.1.6-alpha.2；Univer 0.3.2；工作室标识 |
| [3.6.7](./release/github-notes-3.6.7.md) | DSH 0.1.6-alpha.2；专业深度与历史修复；手动模板及报告技能 |
| [3.6.6](./release/github-notes-3.6.6.md) | DSH rc.2；主动开启官方 Agent Teams；启动恢复与依赖验证 |
| [3.6.5](./release/github-notes-3.6.5.md) | DSH rc.1；官方 V4.1 Flash 原生图片能力；保留资源文件栏 |
| [3.6.3](./release/github-notes-3.6.3.md) | DSH alpha.1；灰度模型原生图片能力；保留完整 Office 插件 |
| [3.6.1](./release/github-notes-3.6.1.md) | DSH 0.1.5-alpha.1；Office 0.2.13 新服务路径；DWG 完整本地预览与取景、性能收敛 |
| [3.6.0](./release/notes-3.6.0.md) | DSH rc.1；DWG 只读预览；固定工具链重建与对应源码发布 |
| [3.5.2](./release/notes-3.5.2.md) | DSH alpha.3 正式升级；长会话与图片投递适配；内核升级必须提升应用版本 |
| [3.5.1](./release/notes-3.5.1.md) | 一次点击一次派发；停止重复扫描；BOQ 与最终冻结门禁修复 |
| [3.5.0](./release/notes-3.5.0.md) | 阶段记忆与 handoff；精准失效；重启/压缩后从磁盘基线恢复 |
| [3.4.2](./release/notes-3.4.2.md) | PageIndex 长文档影子导航；类型化知识面路由；不可变证据包；五域覆盖账本 |
| [3.4.1](./release/notes-3.4.1.md) | DSH alpha.1 兼容；投标七阶段收敛；右侧文件栏与 Agent 模式恢复 |
| [3.3.6](./release/notes-3.3.6.md) | Codex 主对话指派；每会话事务控制；容量匹配与自动压缩；安装后可选启动 |
| [3.3.5](./release/notes-3.3.5.md) | 投标执行链收紧；BOQ 全量覆盖；ChatGPT/Codex 登录；父会话自动接续 |
| [3.3.4](./release/notes-3.3.4.md) | 解析必须抽出实际 BOQ；企业工效优先；预览改价全局重算 |
| [3.3.3](./release/notes-3.3.3.md) | 南非道路投标五份深度分析稿；右侧多格式预览；Univer 软件内编辑 |
| [3.3.2](./release/notes-3.3.2.md) | 知识库完善：独立入口、知识包、用户模板、子目录、`.apkb`、MinerU 转表；内核 `0.1.1-rc.2` |
| [3.3.0](./release/notes-3.3.0.md) | 内核 rc.8；知识库本页解析，列表与上传齐名 |
| [3.2.3](./release/notes-3.2.3.md) | 对话框文件夹只给路径；右键恢复注入对话 |
| [3.2.2](./release/notes-3.2.2.md) | 卸掉 J-Space 出厂技能；不再劫持 DSH 循环 |
| [3.2.1](./release/notes-3.2.1.md) | web_fetch、AnySearch；市场放行写对 pnpm 包名 |
| [3.2.0](./release/notes-3.2.0.md) | 内核 `0.1.0-rc.7`；崩溃只救未递交工人；引用变出处芯片 |
| [3.1.0](./release/notes-3.1.0.md) | 蒸馏模块、知识库、成果树、质检 |
| [3.0.0](./release/notes-3.0.0.md) | 发动机换成 DeepSeek Harness |
| [2.6.5](https://github.com/xiangxin2021cn/agent-pi/releases/tag/v2.6.5) | 经典版（Craft Agents OSS / Goal Loop），可并存 |

---

## 两个仓库 / Two repositories

- **DSH 3.x（当前）**：<https://github.com/xiangxin2021cn/agent-pi-dsh>
- **Craft Agents OSS 2.x（经典版）**：<https://github.com/xiangxin2021cn/agent-pi>

两个版本内核、源码和更新通道均分开；2.6.5 只代表经典版，不代表本仓库版本。

## 许可 / License

Agent Pi DSH 自 3.6.0 起的项目代码和发行物按 [GNU GPL v3](./LICENSE)（`GPL-3.0-only`）发布，以满足随 DWG 预览功能分发的 LibreDWG 组件要求。第三方组件仍保留各自原始许可证与版权声明，详见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。正式 Release 同时提供 CAD 对应源码归档及 SHA256；仅有安装包而缺少该源码资产时，发布门禁会拒绝上线。

## 开发 / Develop

当前开发分支钉住 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的官方 master 快照 `ce7073d51254c26cd63b22a60835b8f948deb447`（版本标识 `0.2.2-alpha.2`），具体提交见 [DSH_PIN](./DSH_PIN)。所有兼容能力均通过 Agent Pi 产品层启动迁移、preset overlay 和 bundle 适配实现；发布门禁要求官方 DSH 子模块保持字节干净。最初迁移记录见 [3.4.0 内核迁移计划](./docs/superpowers/plans/2026-08-29-dsh-0.1.2-alpha.1-migration.md)，后续能力记录见 [3.4.2 WorkSurface 实施记录](./docs/superpowers/specs/2026-08-30-pageindex-worksurface-3.4.2-implementation.md) 和 [3.5.0 阶段记忆实施规格](./docs/superpowers/specs/2026-08-30-stage-memory-3.5.0-implementation.md)。

---

<p align="center">
  <img src="docs/assets/studio-logo.png" alt="Always π AI studio" width="180">
</p>

<p align="center">
  <a href="https://www.agent-pi.app"><b>www.agent-pi.app</b></a>
  · Always π AI studio
  · development kernel: DSH master ce7073d5 (0.2.2-alpha.2)
</p>

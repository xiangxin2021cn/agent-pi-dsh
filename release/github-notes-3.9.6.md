**Windows x64 主线版 3.9.6 hotfix.1**　[下载安装包](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.6/Agent-Pi-DSH-3.9.6-x64.exe) · [SHA-256](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.6/Agent-Pi-DSH-3.9.6-x64.exe.sha256) · [构建回执](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.6/Agent-Pi-DSH-3.9.6-x64.exe.build.json)

本次更新仅适用于 Windows。Apple Silicon 和 Linux 请继续使用 [3.9.3](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/tag/v3.9.3)，Intel Mac 请使用 [3.8.9](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/tag/v3.8.9)。也可在[官网](https://www.agent-pi.app/#download)按系统下载。

## 本次更新

- 采用官方 [DSH 0.3.0-rc.1](https://github.com/deepseek-ai/deepseek-harness/tree/bb6cdc38265d7e445b9ae6e18ff025cc918a9b87) 和 Electron 45.4.1。插件市场升级至 1.88.1，AnySearch 升级至 0.1.9，Router Standard 升级至 0.3.0。
- 支持从 CAD 和 PDF 图纸提取构件信息，复核比例、位置和数量后导出轻量 IFC4 模型。完整 BIM 几何计算需要另配兼容引擎。
- [Univer Office](https://github.com/dream-num/dsh-univer-office) 继续通过 DSH 官方插件管理页按需安装。本次安装包不含 Univer Pro SDK。
- Windows 更新改从官网获取清单，下载后核对文件大小和 SHA-256，再由用户确认安装。

同步内置 SuperInjector 0.3.5 和 Unlimited Effort 0.4.1。Univer Office 对应的官方插件版本为 0.7.0。

## 安装与校验

Windows 3.9.3 等旧版用户可检查更新。已使用本地 3.9.6 的用户请手动下载。覆盖安装前，请备份项目并完全退出应用及托盘。安装包未签名，Windows 可能显示 SmartScreen 提示。

安装包为 618,958,207 字节。为兼容旧版更新器，发布文件名沿用 Agent-Pi-DSH-3.9.6-x64.exe。其内容与构建回执中的 Agent-Pi-DSH-3.9.6-hotfix.1-x64.exe 逐字节相同。

**SHA-256**

`db6c383b09f318a04f18e77e9785ce4499e80ba29143bd997bbbebab445ba553`

## 源码与许可

[主线对应源码](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.6/Agent-Pi-DSH-3.9.6-hotfix.1-corresponding-source.tar.gz) · [正式构建标签](https://github.com/xiangxin2021cn/agent-pi-dsh/tree/v3.9.6-hotfix.1) · [第三方声明](https://github.com/xiangxin2021cn/agent-pi-dsh/blob/v3.9.6-hotfix.1/THIRD_PARTY_NOTICES.md) · [GPL-3.0-only](https://github.com/xiangxin2021cn/agent-pi-dsh/blob/v3.9.6-hotfix.1/LICENSE)

应用源码提交为 `b2da733b41d9b7c9c03bafd85919c344c2e0a548`。可按正式标签递归克隆以取得 DSH 子模块，或把[固定版 DSH 源码](https://github.com/deepseek-ai/deepseek-harness/tree/bb6cdc38265d7e445b9ae6e18ff025cc918a9b87)放入 vendor/deepseek-harness。Windows 构建入口为 scripts/pack-win.ps1。

[CAD Host 对应源码](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.6/Agent-Pi-DSH-3.9.6-CAD-host-corresponding-source.tar.gz) · [CAD 查看器原对应源码](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.3/Agent-Pi-DSH-3.6.2-CAD-corresponding-source.tar.gz) · [查看器校验文件](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.9.3/Agent-Pi-DSH-3.6.2-CAD-corresponding-source.tar.gz.sha256)。历史原生 BIM 运行库的[对应源码](https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/v3.8.9/Agent-Pi-DSH-3.8.0-BIM-corresponding-source.tar.gz)继续保留。本版轻量 IFC4 功能的源码位于应用源码包内 packages/engineering-bim。

**Windows x64 only.** The installer includes DSH 0.3.0-rc.1 and on-demand Office support. It is unsigned. Verify the SHA-256 above before installing. Apple Silicon and Linux remain on 3.9.3. Intel Macs remain on 3.8.9.

<!-- agent-pi-release-meta: {"schema":1,"appVersion":"3.9.6","buildRevision":"hotfix.1","platforms":["windows"],"kernel":{"releaseTag":"dsh-v0.3.0-rc.1","commit":"bb6cdc38265d7e445b9ae6e18ff025cc918a9b87"}} -->

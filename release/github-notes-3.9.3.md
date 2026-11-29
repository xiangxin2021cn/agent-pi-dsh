# Agent Pi DSH 3.9.3 主线候选版

DSH 从 0.2.3-alpha.2 升至 0.2.3-alpha.3，采用与官方发布标签源码树一致的提交。

- 插件市场从 1.80.0 升级到 1.85.1。市场保留 Agent Pi 的所有者鉴权、升级失败回滚和遥测选择。
- Univer Office 从 0.5.1 升级到 0.6.2。公式和文档转换原生绑定升至 1.3.1。修复新版打印工具传入浏览器配置目录后无法导出 PDF 的问题。DSH 使用的 LibreOffice Kit 升至 0.2.4。
- 新版支持在插件页启用连接器和语音朗读。主线会在重启后保留用户选中的内置插件。官方实验性 IM 及侧栏对话仍为按需安装。
- 修复新版工具接口在创建会话时引发的错误，保留普通会话和绑定项目的工具权限。修复从专业化工作台打开原生插件页后，工作台遮挡连接器标签的问题。
- Agent Pi 使用现有 Office 预览和 Univer 编辑器。官方实验性原生预览另需官方桌面的共享纹理接口。

[DSH 官方提交](https://github.com/deepseek-ai/deepseek-harness/commit/bb64ccbbf1961926ea452b0f63447514b8cfa474) · [上游发布说明](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.3)

<!-- agent-pi-release-meta: {"schema":1,"appVersion":"3.9.3","kernel":{"sourceKind":"official-master-snapshot","packageVersion":"0.2.3-alpha.3","commit":"bb64ccbbf1961926ea452b0f63447514b8cfa474"}} -->

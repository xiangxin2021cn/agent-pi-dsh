# Agent Pi DSH 3.9.2 主线候选版

本次将 DSH 更新至 0.2.3-alpha.2，采用与官方发布标签源码树一致的发布提交。Windows 打包时会验证自带的 Node.js 满足新内核要求，当前采用 24.22.3。

- 插件市场从 1.73.21 升至 1.80.0。检查更新遇到网络错误时，界面会区分缓存记录和本次检查结果。匿名使用统计默认关闭，可在市场设置中主动开启。
- Univer Office 从 0.5.0 升至 0.5.1。隔离测试中，编辑带图片的 Excel 工作簿后再次导出，目标单元格值正确，嵌入图片的 SHA-256 与原图一致。
- AnySearch 0.1.8 和 Super Injector 0.3.5 已适配新内核。Router Standard 沿用已适配的版本，上游 0.3.0 的会话读取和 Git Bash 执行方式仍需单独适配。

Windows 隔离桌面验收中，通过添加工作区入口打开了带中文和空格路径的测试项目。项目成功写入 DSH 并出现在侧栏，专业化工作台、市场客户端和 Office 服务均已加载。

[DSH 官方提交](https://github.com/deepseek-ai/deepseek-harness/commit/267805d20da3ba5417bd8d8f3f92cfb7fe232d71) · [上游发布说明](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.2)

<!-- agent-pi-release-meta: {"schema":1,"appVersion":"3.9.2","kernel":{"sourceKind":"official-master-snapshot","packageVersion":"0.2.3-alpha.2","commit":"267805d20da3ba5417bd8d8f3f92cfb7fe232d71"}} -->

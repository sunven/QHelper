# QHelper 前端助手

> 专为前端开发者设计的 Chrome/Chromium 浏览器扩展工具箱

[![License](https://img.shields.io/badge/license-ISC-blue.svg)](LICENSE)
[![Chrome Version](https://img.shields.io/badge/chrome-1.2.0-green.svg)](https://github.com/sunven/QHelper)

## 简介

QHelper 前端助手是一款实用的浏览器扩展，集成了前端开发中常用的 10+ 工具，并新增了 **sidepanel-first 的网页总结能力**：在当前网页旁边打开侧边栏，边看原文边查看 AI 摘要，并围绕全文连续追问。

## 功能特性

### 常用工具

| 工具 | 功能描述 |
|------|----------|
| 自动刷新 | 为指定 URL 设置固定间隔自动刷新，支持临时刷新、单页暂停和全局总开关 |

### AI / 阅读辅助

| 工具 | 功能描述 |
|------|----------|
| 网页总结（侧边栏） | 在当前网页旁边打开 Side Panel，提取已加载正文（超长会截断并标记），调用你配置的兼容 OpenAI 接口总结并连续对话 |

### 其他工具

| 工具 | 功能描述 |
|------|----------|
| 清除站点数据 | 按站点清理 Cookie、localStorage、sessionStorage、IndexedDB、Cache Storage 与 Service Worker，也可以显式选择全部站点 |

### 特色功能

- 工具发现：弹窗和工具侧栏支持名称、用途与别名搜索；方向键选择、Enter 打开、Escape 清空，星标收藏在两处共享
- GitHub 集成：在 GitHub 仓库首页添加 "Zread" 按钮，并提供当前仓库 Star History 浮窗
- Side Panel 网页总结：保留“边看边读”的 adjacent-reading 体验
- 本地存储：工具内容和网页总结配置保存在浏览器本地
- 隐私保护：默认不上传数据；仅当你配置接口并主动总结、提问或重试时，网页正文及相关问答才会发送到你指定的接口
- 接口拦截按站点生效：规则只保存本地，仅在您为具体站点启用后注入该站点页面；页面脚本可能读取规则，请勿放置长期有效的凭证
- 离线优先：除网页总结外，其余大多数工具均可离线运行

## 安装方式

### 从 Chrome 应用商店安装（推荐）

> 即将上架，敬请期待

### 开发版安装

1. 克隆本仓库
   ```bash
   git clone https://github.com/sunven/QHelper.git
   cd QHelper
   ```

2. 安装依赖
   ```bash
   pnpm install
   ```

3. 构建扩展
   ```bash
   pnpm build
   ```

4. 加载到浏览器
   - 打开 Chrome/Chromium 浏览器
   - 访问 `chrome://extensions/`
   - 启用"开发者模式"
   - 点击"加载已解压的扩展程序"
   - 选择项目目录下的 `.output/chrome-mv3` 文件夹

## 网页总结入口

- 打开扩展 popup，顶部可以直接点击 **“总结当前网页”**
- 或者在普通网页中 **右键**，选择 **“使用 QHelper 总结当前网页”**
- 两个入口都会在当前网页旁边打开 Side Panel；配置齐全且没有该页对话时直接开始总结，已有同一标签、同一网址的对话则恢复。
- 总结后可连续提问；回答使用开始总结时的正文快照（超过 15 万字符会截断并标记）。切换或关闭原标签页不会改变对话来源，更新原文需主动重新读取。
- 每个浏览器窗口只保留一段对话；替换前会提醒。关闭侧栏会停止生成并保留已有内容，重开后可继续；关闭窗口、退出浏览器或清除对话后删除。
- 长文会分段阅读，旧问答会自动整理成记忆，可能增加请求数和等待时间；完整聊天记录保留，压缩不保证逐字记忆。
- 仅处理当前已加载的文字正文，不自动翻页、滚动加载、读取链接目标或识别图片。

## 开发

```bash
# 安装依赖
pnpm install

# 开发模式（热重载）
pnpm dev

# 生产构建
pnpm build

# 类型检查
pnpm type-check

# 代码检查
pnpm lint

# 代码格式化
pnpm format
```

## 技术栈

- **构建框架**: [WXT](https://wxt.dev/) - Web Extension Tools
- **前端框架**: React 19 + TypeScript
- **样式方案**: Tailwind CSS v4
- **图标库**: Lucide React

## 隐私政策

本扩展承诺：

- 不收集或上报匿名统计数据
- 不使用任何第三方追踪服务
- 工具内容和网页总结配置默认只保存在浏览器本地
- 仅当你配置接口并主动总结、提问或重试时，网页正文及相关问答才会发送到你指定的兼容 OpenAI 接口

详细隐私政策请查看：[隐私政策](https://sunven.github.io/QHelper/privacy.html)

## 权限说明

| 权限 | 用途 |
|------|------|
| `cookies` | 用于"清除站点数据"功能，读取与删除目标站点的 Cookie |
| `browsingData` | 用于"清除站点数据"功能，清理 localStorage、IndexedDB、Cache Storage 与 Service Worker |
| `tabs` | 用于在新标签页打开工具、获取当前网页信息，以及按规则刷新标签页 |
| `activeTab` | 用于从当前活动网页打开网页总结侧边栏 |
| `storage` | 用于存储用户偏好设置、`webSummaryConfig` 和自动刷新规则 |
| `sidePanel` | 用于打开网页总结侧边栏 |
| `contextMenus` | 用于在网页右键菜单中展示“使用 QHelper 总结当前网页”入口 |
| `alarms` | 用于持久刷新规则的定时调度 |
| `host_permissions` | 用于 GitHub 页面集成、网页总结内容提取和自动刷新浮标 |

## 贡献

欢迎提交 Issue 和 Pull Request！

## 许可证

[ISC](LICENSE)

## 作者

[sunven](https://github.com/sunven)

---

[Chrome 应用商店](https://chrome.google.com/webstore) · [报告问题](https://github.com/sunven/QHelper/issues) · [功能建议](https://github.com/sunven/QHelper/issues)

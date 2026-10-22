# Arcloom 真实宿主验收

> 用途：记录非 demo 的 Vite + React 宿主接入与 AI 修改闭环的复测步骤和证据。
> 什么时候更新：宿主接入协议变化、闭环复测或发现兼容性问题时。
> 不要写什么：长期路线、宿主完整源码、未经验证的兼容范围。

## 正式工作区接入（2026-10-22）

本节为用户选择后的正式接入；下方原有记录仍是此前的隔离验收，不再把“原目录未改”解释为当前状态。

- 宿主目录为 `/Users/heqiao/Desktop/Claude练习/项目9-fx-ui组件库`；通过 `file:../dev-inspector/packages/*` 与 `--install-links` 安装本地包快照，未发布 npm 版本。已有 Vite 插件与 TSX registry 保留，runtime/CSS/config 迁为 DEV 内动态 import。
- 配置保留宿主真实 Button 规格，新增 12 个公开 `--arc-*` 颜色 Hook 的引用；无字号、间距、阴影等宿主声明时将预设留空，避免继承 demo 配置。组件实现和 Token SSOT 未改。
- 实际浏览器验证：复制按钮改文案后保留 1 个 SVG；任务日志准确包含原文、预览文案、当前实例范围及 #intro 锚点 selector；DOM 查询唯一命中；重置恢复原文、修改篮归零；Library 中 12 个声明项名称和值引用一致，Button 真实预览正常。
- doctor 全部通过，重复 init dry-run 的 changed=[]；构建与性能预算通过，8 个生产 JS/CSS 不含三类 Inspector 标记。宿主视觉回归 257 passed，使用空闲 8774 端口的 Studio 回归 35 passed。
- 宿主 check-all 初次 57 项通过、2 项失败：Studio 默认端口与 8766 demo 冲突，已复跑通过；迁移审计拒绝 docs/data/icons.manifest.json 来源，输入哈希匹配且脚本/图标与接入前一致，保留为独立已有失败。不能据此宣称整个宿主全部检查通过。
- 正式开发服务保留在 `http://127.0.0.1:8772/`；原 DevInspector demo 的 8766 未停止。两仓库本轮改动均未提交或推送；宿主原有和并行改动保留。

## 环境与范围

- 验证日期：2026-10-22；浏览器为 Codex 内置浏览器。
- 宿主：已有 Arcloom 文档站，React 19 + Vite 8 + shadcn open-code；使用真实入口、页面、组件、主题和 `src/dev-inspector.config.tsx`。
- 所有接入与源码实验都在隔离副本完成，原 Arcloom 目录未修改。该副本不是另写的示例页面。
- 最终 runtime / Vite companion 使用 `npm run test:consumer` 所生成 tgz 解包后的 package 内容；宿主依赖复用已安装的本地依赖，未向 npm 发布。
- 本机临时副本定位信息见 `/tmp/dev-inspector-arcloom-current.json`；临时目录被清理后需重新制作副本。

## 复测步骤

1. 复制宿主源码和其相对 import 的依赖闭包，包含所引用的 practices 源码、静态图片和本地字体。隔离 node_modules 中的 Inspector 两包，不覆盖原项目依赖。
2. 运行 `dev-inspector init <副本> --skip-install --json`：已有 factory Vite config、挂载入口、TSX preview registry 应保留；不能创建另一份 `.ts` 配置。
3. 对旧静态导入接入运行 doctor，应提示生产隔离风险；在副本入口把 runtime、CSS、项目配置改为 DEV 条件内动态 import，保留其命名导出的 `devInspectorConfig`。
4. 在同一个 TSX 配置里引用宿主现有 token，例如 `colorPalette` 的 `val: "var(--surface)"`、`token: "--surface"`，不复制主题颜色数值。启动后在 Library 确认该 token 出现。
5. 在开始使用页选择真实复制按钮。面板应展示 `button` 和文案；不把宿主 surface / toolbar 误映射成内置 primary / S/M/L 控件。
6. 把文案从 `复制本页内容` 预览改为 `复制此页内容`。按钮应仍有一个 SVG 复制图标，任务的 selector 应只命中这个按钮。
7. 点击 `发送给AI`，核对当前元素范围、修改前后文案与源码约束；由任务反查 `src/lib/document-page-actions.tsx` 的 `labels.copyPage` 和 `src/App.tsx` 的调用处。
8. 在副本 `App.tsx` 的调用处仅为 `page === "intro" && lang === "zh"` 传入新的 `copyPage` 文案，不改共享 Button、主题 token 或全局语言字典。重载后确认新文案来自源码，面板已退出，图标仍存在；英文保持 Copy page。
9. 运行宿主 Vite 生产构建，扫描生成的 JS 和 CSS：不含 `dev-inspector-root`、`请选择页面元素`、`.di-panel`。

## 已验证证据

| 验收项 | 结果 |
|--------|------|
| init 保留已有接入 | changed 为 []；TSX 配置、入口和 Vite config 字节保持；未生成第二份配置 |
| doctor 与动态导入 | 旧静态导入被识别；副本迁移后 doctor 全部通过 |
| 配置声明 | 真实 Button preview registry 正常加载；Library 展示 --surface / Arcloom / surface |
| 组件编辑边界 | Button 名称正确；外部未验证的变体与尺寸控件不展示 |
| 任务定位 | 实际 DOM 查询 matches 为 1，且正确命中目标按钮 |
| 文字预览 | 改后仍保留 1 个 SVG，原按钮包装与子节点未清空 |
| 源码闭环 | 重载后文案为复制此页内容、SVG 为 1、di-selected 为 false；源码调用处只覆盖中文 intro 实例 |
| 生产隔离 | 构建成功；最终 8 个 JS/CSS 文件中三类 Inspector 标记均为 0 |

## 覆盖边界

- 验证的是插件接入与文案修改闭环，不是 Arcloom 全项目功能验收；未运行其完整治理或全站视觉基线。
- 外部变体、尺寸、状态与颜色的源码映射仍需另行声明和验证；真实 preview registry 不代表这些编辑方式已经兼容。
- 动态 DOM、混合属性和混合范围的实际回归见 `tests/inspector-ui-cases.md`，不以这一个按钮的结果替代。

# 测试与验收

> 本文件回答：当前项目怎么做最小验证，怎样判断 AI 没有跑偏。
>
> 用途：定义测试方法、最小验收和复测入口。
> 什么时候更新：测试策略、验收标准、复测命令变化时。
> 不要写什么：当前项目状态、交接下一步、与测试无关的路线图。

## 最小检查

- 结构改动后运行：`bash scripts/check-runtime.sh .`
- 路由相关改动后复测对应 case
- 代码改动后记录是否已测、怎么测、还有什么未覆盖

## Dev Inspector 包验收

- 类型检查：`npm run typecheck`
- CLI 集成、Inspector 纯逻辑与路由文档契约：`npm test`
- Inspector 纯逻辑快速回归：`npm run test:core`
- 真实消费端打包、安装、开发服务和生产隔离：`npm run test:consumer`
- 全 workspace 构建：`npm run build`
- Demo 构建：`npm run build:demo`

`test:consumer` 必须从真实 `.tgz` 解包后的内容接入临时 Vite + React 项目，不能直接引用 workspace source。两包内容须复制进消费项目自己的 `node_modules`，避免把依赖解析到包外的临时解包目录。它同时抓取实际入口转换后的 runtime / CSS / config 动态 import 并逐项请求验证，再检查 `init/doctor`、开发接口、写入目录边界、非法请求、请求体上限，以及生产产物不包含 Inspector runtime。

组件映射交互复测：在 demo 打开 `Library -> 完整设计库 -> Components -> 外部横幅`，确认初始状态为 `映射待确认`；点击 `确认映射` 后按钮消失、修改篮变为 1、`发送给AI` 可用。没有 `componentPreviews` 的映射必须显示 `暂无真实预览`，不能显示其他组件的 fallback 矩阵。

核心 UI 回归见 `tests/inspector-ui-cases.md`。纯逻辑覆盖草稿合并、原始值保留、对象与范围隔离、任务内容、实例 selector，以及 inline style / class 重叠预览的恢复；真实浏览器另外验证选择边界、React 选中态切换、预览和重置。CLI 用例同时检查重复 init 不覆盖自定义配置，已存在 TSX preview registry 时不生成第二份配置。

组件识别回归覆盖 Button / Icon / Badge / Card / Form / Control 的既有分支，文案回归覆盖图标、包装、隐藏内容、子组件和空值往返。真实宿主的可复测流程及证据见 `tests/arcloom-host-acceptance.md`。

样式拆分必须保持规则与层叠顺序；消费端测试检查发布的 `style.css` 包含各样式区块且不引用源码 `styles/`，并同时检查生产产物不含 Inspector runtime 与 CSS 标记。

## 路由测试

如果当前项目使用 Project OS 路由，至少确认：

- 项目级请求先进入 `project-setup`
- 设计请求进入 `design-system`
- 页面 / 组件实现进入 `frontend`

## 本次长期收口验收索引

2026-10-22：以下五项均有实际证据；保留后续扩展能力的边界，不以此推断全场景兼容。

| 目标 | 验收证据 |
|------|----------|
| 启动入口与说明一致 | 根 scripts 与 README 对齐；实际执行根 `npm run dev -- --port 0` 并取得 HTTP 200，临时服务随后关闭 |
| 产品 / 治理边界与路由 | AGENTS 边界说明、静态契约测试；Claude CLI 注入仓库规则的实际七项首响应 7/7，限定范围见 `tests/cases.md` |
| 核心交互回归 | `npm test` 37/37；浏览器 U1–U17，见 `tests/inspector-ui-cases.md` |
| 核心逻辑与样式拆分 | 内部模块职责见 `docs/CODE_STRUCTURE.md`；七份 CSS 按原顺序串接与拆分前逐字一致，发布 CSS 经 esbuild 同选项规范化后完全一致；typecheck、workspace / demo 构建通过 |
| 非 demo 真实宿主闭环 | Arcloom 隔离副本完成接入、真实 token / preview、AI 任务、源码编辑、重载和生产隔离，见 `tests/arcloom-host-acceptance.md`；真实 tgz 消费端验收通过 |

## 交付前检查

- `PROJECT.md` 是否反映当前状态
- `HANDOFF.md` 是否写清下一步
- 如果形成新规则，是否更新 `docs/LESSONS.md`
- 如果有结构性变化，是否更新 `docs/CHANGELOG.md`

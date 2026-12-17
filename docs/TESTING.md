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

## 客户页点选验收

启动试点（`npm run dev:pilot`），执行 `node tests/arcloom-selection-pilot.mjs`。独立 Chromium 会话覆盖新增按钮拦截、单击整表、双击单元格、两级返回、无源码提示、清除选区、浏览搜索和分页、重新点选及分对象草稿保留；不提交任务。截图见 `tests/evidence/selection-interaction/`。

`tests/inspector-selection.test.mjs`（随 `npm test`）覆盖空白回整页、覆盖层不被 overflow 裁切、超长对象虚线边、悬停名称与表格提示、仅记录虚线框、范围芯片层级菜单（预览、上一层、Esc、×）、Alt+↑ / ↑、工具条避开整行、单框样式与滚出屏幕后定位。

## 文档检查

`bash scripts/check-runtime.sh .` 检查本项目文档入口与 Markdown 本地链接。已移除治理框架的固定首响应和路由契约测试；产品功能测试继续保留。

## 本次长期收口验收索引

2026-10-22：以下五项均有实际证据；保留后续扩展能力的边界，不以此推断全场景兼容。

| 目标 | 验收证据 |
|------|----------|
| 启动入口与说明一致 | 根 scripts 与 README 对齐；实际执行根 `npm run dev -- --port 0` 并取得 HTTP 200，临时服务随后关闭 |
| 产品 / 治理边界与路由 | 历史阶段曾验证治理路由；2026-11-06 已下线该框架及专用测试，现以简明 AGENTS 与文档检查维护项目边界 |
| 核心交互回归 | `npm test` 37/37；浏览器 U1–U17，见 `tests/inspector-ui-cases.md` |
| 核心逻辑与样式拆分 | 内部模块职责见 `docs/CODE_STRUCTURE.md`；七份 CSS 按原顺序串接与拆分前逐字一致，发布 CSS 经 esbuild 同选项规范化后完全一致；typecheck、workspace / demo 构建通过 |
| 非 demo 真实宿主闭环 | Arcloom 隔离副本完成接入、真实 token / preview、AI 任务、源码编辑、重载和生产隔离，见 `tests/arcloom-host-acceptance.md`；真实 tgz 消费端验收通过 |

## 交付前检查

- `PROJECT.md` 是否反映当前状态
- `HANDOFF.md` 是否写清下一步
- 如果形成新规则，是否更新 `docs/LESSONS.md`
- 如果有结构性变化，是否更新 `docs/CHANGELOG.md`

## 单页自动生成验收

- `npm test` 保留原 62 项回归并增加源码边界、模型协议、HTTP 门禁、真实 Chromium 候选 / 应用 / 撤销 / 恢复与候选选择桥接测试。固定响应集成测试会启动本机 Vite 与 Chromium，需安装 Playwright 浏览器。
- `npm run check:generation` 在隔离试点副本执行两个设计模式 × 四个动作；真实搜索、分页、全选、新增合成记录、配色、源码哈希、应用后构建 / 重载和撤销均实际执行，截图覆盖 1440×900 与 1280×800。
- `npm run check:pilot`、`npm run build:pilot`、`node scripts/check-arcloom-pilot.mjs --artifact` 分别检查真实项目9 API、构建和生产隔离；`npm run test:consumer` 从真实 tgz 验证显式生成能力与默认待配置状态。
- 真实模型须使用相同动作矩阵另建证据，不复用 fixture 报告冒充完成。未配置 API、检查失败或未执行任一必测项，整体验收不能标记通过。人工仍需判断视觉是否满意。
- 当前矩阵、限制、原生截图与命令凭证：`tests/generation-acceptance.md`、`tests/evidence/generation-v1/`。

### 悬浮设计入口

`generation-toolbar.test.mjs` 使用真实 Chromium 验证工具条与原 v2 请求协议、局部 / 整页范围、旧选区拦截、自动详情、基线匹配的撤销、断线恢复和未配置状态；另挂载完整 Inspector，在宿主空字重预设下选中普通文字，防止整棵编辑界面卸载。主工作区保留原生截图，隔离消费副本复测两个模式的完整固定响应矩阵。最新命令输出在 `tests/evidence/design-toolbar/validation/`，不覆盖前一轮通过凭证。

### 组件规范约束

`generation-spec.test.mjs` 覆盖规范文件校验（字段、token 形状、id 重复、source）、提示词可改清单、只改固定槽位的识别、源码规范值检查（裸值 / 混入原始值 / 未登记 token / 空值状态 / 只判断新增值）与槽位检查（逐实例、缺实例、选区不在实例内）；并用固定响应 HTTP 模型 + 真实 Chromium 串起一条规范链路：未登记规范与非局部选区被拒、只改固定槽位在创建时拒绝、全部跳过落 `skipped` 且不动源码、部分跳过照常生成并在应用后复测槽位、裸值与未登记 token 被源码检查拦下、用库内 token 但不属于该槽位被运行时检查拦下。`generation-spec-ui.test.mjs` 用真实 Chromium 验证工具条固定项提示、规范推导的 placeholder、「去设计库改规范」入口、请求只带规范 id，以及「已跳过」列表与「规范限制 · 未生成」状态。

### 多对象一次修改

`generation-batch-toolbar.test.mjs` 挂载完整 Inspector，验证多对象草稿、整组发送、重定位、重叠核对、忙碌冻结、候选续改和分组历史。`generation-batch.test.mjs` 覆盖不可变基线上的补丁与身份重映射；`generation-batch-browser.test.mjs` 直接测量实际文本 / 数值并验证候选定位桥。`generation-engine.test.mjs` 通过固定响应 HTTP 模型和真实 Chromium 串起三对象生成、单处续改、整组应用 / 撤销及漏项失败。结果和证据区分 API fixture、固定响应执行器和真实模型，见 [多对象验收](../tests/batch-design-acceptance.md)。

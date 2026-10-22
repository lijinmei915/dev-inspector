# 当前交接

> 用途：回答“上一轮做了什么、现在能不能继续、风险是什么、下一步具体干什么”。
> 什么时候更新：完成一次连续任务后，或风险、阻塞、下一步发生变化时。
> 不要写什么：长期路线图、完整历史、产品介绍、已经稳定的架构决策全文。

## 当前状态

- 本地提交范围：主题来源整理、全部配置对应提示及测试 / 截图凭证一并保存；提交号以 git log 为准。本仓库历史 `.ai/`、`.project-os/`、`docs/data/` 不纳入，项目9宿主工作区不在本次提交范围，尚未推送。
- 接入主线：双 npm 包现已具备 `dev-inspector init/doctor` CLI；初始化会注入 Vite 服务端插件、生成 `src/dev-inspector.config.ts`，并在应用入口使用 DEV 条件内动态 import，避免生产包包含 Inspector。真实 `.tgz` 消费端测试已覆盖安装、开发接口、CSS 落盘、请求校验和生产构建隔离。
- 配置 SSOT：`src/dev-inspector.config.ts` 统一承载 `componentMappings`、`componentPreviews` 和 `tokens`。映射状态为 `pending` 时只在 Library 显示；点击 `确认映射` 后进入修改篮，由 AI 写回 `confirmed`，重载后才参与页面识别。外部映射没有真实 preview 时只显示占位和 selector，不借用内置矩阵冒充真实组件。
- 当前做到：组件模式默认面板和 `Component Capability Registry` 已实现；Button / Icon / Badge / Card 已有组件级白名单属性；Card 已改为真实变体，并开放当前实例的标题/说明文可编辑内容，状态标签作为子组件入口可继续选中；面板视觉已收敛为 `发送给AI` 单主按钮；组件命名已按 source selector / display name / attributes 三层记录；`本次修改内容` 已改为跨对象本地草稿篮；Inspector 内部插件区只保留 `组件制作`，产品心智独立、技术上先内置在 DevInspector 包内；当前组件制作 MVP 收口为“普通元素创建组件规格”：底部 `创建组件` 打开轻量抽屉，先确认 `容器`，再按容器展示有限 `用途` 推荐，并联动生成组件名和使用场景后写入 `本次修改内容`；`归类` 已定义为对象职责路径，例如 `页面 / 标题`、`列表 / 功能列表`，不再混入全量已有组件列表，也不维护无限用途枚举；同一归类已有组件时提示 `复用已有组件 / 新建同类组件`；`可改内容` 已改为自动识别字段列表，子组件或固定封装内容以只读项展示；暂不做组件库浏览、多变体、加入已有组件或基于当前组件生成新组件；样式复用统一走 `复制样式` -> `本次修改内容` -> `发送给AI`。
- 新增：面板顶部已接入 `Library / 设计库` 固定入口；第一版提供轻量抽屉和 Admin Shell 全开管理页。全开页包含 `Tokens`、`Components`、`Changes`、`Usage` 四个主导航，支持详情 / 编辑表单、修改篮复核、使用治理，以及 Tokens / Components 的受控新增 / 编辑 / 删除草稿。Components 已从纯表格改为按分类筛选，并在中间区域优先展示宿主通过 `componentPreviews` 注入的真实组件预览卡片；真实组件实例已支持规格级选中，右侧按具体规格展示用途、能力项、props、selector、token 绑定和业务页面使用次数。
- 新增：外部项目接入采用“CLI 建立基础接入 + 项目侧轻声明 + 自动识别 + 人工确认映射”；基础接入已实现，完整组件映射仍按真实项目逐步验证。
- 对外接入：`@lijinmei-810/dev-inspector` 和 `@lijinmei-810/dev-inspector-vite` 的包内 README 已统一推荐 CLI 接入和开发态动态导入。
- 当前阻塞：无明确阻塞；Input / Textarea / IconButton 等组合组件尚未进入能力表。
- 当前授权的五项长期收口目标已验收；后续维持内核与现有回归。新增组件类型或外部能力协议需另定任务范围。

## 最新：其余配置对应提示

- 用户明确要求把其余配置也接上。`StyleHint.tsx` 替代单一 padding 边界，统一监听现有面板字段；增加外边距、gap、位置、尺寸、对齐、背景、边框、圆角、阴影、文字、外观与组件属性提示。内容插槽和 Badge 子组件指向真实节点，不把整个 Card 当标题区域。
- 覆盖层只读、不入篮，支持单边 / 单轴、键盘聚焦、滚动跟随和退出清理。负 margin 保留符号；不确定的分布空间画虚线，阴影仅提示作用对象；变换和多片段边界见交互文档。沿用当前紫色主题，不替换项目9组件。
- typecheck、45 项测试（含新增 5 项间距 / 圆角几何测试）、workspace 构建及真实 tgz 消费端验收通过；浏览器覆盖和截图见 `tests/inspector-ui-cases.md` 与 `tests/evidence/style-hints/`。
- 本轮先保存主页面两条原草稿再用临时页测试。全部 TSX 定稿后恢复原两项目标改动；本仓库改动纳入本地提交，尚未 push，项目9的安装副本尚未更新。已有自定义间距任务文本的单位格式问题仍未修复；覆盖层读取实际 CSS 数值，不依赖该文本。

## 前轮：内边距对应提示

- 用户要求悬停内边距时在页面显示所在区域；新增内部 `PaddingHint.tsx` 与纯几何 `padding-geometry.ts`，只在内边距字段包裹 display:contents 边界，原组件实现保留。提示读取当前对象实际 padding，以独立 pointer-events:none 覆盖层绘制，不入篮、不改宿主样式；支持键盘聚焦、自定义单边、零值、滚动跟随和退出清理。
- 轴对齐矩形支持平移/正向缩放，旋转、倾斜、3D、多片段及不可见/已移除目标不画误导区域；外边距和 gap 未扩展。视觉复用当前主题，新增提示专用槽位，不替换项目9组件。
- typecheck、40 项测试（含 3 项几何测试）、构建与真实 tgz 消费端验收通过；消费端测试经允许后启动本地临时服务复测，最初沙箱禁用监听导致的失败不是代码失败。浏览器验收见 `tests/inspector-ui-cases.md`。当前 demo 的 TSX 更新会重建内存草稿，已在最终代码定稿后恢复原两项目标改动；边框原始计算值重读为 0.625px，不等于原记录的 0.892857px。复盘见 LESSON。
- 临时测试页已关闭；主页面保留当前选中容器与原两项目标改动。未 commit / push。临时页另观察到自定义内边距修改记录的 `2px4px` 单位格式异常，尚未单独修复，不影响覆盖层读取的实际值。

## 保留视觉的主题整理第一轮

- 用户授权先整理 Inspector 自身主题、保留截图作对照。新增 `tokens/inspector-theme.json` 与生成器，96 个局部变量承接样式颜色、常用圆角、字体栈和面板阴影；四个文字色引用既有 typography SSOT。7 份消费样式的规则顺序与解析后的值保持一致，未改 TSX、组件实现或宿主配置。
- 16 项项目9公开角色参考已按实际合同校验，全部标记 reference-only，保留成熟度与版本；无宿主变量继承、Foundation 修改或真实组件替换。未映射的兼容值不冒充 Arcloom 语义。
- 当前 demo 8766 未刷新，两条原有草稿保留。360 个元素的计算样式与位置一致；最终原生 JPEG 截图有约 0.17% 局部像素差异，不宣称像素完全一致。规则等价覆盖 872 条规则、4,126 条声明，含 hover/focus/disabled 选择器。证据见 `tests/inspector-theme-acceptance.md`。
- typecheck、37 项测试、workspace 构建、真实 tgz 消费端与主题合同检查通过；生成 CSS 的临时报错已修复并记录 LESSON。未 commit / push；项目9安装副本未在本轮更新。
- 后续组件替换仍需独立对照当前基准，当前只完成主题来源与角色参考整理。

## Arcloom 正式接入

- 用户已选择把 DevInspector 接入“项目9-fx-ui组件库”实际工作区；同级本地包以普通副本安装，入口仅 DEV 动态加载，保留 Button registry，声明 12 个公开颜色 Hook，未声明的 demo 预设清空。宿主改动与本仓库验收文档均未 commit / push。
- doctor、init 幂等 dry-run、构建/预算/生产隔离及实际浏览器选择/文案预览/任务/重置/Library 通过。宿主视觉 257 passed、Studio 空闲端口复测 35 passed；完整检查仍有原有迁移审计来源白名单失败，见 `tests/arcloom-host-acceptance.md#正式工作区接入2026-10-22`。
- 用户 demo 8766 保留，正式宿主服务为 8772。原隔离副本验收记录只代表当时未改原目录，当前以正式接入记录为准。

## 最新：代码瘦身

- 用户要求清理不需要的代码；移除 activePlugin 无开启入口的旧组件制作整页、其变体建议/预览/复制任务链，以及未使用的 SideInput、handleSave、局部状态、导入和派生值。当前创建组件抽屉、Library、AI 修改篮、公开 API 和服务端接口保留。
- 清理 139 条旧界面专用 CSS，涉及两个样式文件；剩余 306 条规则的 selector、声明和顺序经 AST 对比完全一致。四个源码文件净减少约 2,080 行；runtime ESM 未压缩产物减少 10.7%，发布 CSS 减少 12.7%。
- `noUnusedLocals` / `noUnusedParameters` 已加入正式类型检查。37 项自动测试、真实 tgz 消费端验收、全 workspace 构建通过；浏览器验证组件规格抽屉、修改篮生成、Library 全开、Card 文案预览及重置。
- 本轮清理整理为独立本地提交，提交号以 git log 为准；前一提交为 `aa8f7e9`。用户明确要求先不 push。`.ai/`、`.project-os/`、`docs/data/` 仍原样保留，未纳入清理。

## 上次收口已完成

- 用户已授权按长期收口路线自主推进。启动入口已修复，保留 dev:demo 并支持端口参数；AGENTS 已区分 DevInspector 产品与 Project OS 协作规范，原有路由和首响应契约区块保持不变。
- 修复真实浏览器发现的跨对象幻影草稿、当前实例 selector 不唯一和非当前卡片内容插槽重置不恢复；草稿定位在编辑前固定。任务格式化、草稿合并与实例 selector 分别抽到 `ai-task.ts`、`drafts.ts`、`selection.ts`。
- 最终状态修复：内容始终按当前实例记账，样式沿用选择范围；切换对象/范围不串单，字段名与最初基线固定，退回原值保留标注。`preview-history.ts` 恢复跨对象原始 inline style / class 并保留其他有效范围的预览；Card 状态动作记录实际 Badge。
- 消费端两包改为复制到项目自己的 node_modules，检查入口真实 runtime/CSS/config import；浏览器验证新增 confirmed 节点生效、pending 不生效、宿主显式类型和名称优先。
- CLI 重复 init 保留宿主自定义配置，识别 TS/TSX/JS/JSX/MTS/MJS 配置；doctor 拒绝入口中的静态 runtime/CSS import，避免只检查 DEV 调用就误报生产隔离通过。
- 验证：完整类型检查、37 项 CLI/核心/路由文档契约测试、真实 tgz 消费端验收、workspace 与 demo 构建通过；CSS 拆分前后规范化内容完全一致。浏览器 U1–U17 见 `tests/inspector-ui-cases.md`。Claude CLI 显式注入 AGENTS 的七项实际首响应 7/7，限制见 `tests/cases.md`；不宣称跨模型或 adapter 自动发现通过。
- 修复 Button 文案预览清空 SVG 和包装的问题，`content.ts` 保留文字节点基线；组件识别、命名与能力表移到 `component-identity.ts` / `capabilities.ts`。外部未验证类名映射的组件不再展示内置变体 / 尺寸等编辑器；全部原有组件识别分支已有可执行用例。
- 样式按职责拆成七份，入口保留原顺序，发布时拷贝 bundler 产出的完整 CSS；消费端验证包含各区块且无源码样式依赖。
- Arcloom 隔离副本完整文案闭环已通过，原目录未改：复用 TSX preview registry 并声明现有 surface token，真实打包产物能预览、生成唯一实例任务；按任务在 App.tsx 调用处只覆盖中文 intro 文案，重载后文案生效且 SVG 为 1、预览态为 false，英文不受影响。最新 doctor 与宿主构建通过，8 个 JS/CSS 产物无 Inspector 标记；复测记录见 `tests/arcloom-host-acceptance.md`。
- 新增 `dev-inspector init/doctor`：支持 Vite + React 的 TS/JS 配置与 TSX/JSX 入口、幂等执行、dry-run、JSON 输出和安装跳过选项；不支持的配置形态会明确拒绝且不写文件。
- 新增项目侧配置入口 `defineDevInspectorConfig` 和 `src/dev-inspector.config.ts`；所有 runtime/CSS/config 均在 `import.meta.env.DEV` 内动态加载。
- 新增 `componentMappings` 识别协议与确认流程：支持 selector、type、label、category、variant、tokenRefs 和 pending / confirmed；confirmed 规则覆盖初始 DOM、异步新增节点和属性变化，且不覆盖宿主已有 `data-component`。
- Vite 服务端插件默认关闭自动 git commit，写入路径限制在 `projectRoot` 内；样式接口新增 256 KB 请求上限、selector / CSS 属性 / 值校验，handoff 外部命令改为参数化调用。
- 新增真实消费端验收：从两个 npm tgz 解包接入临时 Vite + React 项目，执行 CLI、doctor、开发 API、非法请求、CSS 写入和生产 bundle 隔离检查。
- Inspector 次级体验继续收口：轻量 Library 的 Token 分类从横向筛选按钮改为单个分类菜单；组件外部布局默认折叠并显示尺寸摘要；进入编辑但尚未选中对象时显示 `请选择页面元素`；Card 子组件入口和 demo Badge 展示名统一为 `状态标签`。
- Inspector 体验一致性完成一轮收口：面板标题按选中对象显示为 `组件属性 / 元素样式`；已识别组件不再暴露 DOM 级 `复制样式 / 粘贴样式`；Library 颜色 token 识别只接受以颜色格式开头的值，避免把包含 `rgba(...)` 的阴影误判成颜色；`0 / 0px` 空值不再进入间距和圆角 token 列表；所有 `发送给AI` 主按钮统一使用共享禁用态。
- `docs/design/tokens.md` 新增 Inspector 最小文字层级：Title / Section label / Body / Meta / Tiny badge，明确 placeholder 归 `Meta`、输入后正文归 `Body`；同时声明运行时 SSOT 为 `packages/dev-inspector/src/tokens/typography.json`。
- `packages/dev-inspector/src/tokens/typography.json` 新增 Inspector 文字层级运行时单一数据源；`packages/dev-inspector/src/config.ts` 已接入并暴露 `inspectorTypography`。
- `packages/dev-inspector/src/DevInspector.tsx` 现在把 `inspectorTypography` 作为 CSS 变量注入面板根节点；`packages/dev-inspector/src/dev-inspector.css` 不再平行维护一套 `:root` 文字主值，标注 textarea 已改为正文层，placeholder 改为辅助文案层。
- `PROJECT.md` 增加当前产品定位、SSOT 索引、当前模块、进度、已知问题和下一步重点。
- `docs/DECISIONS.md` 增加分类索引，并把“组件模式默认、普通元素样式分层”归入 `Product Interaction`。
- `docs/design/component-index.md` 增加 Inspector 模块交互、相同元素规则和 Button/Icon/Text/Container/Card 的初始交互白名单。
- 保持文档互相索引：当前状态看 `PROJECT.md`，决策原因看 `DECISIONS.md`，具体组件交互看 `component-index.md`。
- `packages/dev-inspector/src/DevInspector.tsx` 增加组件识别元信息、组件卡片、复制定位和组件能力白名单。
- `packages/dev-inspector/src/dev-inspector.css` 增加组件模式卡片样式。
- `packages/dev-inspector/src/DevInspector.tsx` 增加 `Component Capability Registry`，统一管理 Button / Icon / Badge / Card 的组件属性。
- Button 支持文案、variant、尺寸；Icon 支持颜色、尺寸；Badge 支持文案、色调、尺寸；Card 支持真实变体。
- `packages/dev-inspector/src/dev-inspector.css` 收敛主按钮层级：作用范围、组件属性、预设、tab 等选中态改为浅底描边，保留 `发送给AI` 为唯一实底主按钮。
- 组件卡片隐藏类型层级、重复的相同元素计数和 selector；源 class `.task-card` 这类名称按 `card-task` 的“类型-对象”方式展示。
- 组件识别成功后不默认展示 DOM / CSS 散样式区；普通 DOM / 未识别对象继续展示元素样式能力。
- Card 组件卡片去掉容器、密度、阴影样式项，只保留真实变体；demo 增加 `.task-card--compact`、`.task-card--floating`、`.task-card--emphasis`。
- 组件选中时默认展示“外部布局”，用于整体位置和尺寸调整；外部布局已改为 `位置 / 尺寸` 并列的紧凑属性表，分组名放在 X/W 上方作小灰字提示，X/Y/W/H 数值字段支持上下步进；Inspector 选中高亮改用 outline，避免覆盖组件自身阴影。
- Card 组件选中时支持直接改当前实例的内部标题和说明文；状态标签作为子组件入口展示，点击后切换到 `badge-status` 面板；组件识别成功后不再显示 `高级元素样式` 入口。
- 阴影模块已从 `Token / 预览` 两张卡片改为紧凑属性栏；左侧只展示状态名作为选择入口，右侧展示预览和 token/custom 具体值；token 状态只读展示，自定义状态展开 X/Y/模糊/扩散/颜色并即时作用到页面；进入自定义时从零值开始，不继承当前 token；修改记录中的自定义阴影必须带具体参数值。
- 间距模块正在收敛为紧凑 token 表：内边距 / 外边距 / 元素间距默认只读摘要，自定义时展开输入；视觉规则新增“紫色只用于 token / 组件语义，自定义和硬编码值用深色”；`无 / 0 / none` 属于空值状态，不算 token。
- 文字样式下拉里的 `自定义` 不再作为平级预设项展示，改为底部动作 `基于当前样式自定义`，进入后才显示自定义模式。
- 选中 h1 / p / span 等纯文字元素时，不默认展示容器区，避免把文字 primitive 误当成容器 primitive。
- `本次修改内容` 不再依赖当前选中态；多个对象未发送的改动会持续保留，标题直接显示修改数量，对象支持删除，单条属性支持重置并同步清除临时页面效果。
- `docs/design/component-index.md` 增加组件命名规范：推荐源码命名、Inspector 展示名、组件属性和外部 naming adapter 预留规则。
- `docs/PRODUCT_PLAN.md` 补上插件面向外部使用的方向，并把外部 adapter / workspace-aware 识别按 L0-L3 归档为暂不实现。
- 产品文档改为主流结构：`docs/product/README.md`、`MRD.md`、`PRD.md`、`INTERACTION_SPEC.md`、`DATA_DICTIONARY.md`、`BUSINESS_RULES.md`；当前产品规则不再承接到 `docs/PRODUCT_PLAN.md`。
- `AGENTS.md` 和 `docs/DOCUMENTATION.md` 增加 AI 文档读取顺序：先行为规则，再文档路由，再项目状态、产品、设计、决策和交接。
- `packages/dev-inspector/src/DevInspector.tsx` 调整展示名逻辑：`.task-card` 展示为 `card-task`，`.ghost-button` 展示为 `button`，ghost 作为 variant；`.search-input` 展示为 `input-search`；`发送给AI` 的元素字段使用展示名，真实 selector 单独输出。
- `packages/dev-inspector/src/DevInspector.tsx` 增加普通元素 `创建组件` 抽屉：默认识别组件名、归类、使用场景和可改内容，确认后记录为 `组件规格`。
- `packages/dev-inspector/src/plugins/component-maker.ts` 抽出组件制作插件的 context、preview 和 prompt 生成逻辑；DevInspector 只负责收集选中对象上下文并调用该模块。
- 组件创建任务已从旧二级工作台收口：不再把“归属组件 / 动作 / 创建变体 / 组件库”作为当前 MVP 的主流程；这些方向只作为后续验证项保留。
- 普通元素组件名建议避免 `h1` / `div` 通用标签，标题类优先使用 `page-title`、`section-title`、`subsection-title` 这类语义名。
- 已移除独立 `同样式` 入口；样式复用不再走插件区，而是复用现有 `复制样式` 修改篮链路。
- `docs/product/INTERACTION_SPEC.md`、`docs/design/component-index.md`、`docs/DECISIONS.md`、`PROJECT.md` 记录组件创建抽屉的交互、能力边界和决策原因；`docs/LESSONS.md` 记录组件制作状态同步变量误用的复盘。
- 选中 `demo-shell` 这类整页容器时不再进入 `页面模式`：不展示页面区块摘要、页面布局摘要或 `生成页面规格`，直接展示普通样式模块。
- 页面级容器规则已同步到 `docs/product/PRD.md`、`docs/product/INTERACTION_SPEC.md` 和 `docs/design/component-index.md`：页面壳层 / 整页容器与普通结构对象同样直接进入样式编辑。
- 选中 `task-grid`、普通列表或重复集合外层时不再分流到 `布局容器`：不展示 `子项`、`管理` 或 `整体布局` 摘要，直接展示外层 `外观 / 布局 / 阴影 / 间距`；底部 `创建组件` 常驻，除非当前对象已识别为组件。
- 间距规则已补齐：`元素间距` 只在当前对象本身是 flex / grid 容器且有 2 个及以上可见直接子项时展示；选中单个标题、文本或普通单元素时隐藏该行。
- 底部操作栏按钮规则已补齐：`重置`、`复制样式`、`创建组件` 作为左侧次级动作组，统一高度、左右内边距和横向间距；`创建组件` 只保留紫色语义，不单独放大宽度；普通元素四按钮状态下 `发送给AI` 保持固定宽度，组件模式缺少 `创建组件` 时 `发送给AI` 动态吃掉剩余宽度；所有相邻按钮之间保持同一 gap，同时保留面板右侧安全内边距，避免在 380px 面板内贴边、被裁或右侧残留空占位。
- 普通结构块规则已补齐：除重复集合 / 列表网格容器外，`demo-shell`、`demo-block`、`demo-block-head` 这类符合结构容器特征的普通对象都不再进入结构摘要模式，不展示“页面级容器 / 建议沉淀为组件 / 子元素 / 整体样式 / 子文本样式”，直接进入普通样式模块。
- 颜色 token 下拉已拆成上方色板滚动区和底部固定 footer row：自定义输入区始终贴在弹层底部，不随色板内容滚走；外层下拉不再额外叠加底部 padding，footer 上下留白一致；色块、hex 和透明度输入对齐间距区 compact 数值输入高度；底部色块可点击打开颜色选择并写回当前颜色；色块按钮清掉原生 padding 且不使用 scale hover；色板选中态改为“外层槽位 ring + 内层色块”，避免压住相邻行，同时不缩小色块本体。
- 创建组件抽屉已改为固定头尾 + 中间滚动：底部 `发送给AI` 始终完整留在抽屉内，内容过长时只滚动摘要 / 字段 / 规则区域，避免按钮被面板底部卡住。
- Dev Inspector 页面右下角全局悬浮入口只保留紫色 `编辑 / 退出`；原黑色 `下载` 悬浮按钮及其下载弹窗已移除，避免与业务按钮混淆。
- 顶部 `Library / 设计库` 已接入面板：入口与 `创建组件` 抽屉互斥，`Tokens` 页展示 token 列表、搜索、分类和使用次数；`Components` 页在全开管理页中按 `全部 / 操作 / 展示 / 反馈 / 容器 / 表单 / 图标 / 自定义` 分类筛选，中间展示宿主注入的 `DemoButton` / `DemoBadge` / `DemoTaskCard` / `DemoForm` / `DemoIcon` 真实组件实例，其中 Button / Badge / Icon 按能力表展示全部变体、状态、颜色和尺寸组合，Card 展示全部展示变体；预览中的每个真实规格实例可单独选中，右侧展示该规格的预览、用途、能力项、props、selector、token 绑定和业务页面使用次数；所有增删改先写入 `本次修改内容`，不直接改源码。
- 组件已作为选择边界处理：点击 Card 等已识别组件内部未登记的标题、说明文或普通包装 DOM，会选中组件外框；内部内容通过组件能力字段编辑，只有已登记的 Badge / Button / Icon / Form input 等子组件入口可以继续单独选中。
- 样式面板新增 `标注` 折叠区：第一版只保留自然语言输入，不展示字段 label、类型下拉、作用范围或记录按钮；输入时实时进入 `本次修改内容`，清空输入自动移除，由 AI 根据内容识别设计说明、产品规则、开发备注、禁止修改或待确认，以及是否影响当前元素、相同元素或所属组件。

## 风险与待确认

- Arcloom 的真实 Button variant / size 与内置编辑白名单不同；当前只验证通用文案闭环，不宣称完整变体编辑兼容。混合范围、混合属性和跨对象变体重置已按 U8–U15 验证，仍不代表所有外部组件兼容。
- 真实宿主验收副本信息保存在 `/tmp/dev-inspector-arcloom-current.json`；临时目录可能被系统清理。隔离服务 `8772/8773` 在验收后关闭，当前用户 demo 保留为 `127.0.0.1:8766`。
- 能力表、识别、内容、草稿、任务和预览历史已抽出；React 状态协调仍集中在 `DevInspector.tsx`，后续拆分须继续保持既有回归与 API。
- 组件识别规则目前覆盖 Button、Card、Icon、Control、Badge，更多业务组件需要按真实类名逐步补充。
- 项目侧 TypeScript 配置入口已实现；workspace-aware 源码扫描和完整 naming/token 自动映射仍不做。
- 业务对象 / 销货号 / SKU 等规则目前只是建立落档入口，没有登记具体规则；后续必须有 PRD、代码 schema、接口、导入模板、页面行为或用户确认后再写入。
- 创建组件抽屉目前只固定底部主按钮；容器 / 用途下拉仍在滚动区内，极窄或极低视口下还需要观察菜单浮层是否要单独 portal 化。
- Library 的使用次数来自当前页面计算样式扫描，只作为本地页面参考；跨源码使用统计仍未接入。
- 设计库 CRUD 当前是前端草稿态：新增 / 编辑 / 删除会进入修改篮和 AI 任务文本，但还没有独立持久化设计库 store；刷新页面后 UI 里的草稿列表会回到系统配置。
- Components 预览当前已接入 `componentPreviews` registry：demo 真实组件从 `packages/demo/src/demo-components.tsx` 注入，Library 渲染同一批 React 组件实例；外部项目接入时仍需要提供自己的 preview registry。规格级详情优先读取 variant 的 `selector`、`usage`、`capabilities`、`tokenRefs`、`status` 元数据，未提供时只做基础推断；使用次数只统计业务页面 DOM，排除 Inspector 预览 DOM。
- 外部项目接入的优先级已明确：`data-component` / registry > 声明文件 > class / selector / DOM 推断 > computed style 反查；置信度不足时进入待确认。

## 下一步

1. 本次五项长期目标已收口，逐项证据见 `docs/TESTING.md`，后续按真实缺陷维护；外部完整能力协议不作为本轮新增功能。
2. 改选择/草稿/预览时复测对应 U1–U17；改发布与 CLI 时运行真实 tgz 消费端验收。
3. 本次收口源码、CLI 接入、回归测试与验收文档整理为一个本地提交，提交号以 git log 为准；用户明确要求先不 push。此前的 `.ai/`、`.project-os/`、`docs/data/` 同步提案与图谱资料不在本次提交范围，原样保留。

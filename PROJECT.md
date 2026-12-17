# 项目状态

> 用途：回答“这个项目现在是什么阶段、架构怎样、进度到哪、下一步重点是什么”。
> 什么时候更新：阶段、架构、当前进度、已知问题、下一步重点变化时。
> 不要写什么：交接流水、详细历史、面向新用户的教程、长期决策论证。

## 项目定位

- 项目名：`DevInspector`
- 一句话定位：面向本地页面的组件语义样式检查与 AI 任务生成工具。
- 当前阶段：单页 AI 设计首版，真实模型工程矩阵已通过（qwen4-max 8/8），待人工视觉确认后关闭首版门禁。

## 工程协作

- 工程规则由简明 `AGENTS.md` 与 `docs/DOCUMENTATION.md` 维护，不再依赖 Project OS 路由、安装脚本或专用 skills；产品功能与设计规范继续保留。
- 历史提案、备份与图谱未启用，不参与当前规则；产品验收按 `docs/TESTING.md` 执行。

## SSOT 索引

- 当前产品状态、阶段和模块边界：以本文件为准。
- 产品文档入口、业务规则入口和落档索引：见 `docs/product/README.md`。
- 重要产品 / 交互 / 工程决策原因：见 `docs/DECISIONS.md`。
- 中长期产品方向和暂不做事项：见 `docs/PRODUCT_PLAN.md`。
- 具体组件、primitive 和 Inspector 模块交互规则：见 `docs/design/component-index.md`。
- token 命中、预设与自定义规则：见 `docs/design/tokens.md`。
- MRD、PRD、交互文档、数据字典和业务规则：见 `docs/product/*`。
- 当前交接和下一步执行事项：见 `HANDOFF.md`。

## 当前架构

- 统一设计入口：已启用生成的宿主共用选区、属性改动与口述清单，属性面板按需展开；默认发送到模型生成候选，沿用独立检查、候选预览与受保护应用；更多中可选复制 / 保存任务交给外部 AI。模型设置以配套深色居中弹窗呈现，复用 OmniDesk 独立 React 字段，服务端沿用现有 Chat Completions 客户端，私有连接配置即时生效；人工回传与自动证据分开。前端以悬浮设计工具条为主、右侧预览与记录按需打开，内部为 `GenerationWorkbench.tsx` / `generation-client.ts`；服务端 `packages/dev-inspector-vite/src/generation/` 分管源码索引、模型协议、候选预览、浏览器检查、事务与同源 API。只在宿主显式登记 `generation` 后启用，密钥不进入前端。
- 多对象生成：同页草稿以对象列表和版本整体提交，`generation/batch.ts` 负责范围冲突、同基线补丁、候选对象身份重映射与续改要求继承；浏览器独立核对逐项结果，整组共享候选、源码应用和撤销事务。
- 组件规范约束：宿主用 `componentSpecs` 声明一份组件规范 JSON（props 取值 + 样式槽位 token），服务端 `generation/spec.ts` 校验后注入提示词并下发 capabilities，前端 import 同一份文件展示；固定槽位在创建时拒绝，新增视觉值只许已登记 token，运行时逐实例读计算样式复核槽位，全部要求不可改时任务落 `skipped` 不出候选。首版设计库只读展示规范。
- 选区归属：`generation/ownership.ts` 统计共享文件的受影响页面文件并按 `config` / `component` 模式检查共享候选；引擎写入白名单只含页面入口、页面样式和宿主声明的共享文件。


- 入口层：`packages/dev-inspector/src/index.ts`、`mountDevInspector`、`defineDevInspectorConfig`、`packages/dev-inspector-vite/src/cli.ts` 和 demo Vite 页面。
- 规则层：`packages/dev-inspector/src/config.ts` 提供 typography、container、spacing、shadow 等 token 配置；设计规则记录在 `docs/design/*`。
- 颜色角色：`color-model.ts` 维护含 alpha 的颜色标识与角色名，`color-evidence.ts` 读取背景声明和保守的引用证据；项目角色和 Inspector 自身主题分来源展示，当前配色保持不变。
- 执行层：`packages/dev-inspector/src/DevInspector.tsx` 负责选中、高亮、作用范围、样式读取、live apply 和 AI 任务文本生成。
- 内部逻辑：`component-identity.ts` / `capabilities.ts` 承接组件识别与能力边界，`selection.ts` 负责唯一实例 selector，`content.ts` 保留子树进行文案预览，`drafts.ts` 负责范围分流、草稿合并与原始值保留，`preview-history.ts` 负责跨对象、跨范围的临时样式恢复，`ai-task.ts` 负责纯任务格式化；均不新增对外 API。
- 样式：`tokens/inspector-theme.json` 生成局部 `styles/theme.css`，保留当前视觉并记录 Arcloom 角色参考；`dev-inspector.css` 先装配主题，再按原顺序装配七个职责区块；发布的 `style.css` 仍为独立完整样式文件。尚未替换 Arcloom 组件或绑定其运行时主题。
- Demo 层：`packages/demo` 直接引用 workspace source，用于本地 `127.0.0.1:8765` 验证，不再手改 dist。已接入生成服务（目标 `src/DemoApp.tsx`，行为检查 `scripts/demo-generation-checks.mjs`），与试点共用悬浮球 + 跟随工具条交互；Inspector 经 `import.meta.env.DEV` 守卫动态挂载，生产构建不包含。

## 当前产品模块

- 选择与高亮：从页面选择元素，显示当前选中对象和相同元素数量；配置字段悬停 / 键盘聚焦时，以独立只读覆盖层提示当前对象的间距、位置 / 尺寸、对齐、外观与文字区域；组件内容插槽和子组件指向实际对象，支持单边 / 单轴。
- 作用范围：支持“当前元素”和“相同元素”；相同元素按组件语义或 primitive 规则计算。
- 组件模式：当选中组件根节点或 UI primitive 时，默认只展示组件信息、相同元素、状态、真实变体、可编辑内容插槽、子组件入口和 AI 定位动作。
- 组件能力表：通过 `Component Capability Registry` 集中维护 Button / Icon / Badge / Card 的可编辑白名单；Card 当前支持标题、说明文按当前实例可编辑，状态标签作为子组件入口可继续选中。
- 组件命名：源码 selector、Inspector 展示名、组件属性三层分离；当前默认规则和后续外部导入规则见 `docs/design/component-index.md`。
- 布局：组件作为页面整体时允许调整位置和尺寸，独立分组默认展开并保留收起；采用 `位置 / 尺寸` 并列的紧凑属性表，分组名作为 X/W 上方的小灰字提示，X/Y/W/H 数值字段提供上下步进。
- 页面级容器：选中页面壳层或整页容器时不展示页面摘要或 `生成页面规格`，直接进入普通样式模块。
- 普通 DOM 容器：选中重复集合、列表网格或普通列表外层时，也按当前外层元素处理；不展示子项摘要或布局容器摘要，只展示外层属性；里层卡片、标签和文字需要单独选中后再改。
- 普通元素样式：文字、容器、布局、阴影、间距等 DOM 级样式能力用于未识别对象或普通文本元素，不在组件识别成功后默认展示。
- 文字：支持组件化文字样式预设，也支持字号、字重、颜色自定义。
- 容器：背景、边框、粗细、线型、圆角合并为容器样式，支持预设和自定义。
- 布局：支持 X/Y 位置输入和 W/H 尺寸模式，数值字段可直接输入或用上下步进微调。
- 阴影与间距：支持 token / 自定义与 live apply；token 状态只读展示，自定义时才展开参数输入。
- Library / 设计库：面板顶部固定轻入口，支持打开 Admin Shell 全开管理页；Tokens / Components / Changes / Usage 可统一查看、搜索、筛选、详情、复制、修改篮复核和使用治理，并以受控草稿方式新增、编辑和删除，最后进入 `本次修改内容` / `发送给AI` 链路。Components 在全开页按分类优先展示宿主通过 `componentPreviews` 注入的真实组件预览卡片，并覆盖能力表里已登记的变体、状态、颜色和尺寸组合；中间真实组件实例支持规格级选中，右侧按具体规格显示用途、能力项、props、selector、token 绑定和业务页面使用次数。
- 外部映射：`src/dev-inspector.config.ts` 统一承载 `componentMappings`、`componentPreviews` 和 `tokens`；pending 映射只在 Library 待确认，confirmed 映射才对当前和动态新增 DOM 补充组件语义，显式 `data-component` 优先。
- 组件创建：当前只做“普通元素沉淀为组件规格”的轻量流程；入口在样式面板底部 `创建组件` 次级按钮，点击后打开面板内抽屉，先确认 `容器`，再按容器展示有限 `用途` 推荐，并联动生成组件名和使用场景，确认后作为 `组件规格` 写入 `本次修改内容`，最后统一 `发送给AI`。`归类` 是按当前元素自动识别的职责路径，例如 `页面 / 标题`、`列表 / 功能列表`，不混入全量已有组件列表，也不维护无限用途枚举；同一归类已有组件时提示 `复用已有组件 / 新建同类组件`；`可改内容` 使用自动识别的字段列表，固定封装或子组件以只读项展示。暂不做多变体、组件库浏览、加入已有组件或基于当前组件生成新组件。
- 发送给 AI：复制短结构任务文本，强调页面、元素、范围、选择器、改动和定位提示。
- 视觉层级：Inspector 面板内只保留 `发送给AI` 一个实底主按钮，选中态和次级动作不使用主按钮视觉；紫色只表达 token / 组件语义命中，自定义和硬编码值使用深色文字。
- 产品规则落档：产品文档入口看 `docs/product/README.md`；当前需求进入 `docs/product/PRD.md`；交互进入 `docs/product/INTERACTION_SPEC.md`；业务对象和字段进入 `docs/product/DATA_DICTIONARY.md`；编码、校验和状态流转进入 `docs/product/BUSINESS_RULES.md`。

- 设计资源预览实现位于 `LibraryTokenPreview.tsx`：Tokens 默认场景预览，保留明细列表；背景可在用途示意中点选，文字、外观、间距、圆角、阴影提供效果样例，与详情共用目录及稳定 ID，预览不改业务页面且不计入引用。

## 当前进度

- 多对象一次修改已实现：逐个积累、一键整组候选、失效重定位、重叠核对、逐项结果、候选单处续改及整组应用 / 撤销。工程证据与边界见 [多对象验收](tests/batch-design-acceptance.md)；真实模型和人工视觉效果仍单独待验收。
- 选区源码归属分级首版已实现：页面自有 / 项目共享 / 外部只读，共享改动需受影响页面类型检查与影响面确认。仅固定响应夹具验证，见 [归属分级](docs/product/SOURCE_OWNERSHIP.md)。
- 单页自动生成工程已实现：两种设计模式、带版本 JSX 定位、隔离预览、独立检查、有限修正、受控应用 / 撤销与持久任务。固定响应工程矩阵 8/8 通过；2026-12-15 真实模型两种模式 8/8 应用、取消 / 冲突 / 重启恢复补测通过；人工视觉确认尚未完成，不能标记整体验收通过。见 `tests/generation-acceptance.md`。
- 第二轮手动任务在隔离副本完成浏览器提交、刷新恢复、读取 / 回传、反馈重做和人工确认；旧人工任务与新 v2 自动候选独立存储。

- 已完成第一轮受控 AI 页面设计试点：`examples/arcloom-customer` 直接消费项目9真实组件 / 列表页骨架，`designGuidance` 将来源版本、路径、执行约束与验收要求带入现有 AI 任务。已验证两次调用处修改与重载；第一轮证据仍独立保留，边界与证据见 `tests/arcloom-customer-pilot.md`。

- 已完成：demo 引用 workspace source；文字和容器样式完成预设 / 自定义双态；组件模式、组件能力表、组件创建修改篮和 Library 管理页已形成当前内核；双 npm 包已提供 `dev-inspector init/doctor`、项目侧配置 SSOT、pending / confirmed 映射确认、开发态动态加载、服务端写入边界和真实打包消费端验收。
- 已完成收口基础：启动入口与产品/协作规范定位已对齐；核心逻辑已有自动测试与 demo UI 回归；重复 init 保留自定义配置，doctor 能识别 TSX 配置与静态导入风险。
- 已完成宿主闭环：Arcloom 隔离副本已验证真实组件 / token 声明、文案预览、任务生成、源码调用处修改、重载与生产隔离；证据见 `tests/arcloom-host-acceptance.md`。
- 已完成本次五项收口目标：混合属性、当前/相同范围、跨对象重置、标注保留与动态 DOM 均有回归证据；阶段验收索引见 `docs/TESTING.md`。这不代表后续组件扩展或全场景兼容已完成。
- 尚未开始：Input / Textarea / IconButton 等组合组件的完整识别体系。

## 已知问题

- 组件能力表已覆盖 Button / Icon / Badge / Card，但更多业务组件仍需按真实类名逐步补充。
- 相同元素规则已覆盖 `svg.lucide` primitive 和 Badge 基础类聚合，但其他 primitive 仍需按真实使用逐步补充。
- 外部组件 registry 仍需项目侧显式提供；当前不会扫描源码自动生成完整组件目录和变体映射。
- 外部组件完整编辑能力映射尚未建立；相同 type 只证明组件识别，未验证内置类名映射的宿主组件只开放通用文案，不展示不兼容的变体 / 尺寸等编辑器。

## 下一步重点

- 用户查看 `tests/evidence/generation-v1/real-model/round-2*/` 前后截图完成人工视觉确认；修正服务正常关闭时生成中任务标为“已取消”而非“中断”的状态标注。


1. 维护现有核心回归与真实打包消费端验收；变更选择、草稿或预览时复测对应浏览器用例。
2. 后续逻辑拆分保持 API、样式和层叠顺序；先有回归证据再调整模块边界。
3. 外部完整变体 / 尺寸编辑协议，以及 Input / Textarea / IconButton 等能力，等待真实项目需求后单独确认范围；当前收口不扩功能。

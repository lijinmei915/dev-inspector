# 代码变更日志

> 只记录高价值结构改动，用于回溯“改了什么 / 为什么改 / 影响到哪里”。
> 不记录零碎样式微调；方案原因看 `DECISIONS.md`，踩坑复盘看 `LESSONS.md`。
>
> 用途：记录高价值结构改动。
> 什么时候更新：安装方式、路由机制、适配层、文档结构、跨层改动变化时。
> 不要写什么：当前状态、交接下一步、零碎文案调整、无结构影响的小修。

维护规则：
- 只记录跨层改动
- 每条固定写“改动 / 影响 / 相关文件”
- 无结构影响的小修不记录
- 一次连续任务合并成一条

---

## 2026-12-17 · 组件规范成为生成的硬约束（跨服务端 / 前端 / demo）

- 改动：新增 `generation/spec.ts` 与 `ComponentSpec` 类型，宿主用 `GenerationOptions.componentSpecs` 声明一份组件规范 JSON；服务端校验后注入提示词（可切换 props、可选槽位、固定槽位、skipped 合同）并通过 capabilities 下发，前端 `componentPreviews` import 同一份文件。请求只带规范 id。新增两项必需检查「符合组件规范 · 规范值」（只判断候选新增视觉值，必须是已登记 token 或空值状态）与「符合组件规范 · {组件}槽位」（`browser.ts` 逐实例读计算样式，颜色归一化、简写展开），应用后复测同样跑槽位检查。只改固定槽位的面板修改在创建时拒绝；全部要求不可改时任务落新状态 `skipped`，不产生候选。前端补面板规范区、固定项提示与设计库入口、规范推导的 placeholder、「已跳过」列表；设计库组件详情新增只读规范块。
- 影响：生成协议新增 `componentSpec` / `skipped` 字段与 `skipped` 状态（旧任务不受影响）；未登记规范的组件在规范链路里不可改；demo 新增 `--radius-card` / `--space-card` / `--space-card-compact` / `--space-form` 并改用这些变量；规范文件与生成配置一样不进生产构建。
- 相关文件：`packages/dev-inspector-vite/src/generation/{spec.ts,types.ts,engine.ts,browser.ts,provider.ts}`、`packages/dev-inspector/src/{config.ts,generation-client.ts,GenerationWorkbench.tsx,InspectorPanel.tsx,DevInspector.tsx,library/LibraryShell.tsx,styles/*}`、`packages/demo/src/{component-spec.json,demo.css,dev-inspector.config.tsx}`、`packages/demo/vite.config.ts`、`tests/generation-spec*.test.mjs`、`docs/product/SPEC_CONSTRAINTS.md`。

## 2026-12-16 · 模型名称改为自动获取的可输入下拉框

- 改动：新增 `POST /__dev/generation/connection/models`（需会话 token），服务端带密钥请求 `{API 地址}/models` 只返回模型 id；「模型名称」改为 combobox，支持过滤、键盘选择、刷新，获取失败可手动输入，名称不在列表里给黄字提醒。模型服务非 2xx 时错误带上游说明（密钥脱敏），网络不通单独提示。
- 影响：模型设置弹窗与连接测试的报错更具体；保存 / 测试协议不变。
- 相关文件：`packages/dev-inspector-vite/src/generation/{provider,connection,engine,plugin}.ts`、`packages/dev-inspector/src/ModelConnectionSettings.tsx`、`styles/generation.css`、`tests/{generation-api,generation-toolbar}.test.mjs`

## 2026-12-16 · 选区工具条两行化，移除外部 AI 交接入口

- 改动：选中对象时输入框独占第二行、发送键进输入框；芯片状态改为圆点 + 悬停说明；不可改对象换成“改上一层”引导行；删除工具条与清单的“交给外部 AI”、任务文字和交接逻辑。
- 影响：前端不再创建外部 AI 任务；服务端接口与历史展示未改。测试夹具为“侧栏”补源码绑定以继续覆盖多对象清单。
- 相关文件：`packages/dev-inspector/src/{GenerationWorkbench,SelectionChip,DevInspector,SelectionOverlay}.tsx`、`styles/{generation,shell}.css`、`tests/{generation-toolbar,generation-ownership-ui,inspector-selection}.test.mjs`

## 2026-12-16：模型设置改为配套深色弹窗

- 改动：`ModelConnectionSettings` 自带模态外壳（状态摘要、字段、诊断、底部操作），`GenerationWorkbench` 删除右侧设置面板，只传连接状态与重试 / 关闭回调；深色主题 scope 增加 `.di-design-dialog`；旧 `.di-generation-model-settings` 样式移除。
- 影响：设置入口从 `region "AI 设计设置"` 变为 `dialog "模型设置"`，字段标签「模型」变为「模型名称」，测试按钮文案为「测试连接 / 重新测试」；弹窗 Esc 在 window 捕获阶段处理，不再冒泡收起工具条。
- 相关文件：`packages/dev-inspector/src/{ModelConnectionSettings.tsx,GenerationWorkbench.tsx}`、`packages/dev-inspector/src/styles/{generation.css,theme.css}`、`packages/dev-inspector/src/tokens/inspector-theme.json`、`scripts/build-inspector-theme.mjs`、`tests/generation-toolbar.test.mjs`。

## 2026-12-16：demo 接入生成服务，Inspector 改为 dev 守卫挂载

- 改动：demo 页面组件拆为 `src/DemoApp.tsx`（生成目标，具名导出），Inspector 配置移到 `src/dev-inspector.config.tsx` 并加 `generationEndpoint`；`main.tsx` 改为 `import.meta.env.DEV` 守卫下动态挂载 Inspector；demo vite 配置接入生成插件（绑定、行为检查、候选预览配置、应用后生产构建命令）；新增 `scripts/demo-generation-checks.mjs`。
- 影响：8765 改用悬浮球 + 跟随工具条交互，老编辑触发器不再渲染；demo 生产构建与候选预览不再包含 Inspector；模型密钥只从服务端环境或项目私有配置读取。
- 相关文件：`packages/demo/src/{main.tsx,DemoApp.tsx,dev-inspector.config.tsx}`、`packages/demo/vite.config.ts`、`scripts/demo-generation-checks.mjs`、`.claude/launch.json`。

## 2026-12-15：设计历史合并两种来源

- 改动：历史面板同时读取生成任务与外部设计任务列表，合并为按天分组的时间线；外部记录经新事件 `dev-inspector:task-open` 打开任务面板指定任务。新增成功色 token `--di-color-text-success`。
- 影响：历史打开时多一路外部任务列表轮询（2 秒）；任务面板多监听一个事件。
- 相关文件：`packages/dev-inspector/src/GenerationWorkbench.tsx`、`packages/dev-inspector/src/DesignTaskWorkbench.tsx`、`packages/dev-inspector/src/tokens/inspector-theme.json`、`packages/dev-inspector/src/styles/generation.css`。

## 2026-12-15：选区源码归属分级

- 改动：生成服务新增宿主声明的 `sharedTargets`、`externalSources`、`pageDirectories`；写入白名单扩展到已声明共享文件，共享候选只返回 `shared` 内容，按 `config` / `component` 模式检查，并新增必需的受影响页面类型检查；应用共享候选需显式确认影响面。前端选区识别共享对象与已声明外部来源，芯片、提示、候选详情和交接文本随之变化。
- 影响：capabilities 协议增加 `index.shared`、`index.external` 和 `bindings[].ownership`（新增字段，旧宿主不受影响）；apply 接口接受请求体；对外导出 `SharedTarget`、`ExternalSource` 类型。
- 相关文件：`packages/dev-inspector-vite/src/generation/{types,ownership,engine,preview,provider,plugin}.ts`、`packages/dev-inspector-vite/src/index.ts`、`packages/dev-inspector/src/{generation-client.ts,GenerationWorkbench.tsx,SelectionChip.tsx,DevInspector.tsx}`、`packages/dev-inspector/src/styles/generation.css`、`docs/product/SOURCE_OWNERSHIP.md`。

## 2026-12-15：工具条“更多”菜单精简

- 改动：生成方式与执行方式从界面移除（前端固定 `modify`，服务端协议不变）；配色开关改为“保持配色”失败后的重新生成入口；“交给外部 AI”合并复制与保存，成为清单动作并在模型受阻时出现；设计系统改为二级菜单；撤销移到胶囊临时提示。
- 影响：交互规格更多菜单、执行方式、配色相关条目；工具条与批量工具条浏览器用例。
- 相关文件：`packages/dev-inspector/src/GenerationWorkbench.tsx`、`packages/dev-inspector/src/generation-client.ts`、`packages/dev-inspector/src/styles/generation.css`、`docs/product/INTERACTION_SPEC.md`、`tests/generation-toolbar.test.mjs`、`tests/generation-batch-toolbar.test.mjs`。

## 2026-12-15：Inspector 局部主题与工具条长文本

- 改动：主题 JSON 支持 `themes.<name>`（仅覆盖已存在 token，按 scope 生成作用域块），首个为工具条深色主题；新增 `--di-color-{border,ring}-focus`、`--di-color-text-{warning,danger}`、`--di-color-{border,ring}-danger`。工具条输入增加两段式、6 行上限、展开、字数提醒与上限禁发。
- 影响：工具条及其内部弹层 / 历史面板为深色，修改清单等独立面板不变；发送禁用原因新增“已达 10000 字上限”。
- 相关文件：`tokens/inspector-theme.json`、`scripts/build-inspector-theme.mjs`、`styles/{theme,generation}.css`、`GenerationWorkbench.tsx`、`tests/generation-toolbar.test.mjs`。

## 2026-12-15：选区覆盖层与工具条范围芯片

- 改动：选中 / 悬停框从宿主元素 outline 改为独立覆盖层 `SelectionOverlay`（名牌、层级预览框、视口夹取）；AI 设计模式移除选中标签，新增 `SelectionChip` 放进工具条，`DesignSession.selection` 传入层级、清除、属性入口；`getSelectionLevels` 合并匿名容器；工具条改为单框图标按钮与圆形发送，跟随摆放改为避开对象、名牌、行和同行控件，无空位或对象出屏时停靠底部。
- 影响：空白点击回整页；`.di-hover` / `.di-selected` 只作状态标记；依赖 `.di-label` 的用例改用 `.di-design-chip`，属性按钮沿用“已选中 X，打开属性面板”可访问名称。非 AI 模式仍用原选中标签。
- 相关文件：`SelectionOverlay.tsx`、`SelectionChip.tsx`、`DevInspector.tsx`、`GenerationWorkbench.tsx`、`selection-interaction.ts`、`style-values.ts`、`styles/{shell,generation,theme}.css`、`scripts/build-inspector-theme.mjs`，`tests/inspector-selection.test.mjs` 及工具条 / 试点用例。

## 2026-11-06：多对象同轮候选与整组事务

- 改动：现有 v2 任务增加可选对象列表、逐项结果及续改继承；局部对象使用同一不可变源码索引生成补丁，父子范围合并、缺失对象拒绝、候选引用随源码变化重新定位。保留无对象列表的原请求协议。
- 影响：工具条统一积累并发送多处要求，清单支持定位 / 重新定位 / 编辑 / 移除；生成时冻结要求，候选可逐处查看和续改，应用与撤销仍受整组基线保护。基线观察使用干净源码副本；主观要求留给人工确认。外部来源、库变更和跨页不扩权。
- 相关文件：`GenerationWorkbench.tsx`、`generation-client.ts`、`DevInspector.tsx`、`styles/generation.css`、服务端 `generation/{batch,engine,browser,preview,provider,source,types}.ts`，批量及执行器回归。验收脚本可指定独立证据目录，保留历史结果。

## 2026-11-06：下线 Project OS 治理框架

- 删除治理专用 skills、/os 命令、安装 / 适配脚本与模板、未注册 hooks 和路由测试，保留实际工具启动配置。
- 用 DevInspector 简明 AGENTS 和文档维护规范替代固定路由；README、产品验收说明与路线边界同步收口。
- `scripts/check-runtime.sh` 改为文档入口与链接检查，历史同名命令的结果仅代表当时检查范围。
- 产品、设计规范、功能回归、验收证据及未采纳历史提案保留。没有变更 runtime、服务端、CLI 或发布产物。

## 2026-10-24

### 宿主内悬浮设计入口

- 改动：显式生成宿主使用悬浮工具条选择对象、描述要求、撤销和查看候选；现有属性面板继续使用，详细设置折叠到右侧记录面板。
- 影响：沿用原 v2 API、检查和源码事务，未启用宿主不变；候选预构建缓存按实例隔离并在关闭后清理，开放前预热候选静态依赖；空字重预设按真实值展示自定义，避免面板卸载。
- 相关文件：`GenerationWorkbench.tsx`、`generation-client.ts`、`DevInspector.tsx`、`styles/generation.css`、`generation/preview.ts`、工具条浏览器测试。

## 2026-10-23

### 单页生成候选执行器与工程验收

- 改动：增加显式 `generation` / `generationEndpoint`，实现带版本 JSX 定位、两种设计模式、服务端模型调用、独立预览与系统检查、受控应用 / 撤销及持久任务。
- 影响：双包增加开发态可选能力；宿主必须提供预览配置与真实行为检查。模型密钥只在服务端；旧复制 / 人工任务保留，生产不注入。真实模型待配置，固定响应结果不代替产品整体验收。
- 相关文件：`packages/dev-inspector-vite/src/generation/`、`GenerationWorkbench.tsx`、客户列表试点、`tests/generation-*`、`scripts/check-generation-workflow.mjs`。


### 本地设计任务与结果回传

- 改动：新增显式 `designTaskEndpoint`，试点保存设计任务 / 源码基线 / 来源指纹，并提供本地 AI CLI 接力、结果检查状态、原生截图附件和页面人工验收 / 反馈界面。
- 影响：未配置宿主保持复制行为；仅试点开发服务启用本地存储，生产不包含任务通道，不自动启动模型。浏览器完整闭环仍待验收，不能视为自动执行能力已发布。
- 相关文件：`DesignTaskWorkbench.tsx`、`design-tasks.ts`、`scripts/design-task*.mjs`、试点 Vite 配置；本地任务目录 `.dev-inspector/` 忽略。

### 受控 AI 页面设计试点与项目依据

- 改动：配置增加可选 `designGuidance`，单对象 / 整篮任务携带来源版本、路径、约束与验收要求；新增本地项目9客户列表试点，按其原生成器产出，只消费真实组件与主题。
- 影响：已有项目不配置时输出保持；试点与默认 demo 分端口，源码来源只读，执行仍为复制任务后由 AI 落地，没有新增自动执行器。
- 相关文件：`config.ts`、`ai-task.ts`、`examples/arcloom-customer/`、`scripts/check-arcloom-pilot.mjs`；验收见 `../tests/arcloom-customer-pilot.md`。

### 统一颜色角色与背景资源来源

- 修复颜色归一化丢失 alpha；用稳定标识保留同色多角色，显式引用与同值候选分开，面板 / 色板 / 设计库共享中文名。选择角色保存变量引用，草稿保留标识和值。
- 设计库增加背景分类与来源筛选，项目变量、未绑定 / 复合背景、Inspector 局部主题均可查看；工具主题只读，不进入宿主项目色板。引用统计包含 body，不再用同色数冒充 token 使用。
- demo 背景全部绑定到有名称的项目角色，颜色值保持不变；工具主题仅补目录元数据，未引入 Arcloom 运行时主题或替换组件。实现边界见 `CODE_STRUCTURE.md`，验证见 `../tests/inspector-ui-cases.md`。

## 2026-10-22

### 保留视觉基准并独立 Inspector 主题来源

- 改动：将样式层的颜色、常用圆角、字体栈和面板阴影抽到局部主题，由 JSON 生成 CSS；记录项目9公开角色的参考元数据，并加入生成同步与可选外部合同校验。
- 影响：现有规则顺序、解析后的声明值与布局保持一致；主题不写入全局、不消费宿主主题，组件实现和公开 API 保留。截图与计算样式对比见 `tests/inspector-theme-acceptance.md`。
- 相关文件：`tokens/inspector-theme.json`、`styles/theme.css`、原七份样式、`scripts/build-inspector-theme.mjs`、根 `package.json`。

### 移除不可达界面与专用代码

- 改动：移除没有开启入口的旧组件制作整页及变体生成/预览链、未使用 SideInput 和保存回调、空状态与导入；组件制作模块收敛为当前规格格式化，清理 139 条专用 CSS，并启用 TypeScript 未使用声明检查。
- 影响：公开 API、当前组件创建抽屉、Library 与服务端接口保留；剩余样式规则顺序和值不变。运行时 ESM 与发布 CSS 的未压缩大小分别减少 10.7% / 12.7%。
- 相关文件：`packages/dev-inspector/src/DevInspector.tsx`、`plugins/component-maker.ts`、`styles/{controls,panel}.css`、`tsconfig.json`、`tests/inspector-ui-cases.md`。


### 收口启动入口、核心状态与真实接入边界

- 改动：统一根目录 dev/dev:demo 启动与参数透传，明确产品和协作规范边界；抽出任务格式化、草稿合并、实例 selector，修复选中切换串单和跨对象内容重置；init 保留宿主配置，doctor 识别 TSX 配置和静态 runtime/CSS 导入。
- 影响：当前实例任务具备唯一定位，核心状态可回归；已有真实 preview registry 不会被重复初始化清空；生产隔离风险可在诊断阶段发现。真实宿主隔离验证不修改其原目录。
- 相关文件：`package.json`、`README.md`、`AGENTS.md`、`packages/dev-inspector/src/{DevInspector.tsx,selection.ts,drafts.ts,ai-task.ts}`、`packages/dev-inspector-vite/src/cli.ts`、`tests/`、`docs/TESTING.md`、`docs/CODE_STRUCTURE.md`。

### 分离组件识别与样式，验证真实宿主文案闭环

- 改动：组件识别、能力表和保留子树的文案预览分别独立；外部组件不再继承未经验证的类名编辑器。样式按职责拆为七份，发布仍输出完整 CSS，并补充真实 Arcloom 隔离验收。
- 影响：带图标按钮修改文案不丢结构，组件语义名不再取工具类；原 CSS 规则和值与层叠顺序保持一致。宿主的预览 → 任务 → 调用处源码修改 → 重载 → 生产隔离已形成可复测记录。
- 相关文件：`packages/dev-inspector/src/{component-identity.ts,capabilities.ts,content.ts,styles/}`、`packages/dev-inspector/tsup.config.ts`、`scripts/test-consumer-install.mjs`、`tests/inspector-content.test.mjs`、`tests/arcloom-host-acceptance.md`。

### 收口范围分流与可逆预览验收

- 改动：内容与群组样式分别记账，固定宿主上下文 selector 与字段基线；抽出 preview-history 保存跨对象 inline style / class 并恢复重叠预览；子组件状态动作进入实际 Badge 草稿。消费端采用正常安装布局并检查真实动态 import，补齐浏览器动态映射与实际路由首响应证据。
- 影响：切换范围不迁移草稿，退回原值不清空标注，删除或重置只回滚对应效果；消费端不再因接口可用而漏报 runtime 加载失败。五项长期收口目标形成逐项验收索引。
- 相关文件：`packages/dev-inspector/src/{DevInspector.tsx,drafts.ts,selection.ts,preview-history.ts}`、`scripts/test-consumer-install.mjs`、`tests/inspector-preview.test.mjs`、`tests/inspector-ui-cases.md`、`tests/cases.md`、`docs/TESTING.md`。

## 2026-07-27

### 建立真实 Vite + React 项目接入闭环

- 改动：Vite 包新增 `dev-inspector init/doctor` CLI，runtime 新增 `defineDevInspectorConfig` 和 `componentMappings` pending / confirmed 确认协议，接入方式改为开发态动态加载，并加入真实 tgz 消费端验收。
- 影响：外部项目可通过统一命令完成安装、配置和诊断；组件、真实预览和 token 共用 TypeScript 配置 SSOT；生产构建不包含 Inspector；服务端写入限制在项目根目录并校验请求体。
- 相关文件：`packages/dev-inspector-vite/src/cli.ts`、`packages/dev-inspector-vite/src/index.ts`、`packages/dev-inspector/src/config.ts`、`scripts/test-consumer-install.mjs`、`tests/cli-integration.test.mjs`、包内 README。

## 2026-05-17

### 调整产品文档分层

- 改动：产品文档改为主流 MRD / PRD / 交互文档 / 数据字典 / 业务规则分层，并新增 `docs/product/README.md` 作为入口索引。
- 影响：`docs/PRODUCT_PLAN.md` 回到中长期规划职责；已经确认的现有产品规则不再主要沉淀在规划文档里。
- 相关文件：`docs/product/README.md`、`docs/product/MRD.md`、`docs/product/PRD.md`、`docs/product/INTERACTION_SPEC.md`、`docs/product/DATA_DICTIONARY.md`、`docs/product/BUSINESS_RULES.md`、`docs/DOCUMENTATION.md`、`PROJECT.md`。

### 新增 AI 文档读取顺序

- 改动：在 `AGENTS.md` 和 `docs/DOCUMENTATION.md` 增加 AI 接手时的文档读取顺序。
- 影响：后续 AI 先按行为规则、文档路由、项目状态、产品文档、设计规则、决策和交接顺序判断，降低跨文档串层。
- 相关文件：`AGENTS.md`、`docs/DOCUMENTATION.md`、`HANDOFF.md`。

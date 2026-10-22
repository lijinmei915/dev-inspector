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

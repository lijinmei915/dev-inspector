# 代码结构说明

> 本文件回答：代码怎么分层、各目录放什么、不该放什么。
>
> 用途：定义目录职责和代码分层边界。
> 什么时候更新：代码目录结构、职责划分、模块边界变化时。
> 不要写什么：当前任务交接、测试流水、与结构无关的产品说明。

## 当前结构

- Runtime：`packages/dev-inspector/src/index.ts` 是公共导出，`mount.tsx` 负责挂载，`DevInspectorProvider.tsx` 提供合并后的配置。
- 面板：`packages/dev-inspector/src/DevInspector.tsx` 保留选择、预览与 React 状态协调；`dev-inspector.css` 先装配局部 theme，再按原顺序装配 shell、library、panel、controls、layout、actions、compact，覆盖规则最后加载。`tokens/inspector-theme.json` 由 `scripts/build-inspector-theme.mjs` 派生为 `styles/theme.css`，项目9角色元数据仅作参考，不依赖其源码路径或宿主变量。
- 内部逻辑：`selection.ts` 生成唯一实例 selector；`drafts.ts` 定义草稿、作用范围分流与不可变合并；`preview-history.ts` 保存原始 inline style / class，并按草稿与属性恢复重叠预览；`ai-task.ts` 将显式传入的页面、草稿和格式化上下文转成任务文本，不读取 DOM。
- 颜色与角色：`color-model.ts` 是纯颜色 / 角色身份与简单级联优先级逻辑；`color-evidence.ts` 只读 CSSOM、DOM，收集项目变量、背景声明及引用证据，无法判定时返回未知。设计库派生项目与 Inspector 主题目录，未绑定资产不自动落为 token。
- 设计资源预览：`LibraryTokenPreview.tsx` 消费设计库既有目录与结构化预设，渲染背景用途示意及各类资源样例，只回传选中 ID；筛选、详情、编辑草稿与修改篮仍由 `DevInspector.tsx` 协调。预览节点用 `data-di-library-sample` 排除引用统计。
- 受控页面设计示例：`examples/arcloom-customer` 通过独立 Vite 配置直接读取同级项目9源码和来源合同；不参与默认构建。`scripts/check-arcloom-pilot.mjs` 检查真实组件 API；源头只读，设计依据经可选 `designGuidance` 进入 `ai-task.ts`，不新增自动执行器。
- 本地设计任务：`design-tasks.ts` 捕获 DOM 观察与提交请求，`DesignTaskWorkbench.tsx` 展示任务 / 回传 / 人工验收；`scripts/design-task-store.mjs` 为试点提供本地存储与同源中间件，`scripts/design-task.mjs` 供 AI 领取 / 回传 / 附截图。仅 `designTaskEndpoint` 显式启用；不启动模型、不提供任意源码写入 HTTP 接口。
- 配置提示：`StyleHint.tsx` 承接面板字段的悬停 / 聚焦边界与只读覆盖层；`style-hint-model.ts` 读取 DOM 并生成测量或作用对象模型，`style-hint-geometry.ts` / `padding-geometry.ts` 只计算区域；不写入宿主、草稿或对外配置。
- 组件语义：`component-identity.ts` 负责类名、属性、状态与语义名识别；`capabilities.ts` 承接能力表和内置编辑兼容性；`content.ts` 在保留图标、包装和子组件的前提下预览、恢复文字。
- 配置与插件：`config.ts` 负责默认配置与类型，`tokens/typography.json` 承接 Inspector 字体层级；`plugins/component-maker.ts` 仅承接当前创建抽屉使用的组件规格类型与格式化；无入口的旧组件制作整页、变体生成和专用样式已移除。
- Vite companion：`packages/dev-inspector-vite/src/index.ts` 承接开发服务接口，`cli.ts` 承接 init/doctor。
- 本地验证：`packages/demo/src/main.tsx` 是 demo 入口，`demo-components.tsx` 提供真实预览；`tests/` 与 `scripts/test-consumer-install.mjs` 分别承接回归用例和打包消费端验证。

## 结构规则

- 先按职责分层，不按技术名词堆目录
- 能沿用已有成熟结构时，不强行重排
- 新目录只有在现有结构承接不了时再新增

## 待补充

- 面板状态协调仍较集中；进一步拆分先经过对应回归，不另建第二份规则源。
- `tsconfig.json` 启用 `noUnusedLocals` / `noUnusedParameters`，普通 typecheck 同时阻止新增未用局部声明；公开导出与配置字段仍按对外契约保留。

## 单页生成模块

- `GenerationWorkbench.tsx`：任务输入、状态、独立 iframe、截图 / 源码对比、应用和撤销；`generation-client.ts`：同源请求与保守 DOM 到源码选区绑定。
- `generation/source.ts`：TypeScript JSX 索引 / 开发态注入、受控子树拼接、独占声明、导入 / 设计系统检查；`provider.ts`：仅服务端的兼容协议、超时与输出 schema。
- `generation/preview.ts`：复用宿主配置的独立 Vite 端口、内存候选覆盖、受限 CSP、真实 TypeScript 编译；`browser.ts`：两种桌面视口的真实渲染 / 色值 / 选区观察和原生截图。
- `generation/engine.ts`：v2 任务、版本、修正、检查、文件事务、恢复与撤销；`plugin.ts`：显式启用、开发态、固定同源接口与会话凭证。
- `scripts/pilot-generation-checks.mjs`：宿主独立行为合同；`check-generation-workflow.mjs`：隔离试点中的固定响应工程复测。两者不能由模型输出替换。

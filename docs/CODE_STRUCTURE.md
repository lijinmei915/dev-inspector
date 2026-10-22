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

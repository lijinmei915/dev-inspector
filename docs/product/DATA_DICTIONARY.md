# 数据字典

> 用途：记录当前产品里的业务对象、字段、枚举、状态和对象关系，例如产品、SKU、销货号、客户、订单等。
> 什么时候更新：新增业务对象、字段定义、枚举、状态或对象关系变化时。
> 不要写什么：页面交互细节、业务流程规则、长期路线图、没有数据源的猜测。

## 数据源

优先级从高到低：

1. 已确认的 PRD / 产品说明
2. 当前代码里的类型、接口、schema、数据库表
3. 已上线页面、表单、导入模板、导出样例
4. 用户在当前对话中的明确确认
5. 竞品或行业经验，仅可作为“待确认假设”

没有数据源时，不登记为事实。

## 对象索引

| 对象 | 说明 | 数据源 | 状态 |
|------|------|--------|------|
| ComponentMapping | 外部项目 DOM selector 到 Inspector 组件语义的识别规则 | `packages/dev-inspector/src/config.ts` | 已登记 |
| ComponentPreview | 宿主真实 React 组件及其规格预览 | `packages/dev-inspector/src/config.ts` | 已登记 |

## ComponentMapping 字段

| 字段 | 含义 | 类型 / 格式 | 是否必填 | 数据源 | 备注 |
|------|------|-------------|----------|--------|------|
| id | 映射稳定标识 | string | 是 | `DevInspectorComponentMapping` | 同一项目内唯一 |
| type | Inspector 组件类型 | string | 是 | `DevInspectorComponentMapping` | 如 Button / Card |
| selector | 宿主 DOM 匹配规则 | CSS selector | 是 | `DevInspectorComponentMapping` | 非法 selector 不生效并输出 warning |
| status | 是否参与运行时识别 | pending / confirmed | 是 | `DevInspectorComponentMappingStatus` | pending 只展示，confirmed 才识别 |
| label | 用户可读名称 | string | 否 | `DevInspectorComponentMapping` | 可覆盖默认展示名 |
| category | Library 分类 | action / display / feedback / container / form / icon / custom | 否 | `DevInspectorComponentPreviewCategory` | 未提供时按 type 推断 |
| summary | 组件用途或能力摘要 | string | 否 | `DevInspectorComponentMapping` | 不作为识别条件 |
| variant | 固定变体 | string | 否 | `DevInspectorComponentMapping` | 未提供时从 class 推断 |
| tokenRefs | 关联 token | string[] | 否 | `DevInspectorComponentMapping` | 用于 Library 详情 |

## 字段登记模板

新增对象时使用这个格式：

| 字段 | 含义 | 类型 / 格式 | 是否必填 | 数据源 | 备注 |
|------|------|-------------|----------|--------|------|
| 暂无 | 暂无 | 暂无 | 暂无 | 暂无 | 暂无 |

## 枚举 / 状态模板

| 对象 | 字段 | 枚举值 / 状态 | 含义 | 数据源 |
|------|------|---------------|------|--------|
| ComponentMapping | status | pending | 待人工确认，不参与页面识别 | `packages/dev-inspector/src/config.ts` |
| ComponentMapping | status | confirmed | 已确认，参与页面识别 | `packages/dev-inspector/src/config.ts` |

## 关系登记模板

| 主对象 | 关联对象 | 关系 | 数据源 | 备注 |
|--------|----------|------|--------|------|
| 暂无 | 暂无 | 暂无 | 暂无 | 暂无 |

## GenerationTask（自动任务 v2）

来源：`packages/dev-inspector-vite/src/generation/types.ts`。与人工接力任务分目录 / 版本，不混用检查状态。

| 字段组 | 定义 |
|---|---|
| schemaVersion / id / timestamps | 固定版本 2、UUID、本机创建 / 更新时间 |
| request | 原话、generate / modify / append / regenerate、page / selection、设计系统、基线版本、保持配色、选区版本及可选父候选 |
| model / adapter / sourceStamp | 实际配置模型名、设计来源合同 / 版本、登记来源文件指纹；不含密钥 |
| before / after | 登记文件的逐文件源码基线与候选，null 表示文件不存在 |
| baseline / candidateIndex | 两种视口的真实观察与候选版本索引 |
| attempts / checks / appliedChecks | 初始输出及最多两次修正、独立检查、应用后实际复测；检查有 passed / failed / not_run 和 required |
| status / error | 执行状态及明确错误原因，流转见 BUSINESS_RULES |
| screenshots / appliedRevision | 原生截图证据位置、成功应用文件组版本，用于受保护撤销 |
| request.targets / reviewedOverlaps | 本轮提交的对象快照及范围重叠核对；每项包含 key、label、page / selection、带版本选区、changes（原值与最终值） |
| targets / candidateTargets | 当前任务继承后的完整对象要求；后者包含候选源码版本上的重新定位，用于继续修改和逐项定位 |
| targetResults | 每对象的 passed / failed / manual；逐条保存 prop、期望值、实际值、状态及原因，主观要求不得伪装为已核对 |

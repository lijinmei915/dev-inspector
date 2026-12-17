# 组件规范的修改约束

> 用途：定义在页面上点选修改时，哪些属性可以改、每个属性能改成什么，以及改组件规范本身走哪条路。
> 状态：首版已实现（2026-12-17），落地细节与限制见文末「四、实现落地」。
> 来源：2026-12-16 讨论——示例里写「背景改成白色」会引导用户写原始值；组件规范固定了唯一值（如卡片内边距 12）时，页面点选不应改动或绕过。2026-12-17 确认：规范只维护设计库面板这一份，AI 遵守选定的前端组件库规则生成。

## 一、需求

### 背景

- 设计库里已有组件变体列表，但现在的记录是给人看的文字：变体名、一行描述、一串平铺的 token 名。没写清「这个组件有哪些可选项、每个可选项能填哪些值、哪个值固定不可选」，模型只能靠猜。
- 生成时规范以原文形式喂给模型，前端只展示文字；检查里只有「保持配色」，拦不住把固定值改掉或写原始值。
- 结论：不再另配一份规则。把设计库面板的组件规范补成固定字段的清单，同一个组件库的组件、props 和设计库 token 就是 AI 的规则；面板、生成、检查读同一份数据。

### 规范数据的样子

以任务卡片为例，设计库面板里每个组件要有这样一张可查的清单：

| 组件 | 可选项 | 能填的值 | 说明 |
|---|---|---|---|
| 任务卡片 | 状态 | 默认 / 进行中 / 成功 | 切换 props |
| 任务卡片 | 尺寸 | 普通 / 紧凑 | 切换 props |
| 任务卡片背景 | 颜色 | 容器背景 / 浮层背景 | 切到另一个已登记角色 |
| 任务卡片内边距 | — | 12（`space-md`） | 固定，页面上不可选、不可改 |

### 槽位类型

| 槽位类型 | 例子 | 页面上能做什么 |
|---|---|---|
| 可选 | 卡片背景：容器背景 / 浮层背景 | 在列出的值里切换，写成 `var(--token)` |
| 固定 | 卡片内边距：只能是 `space-md`（12） | 不能改，显示锁定原因，不生成候选 |
| 变体 | `status`：default / progress / success | 切换组件的 props |
| 未声明 | 规范里没写的属性 | 一律不能改（面板里没有 = 不能改） |

### 目标

- 选中组件时，面板里固定项显示锁图标和原因；placeholder 示例只从可选槽位和变体里取。
- 用户要求改固定项时，不生成候选，直接说明「规范固定为 X」；有规范编辑权限的人旁边显示入口，没权限的只看到原因。
- 一句话里既有可改也有固定的：可改部分照常生成，固定的列入「已跳过」。
- 候选里固定项被改、出现原始值、或用了组件库之外的写法：「符合组件规范」检查判失败，应用不可用；加 margin、外包一层这类绕法也在运行时结果里被拦下。
- 加新 token、加变体、改固定值都算修改规范，在设计库面板里做，不在页面点选里做。

### 边界

- 做：设计库组件规范补结构化字段；面板锁定展示与 placeholder；按选中的组件库生成可改清单并注入提示词；生成时跳过固定项；运行时与源码两项检查；候选详情的已跳过列表；设计库组件规范编辑沿用现有归属权限。
- 不做（首版）：从组件源码或现有 `tokenRefs` 自动推导规范（改成人工在设计库补齐）；设计库规范编辑界面本身（沿用现有设计库编辑，缺的字段补表单）；跨页影响面；多组件库混用（一次只认一个）。

### 已确认（2026-12-16 / 12-17）

- 规范只维护设计库面板一份，不另设 `componentRules` 配置。
- 面板里没有的能力，AI 不能改；固定值在面板里只读展示，所以锁定由面板规范推导，不需单独声明。
- AI 只认一个选定的前端组件库的规则：只用该库的组件、props 和设计库 token，不写裸样式。
- 面板规范、生成可改清单、检查允许值三处共用同一份数据。
- 未声明槽位一律不能改。
- 规范编辑权限沿用源码归属：项目自有组件可在设计库编辑，外部库只读。

## 二、设计

### 面板规范补结构化字段

扩展现有 `DevInspectorComponentPreview` / `DevInspectorComponentPreviewVariant`（`packages/dev-inspector/src/config.ts`），保留现有展示字段，新增机器可读字段：

```ts
type ComponentSpec = {
  type: string;                 // 'DemoTaskCard'
  label: string;
  selector: string;             // 页面上识别实例
  props?: { name: string; values: string[] }[];          // 可切换的开关与取值
  slots?: {
    id: string;                 // 'padding'
    label: string;              // '内边距'
    property: string;           // CSS 属性，供检查读取计算样式
    tokens: string[];           // ['--space-md']；只有 1 个即固定
    reason?: string;            // '卡片内边距统一 12，保证列表对齐'
  }[];
};
```

- 现有 `propsLabel` 这类文字描述保留给人看；`tokenRefs` 平铺的问题通过按槽位归到 `slots[].tokens` 解决。
- 旧数据没补 `props` / `slots` 时，该组件按「未声明」处理，所有属性不可改，不猜。

### 规范只有一份

- 宿主在生成配置里指向选定的组件库（`DesignSystemAdapter` 指定该库为唯一来源）。服务端读取同一份组件规范文件，capabilities 把它下发给前端；前端不另存副本、不自行推断。
- 生产构建不含生成配置与规范文件，与归属信息同样处理。

### 可改清单

- 服务端按选中元素匹配组件 `selector`，给出可改清单：
  - 可选：`props` 的取值、`slots` 中 `tokens.length > 1` 的选项；
  - 固定：`slots` 中 `tokens.length === 1` 的项及 `reason`；
  - 其余属性：不可改。
- 一句话里只有固定项或未声明项时，不生成候选，直接返回原因（全部 `skipped`）；混合时生成可改部分，把跳过的项写进响应 `skipped: [{ slot, reason }]`。

### 前端展示

- 芯片悬停提示与面板槽位按上面的清单显示：可选列出选项，固定显示锁图标 + `reason`，未声明不展示为可改。
- placeholder 示例从当前选中对象的可改清单生成，不写死：
  - 选中容器：「例如：卡片间距用小一档」；
  - 选中卡片：「例如：改成成功状态」（取 `props` 取值）；
  - 选中文字：「例如：换成次要文字色」（取同类角色）。
- 固定项的锁定提示旁，按权限显示「去设计库改规范」；无权限只显示原因。

### 提示词

- 注入当前选区的可改清单和选定组件库的组件 / props / token 表，明确只许用该库的组件与 props、只许写已登记 token，固定项不可改。
- props 优先；props 表达不了才退到局部样式，且新增值只能是 token 引用或变体。

### 检查

新增必需检查「符合组件规范」，与「保持配色」并列，互不替代，允许值来自面板规范：

| 检查 | 做法 | 失败表现 |
|---|---|---|
| 运行时槽位 | 在候选预览里取所有匹配 `selector` 的实例，逐槽位读计算样式，值必须等于 `slots[].tokens` 解析出的值 | 任一实例偏差即失败，报出实例和槽位；加 margin、外包一层也会被算进来 |
| 源码只用规范值 | 新增的颜色、圆角、阴影、间距值必须是 `var(--已登记token)` 或来自组件 props 变体，且组件来自选定库 | 出现原始值或库外写法即失败，标出文件与行 |

检查未执行或失败时，应用按钮禁用并说明原因；用户明确要求原始值时，需要显式切换后才能通过，沿用现有「允许调整配色并重新生成」的做法。

### 关键状态

| 状态 | 前端表现 |
|---|---|
| 选中含固定项的组件 | 面板该项显示锁图标，悬停显示固定值与原因 |
| 要求改固定项 / 未声明项 | 不生成候选，工具条显示「{项}规范固定为 {值}，这里改不了」及权限入口 |
| 部分跳过 | 候选照常生成，详情列出已跳过项及原因 |
| 检查失败 · 槽位偏差 | 指出实例与槽位，应用禁用 |
| 检查失败 · 原始值或库外写法 | 指出文件和行，应用禁用 |
| 组件规范未补结构化字段 | 按未声明处理，所有属性不可改，提示「这个组件还没在设计库补齐规范」 |
| 全部跳过 | 任务结束，不产生候选 |

### 权限

- 能否编辑组件规范沿用源码归属：项目自有组件可进设计库编辑，外部库（项目 9、组件库）只读。
- 无权限时「去设计库改规范」隐藏或置灰，提示只说明原因。

### 首版限制

- 规范由人在设计库补齐；自动推导不做。
- 只覆盖 CSS 槽位和 props 变体，不覆盖结构与文案约束。
- 设计库组件规范编辑沿用现有编辑器，新增字段的表单如缺需补，但不做独立的规范管理页。

## 三、任务

| # | 任务 | 文件 | 状态 |
|---|---|---|---|
| 1 | 组件规范类型新增 `props`、`slots`（含 `tokens`、`reason`） | `packages/dev-inspector/src/config.ts`、`generation/types.ts` | 已实现 |
| 2 | 设计库展示结构化规范（首版只读，规范维护在声明的 JSON 文件） | `library/LibraryShell.tsx`、`styles/library.css` | 已实现（只读展示，未做编辑表单） |
| 3 | 服务端读取规范文件，capabilities 下发，前端不另存副本 | `generation/spec.ts`、`types.ts`、`engine.ts`、demo `vite.config.ts` | 已实现 |
| 4 | 按选区给出可改清单（可选 / 固定 / 未声明） | `generation/spec.ts`、`generation-client.ts` | 已实现 |
| 5 | 提示词注入可改清单；解析 `skipped`，全部跳过时结束且不出候选 | `generation/engine.ts`、`provider.ts` | 已实现 |
| 6 | 运行时检查：实例计算样式落在 `slots[].tokens` 内 | `generation/browser.ts`、`spec.ts` | 已实现 |
| 7 | 源码检查：新增视觉值只许已登记 token 引用或空值状态 | `generation/spec.ts` | 已实现 |
| 8 | 前端：面板固定项锁定态、placeholder 按可改清单生成、设计库入口 | `DevInspector.tsx`、`InspectorPanel.tsx`、`GenerationWorkbench.tsx` | 已实现 |
| 9 | 候选详情显示「已跳过」列表 | `GenerationWorkbench.tsx`、`styles/generation.css` | 已实现 |
| 10 | demo 补齐卡片 / 表单 / 按钮规范与配套 token | `packages/demo/src/component-spec.json`、`demo.css`、`demo-components.tsx` | 已实现（卡片固定项为圆角） |
| 11 | 测试：固定项拒绝、部分跳过、绕法被运行时检查拦下、裸值 / 库外 token 被拦、未登记规范不可改 | `tests/generation-spec.test.mjs`、`tests/generation-spec-ui.test.mjs` | 已实现 |
| 12 | 同步 `tokens.md`、产品索引、DECISIONS、HANDOFF、TESTING | `docs/` | 已同步 |

## 四、实现落地（2026-12-17）

### 规范文件就是唯一来源

- 宿主在生成配置里用 `componentSpecs` 指向一个 JSON 文件（demo：`packages/demo/src/component-spec.json`）。服务端 `loadComponentSpecs` 校验后使用，并通过 capabilities 下发；前端在 Inspector 配置里 import 同一个文件合并 `props` / `slots` / `source`（demo：`dev-inspector.config.tsx`），不另存副本，demo 生产代码不带规范数据。
- 请求只带规范 `id`（`GenerationRequest.componentSpec`），规则由服务端自己查文件，模型和前端都无法提交路径或规则。
- 实际字段（`packages/dev-inspector-vite/src/generation/types.ts`）：

```ts
type ComponentSpec = {
  id: string; component: string; label: string; selector: string;
  source?: 'project' | 'external';                        // 默认 project
  props?: { name: string; label?: string; values: string[] }[];
  slots?: { id: string; label: string; property: string; tokens: string[]; reason?: string }[];
};
```

- `tokens.length === 1` 即固定槽位；`props` / `slots` 都没声明的组件按「未声明」处理。校验拒绝：缺字段、`property` 非 kebab CSS 属性、token 不符合 `--name`、`props.values` 为空、`id` 重复、`source` 非法。

### 服务端

- `generation/spec.ts`：`loadComponentSpecs`、`registeredTokens`（槽位 token + 宿主 `themeVariables`）、`specContext`（提示词里的可改清单与 skipped 合同）、`fixedOnlyChanges`、`specValueCheck`、`specSlotChecks`。
- `engine.ts`：只接受局部选区任务带规范；面板里只改固定槽位的显式修改在创建时就拒绝（「{项}规范固定为 {token}，这里改不了」），不进模型；提示词追加 `specContext`；响应 `skipped` 全部命中且没有候选时任务落到新状态 `skipped`，不产生候选。
- `provider.ts`：`parseCandidate` 接受并校验 `skipped: [{ slot, reason }]`；没有规范的任务返回 `skipped` 直接判失败。

### 两项必需检查

| 检查名 | 做法 |
|---|---|
| 符合组件规范 · 规范值 | 只判断候选「新增」的视觉值（TSX `style` 字面量 + 页面 CSS 声明，多重集差集）：必须是已登记 `var(--token)` 或空值状态（0 / none / transparent / auto / normal / inherit / currentColor）。裸值、混入原始值、未登记 token 都失败 |
| 符合组件规范 · {组件}槽位 | `browser.ts` 在两个桌面视口读每个实例的计算样式，按槽位属性与 token 解析值比对（颜色归一化、padding / margin / border-radius / gap 展开简写）；实例缺失、选区不在实例内、token 在页面上取不到值都失败 |

- 应用后复测同样跑槽位检查（`appliedChecks`）。
- 源码检查先跑，失败即结束本轮；用库内 token 但不属于该槽位（如 `padding: var(--card-radius)`）源码检查看不出来，由运行时槽位检查拦下。

### 前端

- `InspectorPanel.tsx`：选中对象命中规范时列出可切换 props 与槽位，固定项显示锁图标 + `固定 --token`。
- `GenerationWorkbench.tsx`：placeholder 从规范生成（优先 props 取值，其次可选槽位），固定项提示行「{组件}规范固定：{项} {token}（原因）」+「去设计库改规范」（外部库不显示）；候选详情「已跳过 · N 项」；状态 `skipped` 显示「规范限制 · 未生成」。
- `LibraryShell.tsx`：「去设计库改规范」直接打开完整设计库的 Components 规格详情并选中该组件；详情新增只读「组件规范」块（可切换 props、槽位固定 / 可选、外部库标只读），未登记规范时提示「未登记规范。AI 不能改这个组件的任何属性」。规范本身仍维护在宿主声明的 JSON 文件里，首版不做独立编辑表单。

### demo 规范

- `card`（DemoTaskCard）：props `status` / `variant`；圆角固定 `--radius-card`（8px，全部变体一致）；内边距可选 `--space-card`（28px）/ `--space-card-compact`（20px）；背景可选 `--color-surface` / `--color-card-emphasis`。
- `form`（DemoForm）：内边距固定 `--space-form`（16px，与页面实际内边距一致），圆角固定 `--radius-card`，背景可选。
- `button`（DemoButton）：只有 props `variant` / `size`，无样式槽位。
- 新增 token 已写入 `demo.css` 与 `vite.config.ts` 的 `themeVariables`，`.task-card` / `.task-card--compact` / `.demo-form` / `.demo-form--preview` 改用这些变量，保证运行时槽位检查读到的就是规范值。

### 首版限制（实测）

- 按调用处绑定组件未实现：demo 三张卡片仍按「同一份模板」锁定，页面上点选进不到卡片规范；当前可在 demo 走通规范链路的是已绑定的表单（绑定 id `form`）。
- 卡片固定槽位选的是圆角而不是内边距：紧凑变体内边距本来就不同，内边距做固定值会让既有变体自身不合规。
- 只覆盖 CSS 槽位与 props；结构与文案约束、跨页影响面、多组件库混用仍不做。
- 实例级改写 token 值（如在实例上重设 `--card-radius`）会被槽位检查拦下；在 `:root` 全局改写 token 值属于改规范本身，需在规范文件 / 主题里做，不由这两项检查负责。
- 规范文件在服务端启动时读取一次：改完规范要重启 dev server 才生效（前端 import 的部分随 HMR 更新，两边会短暂不一致）。

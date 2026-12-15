# @lijinmei-810/dev-inspector-vite

> Vite development server plugin for `@lijinmei-810/dev-inspector`.

This package provides local-only Vite middleware endpoints used by the Dev Inspector React panel.

## Install

```bash
npm i @lijinmei-810/dev-inspector
npm i -D @lijinmei-810/dev-inspector-vite
npx dev-inspector init
npx dev-inspector doctor
```

`init` 会接入 Vite 配置和应用入口；没有项目配置时生成 `src/dev-inspector.config.ts`，已有 TS/TSX/JS/JSX/MTS/MJS 配置时保留原内容，不创建第二份配置。先预览可使用 `npx dev-inspector init --dry-run`。

`doctor` 会检查接入；入口静态导入 Inspector runtime 或 CSS 时会提示迁移为 DEV 条件内的动态导入。它不会自动重写已有挂载代码，生产隔离仍需通过实际构建验证。

生成的配置文件是项目侧 SSOT：`componentMappings` 管识别规则与 `pending / confirmed` 状态，`componentPreviews` 管真实 React 组件预览，`tokens` 管项目 token。不要再维护一份平行 JSON 配置。

## Manual Setup

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createDevInspectorServerPlugin } from '@lijinmei-810/dev-inspector-vite';

export default defineConfig({
  plugins: [
    react(),
    createDevInspectorServerPlugin(),
  ],
});
```

使用开发态动态导入挂载面板，避免 Inspector runtime 和 CSS 进入生产包：

```tsx
// src/main.tsx
if (import.meta.env.DEV) {
  void Promise.all([
    import('@lijinmei-810/dev-inspector'),
    import('@lijinmei-810/dev-inspector/style.css'),
    import('./dev-inspector.config'),
  ]).then(([{ mountDevInspector },, { default: config }]) => {
    mountDevInspector(config);
  });
}
```

## Export

```ts
import { createDevInspectorServerPlugin } from '@lijinmei-810/dev-inspector-vite';
```

## Options

```ts
createDevInspectorServerPlugin({
  projectRoot: process.cwd(),
  cssFile: 'src/styles/index.css',
  styleInboxJsonFile: 'docs/style-inbox.json',
  styleInboxMarkdownFile: 'docs/STYLE_INBOX.md',
  commitTargetFile: 'src/styles/dev-overrides.css',
});
```

所有选项均为可选。`projectRoot` 默认使用 `process.cwd()`；所有写入目标必须位于该目录内。`autoCommit` 默认关闭。

## CLI

```bash
dev-inspector init [projectRoot] [--skip-install] [--dry-run] [--json]
dev-inspector doctor [projectRoot] [--json]
```

## Endpoints

The plugin registers development-only endpoints:

- `/__dev/apply-css`
- `/__dev/submit-style-intent`
- `/__dev/style-intents`
- `/__dev/style-intents/delete`

`createDevHandoffPlugin(projectRoot)` 是独立可选插件，才会注册 `/__dev/handoff` 和 `/__dev/reveal`；CLI 默认不会启用它。

## AI Install Prompt

Paste this into an AI coding assistant:

```txt
Please integrate Dev Inspector into this Vite + React project.

Use these exact packages:
- Runtime panel: @lijinmei-810/dev-inspector
- Vite server plugin: @lijinmei-810/dev-inspector-vite

Do not search for or install vite-plugin-dev-inspector or @lijinmei-810/dev-inspector-vite-plugin.
Only enable Dev Inspector in development mode.
Do not change business logic.
```

## Optional single-page generation

`createDevInspectorServerPlugin({ generation })` 或独立 `createDevInspectorGenerationPlugin(projectRoot, generation)` 显式开启 `/__dev/generation`。CLI 不自动登记页面。前端需配置 `generationEndpoint: '/__dev/generation'`。

`GenerationOptions` 包含：

- `target`：已存在的 TSX 页面、具名导出、实际页面 URL、根 selector、可选页面专属 CSS。
- `bindings`：不能透传开发标识的组件的唯一 DOM selector / JSX 调用登记。原生元素会在开发态注入源码版本标识。
- `allowedImports` 与可选 `systems`：宿主核实的导入、设计来源版本 / 只读源码、组件来源及骨架约束。
- `previewConfig()`：返回全新的宿主 Vite 配置，复用 React / CSS / alias，但不含 Inspector / generation / 模型配置或其他服务端路由插件。
- `browserChecks({ url, evidenceDirectory, signal })`：由宿主编写、实际运行的行为验收；缺少结果不能应用。模型输出不能提供或替换该检查。
- 可选 `commands`：宿主固定登记的应用后检查命令，模型无权更改；`compilerOptions` 解析真实来源 API。
- 可选 `provider`，或服务端环境变量 `DEV_INSPECTOR_AI_BASE_URL` / `DEV_INSPECTOR_AI_MODEL` / `DEV_INSPECTOR_AI_API_KEY`。密钥不配置在前端。

本能力需要宿主安装 `playwright` 和其 Chromium（`npm i -D playwright`、`npx playwright install chromium`）；未启用生成时无需该依赖。非流式 Chat Completions 请求，默认超时 120 秒，最多两次修正。独立本机预览使用受限客户端能力，并非任意不可信 JavaScript 的通用操作系统沙箱；只登记可信项目的客户端模块与构建插件。

候选 / 任务位于忽略目录 `.dev-inspector/generation-v2/`。仅允许登记文件、版本校验后应用、失败恢复、保护后续外部修改的撤销；任务 POST 要求同源及本机会话凭证。生产构建不启用索引或接口。完整参考实现见仓库 `examples/arcloom-customer/vite.config.mts`；固定响应工程用例不能替代真实模型验收。

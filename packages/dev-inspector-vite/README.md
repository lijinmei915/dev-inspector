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

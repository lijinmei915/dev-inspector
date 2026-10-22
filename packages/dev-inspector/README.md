# @lijinmei-810/dev-inspector

> Dev Inspector React panel. Use it with `@lijinmei-810/dev-inspector-vite` in Vite projects.

Dev Inspector is a local development inspector panel for selecting page elements, reading styles, adjusting visual properties, and sending structured style-change intent to AI.

## Install

```bash
npm i @lijinmei-810/dev-inspector
npm i -D @lijinmei-810/dev-inspector-vite
npx dev-inspector init
npx dev-inspector doctor
```

推荐使用 CLI 完成 Vite + React 初次接入，新挂载使用开发态动态加载。项目配置默认生成在 `src/dev-inspector.config.ts`；已有 TS/TSX/JS/JSX/MTS/MJS 配置时保留原内容。已有挂载代码由宿主管理；`doctor` 会提示静态 runtime/CSS 导入风险，实际生产隔离需构建验证。

## Manual Vite + React Setup

Add the Vite plugin:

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

Mount the panel in the app entry:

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

不要在文件顶部静态导入 runtime 或 CSS；即使调用位于 DEV 条件内，静态导入仍可能进入生产构建。

## Project Config SSOT

`src/dev-inspector.config.ts` 是组件识别、真实预览和 token 配置的唯一项目侧数据源：

```ts
import { defineDevInspectorConfig } from '@lijinmei-810/dev-inspector';

export default defineDevInspectorConfig({
  componentMappings: [
    {
      id: 'button',
      type: 'Button',
      label: '按钮',
      category: 'action',
      selector: '.button, [data-component="Button"]',
      status: 'pending',
      tokenRefs: ['--color-brand-primary'],
    },
  ],
  componentPreviews: [],
});
```

`pending` 映射只在 Library 中等待确认，不参与页面识别；改为 `confirmed` 后才生效。真实 React 组件预览继续放在 `componentPreviews`，不要另建 JSON 配置副本。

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

## Package Roles

- `@lijinmei-810/dev-inspector`: React runtime panel, CSS, config, and `mountDevInspector`.
- `@lijinmei-810/dev-inspector-vite`: Vite development server endpoints for style apply, style intents, and handoff.

Both packages are needed for full local editing and AI handoff behavior in Vite projects.

## API

```ts
mountDevInspector(options?)
defineDevInspectorConfig(config)
```

The panel uses default endpoints:

- `/__dev/apply-css`
- `/__dev/submit-style-intent`
- `/__dev/style-intents`
- `/__dev/style-intents/delete`
- `/__dev/handoff`
- `/__dev/reveal`

These endpoints are provided by `@lijinmei-810/dev-inspector-vite`.

基础接入使用前四个样式 / intent 端点。`handoff` 和 `reveal` 由独立的可选 `createDevHandoffPlugin` 提供，CLI 默认不启用。

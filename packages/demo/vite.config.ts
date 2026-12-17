import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import { createDevInspectorServerPlugin } from '../dev-inspector-vite/src/index';
import { checkDemoPage } from '../../scripts/demo-generation-checks.mjs';

const rootDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(rootDir, '../..');
const port = 8765;

const resolution = {
  alias: [
    {
      find: '@lijinmei-810/dev-inspector/style.css',
      replacement: resolve(rootDir, '../dev-inspector/src/dev-inspector.css'),
    },
    {
      find: '@lijinmei-810/dev-inspector',
      replacement: resolve(rootDir, '../dev-inspector/src/index.ts'),
    },
  ],
};

// 模型密钥只从服务端环境读取，不进入前端与提交。
const api = loadEnv('development', repoRoot, 'DEV_INSPECTOR_AI_');

export default defineConfig({
  root: rootDir,
  plugins: [createDevInspectorServerPlugin({
    projectRoot: rootDir,
    generation: {
      target: {
        id: 'demo',
        label: '演示页',
        file: resolve(rootDir, 'src/DemoApp.tsx'),
        exportName: 'DemoApp',
        rootSelector: '#root',
        url: `http://127.0.0.1:${port}/`,
        styleFile: resolve(rootDir, 'src/demo.css'),
      },
      bindings: [
        // 绑定按目标文件内唯一的 JSX 调用匹配；DemoButton/DemoTaskCard 各有多处调用，不作为整组件绑定。
        { id: 'form', label: '任务表单', selector: '#root [data-component="Form"]', component: 'DemoForm' },
        { id: 'page', label: '演示页面容器', selector: '#root', component: 'main' },
      ],
      allowedImports: ['react', './demo-components'],
      // 组件规范只维护 src/component-spec.json 这一份，前端设计库与服务端检查共用。
      componentSpecs: resolve(rootDir, 'src/component-spec.json'),
      behaviorInstructions: [
        '首屏主按钮唯一，点击后文案在「主按钮/已点击」间切换；任务卡片固定 3 张（任务标题 1/2/3），点击切换选中态。',
        '任务表单保留 placeholder=请输入任务名称、填写补充说明；提交按钮首次点击显示已点击，再次点击显示已提交。',
        '普通元素测试区保留门店名称（placeholder=例如：西湖旗舰店）、补充说明输入与保存草稿/生成建议按钮。',
      ],
      themeVariables: ['--color-brand-primary', '--color-bg', '--color-surface', '--color-card-emphasis', '--radius-card', '--space-card', '--space-card-compact', '--space-form'],
      compilerOptions: {
        baseUrl: repoRoot,
        paths: {
          '@lijinmei-810/dev-inspector': [resolve(repoRoot, 'packages/dev-inspector/src/index.ts')],
          'react': [resolve(repoRoot, 'node_modules/@types/react/index.d.ts')],
          'react/*': [resolve(repoRoot, 'node_modules/@types/react/*')],
          'react-dom': [resolve(repoRoot, 'node_modules/@types/react-dom/index.d.ts')],
          'react-dom/*': [resolve(repoRoot, 'node_modules/@types/react-dom/*')],
        },
      },
      // 候选预览使用全新 Vite 实例：不带 Inspector 与生成插件。
      previewConfig: () => ({
        root: rootDir,
        resolve: resolution,
        server: { fs: { allow: [resolve(rootDir, '..')] } },
      }),
      browserChecks: checkDemoPage,
      commands: [{
        name: '应用后生产构建',
        command: process.execPath,
        args: [resolve(repoRoot, 'node_modules/vite/bin/vite.js'), 'build', '--config', resolve(rootDir, 'vite.config.ts')],
      }],
      provider: { baseUrl: api.DEV_INSPECTOR_AI_BASE_URL, model: api.DEV_INSPECTOR_AI_MODEL, apiKey: api.DEV_INSPECTOR_AI_API_KEY },
    },
  })],
  resolve: resolution,
  server: {
    host: '127.0.0.1',
    port,
    strictPort: true,
    watch: { ignored: ['**/.dev-inspector/**'] },
    fs: {
      allow: [resolve(rootDir, '..')],
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
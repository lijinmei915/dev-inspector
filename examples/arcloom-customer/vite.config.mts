import { defineConfig, loadEnv } from 'vite';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createDesignTaskStore, designTaskMiddleware } from '../../scripts/design-task-store.mjs';
import { createDevInspectorServerPlugin } from '../../packages/dev-inspector-vite/src/index';
import { checkCustomerPage } from '../../scripts/pilot-generation-checks.mjs';

const pilotRoot = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(process.env.DEV_INSPECTOR_REPO_ROOT || resolve(pilotRoot, '../..'));
const port = Number(process.env.DEV_INSPECTOR_PILOT_PORT || 8773);
const sourceRoot = resolve(process.env.ARCLOOM_SOURCE || resolve(repoRoot, '../项目9-fx-ui组件库'));
const sourceRequire = createRequire(resolve(sourceRoot, 'package.json'));
const virtualId = '\0arcloom-pilot-context';
const stylesheetId = resolve(pilotRoot, 'arcloom-pilot.css');
const read = (file: string) => readFileSync(resolve(sourceRoot, file), 'utf8');

export default defineConfig(async () => {
  const { default: tailwind } = await import(pathToFileURL(sourceRequire.resolve('@tailwindcss/vite')).href);
  const { default: react } = await import(pathToFileURL(sourceRequire.resolve('@vitejs/plugin-react')).href);
  const sourceFiles = [
    'docs/data/page-build-kit.manifest.json', 'docs/data/agent-components.manifest.json',
    'docs/data/agent-recipes.manifest.json', 'registry/arcloom-theme.contract.json',
    'src/components/recipes/data-table.tsx', 'src/components/recipes/list-page-header.tsx',
    'src/components/recipes/list-toolbar.tsx', 'src/components/ui/button.tsx',
    'scripts/gen-list-page.mjs',
  ];
  const contract = JSON.parse(read(sourceFiles[0]));
  const archetype = contract.archetypes.find((item: { id: string; status: string }) => item.id === 'list' && item.status === 'ready');
  if (!archetype) throw new Error('项目9未开放 ready 列表页骨架；不生成替代模板。');
  const components = JSON.parse(read(sourceFiles[1])).components;
  const generatorImports = [...read(archetype.source).matchAll(/import\s+\{([^}]+)\}\s+from\s+"@\/([^"]+)"/g)];
  const required = ['CrmAppShell', 'ListPageHeader', 'ListToolbar', 'DataTable', 'Button', 'Pagination', 'Tag'];
  const sources = required.map(name => {
    const component = components.find((item: { name: string }) => item.name === name);
    // Page Blocks are owned by Build Kit/generator imports, not the component catalog.
    const blockImport = generatorImports.find(match => match[1].split(',').some(part => part.trim() === name));
    const apiSource = component?.apiSource || (blockImport ? `src/${blockImport[2]}.tsx` : '');
    if (!apiSource) throw new Error(`项目9没有声明 ${name} API 来源。`);
    read(apiSource);
    if (!sourceFiles.includes(apiSource)) sourceFiles.push(apiSource);
    return resolve(sourceRoot, apiSource);
  });
  const revision = createHash('sha256').update(sourceFiles.map(file => `${file}\n${read(file)}`).join('\n')).digest('hex');
  const theme = JSON.parse(read('registry/arcloom-theme.contract.json'));
  const context = {
    source: '项目9 Arcloom · ready 列表页 Build Kit',
    revision: `Theme ${theme.version}; source sha256:${revision}`,
    sources: [...new Set([...sourceFiles.map(file => resolve(sourceRoot, file)), ...sources])],
    constraints: [
      `只修改当前试点 ${resolve(pilotRoot, 'src/pages/customer-list.tsx')} 的业务数据、props 或调用配置。`,
      '项目9来源只读，不改 Foundation、Semantic、组件源码、默认变体或生成 CSS。',
      '先读真实 apiSource；表格密度通过 DataTable.density 选择已有枚举，不用局部 CSS 覆盖行高。',
      '保持当前项目品牌色 #6d5dfc；只复用项目9现有组件、公开角色和已验证组合。',
      '缺少组件能力时报告缺口，不杜撰 props，不在调用处覆盖组件颜色、圆角、内部间距。',
      '示例数据无真实业务接口；不要声称已接入客户数据库。',
    ],
    acceptance: [
      '重载后修改保留；检查搜索、状态筛选、分页、选中和新增示例客户仍可操作。',
      '比较修改前后截图、表格 density/行高、按钮文案和主题值；确认只影响请求范围。',
      '执行 npm run build:pilot 和 npm run typecheck；报告未验证事项。',
    ],
  };
  const readonlyPlugin = () => ({
      name: 'arcloom-pilot-readonly-source',
      resolveId(id: string) {
        if (id === 'virtual:arcloom-pilot-context') return virtualId;
        if (id === 'virtual:arcloom-pilot.css') return stylesheetId;
      },
      load(id: string) {
        if (id === virtualId) return `export default ${JSON.stringify(context)}`;
        if (id === stylesheetId) return `@import ${JSON.stringify(resolve(sourceRoot, 'theme/arcloom-theme.css'))};\n@source ${JSON.stringify(resolve(sourceRoot, 'src'))};\n@source ${JSON.stringify(resolve(pilotRoot, 'src'))};`;
      },
    });
  const resolution = {
      dedupe: ['react', 'react-dom'],
      alias: [
        { find: '@', replacement: resolve(sourceRoot, 'src') },
        { find: 'arcloom-theme', replacement: resolve(sourceRoot, 'theme/arcloom-theme.css') },
        { find: '@lijinmei-810/dev-inspector/style.css', replacement: resolve(repoRoot, 'packages/dev-inspector/src/dev-inspector.css') },
        { find: '@lijinmei-810/dev-inspector', replacement: resolve(repoRoot, 'packages/dev-inspector/src/index.ts') },
      ],
    };
  const api = loadEnv('development', repoRoot, 'DEV_INSPECTOR_AI_');
  const file = resolve(pilotRoot, 'src/pages/customer-list.tsx');
  const allowedImports = [...read(archetype.source).matchAll(/from\s+["']([^"']+)["']/g)].map(match => match[1]).filter(name => name === 'react' || name.startsWith('@/'));
  const componentImports = Object.fromEntries(required.map((name, i) => [name, `@/${sources[i].slice(resolve(sourceRoot, 'src').length + 1).replace(/\.tsx$/, '')}`]));
  const behaviorInstructions = ['至少6条合成客户，每页3条；搜索框 placeholder=搜索示例客户；分页按钮=上一页/下一页；全选 aria-label=全选；显示已选N项；新增记录名称含新增示例客户；主按钮支持新增客户/添加客户/创建客户/新建客户/新建。'];
  return {
    root: pilotRoot,
    plugins: [react(), tailwind(), readonlyPlugin(), {
      name: 'arcloom-pilot-legacy-tasks',
      configureServer(server) {
        const directory = resolve(pilotRoot, '.dev-inspector/tasks');
        const store = createDesignTaskStore({ directory, sourceFile: file, guidance: context });
        writeFileSync(resolve(directory, 'guidance.json'), JSON.stringify(context, null, 2));
        server.middlewares.use(designTaskMiddleware(store, { origin: `http://127.0.0.1:${port}` }));
      },
    }, createDevInspectorServerPlugin({ projectRoot: pilotRoot, generation: {
      target: { id: 'customer', label: '客户列表', file, exportName: 'CustomerListPage', rootSelector: '#root', url: `http://127.0.0.1:${port}/`, styleFile: resolve(pilotRoot, 'src/pages/customer-list.css') },
      bindings: [
        { id: 'table', label: '客户表格', selector: '#root [data-slot="table"]', component: 'DataTable' },
        { id: 'create', label: '新增客户按钮', selector: '#root button[data-component="Button"][data-size="sm"]:has([data-icon="inline-start"])', component: 'Button' },
        { id: 'page', label: '当前页面容器', selector: '#root', component: 'CrmAppShell' },
      ],
      systems: [{ id: 'arcloom', label: '项目9 Arcloom', revision: context.revision, sources: context.sources,
        instructions: [...context.constraints,
          '列表必须保留合成记录、每页3条；搜索框 placeholder=搜索示例客户；分页按钮=上一页/下一页；全选 aria-label=全选；显示已选N项；新增记录名称含新增示例客户。',
          '页骨架复用原调用结构，新增局部内容必须复用当前页面已有成形用法。'], requiredComponents: required, componentImports, frame: archetype.frame,
        allowedClassNames: [...new Set([...read(archetype.source).matchAll(/className="([^"]+)"/g)].map(match => match[1]))] }],
      allowedImports: [...new Set([...allowedImports, ...Object.values(componentImports), '@/lib/icons', 'react', './customer-list.css'])],
      behaviorInstructions,
      themeVariables: ['--arc-color-seed-brand', '--arc-color-surface-page', '--arc-color-action-primary'],
      compilerOptions: { baseUrl: repoRoot, paths: { '@/*': [resolve(sourceRoot, 'src/*')],
        'react': [resolve(repoRoot, 'node_modules/@types/react/index.d.ts')], 'react/*': [resolve(repoRoot, 'node_modules/@types/react/*')],
        'react-dom': [resolve(repoRoot, 'node_modules/@types/react-dom/index.d.ts')], 'react-dom/*': [resolve(repoRoot, 'node_modules/@types/react-dom/*')] } },
      previewConfig: () => ({ root: pilotRoot, plugins: [react(), tailwind(), readonlyPlugin()], resolve: resolution, server: { fs: { allow: [pilotRoot, repoRoot, sourceRoot] } } }),
      browserChecks: checkCustomerPage,
      commands: [{ name: '应用后生产构建', command: process.execPath, args: [resolve(repoRoot, 'node_modules/vite/bin/vite.js'), 'build', '--config', resolve(pilotRoot, 'vite.config.mts')] }],
      provider: { baseUrl: api.DEV_INSPECTOR_AI_BASE_URL, model: api.DEV_INSPECTOR_AI_MODEL, apiKey: api.DEV_INSPECTOR_AI_API_KEY },
    } })],
    resolve: resolution,
    server: { host: '127.0.0.1', port, strictPort: true, watch: { ignored: ['**/.dev-inspector/**'] }, fs: { allow: [pilotRoot, repoRoot, sourceRoot] } },
    build: { outDir: 'dist', emptyOutDir: true },
  };
});

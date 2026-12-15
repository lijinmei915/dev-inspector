import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readdirSync, readFileSync } from 'node:fs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(process.env.ARCLOOM_SOURCE || resolve(repo, '../项目9-fx-ui组件库'));
const requireSource = createRequire(resolve(source, 'package.json'));
const ts = requireSource('typescript');
const config = ts.readConfigFile(resolve(repo, 'tsconfig.json'), ts.sys.readFile);
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, repo);
const options = { ...parsed.options, ignoreDeprecations: '6.0', noEmit: true, paths: {
  ...parsed.options.paths, '@/*': [resolve(source, 'src/*')],
  'react': [resolve(repo, 'node_modules/@types/react/index.d.ts')],
  'react/*': [resolve(repo, 'node_modules/@types/react/*')],
  'react-dom': [resolve(repo, 'node_modules/@types/react-dom/index.d.ts')],
  'react-dom/*': [resolve(repo, 'node_modules/@types/react-dom/*')],
} };
const program = ts.createProgram([
  resolve(repo, 'examples/arcloom-customer/src/main.tsx'),
  resolve(repo, 'examples/arcloom-customer/src/virtual.d.ts'),
], options);
const diagnostics = ts.getPreEmitDiagnostics(program);
if (diagnostics.length) {
  process.stderr.write(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCurrentDirectory: () => repo, getCanonicalFileName: file => file, getNewLine: () => '\n',
  }));
  process.exitCode = 1;
} else console.log('Arcloom pilot: source API typecheck passed.');

if (process.argv.includes('--artifact')) {
  const assets = resolve(repo, 'examples/arcloom-customer/dist/assets');
  const forbidden = ['__DEV_INSPECTOR_LAST_PROMPT__', 'di-panel', '项目设计依据', 'arcloom-pilot-context', '/__dev/generation', 'DEV_INSPECTOR_AI_', 'data-di-source'];
  for (const name of readdirSync(assets).filter(file => /\.(?:js|css)$/.test(file))) {
    const content = readFileSync(resolve(assets, name), 'utf8');
    for (const marker of forbidden) if (content.includes(marker)) throw new Error(`生产产物 ${name} 含开发设计工具标记 ${marker}`);
  }
  console.log('Arcloom pilot: production assets exclude Inspector and design guidance.');
}

import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-inspector-consumer-'));
const packRoot = path.join(tempRoot, 'packs');
const projectRoot = path.join(tempRoot, 'project');
const npmCache = path.join(tempRoot, 'npm-cache');
fs.mkdirSync(packRoot, { recursive: true });
fs.cpSync(path.join(repoRoot, 'tests/fixtures/vite-react-basic'), projectRoot, { recursive: true });

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? repoRoot,
    encoding: 'utf8',
    env: { ...process.env, npm_config_cache: npmCache },
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed\n${result.stdout}\n${result.stderr}`);
  }
  return result.stdout.trim();
}

function pack(workspace) {
  run('npm', ['run', 'build', '--workspace', workspace]);
  const output = run('npm', ['pack', '--workspace', workspace, '--pack-destination', packRoot, '--json', '--ignore-scripts']);
  const result = JSON.parse(output);
  return path.join(packRoot, result[0].filename);
}

function extractPackage(archive, name) {
  const target = path.join(tempRoot, name);
  fs.mkdirSync(target, { recursive: true });
  run('tar', ['-xzf', archive, '-C', target]);
  return path.join(target, 'package');
}

function linkPackage(name, source) {
  const target = path.join(projectRoot, 'node_modules', ...name.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.symlinkSync(source, target, 'dir');
}

function installPackedPackage(name, source) {
  const target = path.join(projectRoot, 'node_modules', ...name.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(source, target, { recursive: true });
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(error => error ? reject(error) : resolve(port));
    });
  });
}

async function waitForServer(url, child) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Vite dev server exited with code ${child.exitCode}`);
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const runtimeArchive = pack('@lijinmei-810/dev-inspector');
const viteArchive = pack('@lijinmei-810/dev-inspector-vite');
const runtimePackage = extractPackage(runtimeArchive, 'runtime');
const vitePackage = extractPackage(viteArchive, 'vite-plugin');

const publishedCss = fs.readFileSync(path.join(runtimePackage, 'dist/dev-inspector.css'), 'utf8');
if (/@import\s+["']\.\/styles\//.test(publishedCss)) {
  throw new Error('Published CSS still depends on unpublished source style files.');
}
for (const selector of ['.di-trigger', '.di-library-trigger', '.di-body', '.di-color-row', '.di-layout-grid', '.di-foot', '.di-tool-row']) {
  if (!publishedCss.includes(selector)) throw new Error(`Published CSS is missing ${selector}.`);
}

installPackedPackage('@lijinmei-810/dev-inspector', runtimePackage);
installPackedPackage('@lijinmei-810/dev-inspector-vite', vitePackage);
for (const dependency of ['react', 'react-dom', 'lucide-react', 'vite', 'typescript', 'magic-string', 'postcss']) {
  linkPackage(dependency, path.join(repoRoot, 'node_modules', dependency));
}

const packageFile = path.join(projectRoot, 'package.json');
const pkg = JSON.parse(fs.readFileSync(packageFile, 'utf8'));
pkg.dependencies['@lijinmei-810/dev-inspector'] = 'packed';
pkg.devDependencies['@lijinmei-810/dev-inspector-vite'] = 'packed';
fs.writeFileSync(packageFile, JSON.stringify(pkg, null, 2));

run(process.execPath, [path.join(vitePackage, 'dist/cli.js'), 'init', projectRoot, '--skip-install'], { cwd: projectRoot });
const consumerConfig = path.join(projectRoot, 'src/dev-inspector.config.ts');
fs.writeFileSync(consumerConfig, fs.readFileSync(consumerConfig, 'utf8').replace('componentMappings: []', `componentMappings: [
    { id: 'dynamic-confirmed', selector: '.consumer-banner', type: 'ExternalBanner', label: '验收横幅', status: 'confirmed' },
    { id: 'dynamic-pending', selector: '.consumer-pending', type: 'UnconfirmedBanner', status: 'pending' },
  ]`));
run(process.execPath, [path.join(vitePackage, 'dist/cli.js'), 'doctor', projectRoot], { cwd: projectRoot });
// Exercise the new opt-in API from the packed companion, without a model or source imports.
const viteConfigFile = path.join(projectRoot, 'vite.config.ts');
fs.writeFileSync(viteConfigFile, fs.readFileSync(viteConfigFile, 'utf8').replace('createDevInspectorServerPlugin()', `createDevInspectorServerPlugin({
  generation: {
    target: { id: 'packed-consumer', label: '打包验收', file: 'src/main.tsx', exportName: 'App', url: 'http://127.0.0.1/', rootSelector: '#root' },
    bindings: [], allowedImports: ['react', 'react-dom/client'],
    previewConfig: () => ({}), browserChecks: async () => [],
  },
})`));
run(process.execPath, [path.join(repoRoot, 'node_modules/vite/bin/vite.js'), 'build'], { cwd: projectRoot });

const productionFiles = fs.readdirSync(path.join(projectRoot, 'dist/assets')).map(file => path.join(projectRoot, 'dist/assets', file));
const productionSource = productionFiles.map(file => fs.readFileSync(file, 'utf8')).join('\n');
if (productionSource.includes('dev-inspector-root') || productionSource.includes('请选择页面元素') || productionSource.includes('.di-panel') || productionSource.includes('/__dev/generation') || productionSource.includes('DEV_INSPECTOR_AI_') || productionSource.includes('data-di-source')) {
  throw new Error('Production build contains Dev Inspector runtime code or CSS.');
}

const port = await getFreePort();
const devServer = spawn(
  process.execPath,
  [path.join(repoRoot, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
  { cwd: projectRoot, stdio: 'ignore' },
);
try {
  const baseUrl = `http://127.0.0.1:${port}`;
  const summaryResponse = await waitForServer(`${baseUrl}/__dev/style-intents`, devServer);
  const summary = await summaryResponse.json();
  if (!summary.ok || summary.pendingCount !== 0) throw new Error('Style intent endpoint returned an invalid initial summary.');
  const generation = await (await fetch(`${baseUrl}/__dev/generation/capabilities`)).json();
  if (generation.protocolVersion !== 2 || generation.configured || generation.target.id !== 'packed-consumer') throw new Error('Packed generation opt-in did not expose pending capabilities.');

  const appResponse = await fetch(`${baseUrl}/src/main.tsx`);
  if (!appResponse.ok) throw new Error('Consumer app entry cannot be served.');
  const appSource = await appResponse.text();
  const devImports = Array.from(appSource.matchAll(/\bimport\(\s*["']([^"']*dev-inspector[^"']*)["']/g), match => match[1]);
  if (devImports.length < 3) throw new Error('Development runtime, CSS and config imports were not emitted.');
  for (const specifier of devImports) {
    const response = await fetch(new URL(specifier, baseUrl));
    if (!response.ok) throw new Error(`Consumer development import failed: ${specifier} (HTTP ${response.status}).`);
  }

  const applyResponse = await fetch(`${baseUrl}/__dev/apply-css`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ selector: '.consumer-fixture', changes: [{ prop: 'color', val: '#123456' }] }),
  });
  const applyResult = await applyResponse.json();
  if (!applyResult.ok) throw new Error('Style apply endpoint failed.');
  const generatedCss = path.join(projectRoot, 'src/styles/dev-inspector.css');
  if (!fs.existsSync(generatedCss) || !fs.readFileSync(generatedCss, 'utf8').includes('.consumer-fixture')) {
    throw new Error('Style apply endpoint did not write inside the consumer project.');
  }

  const cssBeforeInvalidRequest = fs.readFileSync(generatedCss, 'utf8');
  const invalidApplyResponse = await fetch(`${baseUrl}/__dev/apply-css`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ selector: '', changes: [{ prop: 'color', val: '#ffffff' }] }),
  });
  if (invalidApplyResponse.status !== 400) throw new Error('Invalid style payload was not rejected with HTTP 400.');
  if (fs.readFileSync(generatedCss, 'utf8') !== cssBeforeInvalidRequest) {
    throw new Error('Invalid style payload changed the consumer CSS file.');
  }

  const oversizedResponse = await fetch(`${baseUrl}/__dev/apply-css`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ selector: '.oversized', changes: [{ prop: 'content', val: 'x'.repeat(300_000) }] }),
  });
  if (oversizedResponse.status !== 413) throw new Error('Oversized request was not rejected with HTTP 413.');
} finally {
  devServer.kill('SIGTERM');
}

console.log(JSON.stringify({ ok: true, projectRoot, runtimeArchive, viteArchive }, null, 2));

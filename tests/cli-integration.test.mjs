import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtureRoot = path.join(repoRoot, 'tests/fixtures/vite-react-basic');
const cliFile = path.join(repoRoot, 'packages/dev-inspector-vite/dist/cli.js');

function createFixture() {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-inspector-cli-'));
  fs.cpSync(fixtureRoot, target, { recursive: true });
  const packageFile = path.join(target, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(packageFile, 'utf8'));
  pkg.dependencies['@lijinmei-810/dev-inspector'] = '0.0.0-test';
  pkg.devDependencies['@lijinmei-810/dev-inspector-vite'] = '0.0.0-test';
  fs.writeFileSync(packageFile, JSON.stringify(pkg, null, 2));
  return target;
}

function runCli(args) {
  return spawnSync(process.execPath, [cliFile, ...args], { encoding: 'utf8' });
}

test('init is idempotent and doctor validates the generated integration', () => {
  const target = createFixture();
  const first = runCli(['init', target, '--skip-install', '--json']);
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(JSON.parse(first.stdout).changed.sort(), [
    'src/dev-inspector.config.ts',
    'src/main.tsx',
    'vite.config.ts',
  ]);

  const mainSource = fs.readFileSync(path.join(target, 'src/main.tsx'), 'utf8');
  assert.match(mainSource, /if \(import\.meta\.env\.DEV\)/);
  assert.match(mainSource, /import\('@lijinmei-810\/dev-inspector'\)/);
  assert.doesNotMatch(mainSource, /^import .*dev-inspector/m);
  const configSource = fs.readFileSync(path.join(target, 'src/dev-inspector.config.ts'), 'utf8');
  assert.match(configSource, /componentMappings: \[\]/);
  assert.match(configSource, /componentPreviews: \[\]/);

  const second = runCli(['init', target, '--skip-install', '--json']);
  assert.equal(second.status, 0, second.stderr);
  assert.deepEqual(JSON.parse(second.stdout).changed, []);

  const doctor = runCli(['doctor', target, '--json']);
  assert.equal(doctor.status, 0, doctor.stderr);
  assert.equal(JSON.parse(doctor.stdout).ok, true);
});

test('server plugin rejects write targets outside projectRoot', async () => {
  const { createDevInspectorServerPlugin } = await import('../packages/dev-inspector-vite/dist/index.js');
  const target = createFixture();
  assert.throws(
    () => createDevInspectorServerPlugin({ projectRoot: target, cssFile: '../outside.css' }),
    /must stay inside projectRoot/,
  );
});

test('init supports a Vite config without plugins and a JSX entry', () => {
  const target = createFixture();
  fs.writeFileSync(
    path.join(target, 'vite.config.ts'),
    "import { defineConfig } from 'vite';\n\nexport default defineConfig({\n  server: { port: 4173 },\n});\n",
  );
  fs.renameSync(path.join(target, 'src/main.tsx'), path.join(target, 'src/main.jsx'));
  const jsxEntry = path.join(target, 'src/main.jsx');
  fs.writeFileSync(jsxEntry, fs.readFileSync(jsxEntry, 'utf8').replace("getElementById('root')!", "getElementById('root')"));

  const result = runCli(['init', target, '--skip-install', '--json']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(fs.readFileSync(path.join(target, 'vite.config.ts'), 'utf8'), /plugins: \[createDevInspectorServerPlugin\(\)\]/);
  assert.match(fs.readFileSync(jsxEntry, 'utf8'), /import\.meta\.env\.DEV/);
  assert.equal(JSON.parse(result.stdout).changed.includes('src/main.jsx'), true);
});

test('init rejects unsupported Vite config shapes without changing project files', () => {
  const target = createFixture();
  const configFile = path.join(target, 'vite.config.ts');
  const unsupportedSource = "export default getViteConfig();\n";
  fs.writeFileSync(configFile, unsupportedSource);

  const result = runCli(['init', target, '--skip-install']);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unsupported Vite config shape/);
  assert.equal(fs.readFileSync(configFile, 'utf8'), unsupportedSource);
  assert.equal(fs.existsSync(path.join(target, 'src/dev-inspector.config.ts')), false);
});

test('reinitialization preserves host-owned component and token declarations', () => {
  const target = createFixture();
  assert.equal(runCli(['init', target, '--skip-install']).status, 0);
  const configFile = path.join(target, 'src/dev-inspector.config.ts');
  const customSource = "export default { componentMappings: [{ id: 'real-card', selector: '.real-card', type: 'Card', status: 'confirmed' }], tokens: { tokenLabels: { '--brand': '品牌' } } };\n";
  fs.writeFileSync(configFile, customSource);
  const result = runCli(['init', target, '--skip-install', '--json']);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).changed, []);
  assert.equal(fs.readFileSync(configFile, 'utf8'), customSource);
});

test('init and doctor preserve an existing TSX preview registry without creating a second config', () => {
  const target = createFixture();
  assert.equal(runCli(['init', target, '--skip-install']).status, 0);
  const tsFile = path.join(target, 'src/dev-inspector.config.ts');
  const tsxFile = path.join(target, 'src/dev-inspector.config.tsx');
  fs.renameSync(tsFile, tsxFile);
  const previewSource = "export default { componentPreviews: [{ type: 'HostButton', render: () => <button>真实预览</button> }] };\n";
  fs.writeFileSync(tsxFile, previewSource);
  // A complex, already integrated factory config is valid and must be retained.
  const viteFile = path.join(target, 'vite.config.ts');
  const viteSource = "import { defineConfig } from 'vite';\nimport { createDevInspectorServerPlugin } from '@lijinmei-810/dev-inspector-vite';\nexport default defineConfig(({ mode }) => ({ plugins: [createDevInspectorServerPlugin()], base: mode === 'preview' ? './' : '/' }));\n";
  fs.writeFileSync(viteFile, viteSource);
  const result = runCli(['init', target, '--skip-install', '--json']);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).changed, []);
  assert.equal(fs.readFileSync(tsxFile, 'utf8'), previewSource);
  assert.equal(fs.readFileSync(viteFile, 'utf8'), viteSource);
  assert.equal(fs.existsSync(tsFile), false);
  const doctor = runCli(['doctor', target, '--json']);
  assert.equal(doctor.status, 0, doctor.stderr);
  assert.match(doctor.stdout, /dev-inspector.config.tsx found/);
});

test('doctor rejects static runtime or CSS imports despite a DEV mount guard', () => {
  const target = createFixture();
  assert.equal(runCli(['init', target, '--skip-install']).status, 0);
  const entry = path.join(target, 'src/main.tsx');
  const generated = fs.readFileSync(entry, 'utf8');
  for (const statement of [
    "import '@lijinmei-810/dev-inspector/style.css';\n",
    "import { mountDevInspector as mount } from '@lijinmei-810/dev-inspector';\n",
    "import {\n mountDevInspector as mount,\n} from '@lijinmei-810/dev-inspector';\n",
  ]) {
    fs.writeFileSync(entry, statement + generated);
    const doctor = runCli(['doctor', target, '--json']);
    assert.equal(doctor.status, 1);
    assert.match(doctor.stdout, /Static Inspector import detected/);
  }
  fs.writeFileSync(entry, "import type { DevInspectorConfig } from '@lijinmei-810/dev-inspector';\n" + generated);
  const typeOnly = runCli(['doctor', target, '--json']);
  assert.equal(typeOnly.status, 0, typeOnly.stderr);
});

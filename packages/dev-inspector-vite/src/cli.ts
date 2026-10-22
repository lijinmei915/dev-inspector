#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const RUNTIME_PACKAGE = '@lijinmei-810/dev-inspector';
const VITE_PACKAGE = '@lijinmei-810/dev-inspector-vite';
const CONFIG_FILE = 'src/dev-inspector.config.ts';
const CONFIG_FILES = [CONFIG_FILE, 'src/dev-inspector.config.tsx', 'src/dev-inspector.config.js', 'src/dev-inspector.config.jsx', 'src/dev-inspector.config.mts', 'src/dev-inspector.config.mjs'];
const VITE_CONFIG_FILES = ['vite.config.ts', 'vite.config.js', 'vite.config.mts', 'vite.config.mjs'];
const ENTRY_FILES = ['src/main.tsx', 'src/main.jsx', 'src/main.ts', 'src/main.js'];

type CliOptions = {
  root: string;
  dryRun: boolean;
  skipInstall: boolean;
  json: boolean;
};

type CheckResult = {
  id: string;
  ok: boolean;
  message: string;
};

function parseArgs(argv: string[]) {
  const command = argv[0] ?? 'help';
  const positional = argv.slice(1).filter(arg => !arg.startsWith('--'));
  const rootArg = positional[0] ?? '.';
  return {
    command,
    options: {
      root: path.resolve(rootArg),
      dryRun: argv.includes('--dry-run'),
      skipInstall: argv.includes('--skip-install'),
      json: argv.includes('--json'),
    } satisfies CliOptions,
  };
}

function readText(filePath: string) {
  return fs.readFileSync(filePath, 'utf8');
}

function findExisting(root: string, candidates: string[]) {
  return candidates.map(file => path.join(root, file)).find(file => fs.existsSync(file)) ?? null;
}

function packageMap(pkg: Record<string, any>) {
  return {
    ...(pkg.dependencies ?? {}),
    ...(pkg.devDependencies ?? {}),
  } as Record<string, string>;
}

function addImport(source: string, statement: string) {
  if (source.includes(statement)) return source;
  const imports = Array.from(source.matchAll(/^import[^;]+;?$/gm));
  if (!imports.length) return `${statement}\n${source}`;
  const last = imports[imports.length - 1];
  const insertAt = (last.index ?? 0) + last[0].length;
  return `${source.slice(0, insertAt)}\n${statement}${source.slice(insertAt)}`;
}

function patchViteConfig(source: string) {
  if (source.includes('createDevInspectorServerPlugin(')) return source;
  let next = addImport(source, `import { createDevInspectorServerPlugin } from '${VITE_PACKAGE}';`);
  const pluginsMatch = /plugins\s*:\s*\[/.exec(next);
  if (pluginsMatch?.index !== undefined) {
    const insertAt = pluginsMatch.index + pluginsMatch[0].length;
    return `${next.slice(0, insertAt)}\n      createDevInspectorServerPlugin(),${next.slice(insertAt)}`;
  }
  const configMatch = /defineConfig\s*\(\s*\{/.exec(next);
  if (configMatch?.index !== undefined) {
    const insertAt = configMatch.index + configMatch[0].length;
    return `${next.slice(0, insertAt)}\n  plugins: [createDevInspectorServerPlugin()],${next.slice(insertAt)}`;
  }
  throw new Error('Unsupported Vite config shape. Expected defineConfig({ ... }) with an optional plugins array.');
}

function patchAppEntry(source: string) {
  if (source.includes('mountDevInspector(')) return source;
  return `${source.trimEnd()}\n\nif (import.meta.env.DEV) {\n  void Promise.all([\n    import('${RUNTIME_PACKAGE}'),\n    import('${RUNTIME_PACKAGE}/style.css'),\n    import('./dev-inspector.config'),\n  ]).then(([{ mountDevInspector },, { default: config }]) => {\n    mountDevInspector(config);\n  });\n}\n`;
}

function configSource() {
  return `import { defineDevInspectorConfig } from '${RUNTIME_PACKAGE}';\n\nexport default defineDevInspectorConfig({\n  componentMappings: [],\n  componentPreviews: [],\n});\n`;
}

function detectPackageManager(root: string) {
  if (fs.existsSync(path.join(root, 'pnpm-lock.yaml'))) return 'pnpm';
  if (fs.existsSync(path.join(root, 'yarn.lock'))) return 'yarn';
  return 'npm';
}

function installPackages(root: string) {
  const manager = detectPackageManager(root);
  const commands = manager === 'pnpm'
    ? [['add', RUNTIME_PACKAGE], ['add', '-D', VITE_PACKAGE]]
    : manager === 'yarn'
      ? [['add', RUNTIME_PACKAGE], ['add', '-D', VITE_PACKAGE]]
      : [['install', RUNTIME_PACKAGE], ['install', '-D', VITE_PACKAGE]];
  for (const args of commands) {
    const result = spawnSync(manager, args, { cwd: root, stdio: 'inherit' });
    if (result.status !== 0) throw new Error(`${manager} ${args.join(' ')} failed`);
  }
}

function writeIfChanged(filePath: string, source: string, dryRun: boolean) {
  const current = fs.existsSync(filePath) ? readText(filePath) : '';
  if (current === source) return false;
  if (!dryRun) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, source);
  }
  return true;
}

function runDoctor(options: CliOptions) {
  const checks: CheckResult[] = [];
  const packageFile = path.join(options.root, 'package.json');
  const viteConfig = findExisting(options.root, VITE_CONFIG_FILES);
  const appEntry = findExisting(options.root, ENTRY_FILES);
  const configFile = findExisting(options.root, CONFIG_FILES);
  const entrySource = appEntry ? readText(appEntry) : '';
  const hasStaticRuntimeImport = /^\s*import\s+(?!type\b)(?:[^'";]*?\bfrom\s*)?['"]@lijinmei-810\/dev-inspector(?:\/[^'"]*)?['"]/m.test(entrySource);
  let packages: Record<string, string> = {};

  if (fs.existsSync(packageFile)) {
    packages = packageMap(JSON.parse(readText(packageFile)));
    checks.push({ id: 'package-json', ok: true, message: 'package.json found' });
  } else {
    checks.push({ id: 'package-json', ok: false, message: 'package.json not found' });
  }
  checks.push({ id: 'runtime-package', ok: Boolean(packages[RUNTIME_PACKAGE]), message: packages[RUNTIME_PACKAGE] ? `${RUNTIME_PACKAGE} installed` : `${RUNTIME_PACKAGE} missing` });
  checks.push({ id: 'vite-package', ok: Boolean(packages[VITE_PACKAGE]), message: packages[VITE_PACKAGE] ? `${VITE_PACKAGE} installed` : `${VITE_PACKAGE} missing` });
  checks.push({ id: 'vite-config', ok: Boolean(viteConfig && readText(viteConfig).includes('createDevInspectorServerPlugin(')), message: viteConfig ? 'Vite config detected' : 'Vite config not found' });
  const hasDevMount = entrySource.includes('mountDevInspector(') && entrySource.includes('import.meta.env.DEV');
  checks.push({ id: 'app-entry', ok: Boolean(appEntry && hasDevMount && !hasStaticRuntimeImport), message: !appEntry
    ? 'app entry not found'
    : hasStaticRuntimeImport
      ? 'Static Inspector import detected. Move runtime and CSS imports inside import.meta.env.DEV using dynamic import() to keep production isolated.'
      : hasDevMount ? 'development-only runtime mount detected' : 'development-only runtime mount not detected' });
  checks.push({ id: 'project-config', ok: Boolean(configFile), message: configFile ? `${path.relative(options.root, configFile)} found` : `${CONFIG_FILE} missing` });

  if (options.json) {
    console.log(JSON.stringify({ ok: checks.every(check => check.ok), root: options.root, checks }, null, 2));
  } else {
    console.log(`Dev Inspector doctor: ${options.root}`);
    checks.forEach(check => console.log(`${check.ok ? 'PASS' : 'FAIL'}  ${check.message}`));
  }
  return checks.every(check => check.ok) ? 0 : 1;
}

function runInit(options: CliOptions) {
  const packageFile = path.join(options.root, 'package.json');
  if (!fs.existsSync(packageFile)) throw new Error(`package.json not found in ${options.root}`);
  const pkg = JSON.parse(readText(packageFile));
  const packages = packageMap(pkg);
  if (!packages.react || !packages.vite) throw new Error('Dev Inspector init currently supports Vite + React projects.');

  const viteConfig = findExisting(options.root, VITE_CONFIG_FILES);
  const appEntry = findExisting(options.root, ENTRY_FILES);
  if (!viteConfig) throw new Error(`Vite config not found. Expected one of: ${VITE_CONFIG_FILES.join(', ')}`);
  if (!appEntry) throw new Error(`App entry not found. Expected one of: ${ENTRY_FILES.join(', ')}`);

  const updates = [
    { file: viteConfig, source: patchViteConfig(readText(viteConfig)) },
    { file: appEntry, source: patchAppEntry(readText(appEntry)) },
    // The host owns this SSOT. Initialization must never reset its declarations.
    ...(!findExisting(options.root, CONFIG_FILES)
      ? [{ file: path.join(options.root, CONFIG_FILE), source: configSource() }]
      : []),
  ];
  const changed = updates.filter(update => writeIfChanged(update.file, update.source, options.dryRun));

  if (!options.skipInstall && !options.dryRun) installPackages(options.root);
  if (options.json) {
    console.log(JSON.stringify({ ok: true, dryRun: options.dryRun, changed: changed.map(item => path.relative(options.root, item.file)) }, null, 2));
  } else {
    console.log(`${options.dryRun ? 'Would update' : 'Updated'} ${changed.length} file(s):`);
    changed.forEach(item => console.log(`- ${path.relative(options.root, item.file)}`));
    console.log(options.dryRun ? 'Dry run complete. No files were changed.' : 'Run `dev-inspector doctor` to verify the integration.');
  }
  return 0;
}

function printHelp() {
  console.log(`Dev Inspector CLI\n\nUsage:\n  dev-inspector init [projectRoot] [--skip-install] [--dry-run] [--json]\n  dev-inspector doctor [projectRoot] [--json]`);
}

const { command, options } = parseArgs(process.argv.slice(2));
try {
  const exitCode = command === 'init'
    ? runInit(options)
    : command === 'doctor'
      ? runDoctor(options)
      : (printHelp(), 0);
  process.exitCode = exitCode;
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (options.json) console.error(JSON.stringify({ ok: false, error: message }, null, 2));
  else console.error(`Dev Inspector: ${message}`);
  process.exitCode = 1;
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { build } from 'esbuild';

// Pure internal modules only: type imports are erased, no build artifacts needed.
export async function loadTypeScript(relativePath) {
  const file = new URL(relativePath, import.meta.url);
  const source = fs.readFileSync(file, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

let bundleDir;
export async function loadTypeScriptBundle(relativePath) {
  if (!bundleDir) {
    bundleDir = fs.mkdtempSync(path.join(os.tmpdir(), 'di-ts-modules-'));
    process.once('exit', () => fs.rmSync(bundleDir, { recursive: true, force: true }));
  }
  const entry = fileURLToPath(new URL(relativePath, import.meta.url));
  const outName = `${path.basename(entry, path.extname(entry))}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.mjs`;
  const outfile = path.join(bundleDir, outName);
  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

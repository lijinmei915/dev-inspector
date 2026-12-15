import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '../..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'di-generation-modules-'));
fs.symlinkSync(path.join(root, 'node_modules'), path.join(temp, 'node_modules'), 'dir');
export async function loadGeneration(name) {
  const output = path.join(temp, `${name}.mjs`);
  await build({ entryPoints: [path.join(root, `packages/dev-inspector-vite/src/generation/${name}.ts`)], outfile: output, bundle: true, platform: 'node', format: 'esm', packages: 'external', logLevel: 'silent' });
  return import(pathToFileURL(output).href);
}
process.once('exit', () => fs.rmSync(temp, { recursive: true, force: true }));

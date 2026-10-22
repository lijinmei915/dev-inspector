import fs from 'node:fs';
import ts from 'typescript';

// Pure internal modules only: type imports are erased, no build artifacts needed.
export async function loadTypeScript(relativePath) {
  const file = new URL(relativePath, import.meta.url);
  const source = fs.readFileSync(file, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

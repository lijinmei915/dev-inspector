import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import type { GenerationOptions, SharedTarget } from './types';

const sourceExtensions = /\.(?:tsx?|jsx?)$/;
const scriptKind = (file: string) => /\.tsx$/.test(file) ? ts.ScriptKind.TSX : /\.jsx$/.test(file) ? ts.ScriptKind.JSX : /\.js$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS;

export function projectCompilerOptions(root: string, options: Pick<GenerationOptions, 'compilerOptions'>): ts.CompilerOptions {
  const configFile = ts.findConfigFile(root, ts.sys.fileExists, 'tsconfig.json');
  const config = configFile ? ts.readConfigFile(configFile, ts.sys.readFile).config : {};
  const parsed = ts.parseJsonConfigFileContent(config, ts.sys, root);
  return { ...parsed.options, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, skipLibCheck: true, noEmit: true, ...options.compilerOptions };
}

function listSources(directory: string): string[] {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) return [];
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? listSources(file) : sourceExtensions.test(entry.name) && !/\.d\.ts$/.test(entry.name) ? [file] : [];
  });
}

/**
 * Page files (under the declared page directories) that import the shared file directly or
 * through other project files. Undeclared directories mean the impact is unknown: empty list.
 */
export function affectedPages(root: string, sharedFile: string, options: Pick<GenerationOptions, 'pageDirectories' | 'compilerOptions'>) {
  const compilerOptions = projectCompilerOptions(root, options);
  const pages = [...new Set((options.pageDirectories || []).flatMap(directory => listSources(path.resolve(root, directory))))];
  const imports = new Map<string, string[]>();
  const importsOf = (file: string) => {
    if (imports.has(file)) return imports.get(file)!;
    const result: string[] = []; imports.set(file, result);
    const content = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    for (const item of ts.preProcessFile(content, true, true).importedFiles) {
      const resolved = ts.resolveModuleName(item.fileName, file, compilerOptions, ts.sys).resolvedModule;
      if (!resolved || resolved.isExternalLibraryImport) continue;
      const target = path.resolve(resolved.resolvedFileName);
      const relative = path.relative(root, target);
      if (!relative.startsWith('..') && !path.isAbsolute(relative) && !relative.split(path.sep).includes('node_modules')) result.push(target);
    }
    return result;
  };
  const reaches = (page: string) => {
    const seen = new Set<string>(); const stack = [page];
    while (stack.length) {
      const file = stack.pop()!;
      if (file === sharedFile) return true;
      if (seen.has(file)) continue; seen.add(file);
      stack.push(...importsOf(file));
    }
    return false;
  };
  return pages.filter(page => page !== sharedFile && reaches(page)).map(page => path.relative(root, page).split(path.sep).join('/')).sort();
}

const blockedNames = new Set(['process', 'require', 'eval', 'Function', 'globalThis', 'window', 'document', 'fetch', 'XMLHttpRequest', 'WebSocket', 'Worker', 'navigator', 'localStorage', 'sessionStorage']);
const blockedAttributes = new Set(['dangerouslySetInnerHTML', 'srcDoc']);
const blockedTags = new Set(['script', 'iframe', 'object', 'embed', 'form']);

function parseShared(file: string, code: string) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, scriptKind(file));
  const errors = (source as ts.SourceFile & { parseDiagnostics: ts.Diagnostic[] }).parseDiagnostics;
  if (errors.length) throw new Error(`共享文件语法错误：${ts.flattenDiagnosticMessageText(errors[0].messageText, '\n')}`);
  return source;
}

/** Literal data values a config edit may change: property values and array items. */
function editableLiteral(node: ts.Node) {
  const literal = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isNumericLiteral(node)
    || node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword;
  const parent = node.parent;
  return literal && !!parent && ((ts.isPropertyAssignment(parent) && parent.initializer === node) || ts.isArrayLiteralExpression(parent));
}

function sameShape(a: ts.Node, b: ts.Node, sa: ts.SourceFile, sb: ts.SourceFile): boolean {
  if (editableLiteral(a) && editableLiteral(b)) return true;
  if (a.kind !== b.kind) return false;
  const ca = a.getChildren(sa); const cb = b.getChildren(sb);
  if (ca.length !== cb.length) return false;
  if (!ca.length) return a.getText(sa) === b.getText(sb);
  return ca.every((child, index) => sameShape(child, cb[index], sa, sb));
}

function surface(source: ts.SourceFile) {
  const imports = new Set<string>(); const exports = new Set<string>(); let risky = 0;
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) imports.add((statement.moduleSpecifier as ts.StringLiteral).text);
    const exported = (ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined)?.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword);
    if (exported && ts.isVariableStatement(statement)) statement.declarationList.declarations.forEach(item => exports.add(item.name.getText(source)));
    else if (exported && (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) && statement.name) exports.add(statement.name.text);
    if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) statement.exportClause.elements.forEach(item => exports.add(item.name.text));
    if (ts.isExportAssignment(statement)) exports.add('default');
  }
  const visit = (node: ts.Node) => {
    if ((ts.isIdentifier(node) && blockedNames.has(node.text)) || node.kind === ts.SyntaxKind.ImportKeyword
      || (ts.isJsxAttribute(node) && blockedAttributes.has(node.name.getText(source)))
      || ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && blockedTags.has(node.tagName.getText(source)))) risky++;
    ts.forEachChild(node, visit);
  }; visit(source);
  return { imports, exports, risky };
}

/** Server-side rule for a shared candidate. The model never chooses the file; only its content. */
export function validateShared(target: SharedTarget, file: string, base: string, next: string) {
  if (next === base) throw new Error('共享候选没有改动');
  const before = parseShared(file, base); const after = parseShared(file, next);
  if (target.mode === 'config') {
    if (!sameShape(before, after, before, after)) throw new Error('配置模式只允许修改已有数据项的文字、数字或开关值，不能增删项、改导入或改结构');
    return;
  }
  const a = surface(before); const b = surface(after);
  const added = [...b.imports].filter(item => !a.imports.has(item));
  if (added.length) throw new Error(`共享组件不能新增导入：${added.join(', ')}`);
  const lost = [...a.exports].filter(item => !b.exports.has(item));
  if (lost.length || b.exports.size !== a.exports.size) throw new Error(`共享组件必须保留原有导出：${lost.join(', ') || '导出数量变化'}`);
  if (b.risky > a.risky) throw new Error('共享候选包含首版不支持的执行、网络、DOM 或嵌入能力');
}

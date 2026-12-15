import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import MagicString from 'magic-string';
import type { GenerationCandidate, SourceBinding } from './types';

export const hash = (text: string) => createHash('sha256').update(text).digest('hex');
export function inside(root: string, file: string) {
  const resolved = path.resolve(root, file);
  const parent = fs.realpathSync(path.dirname(resolved));
  const actual = fs.existsSync(resolved) ? fs.realpathSync(resolved) : path.join(parent, path.basename(resolved));
  const relative = path.relative(fs.realpathSync(root), actual);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('生成目标必须位于 projectRoot 内，不能通过符号链接越界');
  return actual;
}
export function parse(code: string, file = 'page.tsx') {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const errors = (source as ts.SourceFile & { parseDiagnostics: ts.Diagnostic[] }).parseDiagnostics;
  if (errors.length) throw new Error(`TSX 语法错误：${ts.flattenDiagnosticMessageText(errors[0].messageText, '\n')}`);
  return source;
}
type Entry = { id: string; component: string; start: number; end: number; openingEnd: number; node: ts.JsxElement | ts.JsxSelfClosingElement };
export function sourceIndex(code: string) {
  const source = parse(code); const entries: Entry[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = ts.isJsxElement(node) ? node.openingElement : node;
      const start = node.getStart(source);
      entries.push({ id: `n${start}`, component: opening.tagName.getText(source), start, end: node.end, openingEnd: opening.end, node });
    }
    ts.forEachChild(node, visit);
  };
  visit(source); return { source, entries, revision: hash(code) };
}
export function publicIndex(code: string, bindings: SourceBinding[]) {
  const index = sourceIndex(code);
  return { revision: index.revision,
    nodes: index.entries.filter(entry => /^[a-z]/.test(entry.component)).map(entry => ({ id: entry.id, component: entry.component, selector: `[data-di-source="${entry.id}"]`, label: entry.component })),
    bindings: bindings.map(binding => {
      const matches = index.entries.filter(entry => entry.component === binding.component);
      return { ...binding, nodeId: matches.length === 1 ? matches[0].id : null, reason: matches.length === 1 ? '' : '源码调用不唯一或不存在' };
    }),
  };
}
export function instrument(code: string, file: string) {
  const index = sourceIndex(code); const output = new MagicString(code);
  for (const entry of index.entries.filter(item => /^[a-z]/.test(item.component))) {
    const opening = ts.isJsxElement(entry.node) ? entry.node.openingElement : entry.node;
    if (opening.attributes.properties.some(prop => ts.isJsxAttribute(prop) && prop.name.getText() === 'data-di-source')) continue;
    output.appendLeft(opening.tagName.end, ` data-di-source="${entry.id}" data-di-source-revision="${index.revision}"`);
  }
  return { code: output.toString(), map: output.generateMap({ source: file, includeContent: true, hires: true }) };
}

function declaration(source: ts.SourceFile, name: string) {
  const matches = source.statements.filter(statement => ts.isVariableStatement(statement)
    && statement.declarationList.declarations.length === 1
    && statement.declarationList.declarations[0].name.getText(source) === name);
  if (matches.length !== 1) throw new Error(`声明 ${name} 不唯一，首版不能局部修改`);
  return matches[0] as ts.VariableStatement;
}
export function localEdits(base: string, nodeId: string, candidate: GenerationCandidate, action: string) {
  const index = sourceIndex(base); const entry = index.entries.find(item => item.id === nodeId);
  if (!entry) throw new Error('选区定位已失效，请重新选择');
  if (typeof candidate.replacement !== 'string') throw new Error('局部任务必须返回 replacement，不接受整页覆盖');
  const fragment = parse(`const __selection = (${candidate.replacement});`);
  const initializer = (fragment.statements[0] as ts.VariableStatement).declarationList.declarations[0].initializer;
  const replacement = initializer && ts.isParenthesizedExpression(initializer) ? initializer.expression : null;
  if (!replacement || (!ts.isJsxElement(replacement) && !ts.isJsxSelfClosingElement(replacement))) throw new Error('局部替换必须是单一 JSX 元素');
  const opening = ts.isJsxElement(replacement) ? replacement.openingElement : replacement;
  if (opening.tagName.getText(fragment) !== entry.component) throw new Error('局部修改不能替换选区根组件类型');
  const originalOpening = ts.isJsxElement(entry.node) ? entry.node.openingElement : entry.node;
  const events = (node: ts.JsxOpeningLikeElement, source: ts.SourceFile) => node.attributes.properties
    .filter(prop => ts.isJsxAttribute(prop) && /^on[A-Z]/.test(prop.name.getText(source))).map(prop => prop.getText(source)).join('\n');
  if (events(opening, fragment) !== events(originalOpening, index.source)) throw new Error('首版局部任务必须保留既有事件绑定');
  const protectedParts = (root: ts.Node, source: ts.SourceFile) => {
    const parts: string[] = [];
    const visit = (node: ts.Node) => {
      if (ts.isJsxAttribute(node) && /^on[A-Z]/.test(node.name.getText(source))) parts.push(node.getText(source));
      if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = (ts.isJsxElement(node) ? node.openingElement : node).tagName.getText(source);
        if (/Icon$/.test(tag) || tag === 'svg') { parts.push(node.getText(source)); return; }
      }
      ts.forEachChild(node, visit);
    }; visit(root); return parts;
  };
  if (protectedParts(entry.node, index.source).join('\n') !== protectedParts(replacement, fragment).join('\n')) throw new Error('局部任务必须保留原有事件和图标源码');
  if (action === 'append') {
    if (!ts.isJsxElement(entry.node) || !ts.isJsxElement(replacement)) throw new Error('仅成对标签容器支持局部补充');
    const beforeChildren = entry.node.children.map(child => child.getText(index.source).trim()).filter(Boolean);
    const afterChildren = replacement.children.map(child => child.getText(fragment).trim()).filter(Boolean);
    if (afterChildren.length <= beforeChildren.length || beforeChildren.some((child, i) => child !== afterChildren[i])) throw new Error('补充操作只能追加子项，不能删除或重写原子项');
  }
  const edits = [{ start: entry.start, end: entry.end, text: candidate.replacement }];
  for (const [name, code] of Object.entries(candidate.declarations || {})) {
    const statement = declaration(index.source, name);
    let referenced = false; let shared = false;
    const visit = (node: ts.Node) => {
      if (ts.isIdentifier(node) && node.text === name && (node.pos < statement.pos || node.end > statement.end)) {
        if (node.getStart(index.source) >= entry.start && node.end <= entry.end) referenced = true;
        else shared = true;
      }
      ts.forEachChild(node, visit);
    }; visit(index.source);
    if (!referenced || shared) throw new Error(`声明 ${name} 被其他对象使用或不属于选区，不能局部修改`);
    const next = parse(code); const nextStatement = declaration(next, name);
    if (next.statements.length !== 1 || !(nextStatement.declarationList.flags & ts.NodeFlags.Const) || nextStatement.modifiers?.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword)) throw new Error('声明补丁只能包含原名称的单一 const 声明');
    edits.push({ start: statement.getStart(index.source), end: statement.end, text: code });
  }
  return edits;
}
export function materializeLocal(base: string, nodeId: string, candidate: GenerationCandidate, action: string) {
  return localEdits(base, nodeId, candidate, action).sort((a, b) => b.start - a.start).reduce((result, edit) => result.slice(0, edit.start) + edit.text + result.slice(edit.end), base);
}

export function validateCode(code: string, allowedImports: string[], exportName: string, systemRequired?: string[], system?: { componentImports?: Record<string, string>; frame?: string[]; allowedClassNames?: string[] }) {
  const source = parse(code); const imports: string[] = [];
  const blockedNames = new Set(['process', 'require', 'eval', 'Function', 'globalThis', 'window', 'document', 'fetch', 'XMLHttpRequest', 'WebSocket', 'Worker', 'navigator', 'localStorage', 'sessionStorage']);
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) {
      const specifier = (node.moduleSpecifier as ts.StringLiteral).text;
      if (!allowedImports.includes(specifier)) throw new Error(`未登记的导入：${specifier}`);
      imports.push(specifier);
    }
    if ((ts.isIdentifier(node) && blockedNames.has(node.text)) || node.kind === ts.SyntaxKind.ImportKeyword || ts.isImportEqualsDeclaration(node)
      || (ts.isJsxAttribute(node) && ['dangerouslySetInnerHTML', 'srcDoc', 'ref'].includes(node.name.getText(source)))
      || ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ['script', 'iframe', 'object', 'embed', 'form'].includes(node.tagName.getText(source)))) throw new Error('候选包含首版不支持的执行、网络、DOM 或嵌入能力');
    if (systemRequired && (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))) {
      const component = node.tagName.getText(source);
      if (/^[A-Z]/.test(component)) for (const prop of node.attributes.properties) {
        if (!ts.isJsxAttribute(prop)) throw new Error('设计系统组件不接受未核实的展开属性');
        if (prop.name.getText(source) === 'style') throw new Error('设计系统组件不允许调用处 style 覆盖');
        if (prop.name.getText(source) === 'className' && prop.initializer && /(?:bg-|text-(?:\[|red|blue|purple|white|black)|rounded|border|p[xytrbl]?-)\S*/.test(prop.initializer.getText(source))) throw new Error('设计系统组件不允许调用处视觉覆盖');
      }
      for (const prop of node.attributes.properties) if (ts.isJsxAttribute(prop)) {
        if (prop.name.getText(source) === 'style') throw new Error('项目9模式不接受局部 inline style 覆盖');
        if (prop.name.getText(source) === 'className' && system?.allowedClassNames) {
          if (!prop.initializer || !ts.isStringLiteral(prop.initializer) || !system.allowedClassNames.includes(prop.initializer.text)) throw new Error('项目9模式需复用已验证骨架中的完整 className 用法');
        }
      }
    }
    ts.forEachChild(node, visit);
  }; visit(source);
  const exported = source.statements.some(statement => ts.isExportDeclaration(statement)
    && statement.exportClause && ts.isNamedExports(statement.exportClause) && statement.exportClause.elements.some(element => element.name.text === exportName))
    || source.statements.some(statement => ts.isFunctionDeclaration(statement) && statement.name?.text === exportName && statement.modifiers?.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword));
  if (!exported) throw new Error(`必须保留页面具名导出 ${exportName}`);
  const index = sourceIndex(code);
  for (const component of systemRequired || []) if (!index.entries.some(entry => entry.component === component)) throw new Error(`设计系统骨架缺少 ${component}`);
  for (const [name, module] of Object.entries(system?.componentImports || {})) {
    const verified = source.statements.some(statement => ts.isImportDeclaration(statement) && (statement.moduleSpecifier as ts.StringLiteral).text === module
      && statement.importClause && !statement.importClause.isTypeOnly && statement.importClause.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)
      && statement.importClause.namedBindings.elements.some(element => !element.isTypeOnly && element.name.text === name && (!element.propertyName || element.propertyName.text === name)));
    if (!verified) throw new Error(`组件 ${name} 必须直接引用真实 API 来源 ${module}`);
  }
  if (system?.frame) {
    const frame = index.entries.filter(entry => system.frame!.includes(entry.component));
    if (frame.map(entry => entry.component).join('|') !== system.frame.join('|')) throw new Error('页面偏离 ready 骨架的组件顺序或重复了框架组件');
    for (const entry of frame.slice(1)) {
      let ancestor: ts.Node | undefined = entry.node.parent; let contained = false;
      while (ancestor) { if (ancestor === frame[0].node) contained = true; ancestor = ancestor.parent; }
      if (!contained) throw new Error('页面骨架组件必须位于同一来源根容器内');
    }
  }
  return imports;
}

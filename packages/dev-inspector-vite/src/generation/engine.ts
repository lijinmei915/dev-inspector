import { connectionStore } from './connection';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import postcss from 'postcss';
import { hash, inside, instrument, localEdits, materializeLocal, publicIndex, validateCode } from './source';
import { batchPlan, materializeBatch, mergeTargets, preservesReviewedOverlaps, remapTargets, validateTargets } from './batch';
import { completion, isConfigured, listModels, parseCandidate } from './provider';
import { closePreviews, createPreview, typecheckFiles } from './preview';
import { affectedPages, validateShared } from './ownership';
import { fixedOnlyChanges, loadComponentSpecs, registeredTokens, skippedMessage, specContext, specSlotChecks, specValueCheck } from './spec';
import { compareObservations, observePage, verifyTargets } from './browser';
import type { Observation } from './browser';
import type { DesignSystemAdapter, GenerationCheck, GenerationOptions, GenerationRequest, GenerationTask, GenerationTarget } from './types';

const passed = (checks: GenerationCheck[]) => checks.length > 0 && checks.every(check => !check.required || check.status === 'passed');
const readFile = (file: string) => fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
const revision = (files: Record<string, string | null>) => hash(JSON.stringify(files));

export function createGenerationEngine(projectRoot: string, options: GenerationOptions) {
  const root = fs.realpathSync(projectRoot);
  const targetFile = inside(root, options.target.file);
  const styleFile = options.target.styleFile ? inside(root, options.target.styleFile) : null;
  if (!fs.existsSync(targetFile)) throw new Error('首版需登记已存在的页面入口；可使用空白页面模块作为生成目标');
  // Shared files are writable only because the host declared them; the model never names a path.
  const sharedTargets = (options.sharedTargets || []).map(item => {
    const file = inside(root, item.file);
    if (!fs.existsSync(file)) throw new Error(`共享目标文件不存在：${item.file}`);
    if (file === targetFile || file === styleFile) throw new Error('共享目标不能是页面入口或页面样式文件');
    if (!['config', 'component'].includes(item.mode)) throw new Error(`共享目标 ${item.id} 的模式无效`);
    return { ...item, path: file, relative: path.relative(root, file).split(path.sep).join('/') };
  });
  if (new Set(sharedTargets.map(item => item.id)).size !== sharedTargets.length) throw new Error('共享目标 id 重复');
  // The design library is the only spec source; the model never supplies rules or paths.
  const componentSpecs = options.componentSpecs ? loadComponentSpecs(inside(root, options.componentSpecs)) : [];
  const specTokens = registeredTokens(componentSpecs, options.themeVariables);
  const allowedFiles = [...new Set([targetFile, ...(styleFile ? [styleFile] : []), ...sharedTargets.map(item => item.path)])];
  const sharedInfo = (item: (typeof sharedTargets)[number]) => ({ id: item.id, label: item.label, file: item.relative, mode: item.mode, affectedPages: affectedPages(root, item.path, options) });
  const directory = path.join(root, '.dev-inspector/generation-v2'); fs.mkdirSync(directory, { recursive: true });
  const tasks = new Map<string, GenerationTask>();
  const previews = new Map<string, Awaited<ReturnType<typeof createPreview>>>();
  const controllers = new Map<string, AbortController>();
  const connection = connectionStore(root, options.provider);
  let settings = connection.settings();
  const snapshot = () => Object.fromEntries(allowedFiles.map(file => [file, readFile(file)]));
  const stamp = (adapter: DesignSystemAdapter | null) => hash(JSON.stringify(adapter ? [adapter.revision, ...adapter.sources.map(file => [file, readFile(file)])] : ['none']));
  const fileFor = (id: string) => { if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('任务 ID 无效'); return path.join(directory, `${id}.json`); };
  function save(task: GenerationTask) {
    task.updatedAt = new Date().toISOString(); const file = fileFor(task.id);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(task, null, 2)); fs.renameSync(`${file}.tmp`, file);
  }
  for (const name of fs.readdirSync(directory).filter(name => /^[a-f0-9-]{36}\.json$/.test(name))) {
    const task = JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8')) as GenerationTask;
    if (task.schemaVersion !== 2 || Object.keys(task.before).some(file => !allowedFiles.includes(file))) continue;
    if (['generating', 'checking', 'applying'].includes(task.status)) {
      if (task.status === 'applying' && task.after) restoreOwned(task.after, task.before);
      task.status = 'failed'; task.error = '服务在任务期间中断；本次写入已按文件版本检查恢复，外部修改保持。请重新生成。'; save(task);
    }
    delete task.previewUrl; tasks.set(task.id, task);
  }
  function get(id: string) { fileFor(id); const task = tasks.get(id); if (!task) throw new Error('任务不存在'); return task; }
  function assertIdle() { if (controllers.size) throw new Error('已有执行中的任务，请等待或先取消'); }
  function assertCurrent(task: GenerationTask) {
    if (revision(snapshot()) !== revision(task.before)) throw new Error('正式源码已被修改，候选已保留；请重新建立基线，不会覆盖外部改动');
    if (stamp(task.adapter) !== task.sourceStamp) throw new Error('设计来源已变化，需要重新建立基线');
  }
  function writeFiles(files: Record<string, string | null>) {
    for (const [file, value] of Object.entries(files)) {
      if (!allowedFiles.includes(file)) throw new Error('事务包含未登记文件');
      if (value === null) { if (fs.existsSync(file)) fs.unlinkSync(file); }
      else { const temp = `${file}.di-generation.tmp`; fs.writeFileSync(temp, value); fs.renameSync(temp, file); }
    }
  }
  function restoreOwned(expected: Record<string, string | null>, baseline: Record<string, string | null>) {
    for (const file of allowedFiles) if (readFile(file) === expected[file] && readFile(file) !== baseline[file]) writeFiles({ [file]: baseline[file] });
  }
  async function preview(task: GenerationTask) {
    const existing = previews.get(task.id); if (existing) return existing;
    if (!task.after) throw new Error('尚无候选页面');
    if (previews.size >= 3) {
      const oldest = previews.keys().next().value as string; await previews.get(oldest)!.server.close(); previews.delete(oldest);
      delete get(oldest).previewUrl;
    }
    const result = await createPreview(options, task.after); previews.set(task.id, result); task.previewUrl = result.url; save(task); return result;
  }
  function validateRequest(payload: unknown): GenerationRequest {
    const input = payload as GenerationRequest;
    if (!input || typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 10000) throw new Error('请输入不超过 10000 字的设计要求');
    if (!['generate', 'modify', 'append', 'regenerate'].includes(input.action) || !['page', 'selection'].includes(input.scope)) throw new Error('生成动作或作用范围无效');
    if (typeof input.baseRevision !== 'string' || typeof input.systemId !== 'string' || typeof input.keepColors !== 'boolean') throw new Error('任务缺少版本、设计系统或配色约束');
    if (input.scope === 'selection' && !['modify', 'append'].includes(input.action)) throw new Error('空白生成和重新生成仅支持当前整页');
    if (input.scope === 'selection' && (!input.selection || typeof input.selection.nodeId !== 'string' || typeof input.selection.selector !== 'string' || input.selection.selector.length > 2048)) throw new Error('请先选择可定位的页面区域');
    if (input.reviewedOverlaps !== undefined && typeof input.reviewedOverlaps !== 'boolean') throw new Error('重叠要求确认标记无效');
    if (input.componentSpec !== undefined && (typeof input.componentSpec !== 'string' || !componentSpecs.some(spec => spec.id === input.componentSpec))) throw new Error('组件规范未登记');
    return JSON.parse(JSON.stringify(input));
  }
  /** A shared object is generated alone, as a modify of exactly one declared shared target. */
  function sharedRequest(request: GenerationRequest) {
    const selections = request.targets ? request.targets.map(target => target.selection) : [request.selection];
    if (!selections.some(selection => selection?.nodeId.startsWith('shared:'))) return null;
    if (selections.length !== 1) throw new Error('共享对象需要单独生成，请先移除清单中的其他对象');
    const selection = selections[0]!;
    const target = sharedTargets.find(item => `shared:${item.id}` === selection.nodeId && item.selector === selection.selector);
    if (!target) throw new Error('共享对象未登记或定位已变化，请重新选择');
    if (request.action !== 'modify') throw new Error('共享对象只支持修改设计');
    if (request.parentTaskId) throw new Error('共享对象候选暂不支持继续修改，请重新发起');
    for (const target of request.targets || []) {
      if (!target || typeof target.key !== 'string' || !target.key || typeof target.label !== 'string' || target.scope !== 'selection'
        || !Array.isArray(target.changes) || !target.changes.length || target.changes.length > 100
        || target.changes.some(change => !change || typeof change.prop !== 'string' || typeof change.val !== 'string' || typeof change.from !== 'string' || change.val.length > 10000 || /^(library-|component-spec|component-new-variant|component-variant-group|token)/.test(change.prop))) throw new Error('共享对象的修改要求无效或包含不支持的修改');
    }
    return { target, selection };
  }
  const sharedOf = (task: GenerationTask) => task.shared ? sharedTargets.find(item => item.id === task.shared!.id) : undefined;
  function systemContext(adapter: DesignSystemAdapter | null) {
    if (!adapter) return '未选择设计系统：空白生成不强制使用 Arcloom；修改既有页面时延续当前项目约定。';
    let budget = 120000;
    const sources = [...adapter.sources].sort((a, b) => Number(/\.json$/.test(a)) - Number(/\.json$/.test(b))).map(file => {
      const content = (readFile(file) || '').slice(0, Math.min(16000, budget)); budget -= content.length;
      return `来源 ${path.basename(file)}（只读）：\n${content}`;
    });
    return [`设计系统：${adapter.label}；版本：${adapter.revision}`, ...adapter.instructions, ...sources].join('\n');
  }
  function observationRequest(task: GenerationTask, candidate = true): GenerationRequest {
    const targets = candidate ? task.candidateTargets : task.targets;
    return targets ? { ...task.request, scope: 'page', selection: undefined, targets } : task.request;
  }
  function requirementChecks(task: GenerationTask, observations: Observation[], request: GenerationRequest) {
    if (!request.targets) return [];
    task.targetResults = verifyTargets(observations, request);
    return task.targetResults.map(result => ({ name: `要求核对 · ${result.label}`, required: result.status !== 'manual', status: result.status === 'manual' ? 'not_run' : result.status, detail: result.checks.map(check => `${check.label}：${check.status}；要求 ${check.expected}；实际 ${check.actual ?? '待人工确认'}${check.detail ? `；${check.detail}` : ''}`).join('\n') } as GenerationCheck));
  }
  // One rule for prompt, materialization and checks: local tasks and design-system mode keep page CSS.
  const cssAllowed = (task: GenerationTask) => Boolean(styleFile) && !task.adapter
    && (task.request.targets ? task.request.targets.some(target => target.scope === 'page') : task.request.scope !== 'selection');
  // Automated checks on the real host must not be intercepted by the Inspector's own click selection.
  const hostCheckUrl = (url: string) => url === options.target.url ? `${url}${url.includes('?') ? '&' : '?'}di-inspector=off` : url;
  async function checkCandidate(task: GenerationTask, signal: AbortSignal, phase: string, base: Record<string, string | null>) {
    const files = task.after!; const code = files[targetFile] || '';
    validateCode(code, options.allowedImports, options.target.exportName, task.adapter?.requiredComponents, task.adapter || undefined);
    if (styleFile && files[styleFile] !== base[styleFile]) {
      if (!cssAllowed(task)) throw new Error('本任务不允许修改页面样式：请删除 css 字段，只用已有组件与 className 完成');
      const css = postcss.parse(files[styleFile] || '');
      css.walkAtRules(() => { throw new Error('首版页面样式不支持 @ 规则或外部资源'); });
      css.walkRules(rule => { if (rule.selectors.some(selector => !selector.startsWith(`${options.target.rootSelector} `))) throw new Error('样式必须限定在登记页面根节点之下'); });
      css.walkDecls(decl => { if (/url\s*\(|expression\s*\(/i.test(decl.value)) throw new Error('页面样式不支持外部资源与动态执行'); });
    }
    const checks: GenerationCheck[] = [{ name: '源码范围与候选规则', required: true, status: 'passed', detail: '服务端只构造登记文件；局部补丁由源码索引拼回，导入、事件及系统组件规则已检查。' }];
    if (task.componentSpec) {
      checks.push(specValueCheck({ code: base[targetFile] || '', css: styleFile ? base[styleFile] : null }, { code, css: styleFile ? files[styleFile] : null }, specTokens));
      if (!passed(checks)) return checks;
    }
    checks.push(await typecheckFiles(root, files, options));
    if (task.shared) checks.push(await typecheckFiles(root, files, options, { pages: task.shared.affectedPages }));
    if (!passed(checks) || signal.aborted) return checks;
    const old = previews.get(task.id); if (old) { await old.server.close(); previews.delete(task.id); }
    const candidate = await preview(task);
    const request = observationRequest(task);
    const observed = await observePage(options, candidate.url, path.join(directory, task.id, phase), request, signal, hash(code), componentSpecs);
    if (task.componentSpec) checks.push(...specSlotChecks(observed.observations, task.componentSpec));
    checks.push(...observed.checks, ...compareObservations(task.baseline as Observation[], observed.observations, request), ...requirementChecks(task, observed.observations, request));
    task.screenshots = Object.fromEntries([...(task.baseline as Observation[]).map(item => [`before-${item.viewport.width}`, item.screenshot]), ...observed.observations.map(item => [`after-${item.viewport.width}`, item.screenshot])]);
    const behavior = await options.browserChecks({ url: candidate.url, evidenceDirectory: path.join(directory, task.id, phase, 'behavior'), signal });
    if (!behavior.length) checks.push({ name: '宿主行为检查', required: true, status: 'not_run', detail: '未登记实际行为检查，不能应用。' });
    checks.push(...behavior.map(check => ({ ...check, required: true })));
    return checks;
  }
  async function run(task: GenerationTask, base: Record<string, string | null>, baseUrl: string, controller: AbortController) {
    const signal = controller.signal; const totalTimer = setTimeout(() => controller.abort(), 10 * 60 * 1000);
    try {
      // Draft previews may have changed the live DOM. Observe the frozen source in an isolated page.
      const cleanBaseline = task.targets ? await createPreview(options, base) : undefined;
      let baseline: Awaited<ReturnType<typeof observePage>>;
      try { baseline = await observePage(options, cleanBaseline?.url || hostCheckUrl(baseUrl),path.join(directory, task.id, 'before'), observationRequest(task, false), signal, hash(base[targetFile]!), componentSpecs); }
      finally { await cleanBaseline?.server.close(); }
      if (!passed(baseline.checks)) throw new Error('基线页面未通过实际渲染检查，不能开始修改');
      task.baseline = baseline.observations; save(task);
      const shared = sharedOf(task);
      const instruction = shared
        ? `只返回 JSON {"summary":"修改说明","shared":"共享文件 ${shared.relative} 的完整新内容"}。该文件被 ${task.shared!.affectedPages.length} 个页面文件使用，改动会同时影响这些页面。${shared.mode === 'config' ? '配置模式：只能修改已有数据项的文字、数字或开关值，不能增删项、改导入或改结构。' : '组件模式：保留全部导出，不新增导入。'}禁止 code、css、replacement、patches；不要修改页面文件。`
        : task.request.targets && !task.request.targets.some(target => target.scope === 'page')
        ? '只返回 JSON {"summary":"整组修改说明","patches":[{"key":"补丁组key","replacement":"该组根节点完整JSX","declarations":{"独占变量名":"完整const声明"}}]}。每个 patchGroups 组必须恰好返回一项，组内 targetKeys 的要求必须一起完成。禁止 code/css；保留每组根类型、事件、图标。不得遗漏对象。'
        : task.request.scope === 'selection' && !task.request.targets
        ? '只返回 JSON {"summary":"修改说明","replacement":"选中 JSX 的完整替换片段","declarations":{"独占变量名":"完整单一 const 声明"}}。declarations 可省略。不得更改根组件类型、事件或图标。补充操作只能在原子项之后追加。'
        : cssAllowed(task)
        ? '只返回 JSON {"summary":"修改说明","code":"完整页面 TSX 模块","css":"可选的页面专属样式"}。保留具名导出；不得返回文件路径、命令、模型检查结论或配置修改。'
        : '只返回 JSON {"summary":"修改说明","code":"完整页面 TSX 模块"}。不要返回 css 字段，页面样式保持不变。保留具名导出；不得返回文件路径、命令、模型检查结论或配置修改。';
      const messages = [{ role: 'system', content: `你是本地单页设计执行器。仅生成列表页客户端代码；搜索、分页、选择、新增合成记录必须可操作。行为合同：${(options.behaviorInstructions || []).join('\n')}。只允许导入：${options.allowedImports.join(', ')}。禁止网络、文件系统、动态执行、全局 DOM 操作与新增依赖。${instruction}\n${systemContext(task.adapter)}${task.componentSpec ? `\n${specContext(task.componentSpec)}` : ''}\n默认保持配色：${task.request.keepColors}。用户本轮明确的配色要求优先于默认配色设置；默认保持时只改变用户明确指定的颜色，其余沿用原配色；允许调整时也不能违背用户要求保留的颜色。配色要求不扩大源码作用范围或组件能力。允许页面导出：${options.target.exportName}；可写页面样式：${cssAllowed(task) ? path.basename(styleFile!) : '无，不返回 css'}。` },
        { role: 'user', content: JSON.stringify({ request: task.request, pageSource: task.request.action === 'generate' ? `空白起步，导出 ${options.target.exportName}；使用合成客户数据。` : base[targetFile], existingStyle: styleFile ? base[styleFile] : null,
          sourceIndex: !shared && (task.request.scope === 'selection' || task.request.targets) ? publicIndex(base[targetFile]!, options.bindings) : undefined,
          patchGroups: !shared && task.request.targets ? batchPlan(base[targetFile]!, task.request.targets) : undefined,
          sharedFile: shared ? { path: shared.relative, mode: shared.mode, source: base[shared.path], affectedPages: task.shared!.affectedPages } : undefined, preservedRequirements: task.targets, baseline: baseline.observations.map(({ screenshot: _screenshot, elementColors: _elementColors, ...observation }) => observation) }) }];
      for (let attempt = 0; attempt < 3; attempt++) {
        if (signal.aborted) throw new Error('任务已取消');
        delete task.targetResults;
        task.status = 'generating'; save(task);
        let output = '';
        try {
          output = await completion(settings, messages, signal);
          const candidate = parseCandidate(output);
          if (candidate.skipped && !task.componentSpec) throw new Error('本任务没有组件规范，不能返回 skipped');
          if (candidate.skipped?.length) {
            task.skipped = candidate.skipped;
            // Every requirement fell on a fixed or undeclared slot: end the round without a candidate.
            if (!candidate.code && !candidate.replacement && !candidate.patches && !candidate.shared) {
              task.attempts.push({ summary: candidate.summary, checks: [] });
              task.status = 'skipped'; task.error = skippedMessage(candidate.skipped); save(task); return;
            }
          }
          // An empty css field means "no style change"; only real CSS is a style write.
          if (!cssAllowed(task) && typeof candidate.css === 'string' && !candidate.css.trim()) delete candidate.css;
          if (shared) {
            if (typeof candidate.shared !== 'string') throw new Error('共享任务必须返回 shared 完整文件内容');
            if (['code', 'css', 'replacement', 'patches', 'declarations'].some(key => (candidate as Record<string, unknown>)[key] !== undefined)) throw new Error('共享任务只能返回 shared，不能修改页面文件');
            validateShared(shared, shared.path, base[shared.path] || '', candidate.shared);
            task.after = { ...base, [shared.path]: candidate.shared };
            task.candidateIndex = publicIndex(base[targetFile]!, options.bindings);
            if (task.targets) task.candidateTargets = task.targets;
            task.status = 'checking'; save(task);
            const checks = await checkCandidate(task, signal, `attempt-${attempt + 1}`, base);
            task.attempts.push({ summary: candidate.summary, files: task.after, checks }); task.checks = checks; save(task);
            if (passed(checks)) { assertCurrent(task); task.status = 'review'; save(task); return; }
            messages.push({ role: 'assistant', content: output }, { role: 'user', content: `系统独立检查失败，请修正同一任务：${JSON.stringify(checks.filter(check => check.status !== 'passed'))}` });
            continue;
          }
          if (candidate.shared !== undefined) throw new Error('本任务没有共享对象，不能返回 shared');
          const materialized = task.request.targets ? materializeBatch(base[targetFile]!, task.request, candidate) : undefined;
          const code = materialized ? materialized.code : task.request.scope === 'selection'
            ? materializeLocal(base[targetFile]!, task.request.selection!.nodeId, candidate, task.request.action)
            : candidate.code;
          if (typeof code !== 'string') throw new Error('整页任务必须返回完整 code');
          if (candidate.css !== undefined && !styleFile) throw new Error('该宿主没有登记页面样式文件');
          task.after = { ...base, [targetFile]: code, ...(styleFile && candidate.css !== undefined ? { [styleFile]: candidate.css } : {}) };
          task.candidateIndex = publicIndex(code, options.bindings);
          if (task.targets) task.candidateTargets = remapTargets(base[targetFile]!, code, task.targets, options.bindings, materialized?.edits
            || (task.request.scope === 'selection' && !task.request.targets ? localEdits(base[targetFile]!, task.request.selection!.nodeId, candidate, task.request.action) : undefined));
          task.status = 'checking'; save(task);
          const checks = await checkCandidate(task, signal, `attempt-${attempt + 1}`, base);
          task.attempts.push({ summary: candidate.summary, files: task.after, checks }); task.checks = checks; save(task);
          if (passed(checks)) { assertCurrent(task); task.status = 'review'; save(task); return; }
          messages.push({ role: 'assistant', content: output }, { role: 'user', content: `系统独立检查失败，请修正同一任务：${JSON.stringify(checks.filter(check => check.status !== 'passed'))}` });
        } catch (error) {
          if (signal.aborted) throw error;
          const detail = error instanceof Error ? error.message : '候选处理失败';
          task.checks = [{ name: '候选生成与检查', required: true, status: 'failed', detail }];
          task.attempts.push({ checks: task.checks }); save(task);
          if (/模型待配置|模型服务返回 HTTP|模型请求超时|模型请求或响应/.test(detail)) throw error;
          messages.push(...(output ? [{ role: 'assistant', content: output }] : []), { role: 'user', content: `候选未通过系统校验，请修正：${detail}` });
        }
      }
      throw new Error('候选在两次自动修正后仍未通过必测检查');
    } catch (error) {
      task.status = signal.aborted ? 'cancelled' : 'failed'; task.error = error instanceof Error ? error.message : '执行失败'; save(task);
      const active = previews.get(task.id); if (active) { await active.server.close(); previews.delete(task.id); delete task.previewUrl; save(task); }
    } finally { clearTimeout(totalTimer); controllers.delete(task.id); }
  }
  return {
    targetFile,
    transform(code: string, file: string) { return path.resolve(file.split('?')[0]) === targetFile ? instrument(code, file) : null; },
    capabilities() { return { protocolVersion: 2, batch: true, target: { id: options.target.id, label: options.target.label, rootSelector: options.target.rootSelector },
      configured: isConfigured(settings), model: settings.model, componentSpecs, systems: [{ id: 'none', label: '不选设计系统' }, ...(options.systems || []).map(({ id, label, revision }) => ({ id, label, revision }))],
      index: (() => { const index = publicIndex(readFile(targetFile)!, options.bindings);
        return { ...index, bindings: index.bindings.map(binding => ({ ...binding, ownership: 'page' as const })),
          shared: sharedTargets.map(item => ({ ...sharedInfo(item), selector: item.selector, nodeId: `shared:${item.id}`, ownership: 'shared' as const })),
          external: (options.externalSources || []).map(({ selector, label, kind, where }) => ({ selector, label, kind, where, ownership: 'external' as const })) }; })(),
      baseRevision: revision(snapshot()) }; },
    connection: connection.view,
    saveConnection(payload: unknown) { assertIdle(); const result = connection.save(payload); settings = connection.settings(); return result; },
    async testConnection(payload: unknown, signal: AbortSignal) {
      assertIdle(); const draft = connection.prepare(payload);
      const content = await completion(draft, [{ role: 'user', content: 'Reply with the single word OK.' }], signal);
      return { ok: Boolean(content.trim()), model: draft.model };
    },
    async listModels(payload: unknown, signal: AbortSignal) { return { models: await listModels(connection.probe(payload), signal) }; },
    list() { return [...tasks.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }, get,
    async connect(signal: AbortSignal) { const content = await completion(settings, [{ role: 'user', content: 'Reply with the single word OK.' }], signal); return { ok: Boolean(content.trim()), model: settings.model }; },
    async create(payload: unknown) {
      assertIdle(); if (!isConfigured(settings)) throw new Error('模型待配置：请先配置 API 地址、模型名与密钥');
      const request = validateRequest(payload); const before = snapshot();
      if (request.baseRevision !== revision(before)) throw new Error('页面版本已变化，请重新读取当前页面');
      const adapter = request.systemId === 'none' ? null : (options.systems || []).find(item => item.id === request.systemId);
      if (adapter === undefined) throw new Error('设计系统未登记');
      let base = before; let baseUrl = options.target.url; let previousTargets: GenerationTarget[] = [];
      if (request.parentTaskId) {
        const parent = get(request.parentTaskId); if (!['review', 'applied'].includes(parent.status) || !parent.after) throw new Error('父候选尚不可继续修改');
        if (parent.status === 'review') { assertCurrent(parent); base = parent.after; baseUrl = (await preview(parent)).url; }
        else if (parent.appliedRevision !== revision(before)) throw new Error('父候选已有后续源码修改，请重新建立基线');
        previousTargets = parent.candidateTargets || [];
      }
      const shared = sharedRequest(request);
      if (shared) {
        if (shared.selection.revision !== publicIndex(base[targetFile]!, options.bindings).revision) throw new Error('选区属于旧版本，请重新选择');
        const task: GenerationTask = { schemaVersion: 2, id: randomUUID(), createdAt: new Date().toISOString(), updatedAt: '', status: 'generating', request, model: settings.model,
          adapter: adapter || null, sourceStamp: stamp(adapter || null), before, ...(request.targets ? { targets: request.targets } : {}), shared: sharedInfo(shared.target), attempts: [], checks: [] };
        tasks.set(task.id, task); save(task); const controller = new AbortController(); controllers.set(task.id, controller);
        void run(task, base, baseUrl, controller); return task;
      }
      validateTargets(request, base[targetFile]!, options.bindings);
      const spec = request.componentSpec ? componentSpecs.find(item => item.id === request.componentSpec) : undefined;
      if (spec && request.scope !== 'selection') throw new Error('组件规范只用于局部选区修改');
      // A request that only touches fixed slots never reaches the model.
      if (spec) {
        const fixed = fixedOnlyChanges(spec, (request.targets || []).flatMap(target => target.changes));
        if (fixed.length) throw new Error(fixed.map(slot => `${slot.label}规范固定为 ${slot.tokens[0]}，这里改不了`).join('；'));
      }
      if (request.scope === 'selection' && !request.targets) {
        const index = publicIndex(base[targetFile]!, options.bindings); const selection = request.selection!;
        if (selection.revision !== index.revision) throw new Error('选区属于旧版本，请重新选择');
        const binding = index.bindings.find(item => item.nodeId === selection.nodeId && item.selector === selection.selector);
        const native = index.nodes.find(item => item.id === selection.nodeId && item.selector === selection.selector);
        if (!binding && !native) throw new Error('选区未登记或源码调用不唯一');
      }
      let targets = request.targets ? mergeTargets(previousTargets, request.targets) : previousTargets.length ? previousTargets : undefined;
      if (targets && !request.targets) {
        const existing = targets.find(target => request.scope === 'selection' ? target.selection?.nodeId === request.selection?.nodeId : target.scope === 'page');
        targets = mergeTargets(targets, [{ key: existing?.key || `continued-${randomUUID()}`, label: existing?.label || request.selection?.label || '当前整页', scope: request.scope, ...(request.selection ? { selection: request.selection } : {}), changes: [{ prop: 'annotation:intent', from: '', val: request.prompt }] }]);
      }
      // Inherited requirements do not expand the operation's scope (e.g. a local append may
      // preserve an earlier page requirement). Validate the incoming action above, then all facts.
      if (targets) validateTargets({ ...request, action: 'modify', targets, reviewedOverlaps: request.reviewedOverlaps || preservesReviewedOverlaps(base[targetFile]!, previousTargets, targets) }, base[targetFile]!, options.bindings);
      const task: GenerationTask = { schemaVersion: 2, id: randomUUID(), createdAt: new Date().toISOString(), updatedAt: '', status: 'generating', request, model: settings.model,
        adapter: adapter || null, sourceStamp: stamp(adapter || null), before, ...(targets ? { targets } : {}), ...(spec ? { componentSpec: spec } : {}), attempts: [], checks: [] };
      tasks.set(task.id, task); save(task); const controller = new AbortController(); controllers.set(task.id, controller);
      void run(task, base, baseUrl, controller); return task;
    },
    cancel(id: string) { const task = get(id); if (!controllers.has(id) || task.status === 'applying') throw new Error('该任务当前不能取消'); controllers.get(id)!.abort(); return { ok: true }; },
    async restorePreview(id: string) { const task = get(id); if (!['review', 'applied'].includes(task.status)) throw new Error('没有可恢复的通过检查候选'); return { previewUrl: (await preview(task)).url }; },
    async apply(id: string, payload?: unknown) {
      assertIdle(); const task = get(id);
      if (task.status !== 'review' || !task.after || !passed(task.checks)) throw new Error('必测检查未全部通过，不能应用');
      if (task.shared && (payload as { confirmedImpact?: unknown } | undefined)?.confirmedImpact !== true) throw new Error(`共享改动会影响 ${task.shared.affectedPages.length} 个页面文件，请先确认影响面`);
      assertCurrent(task); const controller = new AbortController(); controllers.set(id, controller);
      task.status = 'applying'; save(task);
      try {
        writeFiles(task.after);
        const request = observationRequest(task);
        const observed = await observePage(options, hostCheckUrl(options.target.url), path.join(directory, id, 'applied'), request, controller.signal, hash(task.after[targetFile]!), componentSpecs);
        const behavior = await options.browserChecks({ url: hostCheckUrl(options.target.url),evidenceDirectory: path.join(directory, id, 'applied', 'behavior'), signal: controller.signal });
        task.appliedChecks = [...(task.componentSpec ? specSlotChecks(observed.observations, task.componentSpec) : []), ...observed.checks, ...compareObservations(task.baseline as Observation[], observed.observations, request), ...requirementChecks(task, observed.observations, request), ...behavior.map(check => ({ ...check, required: true }))];
        for (const command of options.commands || []) task.appliedChecks.push(await runCommand(root, command, controller.signal));
        if (!passed(task.appliedChecks) || !behavior.length) throw new Error('应用后实际页面或构建检查失败，已尝试恢复本次写入');
        if (revision(snapshot()) !== revision(task.after) || stamp(task.adapter) !== task.sourceStamp) throw new Error('应用期间检测到外部修改或来源变化，停止确认并保留外部改动');
        task.status = 'applied'; task.appliedRevision = revision(task.after); save(task); return task;
      } catch (error) { restoreOwned(task.after, task.before); task.status = 'failed'; task.error = error instanceof Error ? error.message : '应用失败'; save(task); return task; }
      finally { controllers.delete(id); }
    },
    undo(id: string) {
      assertIdle(); const task = get(id);
      if (task.status !== 'applied' || !task.after || revision(snapshot()) !== task.appliedRevision) throw new Error('源码已有后续修改或任务未应用，不能撤销覆盖');
      const current = snapshot();
      try { writeFiles(task.before); task.status = 'reverted'; save(task); return task; }
      catch (error) { restoreOwned(task.before, current); throw error; }
    },
    image(id: string, key: string) { const task = get(id); const image = task.screenshots?.[key]; if (!image || !path.resolve(image).startsWith(path.join(directory, id) + path.sep)) throw new Error('截图不存在'); return fs.readFileSync(image); },
    async close() { for (const controller of controllers.values()) controller.abort(); await closePreviews(previews); },
  };
}

async function runCommand(root: string, command: { name: string; command: string; args: string[] }, signal: AbortSignal): Promise<GenerationCheck> {
  return new Promise(resolve => {
    const child = spawn(command.command, command.args, { cwd: root, shell: false, env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !/API_KEY|TOKEN|SECRET|PASSWORD/i.test(key))) });
    let output = ''; let done = false;
    const append = (data: Buffer) => { output = (output + data.toString()).slice(-12000); };
    child.stdout.on('data', append); child.stderr.on('data', append);
    const abort = () => child.kill('SIGTERM'); signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, 180000);
    const finish = (code: number | null) => { if (done) return; done = true; clearTimeout(timer); signal.removeEventListener('abort', abort);
      resolve({ name: command.name, required: true, status: code === 0 ? 'passed' : 'failed', detail: `命令 ${command.command} ${command.args.join(' ')}；退出码 ${code}\n${output}` }); };
    child.on('close', finish); child.on('error', () => finish(null));
  });
}

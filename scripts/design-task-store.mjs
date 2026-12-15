import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

const digest = text => createHash('sha256').update(text).digest('hex');
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const text = (value, max = 20000) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) fail('文字为空或超过长度限制');
  return value.trim();
};
const copyJson = value => JSON.parse(JSON.stringify(value));

/** Local development relay. Source paths are supplied by the host, never by HTTP. */
export function createDesignTaskStore({ directory, sourceFile, guidance }) {
  fs.mkdirSync(directory, { recursive: true });
  const taskPath = id => {
    if (!/^[a-f0-9-]{36}$/.test(id)) fail('无效任务 ID');
    return path.join(directory, `${id}.json`);
  };
  const source = () => fs.readFileSync(sourceFile, 'utf8');
  const sourceStamp = () => Array.isArray(guidance?.sources)
    ? digest(guidance.sources.map(file => `${file}\n${fs.readFileSync(file, 'utf8')}`).join('\n')) : null;
  const read = id => JSON.parse(fs.readFileSync(taskPath(id), 'utf8'));
  const save = task => {
    task.updatedAt = new Date().toISOString();
    const file = taskPath(task.id);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(task, null, 2));
    fs.renameSync(`${file}.tmp`, file);
    return task;
  };
  const lock = path.join(directory, 'execution.lock');
  const unlock = id => {
    if (fs.existsSync(lock) && fs.readFileSync(lock, 'utf8') === id) fs.unlinkSync(lock);
  };
  function snapshot(value, task) {
    if (!value || typeof value !== 'object' || JSON.stringify(value).length > 60000
      || typeof value.url !== 'string' || !value.viewport || !Number.isFinite(value.viewport.width) || !Number.isFinite(value.viewport.height)
      || !Array.isArray(value.targets) || value.targets.length !== task.targets.length
      || value.targets.some((item, index) => !item || item.selector !== task.targets[index].selector || !Number.isInteger(item.matched) || item.matched < 0 || !Array.isArray(item.samples)
        || item.samples.some(sample => !sample || typeof sample.text !== 'string' || !Number.isFinite(sample.width) || !Number.isFinite(sample.height)
          || (sample.rowHeight !== null && !Number.isFinite(sample.rowHeight))))) fail('页面基线不合法');
    return copyJson(value);
  }
  return {
    read,
    list: () => fs.readdirSync(directory).filter(name => /^[a-f0-9-]{36}\.json$/.test(name))
      .map(name => read(name.slice(0, -5))).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    create(payload) {
      if (!payload || typeof payload !== 'object') fail('任务格式不合法');
      if (!guidance) fail('宿主尚未配置设计依据');
      if (!Array.isArray(payload.targets) || !payload.targets.length || payload.targets.length > 30) fail('需要 1–30 个对象');
      const targets = payload.targets.map(target => ({
        selector: text(target?.selector, 2048), targetLabel: text(target?.targetLabel, 200),
        scopeLabel: text(target?.scopeLabel, 200),
      }));
      if (payload.baseline?.url !== payload.page) fail('页面与基线地址不一致');
      const before = source();
      return save({ id: randomUUID(), createdAt: new Date().toISOString(), status: 'pending',
        page: text(payload.page, 2000), prompt: text(payload.prompt, 100000), targets,
        guidance: copyJson(guidance), baseline: snapshot(payload.baseline, { targets }),
        sourceFile, beforeSource: before, beforeHash: digest(before), expectedHash: digest(before),
        sourceStamp: sourceStamp(),
        feedback: [], attempts: [],
      });
    },
    start(id) {
      taskPath(id);
      try { fs.writeFileSync(lock, id, { flag: 'wx' }); } catch { fail('已有执行中的任务；先回传结果或失败说明', 409); }
      try {
        const task = read(id);
        if (!['pending', 'changes_requested'].includes(task.status)) fail('任务不是待执行状态', 409);
        if (task.guidance.revision !== guidance?.revision) fail('设计来源版本已变化，请重新建立任务基线', 409);
        if (task.sourceStamp !== sourceStamp()) fail('设计来源文件已变化，请重新建立任务基线', 409);
        if (digest(source()) !== task.expectedHash) fail('页面源码已变化，请重新建立任务基线', 409);
        task.status = 'running'; task.startedAt = new Date().toISOString();
        return save(task);
      } catch (error) { unlock(id); throw error; }
    },
    report(id, payload) {
      const task = read(id);
      if (task.status !== 'running') fail('只有执行中的任务可以回传结果', 409);
      if (!payload || typeof payload !== 'object') fail('结果格式不合法');
      if (!['review', 'failed'].includes(payload.status)) fail('结果状态只能是 review / failed');
      if (!Array.isArray(payload.checks) || !payload.checks.length || payload.checks.length > 30) fail('必须明确列出检查结果');
      const checks = payload.checks.map(check => {
        if (!check || !['passed', 'failed', 'not_run'].includes(check.status)) fail('检查状态不合法');
        return { name: text(check.name, 300), status: check.status, detail: text(check.detail, 3000) };
      });
      const sourceChanged = task.sourceStamp !== sourceStamp() || task.guidance.revision !== guidance?.revision;
      if (sourceChanged) checks.push({ name: '设计来源完整性', status: 'failed', detail: '设计来源文件或版本在任务期间变化，需要重新建立基线。' });
      const afterSource = source();
      const result = { summary: text(payload.summary, 10000), checks,
        limitations: text(payload.limitations, 10000), afterSource, afterHash: digest(afterSource),
        reportedAt: new Date().toISOString() };
      task.status = sourceChanged ? 'failed' : payload.status; task.result = result; task.expectedHash = result.afterHash;
      task.attempts.push(copyJson(result));
      const saved = save(task); unlock(id); return saved;
    },
    review(id, payload) {
      const task = read(id);
      if (!payload || typeof payload !== 'object') fail('验收格式不合法');
      if (!['review', 'failed'].includes(task.status)) fail('该任务尚不可验收', 409);
      if (payload.action === 'measure') {
        if (digest(source()) !== task.result.afterHash) fail('结果回传后源码又有变化，请先重新回传', 409);
        const after = snapshot(payload.snapshot, task);
        if (after.url !== task.page || after.targets.some(target => target.matched === 0)) fail('需要在原页面找到任务对象后记录对比', 409);
        task.after = after; task.measuredHash = task.result.afterHash;
      } else if (payload.action === 'accept') {
        if (task.status !== 'review' || task.result.checks.some(check => check.status === 'failed')) fail('执行失败或检查失败不能确认完成', 409);
        if (!task.after || task.measuredHash !== digest(source())) fail('请先重载页面并记录当前页面对比', 409);
        if (task.sourceStamp !== sourceStamp() || task.guidance.revision !== guidance?.revision) fail('设计来源已变化，请重新建立任务基线', 409);
        task.status = 'accepted'; task.acceptedAt = new Date().toISOString();
      } else if (payload.action === 'feedback') {
        task.feedback.push({ note: text(payload.note, 5000), at: new Date().toISOString() });
        task.status = 'changes_requested'; delete task.after; delete task.measuredHash;
        if (task.screenshots) delete task.screenshots.after;
      } else fail('未知验收操作');
      return save(task);
    },
    attach(id, phase, file) {
      const task = read(id);
      if (!['before', 'after'].includes(phase)) fail('截图阶段只能是 before / after');
      if (phase === 'before' && (task.status !== 'pending' || task.screenshots?.before)) fail('修改前凭证仅能在领取前保存一次', 409);
      if (phase === 'after' && !['review', 'failed'].includes(task.status)) fail('回传结果后才能保存执行后截图', 409);
      const bytes = fs.readFileSync(file);
      const mime = bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'image/png'
        : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'image/jpeg' : '';
      if (!mime || bytes.length > 10 * 1024 * 1024) fail('需要不超过 10MB 的 PNG / JPEG 原生截图');
      fs.writeFileSync(path.join(directory, `${id}.${phase}.image`), bytes);
      task.screenshots = { ...task.screenshots, [phase]: mime }; return save(task);
    },
    image(id, phase) {
      const task = read(id);
      if (!['before', 'after'].includes(phase) || !task.screenshots?.[phase]) fail('截图尚未保存', 404);
      return { bytes: fs.readFileSync(path.join(directory, `${id}.${phase}.image`)), mime: task.screenshots[phase] };
    },
  };
}

/** No worker launch or arbitrary-file writes are exposed over HTTP. */
export function designTaskMiddleware(store, { origin }) {
  return async (req, res, next) => {
    const url = new URL(req.url, origin);
    if (!url.pathname.startsWith('/__dev/design-tasks')) return next();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (req.headers.host !== new URL(origin).host || (req.headers.origin && req.headers.origin !== origin)) fail('仅允许当前本地页面访问', 403);
      if (req.headers['sec-fetch-site'] === 'cross-site') fail('不允许跨站请求', 403);
      const match = url.pathname.match(/^\/__dev\/design-tasks(?:\/([a-f0-9-]{36})(?:\/image\/(before|after))?)?$/);
      if (!match) fail('接口不存在', 404);
      const id = match[1];
      if (match[2]) {
        if (req.method !== 'GET') fail('请求方式不支持', 405);
        const image = store.image(id, match[2]);
        res.setHeader('Content-Type', image.mime); res.setHeader('X-Content-Type-Options', 'nosniff');
        res.end(image.bytes); return;
      }
      if (req.method === 'GET') {
        res.end(JSON.stringify(id ? store.read(id) : store.list())); return;
      }
      if (req.method !== 'POST') fail('请求方式不支持', 405);
      if (!req.headers['content-type']?.startsWith('application/json')) fail('需要 JSON 请求', 415);
      const chunks = []; let size = 0;
      for await (const chunk of req) {
        size += Buffer.byteLength(chunk);
        if (size > 256 * 1024) fail('任务超过大小限制', 413);
        chunks.push(Buffer.from(chunk));
      }
      let payload;
      try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { fail('JSON 格式错误'); }
      const result = id ? store.review(id, payload) : store.create(payload);
      res.end(JSON.stringify(result));
    } catch (error) {
      res.statusCode = error.status || (error.code === 'ENOENT' ? 404 : 500);
      res.end(JSON.stringify({ error: error.message }));
    }
  };
}

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, request as httpRequest } from 'node:http';
import { createDesignTaskStore, designTaskMiddleware } from '../scripts/design-task-store.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'di-task-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sourceFile = path.join(root, 'page.tsx'); fs.writeFileSync(sourceFile, 'density="compact"');
  const options = { directory: path.join(root, 'tasks'), sourceFile, guidance: { revision: 'fixture-v1', constraints: ['源头只读'], acceptance: ['重载'] } };
  const store = createDesignTaskStore(options);
  const baseline = { url: 'http://127.0.0.1/page', viewport: { width: 1000, height: 700 }, targets: [{ selector: '#table', matched: 1, samples: [] }], brand: '#6d5dfc' };
  const payload = { page: baseline.url, prompt: '表格舒适一点，配色不变', targets: [{ selector: '#table', targetLabel: '表格', scopeLabel: '当前元素' }], baseline };
  const report = { status: 'review', summary: '密度改为 comfortable', limitations: '未检查移动端', checks: [{ name: '类型检查', status: 'passed', detail: 'tsc 通过' }, { name: '移动端', status: 'not_run', detail: '本轮仅桌面' }] };
  return { store, options, sourceFile, payload, report, baseline };
}

test('task survives store restart, records source baseline/result, feedback and human acceptance', t => {
  const { store, options, sourceFile, payload, report, baseline } = fixture(t);
  const task = store.create(payload);
  assert.equal(createDesignTaskStore(options).read(task.id).prompt, payload.prompt);
  store.start(task.id); fs.writeFileSync(sourceFile, 'density="comfortable"');
  const result = store.report(task.id, report);
  assert.equal(result.beforeSource, 'density="compact"');
  assert.equal(result.result.afterSource, 'density="comfortable"');
  assert.throws(() => store.review(task.id, { action: 'accept' }), /记录当前页面/);
  store.review(task.id, { action: 'feedback', note: '再确认搜索功能' });
  assert.equal(store.start(task.id).feedback[0].note, '再确认搜索功能');
  store.report(task.id, report);
  store.review(task.id, { action: 'measure', snapshot: baseline });
  assert.throws(() => store.review(task.id, { action: 'measure', snapshot: { ...baseline, targets: [{ selector: '#table', matched: 0, samples: [] }] } }), /找到任务对象/);
  assert.equal(store.review(task.id, { action: 'accept' }).status, 'accepted');
  assert.equal(store.read(task.id).attempts.length, 2);
  assert.throws(() => store.start(task.id), /不是待执行/);
});

test('stale source/revision, concurrent execution and result changes block invalid transitions', t => {
  const { store, options, sourceFile, payload, report, baseline } = fixture(t);
  const task = store.create(payload); fs.writeFileSync(sourceFile, 'external edit');
  assert.throws(() => store.start(task.id), /源码已变化/);
  fs.writeFileSync(sourceFile, 'density="compact"');
  const updated = createDesignTaskStore({ ...options, guidance: { revision: 'v2' } });
  assert.throws(() => updated.start(task.id), /来源版本已变化/);
  store.start(task.id); const second = store.create(payload);
  assert.throws(() => store.start(second.id), /已有执行中/);
  assert.throws(() => store.report(task.id, { ...report, checks: [] }), /检查结果/);
  store.report(task.id, report);
  fs.writeFileSync(sourceFile, 'changed after report');
  assert.throws(() => store.review(task.id, { action: 'measure', snapshot: baseline }), /源码又有变化/);
  assert.throws(() => store.report(task.id, report), /只有执行中/);
});

test('failed checks cannot be accepted, invalid IDs and incomplete payloads are rejected', t => {
  const { store, payload, report, baseline } = fixture(t);
  assert.throws(() => store.read('../../outside'), /无效任务/);
  assert.throws(() => store.create(null), /格式不合法/);
  assert.throws(() => store.create({ ...payload, targets: [] }), /对象/);
  const task = store.create(payload); store.start(task.id);
  store.report(task.id, { ...report, checks: [{ name: '构建', status: 'failed', detail: '错误' }] });
  store.review(task.id, { action: 'measure', snapshot: baseline });
  assert.throws(() => store.review(task.id, { action: 'accept' }), /检查失败/);
});

test('upstream files are fingerprinted at capture, checked at start and reported as failure if changed during execution', t => {
  const { options, payload, report } = fixture(t);
  const upstream = path.join(path.dirname(options.sourceFile), 'component.tsx'); fs.writeFileSync(upstream, 'source v1');
  const store = createDesignTaskStore({ ...options, guidance: { ...options.guidance, sources: [upstream] } });
  const stale = store.create(payload); fs.writeFileSync(upstream, 'source v2');
  assert.throws(() => store.start(stale.id), /来源文件已变化/);
  const active = store.create(payload); store.start(active.id); fs.writeFileSync(upstream, 'source v3');
  const result = store.report(active.id, report);
  assert.equal(result.status, 'failed');
  assert.ok(result.result.checks.some(check => check.name === '设计来源完整性' && check.status === 'failed'));
});

test('original screenshot is immutable after capture, after screenshot is invalidated on feedback', t => {
  const { store, options, payload, report } = fixture(t);
  const image = path.join(options.directory, 'fixture.png');
  fs.writeFileSync(image, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aNRkAAAAASUVORK5CYII=', 'base64'));
  const task = store.create(payload);
  store.attach(task.id, 'before', image);
  assert.equal(store.image(task.id, 'before').mime, 'image/png');
  assert.throws(() => store.attach(task.id, 'before', image), /仅能/);
  store.start(task.id); store.report(task.id, report); store.attach(task.id, 'after', image);
  store.review(task.id, { action: 'feedback', note: '重新检查' });
  assert.throws(() => store.image(task.id, 'after'), /尚未保存/);
});

test('local HTTP relay rejects cross-origin, wrong hosts, methods and oversized requests', async t => {
  const { store, payload } = fixture(t);
  let middleware;
  const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;
  middleware = designTaskMiddleware(store, { origin });
  const request = (headers = {}, body = payload, suffix = '') => fetch(`${origin}/__dev/design-tasks${suffix}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  assert.equal((await request({ Origin: 'https://external.example' })).status, 403);
  const wrongHost = await new Promise(resolve => {
    const req = httpRequest(`${origin}/__dev/design-tasks`, { headers: { Host: 'external.example' } }, res => { res.resume(); resolve(res.statusCode); }); req.end();
  });
  assert.equal(wrongHost, 403);
  assert.equal((await request({ 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await request({}, '{')).status, 400);
  assert.equal((await request({}, 'x'.repeat(270000))).status, 413);
  assert.equal((await request({}, payload, '/launch')).status, 404);
  const saved = await (await request({ Origin: origin })).json();
  assert.equal(saved.status, 'pending');
  assert.equal((await (await fetch(`${origin}/__dev/design-tasks`)).json()).length, 1);
  assert.equal((await fetch(`${origin}/__dev/design-tasks`, { method: 'DELETE' })).status, 405);
});

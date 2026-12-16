import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { useDevInspectorConfig } from './DevInspectorProvider';
import { captureTaskPage, taskRequest } from './design-tasks';
import type { DesignTask, PageSnapshot } from './design-tasks';

const statusNames = { pending: '待 AI 执行', running: 'AI 执行中', review: '待你验收', failed: '执行失败', accepted: '已确认', changes_requested: '待按反馈修改' };
const checkNames: Record<string, string> = { passed: '通过', failed: '失败', not_run: '未检查' };

function Snapshot({ value }: { value: PageSnapshot }) {
  return <div className="di-task-snapshot">
    <span>视口 {value.viewport.width} × {value.viewport.height} · 品牌 {value.brand || '未登记'}</span>
    {value.targets.map((target, index) => <div key={`${target.selector}-${index}`}>
      <strong>匹配 {target.matched} 个对象</strong>
      {target.samples.map((sample, i) => <div key={i}>
        <span>{Math.round(sample.width * 100) / 100} × {Math.round(sample.height * 100) / 100}</span>
        {sample.density && <span> · 密度 {sample.density}</span>}
        {sample.rowHeight !== null && <span> · 行高 {Math.round(sample.rowHeight * 100) / 100}px</span>}
        <p>{sample.text}</p>
      </div>)}
    </div>)}
  </div>;
}

export function DesignTaskWorkbench({ endpoint, hideTrigger = false, openRequest = 0 }: { endpoint: string; hideTrigger?: boolean; openRequest?: number }) {
  const { tokens } = useDevInspectorConfig();
  const typography = tokens.inspectorTypography;
  const typographyStyle = {
    fontSize: typography.body.fontSize, fontWeight: typography.body.fontWeight, lineHeight: typography.body.lineHeight,
    '--di-task-title-size': typography.sectionLabel.fontSize,
    '--di-task-meta-size': typography.meta.fontSize,
  } as CSSProperties;
  const [open, setOpen] = useState(false);
  const [tasks, setTasks] = useState<DesignTask[]>([]);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [copied, setCopied] = useState(false);
  const task = tasks.find(item => item.id === selected) || tasks[0];

  useEffect(() => {
    const saved = (event: Event) => { setSelected((event as CustomEvent<string>).detail); setOpen(true); };
    const close = () => setOpen(false);
    // Saved tasks and history rows both open the panel at a specific task.
    window.addEventListener('dev-inspector:task-saved', saved);
    window.addEventListener('dev-inspector:task-open', saved);
    window.addEventListener('dev-inspector:generation-open', close);
    return () => { window.removeEventListener('dev-inspector:task-saved', saved); window.removeEventListener('dev-inspector:task-open', saved); window.removeEventListener('dev-inspector:generation-open', close); };
  }, []);
  useEffect(() => {
    if (!open) return;
    let disposed = false; let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const data = await taskRequest(endpoint);
        if (!disposed) { setTasks(data); setError(''); }
      } catch (reason) { if (!disposed) setError(String(reason)); }
      if (!disposed) timer = setTimeout(load, 2000);
    };
    void load();
    return () => { disposed = true; clearTimeout(timer); };
  }, [open, endpoint]);
  useEffect(() => { setFeedback(''); setCopied(false); }, [task?.id]);

  async function review(payload: unknown) {
    if (!task || busy) return;
    setBusy(true); setError('');
    try {
      const updated = await taskRequest(endpoint, `/${task.id}`, payload);
      setTasks(prev => prev.map(item => item.id === updated.id ? updated : item));
      setFeedback('');
    } catch (reason) { setError(String(reason)); }
    finally { setBusy(false); }
  }
  useEffect(() => { if (openRequest) setOpen(true); }, [openRequest]);

  const samePage = task?.page === location.href;
  const canReview = task && ['review', 'failed'].includes(task.status);

  return <>
    {!hideTrigger && <button type="button" className="di-trigger di-task-launch" onClick={() => setOpen(v => !v)} aria-expanded={open}>设计任务</button>}
    {open && <section className="di-panel di-task-workbench" style={typographyStyle} aria-label="设计任务" role="region">
      <div className="di-head"><strong>设计任务</strong><button type="button" className="di-head-icon-btn" onClick={() => setOpen(false)} aria-label="关闭设计任务">×</button></div>
      <div className="di-task-scroll">
        <p className="di-task-muted">本地 AI 接力 · 任务会保存。AI 读取任务文件后执行，结果回传到这里。</p>
        <div role="status" aria-live="polite">{error}</div>
        {!tasks.length && <p>还没有任务。在页面选中对象、写下标注，再发送给 AI。</p>}
        {!!tasks.length && <label className="di-task-picker">选择任务<select value={task?.id || ''} onChange={event => setSelected(event.currentTarget.value)}>
          {tasks.map(item => <option key={item.id} value={item.id}>{statusNames[item.status]} · {item.targets.map(target => target.targetLabel).join('、')} · {new Date(item.createdAt).toLocaleTimeString()}</option>)}
        </select></label>}
        {task && <>
          <div className="di-task-status"><strong>{statusNames[task.status]}</strong><code>{task.id.slice(0, 8)}</code></div>
          <details><summary>要求与保持不变项</summary><pre>{task.prompt}</pre></details>
          <details><summary>项目9设计依据与版本</summary><p>{task.guidance.source}</p><code>{task.guidance.revision}</code></details>
          <details><summary>AI 读取任务</summary><p>让当前编程助手在仓库根目录执行，阅读任务后再领取；不会自动启动模型。</p>
            <pre>{`node scripts/design-task.mjs read ${task.id}\nnode scripts/design-task.mjs start ${task.id}`}</pre>
            <p>修改源码并完成检查后，用 report 回传结果，格式见试点 README。</p>
          </details>
          <button type="button" className="di-btn-cancel" onClick={async () => {
            try { await navigator.clipboard.writeText(task.prompt); setCopied(true); } catch { setError('复制失败，任务仍已保存'); }
          }}>{copied ? '已复制任务' : '复制任务文字'}</button>
          {task.result && <>
            <h3>执行结果</h3><p>{task.result.summary}</p>
            <ul>{task.result.checks.map((check, index) => <li key={index}><strong>{checkNames[check.status] || check.status} · {check.name}</strong><p>{check.detail}</p></li>)}</ul>
            <p className="di-task-muted">待确认：{task.result.limitations}</p>
          </>}
          <h3>页面前后对比</h3>
          <div className="di-task-comparison">{(['before', 'after'] as const).map(phase => <div key={phase}><strong>{phase === 'before' ? '修改前截图' : '执行后截图'}</strong>{task.screenshots?.[phase]
            ? <a href={`${endpoint}/${task.id}/image/${phase}`} target="_blank" rel="noreferrer"><img src={`${endpoint}/${task.id}/image/${phase}`} alt={phase === 'before' ? '修改前页面原生截图' : '执行后页面原生截图'} /></a>
            : <p>尚未附原生截图</p>}</div>)}</div>
          <p className="di-task-muted">提交时的页面可能含预览；源码基线单独保留。页面数值是观察记录，检查结果由 AI 回传。</p>
          <div className="di-task-comparison"><div><strong>提交时</strong><Snapshot value={task.baseline} /></div>
            <div><strong>执行后</strong>{task.after ? <Snapshot value={task.after} /> : <p>尚未记录</p>}</div></div>
          {canReview && <>
            <p>先刷新页面，检查效果，再记录对比。{!samePage && '请打开提交任务时的原页面。'}</p>
            <button type="button" className="di-btn-cancel" disabled={busy || !samePage} onClick={() => void review({ action: 'measure', snapshot: captureTaskPage(task.targets) })}>记录当前页面对比</button>
          </>}
          <details><summary>源码前后对比（调用处）</summary><div className="di-task-comparison"><pre>{task.beforeSource}</pre><pre>{task.result?.afterSource || '尚无执行结果'}</pre></div></details>
          {!!task.feedback.length && <div><h3>你的反馈</h3>{task.feedback.map((item, index) => <p key={index}>{item.note}</p>)}</div>}
          {canReview && <div className="di-task-review">
            <label>需要继续调整的地方<textarea value={feedback} onChange={event => setFeedback(event.currentTarget.value)} maxLength={5000} /></label>
            <div className="di-task-actions"><button type="button" className="di-btn-cancel" disabled={busy || !feedback.trim()} onClick={() => void review({ action: 'feedback', note: feedback })}>退回并附反馈</button>
              <button type="button" className="di-btn-cancel" disabled={busy || task.status !== 'review' || !task.after || task.after.targets.some(target => !target.matched) || task.result?.checks.some(check => check.status === 'failed')} onClick={() => void review({ action: 'accept' })}>确认本次结果</button></div>
          </div>}
        </>}
      </div>
    </section>}
  </>;
}

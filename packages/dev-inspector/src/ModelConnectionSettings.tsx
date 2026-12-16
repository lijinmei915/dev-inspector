import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { ConnectionFields } from '@omnidesk/model-connection-ui';
import type { ConnectionValue } from '@omnidesk/model-connection-ui';
import { ArrowRight, Check, ChevronRight, Info, LoaderCircle, PlugZap, RefreshCw, X } from 'lucide-react';
import { generationRequest } from './generation-client';

type Status = { tone: 'warn' | 'ok' | 'err' | 'busy'; label: string; meta?: string };
const normalize = (url?: string) => (url || '').trim().replace(/\/$/, '');
type ModelList = { key: string; state: 'idle' | 'loading' | 'ready' | 'error'; items: string[]; error?: string };
const IDLE_MODELS: ModelList = { key: '', state: 'idle', items: [] };
const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';

/** Model connection dialog paired with the dark design toolbar. Fields come from OmniDesk; storage, network and lifecycle stay with this host. */
export function ModelConnectionSettings({ endpoint, token, disabled, targetLabel, configured, model, serviceError, reconnecting, diagnostics, onRetry, onSaved, onClose }: {
  endpoint: string; token?: string; disabled: boolean; targetLabel?: string;
  configured: boolean; model?: string; serviceError: string; reconnecting: boolean; diagnostics: string[];
  onRetry: () => void; onSaved: () => void; onClose: () => void;
}) {
  const [value, setValue] = useState<ConnectionValue>({});
  const [savedBase, setSavedBase] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<'' | 'test' | 'save'>('');
  const [result, setResult] = useState<{ tone: 'ok' | 'err'; text: string; field?: 'apiBase' } | null>(null);
  const [tested, setTested] = useState('');
  const [models, setModels] = useState<ModelList>(IDLE_MODELS);
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    let active = true;
    generationRequest(endpoint, 'connection').then(data => {
      if (!active) return;
      setValue({ name: data.name, apiBase: data.apiBase, model: data.model, apiKey: '' });
      setSavedBase(data.apiBase || ''); setHasKey(data.hasKey); setLoaded(true);
    }).catch(() => { if (active) setResult({ tone: 'err', text: '连接设置读取失败，请关闭后重试' }); });
    return () => { active = false; };
  }, [endpoint]);
  useEffect(() => { dialog.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (!loaded) return;
    const field = dialog.current?.querySelector<HTMLInputElement>(configured ? 'input[aria-label="连接名称"]' : 'input[aria-label="API 地址"]');
    field?.focus({ preventScroll: true });
  // Only the first successful load moves focus into the form.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const locked = disabled || !!busy || !loaded || !token;
  const keyReusable = hasKey && normalize(value.apiBase) === normalize(savedBase);
  const canFetch = !!normalize(value.apiBase) && (!!(value.apiKey || '').trim() || keyReusable);
  // Credentials the list was fetched with; a different address or key makes the list stale.
  const fetchKey = canFetch ? `${normalize(value.apiBase)}|${(value.apiKey || '').trim() || 'saved'}` : '';
  const list = models.key === fetchKey ? models : IDLE_MODELS;
  const latest = useRef(fetchKey); latest.current = fetchKey;
  async function fetchModels() {
    if (!canFetch || !token || list.state === 'loading') return;
    const key = fetchKey;
    setModels({ key, state: 'loading', items: [] });
    try {
      const response = await generationRequest(endpoint, 'connection/models', token, value);
      const items = Array.isArray(response?.models) ? response.models.filter((item: unknown): item is string => typeof item === 'string') : [];
      if (latest.current === key) setModels({ key, state: 'ready', items });
    } catch (error) {
      const text = error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : '获取失败';
      if (latest.current === key) setModels({ key, state: 'error', items: [], error: text });
    }
  }
  // Fetch once after the saved connection loads, when a reusable key already exists.
  useEffect(() => { if (loaded && token && canFetch) void fetchModels();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, token]);
  const missing = !normalize(value.apiBase) ? '请填写 API 地址' : !(value.apiKey || '').trim() && !keyReusable ? (hasKey ? '更换 API 地址后需要重新填写密钥' : '请填写 API Key') : !(value.model || '').trim() ? '请填写模型名称' : '';
  const status: Status = busy === 'test' ? { tone: 'busy', label: '正在测试连接…' }
    : serviceError ? { tone: 'err', label: serviceError }
    : tested ? { tone: 'ok', label: '连接成功', meta: tested }
    : configured ? { tone: 'ok', label: '已启用', meta: [value.name, model].filter(Boolean).join(' · ') }
    : { tone: 'warn', label: '模型待配置', meta: '填写后可先测试，再保存启用' };

  async function submit(test: boolean) {
    if (locked || missing) return;
    setBusy(test ? 'test' : 'save'); setResult(null);
    try {
      const response = await generationRequest(endpoint, test ? 'connection/test' : 'connection', token, value);
      if (test) { setTested(response.model); setResult({ tone: 'ok', text: `连接成功：${response.model}。配置尚未保存。` }); }
      else {
        setValue(current => ({ ...current, apiKey: '' })); setSavedBase(value.apiBase || ''); setHasKey(response.hasKey); setTested('');
        setResult({ tone: 'ok', text: '连接已保存并启用' }); onSaved();
      }
    } catch (error) {
      const text = error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : '连接操作失败，请检查地址、模型和密钥';
      setTested(''); setResult({ tone: 'err', text, field: /API 地址/.test(text) ? 'apiBase' : undefined });
    } finally { setBusy(''); }
  }
  // Esc is caught on window (capture) so it closes only the dialog even when focus fell to <body>.
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
      // An open model list closes first; the combobox handles that Esc itself.
      if (event.target instanceof HTMLElement && event.target.getAttribute('role') === 'combobox' && event.target.getAttribute('aria-expanded') === 'true') return;
      event.preventDefault(); event.stopPropagation(); closeRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  // A disabled button drops focus to <body>; bring it back so keyboard users stay in the dialog.
  useEffect(() => {
    if (!busy && dialog.current && !dialog.current.contains(document.activeElement)) dialog.current.focus({ preventScroll: true });
  }, [busy]);
  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab' || !dialog.current) return;
    const items = [...dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(item => item.offsetParent !== null);
    if (!items.length) return;
    const first = items[0]; const last = items[items.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  const fieldError = result?.tone === 'err' && result.field === 'apiBase' ? result.text : '';
  const diagnosticLines = diagnostics.filter(Boolean);

  return <div className="di-modal-overlay di-design-dialog" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={dialog} className="di-modal di-model-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onKeyDown={handleKey}>
      <div className="di-model-dialog-head">
        <span className="di-model-dialog-icon" aria-hidden="true"><PlugZap size={16} /></span>
        <div className="di-model-dialog-title"><strong id={titleId}>模型设置</strong><small>{targetLabel ? `${targetLabel} · ` : ''}只保存在本机私有配置</small></div>
        <button type="button" className="di-head-icon-btn" aria-label="关闭模型设置" onClick={onClose}><X size={15} strokeWidth={2.2} aria-hidden="true" /></button>
      </div>
      <form className="di-model-connection" onSubmit={event => { event.preventDefault(); void submit(false); }} aria-busy={!!busy}>
        <div className="di-model-dialog-body">
          <section className="di-model-summary" aria-label="当前连接状态">
            <div className="di-model-summary-state">
              <span className={`di-model-pill di-model-pill--${status.tone}`} role="status">{status.tone === 'busy' ? <LoaderCircle className="di-design-send-spinner" size={12} aria-hidden="true" /> : <i aria-hidden="true" />}{status.label}</span>
              {status.meta && <small>{status.meta}</small>}
            </div>
            {serviceError
              ? <button type="button" className="di-model-ghost" disabled={reconnecting} onClick={onRetry}><RefreshCw size={13} aria-hidden="true" />{reconnecting ? '连接中…' : '重试连接'}</button>
              : <button type="button" className="di-model-ghost" disabled={locked || !!missing} title={missing || undefined} onClick={() => void submit(true)}><ArrowRight size={13} aria-hidden="true" />{tested ? '重新测试' : '测试连接'}</button>}
          </section>
          <ConnectionFields value={value} disabled={locked} sectionClassName="di-model-section"
            onChange={(name, next) => { setValue(current => ({ ...current, [name]: next })); setResult(null); setTested(''); }}
            keyHint={hasKey ? '已有密钥，留空保留；更换 API 地址需要重新填写。' : '密钥只保存到当前项目的本机私有配置，不进入前端与日志。'}
            keyPlaceholder={hasKey ? '留空则保留原密钥' : '填写 API Key'} customModelPlaceholder="选择或输入模型名称"
            renderField={field => {
              if (field.name === 'model') return <ModelCombobox value={field.value} disabled={field.disabled} placeholder={field.placeholder}
                list={list} canFetch={canFetch && !!token} onChange={field.onChange} onRefresh={() => void fetchModels()} />;
              const label = field.label;
              const invalid = field.name === 'apiBase' && !!fieldError;
              const hint = field.name === 'apiBase' ? (fieldError || '通常以 /v1 结尾；须用 HTTPS，本机回环地址可用 HTTP。') : field.hint;
              return <label className={`di-connection-field${invalid ? ' di-connection-field--invalid' : ''}`}>
                <span>{label}{field.name === 'apiKey' && hasKey && <em className="di-model-saved">已保存</em>}</span>
                <input aria-label={label} type={field.type || 'text'} value={field.value} disabled={field.disabled} aria-invalid={invalid || undefined}
                  autoComplete={field.type === 'password' ? 'new-password' : 'off'} placeholder={field.placeholder} onChange={event => field.onChange(event.currentTarget.value)} />
                {hint && <small role={invalid ? 'alert' : undefined}>{hint}</small>}
              </label>;
            }} />
          <p className="di-model-note"><Info size={13} aria-hidden="true" />保存后立即生效，本机配置优先于启动环境变量。测试会向所填服务发送一条消息，不保存。</p>
          {result && !fieldError && <p className={`di-model-message di-model-message--${result.tone}`} role="status">{result.text}</p>}
        </div>
        <div className="di-model-dialog-foot">
          <details className="di-generation-diagnostics">
            <summary><ChevronRight size={12} aria-hidden="true" />诊断信息{diagnosticLines.length ? ` · ${diagnosticLines.length} 条` : ''}</summary>
            <pre>{diagnosticLines.join('\n') || '暂无错误记录'}</pre>
          </details>
          <button type="button" className="di-btn-cancel" onClick={onClose}>取消</button>
          <button type="submit" className="di-btn-save" disabled={locked || !!missing} title={missing || undefined}>{busy === 'save' ? '保存中…' : '保存并启用'}</button>
        </div>
      </form>
    </div>
  </div>;
}
function modelHint(list: ModelList, canFetch: boolean, value: string): { text: string; tone?: 'warn' | 'err' } {
  if (!canFetch) return { text: '填好 API 地址和密钥后可从服务获取模型列表，也可直接输入。' };
  if (list.state === 'loading') return { text: '正在获取模型列表…' };
  if (list.state === 'error') return { text: `获取不到模型列表：${list.error}。可直接输入模型名称。`, tone: 'err' };
  if (list.state === 'idle') return { text: '点开输入框或刷新即可获取模型列表，也可直接输入。' };
  if (!list.items.length) return { text: '服务没有返回可用模型，可直接输入。' };
  const name = value.trim();
  if (name && !list.items.includes(name)) return { text: `列表里没有「${name}」，确认名称无误再保存。`, tone: 'warn' };
  return { text: `已获取 ${list.items.length} 个模型，可选择或输入搜索。` };
}

/** Editable model field: suggestions from the service, free text always allowed. */
function ModelCombobox({ value, disabled, placeholder, list, canFetch, onChange, onRefresh }: {
  value: string; disabled: boolean; placeholder?: string; list: ModelList; canFetch: boolean;
  onChange: (value: string) => void; onRefresh: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const listId = useId(); const hintId = useId();
  const listbox = useRef<HTMLUListElement>(null);
  const needle = (query ?? '').trim().toLowerCase();
  const options = needle ? list.items.filter(item => item.toLowerCase().includes(needle)) : list.items;
  const expanded = open && list.state === 'ready' && options.length > 0;
  const hint = modelHint(list, canFetch, value);
  // The dialog body scrolls; bring the whole list into view so the footer does not cover it.
  useEffect(() => { if (expanded) listbox.current?.scrollIntoView({ block: 'nearest' }); }, [expanded]);
  useEffect(() => { if (expanded && active >= 0) listbox.current?.children[active]?.scrollIntoView({ block: 'nearest' }); }, [expanded, active]);
  function show() {
    if (disabled) return;
    setOpen(true); setQuery(null); setActive(Math.max(-1, list.items.indexOf(value.trim())));
    if (list.state === 'idle' && canFetch) onRefresh();
  }
  function pick(item: string) { onChange(item); setOpen(false); setQuery(null); setActive(-1); }
  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!expanded) { show(); return; }
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(current => (current + step + options.length) % options.length);
    } else if (event.key === 'Enter' && expanded && active >= 0) { event.preventDefault(); pick(options[active]); }
    else if (event.key === 'Escape' && expanded) { event.preventDefault(); setOpen(false); }
  }
  return <div className={`di-connection-field${hint.tone ? ` di-connection-field--${hint.tone === 'err' ? 'hint-err' : 'warn'}` : ''}`}>
    <label htmlFor={`${listId}-input`}><span>模型名称</span></label>
    <div className="di-model-combobox">
      <input id={`${listId}-input`} aria-label="模型名称" role="combobox" aria-expanded={expanded} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined} aria-describedby={hintId}
        value={value} disabled={disabled} placeholder={placeholder} autoComplete="off" spellCheck={false}
        onFocus={show} onClick={() => { if (!open) show(); }} onBlur={() => setOpen(false)} onKeyDown={handleKey}
        onChange={event => { onChange(event.currentTarget.value); setQuery(event.currentTarget.value); setOpen(true); setActive(-1); }} />
      <button type="button" className="di-model-combobox-refresh" aria-label="刷新模型列表" title={canFetch ? '刷新模型列表' : '先填 API 地址和密钥'}
        disabled={disabled || !canFetch || list.state === 'loading'} onMouseDown={event => event.preventDefault()} onClick={onRefresh}>
        {list.state === 'loading' ? <LoaderCircle className="di-design-send-spinner" size={13} aria-hidden="true" /> : <RefreshCw size={13} aria-hidden="true" />}
      </button>
      {expanded && <ul ref={listbox} id={listId} role="listbox" aria-label="可用模型" className="di-model-combobox-list">
        {options.map((item, index) => <li key={item} id={`${listId}-${index}`} role="option" aria-selected={item === value.trim()}
          data-active={index === active || undefined} onMouseDown={event => event.preventDefault()} onMouseEnter={() => setActive(index)} onClick={() => pick(item)}>
          <span>{item}</span>{item === value.trim() && <Check size={13} aria-hidden="true" />}
        </li>)}
      </ul>}
    </div>
    <small id={hintId} role={hint.tone ? 'status' : undefined}>{hint.text}</small>
  </div>;
}

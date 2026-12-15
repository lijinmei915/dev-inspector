import { useEffect, useState } from 'react';
import { ConnectionFields } from '@omnidesk/model-connection-ui';
import type { ConnectionValue } from '@omnidesk/model-connection-ui';
import { generationRequest } from './generation-client';

/** Shared OmniDesk fields; storage, network and lifecycle remain owned by this host. */
export function ModelConnectionSettings({ endpoint, token, disabled, onSaved }: {
  endpoint: string; token?: string; disabled: boolean; onSaved: () => void;
}) {
  const [value, setValue] = useState<ConnectionValue>({});
  const [hasKey, setHasKey] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    generationRequest(endpoint, 'connection').then(data => {
      if (!active) return;
      setValue({ name: data.name, apiBase: data.apiBase, model: data.model, apiKey: '' });
      setHasKey(data.hasKey); setLoaded(true);
    }).catch(() => { if (active) setMessage('连接设置读取失败，请关闭后重试'); });
    return () => { active = false; };
  }, [endpoint]);
  async function submit(test: boolean) {
    if (busy || disabled || !loaded || !token) return;
    setBusy(true); setMessage(test ? '正在测试连接…' : '正在保存…');
    try {
      const result = await generationRequest(endpoint, test ? 'connection/test' : 'connection', token, value);
      if (test) setMessage(`连接成功：${result.model}。配置尚未保存。`);
      else { setValue(current => ({ ...current, apiKey: '' })); setHasKey(result.hasKey); setMessage('连接已保存并启用'); onSaved(); }
    } catch (error) { setMessage(error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : '连接操作失败，请检查地址、模型和密钥'); }
    finally { setBusy(false); }
  }
  return <form className="di-model-connection" onSubmit={event => { event.preventDefault(); void submit(false); }} aria-busy={busy}>
    <ConnectionFields value={value} disabled={disabled || busy || !loaded} onChange={(name, next) => { setValue(current => ({ ...current, [name]: next })); setMessage(''); }}
      keyHint={hasKey ? '已有密钥，留空保留；更换 API 地址需重新填写。' : '密钥只保存到当前项目的本机私有配置，不回显。'}
      keyPlaceholder={hasKey ? '已保存，留空保留' : '填写 API Key'}
      renderField={field => <label className="di-connection-field"><span>{field.label}</span><input aria-label={field.label} type={field.type || 'text'} value={field.value} disabled={field.disabled}
        autoComplete={field.type === 'password' ? 'new-password' : 'off'} placeholder={field.placeholder} onChange={event => field.onChange(event.currentTarget.value)} />{field.hint && <small>{field.hint}</small>}</label>} />
    <p className="di-task-muted">API 地址通常以 /v1 结尾。保存后立即生效；本机配置优先于启动环境变量。连接测试会向所填服务发送一条测试消息。</p>
    <div className="di-task-actions"><button type="button" className="di-btn-cancel" disabled={disabled || busy || !loaded || !token} onClick={() => void submit(true)}>测试模型连接</button>
      <button type="submit" className="di-btn-save" disabled={disabled || busy || !loaded || !token}>保存并启用</button></div>
    <p role="status">{message}</p>
  </form>;
}

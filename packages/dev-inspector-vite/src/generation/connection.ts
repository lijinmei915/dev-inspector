import fs from 'node:fs';
import path from 'node:path';
import { providerSettings, isConfigured } from './provider';
import type { GenerationOptions } from './types';

// Host-owned storage. Never expose the stored key through capabilities or static serving.
export function connectionStore(root: string, options: GenerationOptions['provider']) {
  const directory = path.join(root, '.dev-inspector');
  const file = path.join(directory, 'provider.local.json');
  const fallback = providerSettings(options);
  let current = { ...fallback, name: '当前连接' };
  if (fs.existsSync(file)) {
    if (fs.lstatSync(directory).isSymbolicLink() || fs.lstatSync(file).isSymbolicLink()) throw new Error('模型配置路径不能是符号链接');
    try { current = { ...fallback, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; }
    catch { throw new Error('本机模型配置无法读取，请检查私有配置文件'); }
  }
  const view = () => ({ name: current.name, apiBase: current.baseUrl, model: current.model, hasKey: Boolean(current.apiKey), configured: isConfigured(current) });
  function resolve(input: unknown) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('连接配置格式错误');
    const data = input as Record<string, unknown>;
    if (Object.keys(data).some(key => !['name', 'apiBase', 'model', 'apiKey'].includes(key)) || Object.values(data).some(value => typeof value !== 'string' || value.length > 4096)) throw new Error('连接配置字段不合法');
    let url: URL;
    try { url = new URL(String(data.apiBase || '').trim()); } catch { throw new Error('请填写有效的 API 地址'); }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) throw new Error('API 地址须使用 HTTPS，本机回环地址可使用 HTTP；不能包含凭据或查询参数');
    const baseUrl = url.href.replace(/\/$/, '');
    // Do not silently send an old credential to a new endpoint.
    const apiKey = String(data.apiKey || '').trim() || (baseUrl === current.baseUrl.replace(/\/$/, '') ? current.apiKey : '');
    return { name: String(data.name || '当前连接').trim(), baseUrl, model: String(data.model || '').trim(), apiKey, timeoutMs: fallback.timeoutMs };
  }
  function prepare(input: unknown) {
    const next = resolve(input);
    if (!isConfigured(next)) throw new Error('请填写 API 地址、模型和密钥；更换地址后需要重新输入密钥');
    return next;
  }
  /** Draft for listing models: the model name may still be empty. */
  function probe(input: unknown) {
    const next = resolve(input);
    if (!next.apiKey) throw new Error('请先填写 API Key；更换地址后需要重新输入密钥');
    return next;
  }
  return {
    settings: () => ({ ...current }), view, prepare, probe,
    save(input: unknown) {
      const next = prepare(input);
      fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
      if (fs.lstatSync(directory).isSymbolicLink() || (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink())) throw new Error('模型配置路径不能是符号链接');
      const temporary = `${file}.${process.pid}.tmp`;
      try {
        fs.writeFileSync(temporary, JSON.stringify(next), { mode: 0o600, flag: 'wx' });
        fs.renameSync(temporary, file);
      } catch { throw new Error('无法保存本机模型配置，请检查目录权限'); }
      finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
      current = next;
      return view();
    },
  };
}

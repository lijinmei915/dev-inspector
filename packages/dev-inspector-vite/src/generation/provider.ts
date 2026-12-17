import type { GenerationCandidate, GenerationOptions } from './types';

export function providerSettings(options?: GenerationOptions['provider']) {
  return {
    baseUrl: options?.baseUrl || process.env.DEV_INSPECTOR_AI_BASE_URL || '',
    model: options?.model || process.env.DEV_INSPECTOR_AI_MODEL || '',
    apiKey: options?.apiKey || process.env.DEV_INSPECTOR_AI_API_KEY || '',
    timeoutMs: Math.min(120000, Math.max(1, options?.timeoutMs ?? 120000)),
  };
}
export function isConfigured(settings: ReturnType<typeof providerSettings>) {
  return Boolean(settings.baseUrl && settings.model && settings.apiKey);
}
export async function completion(settings: ReturnType<typeof providerSettings>, messages: { role: string; content: string }[], signal: AbortSignal) {
  if (!isConfigured(settings)) throw new Error('模型待配置：请在本机服务端设置 API 地址、模型名与密钥');
  const endpoint = new URL(`${settings.baseUrl.replace(/\/$/, '')}/chat/completions`);
  if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) throw new Error('模型接口地址无效');
  const controller = new AbortController();
  const abort = () => controller.abort(); signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  const timer = setTimeout(abort, settings.timeoutMs);
  try {
    const response = await fetch(endpoint, {
      method: 'POST', redirect: 'error', signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.apiKey}` },
      body: JSON.stringify({ model: settings.model, messages, stream: false }),
    });
    if (!response.ok) throw new Error(await httpError(response, settings.apiKey));
    const reader = response.body?.getReader(); const chunks: Uint8Array[] = []; let size = 0;
    if (!reader) throw new Error('模型响应为空');
    while (true) {
      const chunk = await reader.read(); if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 2 * 1024 * 1024) { await reader.cancel(); throw new Error('模型响应超过 2MB 限制'); }
      chunks.push(chunk.value);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const choice = data.choices?.[0];
    if (choice?.finish_reason === 'length') throw new Error('模型输出被截断，请缩小任务或调整服务端输出配置');
    if (typeof choice?.message?.content !== 'string' || !choice.message.content.trim()) throw new Error('模型服务不是受支持的文本 Chat Completions 响应');
    if (choice.message.content.includes(settings.apiKey)) throw new Error('模型响应包含服务端凭据，已拒绝保存和预览');
    return choice.message.content as string;
  } catch (error) {
    if (controller.signal.aborted) throw new Error(signal.aborted ? '任务已取消' : '模型请求超时（120 秒默认上限）');
    if (error instanceof Error && /模型/.test(error.message)) throw error;
    if (isNetworkError(error)) throw new Error(NETWORK_ERROR);
    throw new Error('模型请求或响应解析失败；请检查兼容接口配置');
  } finally { clearTimeout(timer); signal.removeEventListener('abort', abort); }
}
const NETWORK_ERROR = '连不上模型服务：网络不通、需要代理 / VPN，或 API 地址有误';
/** undici reports DNS, refused, blocked-port and connect-timeout failures as `TypeError: fetch failed`; parse errors are SyntaxError. */
function isNetworkError(error: unknown) { return error instanceof TypeError && error.message === 'fetch failed'; }
/** Reads the upstream error reason (bounded, key redacted) so a 503 says why, e.g. an unknown model. */
async function httpError(response: Response, apiKey: string) {
  let detail = '';
  try {
    const reader = response.body?.getReader(); const chunks: Uint8Array[] = []; let size = 0;
    while (reader && size < 4096) { const chunk = await reader.read(); if (chunk.done) break; size += chunk.value.byteLength; chunks.push(chunk.value); }
    await reader?.cancel().catch(() => undefined);
    const text = Buffer.concat(chunks).toString('utf8').slice(0, 4096);
    try {
      const data = JSON.parse(text); const error = data?.error;
      detail = typeof error === 'string' ? error : typeof error?.message === 'string' ? error.message : typeof data?.message === 'string' ? data.message : '';
    } catch { detail = /^\s*</.test(text) ? '' : text; }
  } catch { detail = ''; }
  if (apiKey) detail = detail.split(apiKey).join('***');
  detail = detail.replace(/\s+/g, ' ').trim().slice(0, 200);
  return `模型服务返回 HTTP ${response.status}${detail ? `：${detail}` : '，请检查配置或稍后重试'}`;
}
/** Lists model ids from an OpenAI-compatible `GET {base}/models`. Only ids leave the server. */
export async function listModels(settings: { baseUrl: string; apiKey: string }, signal: AbortSignal) {
  if (!settings.baseUrl || !settings.apiKey) throw new Error('模型列表需要 API 地址和密钥');
  const endpoint = new URL(`${settings.baseUrl.replace(/\/$/, '')}/models`);
  if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) throw new Error('模型接口地址无效');
  const controller = new AbortController();
  const abort = () => controller.abort(); signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  const timer = setTimeout(abort, 15000);
  try {
    const response = await fetch(endpoint, { method: 'GET', redirect: 'error', signal: controller.signal, headers: { Authorization: `Bearer ${settings.apiKey}` } });
    if (!response.ok) throw new Error(await httpError(response, settings.apiKey));
    const reader = response.body?.getReader(); const chunks: Uint8Array[] = []; let size = 0;
    if (!reader) throw new Error('模型列表响应为空');
    while (true) {
      const chunk = await reader.read(); if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 1024 * 1024) { await reader.cancel(); throw new Error('模型列表超过 1MB 限制'); }
      chunks.push(chunk.value);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const items: unknown[] = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
    const ids = items.map(item => typeof item === 'string' ? item : (item as { id?: unknown })?.id)
      .filter((id): id is string => typeof id === 'string' && !!id.trim() && id.length <= 200 && !id.includes(settings.apiKey));
    return [...new Set(ids.map(id => id.trim()))].sort((a, b) => a.localeCompare(b)).slice(0, 1000);
  } catch (error) {
    if (controller.signal.aborted) throw new Error(signal.aborted ? '已取消获取模型列表' : '获取模型列表超时（15 秒）');
    if (error instanceof Error && /模型/.test(error.message)) throw error;
    if (isNetworkError(error)) throw new Error(NETWORK_ERROR);
    throw new Error('模型列表请求或解析失败；该服务可能不支持 /models');
  } finally { clearTimeout(timer); signal.removeEventListener('abort', abort); }
}
export function parseCandidate(output: string): GenerationCandidate {
  const body = output.trim().replace(/^```(?:json)?\s*\n/, '').replace(/\n```$/, '');
  const value = JSON.parse(body);
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.summary !== 'string' || value.summary.length > 4000) throw new Error('候选必须返回含 summary 的 JSON 对象');
  const allowed = new Set(['summary', 'skipped', 'shared', 'code', 'css', 'replacement', 'declarations', 'patches']);
  if (Object.keys(value).some(key => !allowed.has(key))) throw new Error('模型返回了不支持的字段或文件写入请求');
  if (value.skipped !== undefined) {
    if (!Array.isArray(value.skipped) || !value.skipped.length || value.skipped.length > 50
      || value.skipped.some((item: { slot?: unknown; reason?: unknown }) => !item || typeof item.slot !== 'string' || !item.slot.trim() || typeof item.reason !== 'string' || !item.reason.trim() || item.reason.length > 500)) throw new Error('候选 skipped 项不合法');
  }
  for (const key of ['shared', 'code', 'css', 'replacement']) if (value[key] !== undefined && (typeof value[key] !== 'string' || value[key].length > 200000)) throw new Error(`候选 ${key} 类型或长度不合法`);
  if (value.declarations !== undefined && (!value.declarations || typeof value.declarations !== 'object' || Array.isArray(value.declarations)
    || Object.entries(value.declarations).some(([name, code]) => !/^[A-Za-z_$][\w$]*$/.test(name) || typeof code !== 'string' || code.length > 100000))) throw new Error('候选声明补丁不合法');
  if (value.patches !== undefined) {
    if (!Array.isArray(value.patches) || !value.patches.length || value.patches.length > 50) throw new Error('批量候选 patches 不合法');
    for (const patch of value.patches) {
      if (!patch || typeof patch.key !== 'string' || Object.keys(patch).some(key => !['key', 'replacement', 'declarations'].includes(key))) throw new Error('批量补丁对象或字段不合法');
      parseCandidate(JSON.stringify({ summary: '', replacement: patch.replacement, ...(patch.declarations ? { declarations: patch.declarations } : {}) }));
      if (typeof patch.replacement !== 'string') throw new Error('每个批量补丁必须包含 replacement');
    }
  }
  return value;
}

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
    if (!response.ok) throw new Error(`模型服务返回 HTTP ${response.status}，请检查配置或稍后重试`);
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
    throw new Error('模型请求或响应解析失败；请检查兼容接口配置');
  } finally { clearTimeout(timer); signal.removeEventListener('abort', abort); }
}
export function parseCandidate(output: string): GenerationCandidate {
  const body = output.trim().replace(/^```(?:json)?\s*\n/, '').replace(/\n```$/, '');
  const value = JSON.parse(body);
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.summary !== 'string' || value.summary.length > 4000) throw new Error('候选必须返回含 summary 的 JSON 对象');
  const allowed = new Set(['summary', 'shared', 'code', 'css', 'replacement', 'declarations', 'patches']);
  if (Object.keys(value).some(key => !allowed.has(key))) throw new Error('模型返回了不支持的字段或文件写入请求');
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

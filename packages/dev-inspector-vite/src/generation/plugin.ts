import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Plugin, ViteDevServer } from 'vite';
import { createGenerationEngine } from './engine';
import type { GenerationOptions } from './types';

export function createDevInspectorGenerationPlugin(projectRoot: string, options: GenerationOptions): Plugin {
  let engine: ReturnType<typeof createGenerationEngine> | undefined;
  const token = randomBytes(32).toString('hex');
  return {
    name: 'dev-inspector-generation', apply: 'serve', enforce: 'pre',
    config() { return { server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.dev-inspector/**'] }, watch: { ignored: ['**/.dev-inspector/**', '**/*.di-generation.tmp'] } } }; },
    transform(code, id) { return engine?.transform(code, id); },
    configureServer(server) {
      engine = createGenerationEngine(projectRoot, options);
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || '/', 'http://localhost');
        if (!url.pathname.startsWith('/__dev/generation/')) return next();
        res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store');
        try {
          checkOrigin(server, req.headers);
          const pathname = url.pathname.slice('/__dev/generation/'.length);
          if (req.method === 'GET') {
            if (pathname === 'capabilities') { res.end(JSON.stringify({ ...engine!.capabilities(), token })); return; }
            if (pathname === 'connection') { res.end(JSON.stringify(engine!.connection())); return; }
            if (pathname === 'tasks') { res.end(JSON.stringify(engine!.list())); return; }
            const image = pathname.match(/^tasks\/([a-f0-9-]{36})\/image\/(before|after)-(1440|1280)$/);
            if (image) { res.setHeader('Content-Type', 'image/png'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.end(engine!.image(image[1], `${image[2]}-${image[3]}`)); return; }
            const task = pathname.match(/^tasks\/([a-f0-9-]{36})$/);
            if (task) { res.end(JSON.stringify(engine!.get(task[1]))); return; }
            throw new HttpError('接口不存在', 404);
          }
          if (req.method !== 'POST') throw new HttpError('请求方式不支持', 405);
          const supplied = req.headers['x-dev-inspector-token'];
          if (typeof supplied !== 'string' || supplied.length !== token.length || !timingSafeEqual(Buffer.from(supplied), Buffer.from(token))) throw new HttpError('会话已失效，请刷新后重试', 403);
          if (!req.headers['content-type']?.startsWith('application/json')) throw new HttpError('需要 JSON 请求', 415);
          const chunks: Buffer[] = []; let size = 0;
          for await (const chunk of req) { size += Buffer.byteLength(chunk); if (size > 256 * 1024) throw new HttpError('请求超过大小限制', 413); chunks.push(Buffer.from(chunk)); }
          let payload: unknown;
          try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError('JSON 格式错误', 400); }
          if (pathname === 'tasks') { res.end(JSON.stringify(await engine!.create(payload))); return; }
          if (pathname === 'connection') { res.end(JSON.stringify(engine!.saveConnection(payload))); return; }
          if (pathname === 'connection/test') {
            const controller = new AbortController(); res.on('close', () => controller.abort());
            res.end(JSON.stringify(await engine!.testConnection(payload, controller.signal))); return;
          }
          if (pathname === 'connection/models') {
            const controller = new AbortController(); res.on('close', () => controller.abort());
            res.end(JSON.stringify(await engine!.listModels(payload, controller.signal))); return;
          }
          if (pathname === 'connect') {
            const controller = new AbortController(); req.on('aborted', () => controller.abort());
            res.end(JSON.stringify(await engine!.connect(controller.signal))); return;
          }
          const action = pathname.match(/^tasks\/([a-f0-9-]{36})\/(cancel|apply|undo|preview)$/);
          if (!action) throw new HttpError('接口不存在', 404);
          const [, id, operation] = action;
          const result = operation === 'cancel' ? engine!.cancel(id) : operation === 'apply' ? await engine!.apply(id, payload) : operation === 'undo' ? engine!.undo(id) : await engine!.restorePreview(id);
          res.end(JSON.stringify(result));
        } catch (error) {
          res.statusCode = error instanceof HttpError ? error.status : 409;
          res.end(JSON.stringify({ error: error instanceof Error ? error.message : '设计任务处理失败' }));
        }
      });
      server.httpServer?.once('close', () => { void engine?.close(); });
    },
  };
}
class HttpError extends Error { constructor(message: string, readonly status: number) { super(message); } }
function checkOrigin(server: ViteDevServer, headers: Record<string, string | string[] | undefined>) {
  const address = server.httpServer?.address(); const port = address && typeof address !== 'string' ? address.port : server.config.server.port;
  // Both loopback names reach the same 127.0.0.1 listener; any other host or origin stays rejected.
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  const host = typeof headers.host === 'string' ? headers.host : '';
  if (!hosts.includes(host) || (headers.origin && headers.origin !== `http://${host}`) || headers['sec-fetch-site'] === 'cross-site') throw new HttpError('仅允许当前本地宿主访问', 403);
}

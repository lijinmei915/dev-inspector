import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ViteDevServer } from 'vite';
import type { GenerationOptions, GenerationCheck } from './types';
import { instrument, publicIndex } from './source';

export async function createPreview(options: GenerationOptions, files: Record<string, string | null>) {
  const { createServer } = await import('vite');
  const config = await options.previewConfig();
  const cacheDirectory = path.resolve(config.root || process.cwd(), '.dev-inspector/preview-cache', randomUUID());
  const overlay = new Map(Object.entries(files).map(([file, content]) => [path.resolve(file), content]));
  const preview = await createServer({
    ...config, configFile: false, envDir: false, cacheDir: cacheDirectory,
    define: { ...config.define, 'import.meta.env.DEV': 'false' },
    plugins: [{ name: 'dev-inspector-candidate-overlay', enforce: 'pre',
      load(id) { const file = id.split('?')[0]; if (overlay.has(file)) return /\.tsx$/.test(file) ? instrument(overlay.get(file) || '', file).code : overlay.get(file) || ''; },
      transformIndexHtml() {
        const code = files[Object.keys(files).find(file => /\.tsx$/.test(file)) || ''] || '';
        const index = publicIndex(code, options.bindings);
        const bridge = JSON.stringify({ index, rootSelector: options.target.rootSelector, parentOrigin: new URL(options.target.url, 'http://localhost').origin }).replace(/</g, '\\u003c');
        return [{ tag: 'script', injectTo: 'body', children: `(()=>{
          const {index,rootSelector,parentOrigin}=${bridge};
          let selecting=false;let highlight;let highlightTimer;
          const send=data=>parent.postMessage(data,parentOrigin);
          const locate=node=>{
            node.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
            highlight?.remove();clearTimeout(highlightTimer);
            const box=node.getBoundingClientRect();highlight=document.createElement('div');
            highlight.setAttribute('data-di-candidate-highlight','');
            Object.assign(highlight.style,{position:'fixed',pointerEvents:'none',zIndex:'2147483647',left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px',outline:'2px solid Highlight',outlineOffset:'2px'});
            document.body.appendChild(highlight);highlightTimer=setTimeout(()=>{highlight?.remove();highlight=null},1600);
          };
          addEventListener('message',e=>{
            if(e.source!==parent||e.origin!==parentOrigin)return;
            if(e.data?.type==='di-generation-select'){selecting=!!e.data.enabled;return}
            if(e.data?.type!=='di-generation-locate')return;
            const roots=document.querySelectorAll(rootSelector);if(roots.length!==1)return;const root=roots[0];
            if(e.data.scope==='page'){
              if(e.data.revision!==index.revision)return;locate(root);
              if(e.data.select===true){selecting=true;send({type:'di-generation-selection',scope:'page',revision:index.revision})}return;
            }
            const s=e.data.selection;if(!s||s.revision!==index.revision||typeof s.selector!=='string')return;
            const known=index.nodes.some(n=>n.id===s.nodeId&&n.selector===s.selector)||index.bindings.some(b=>b.nodeId===s.nodeId&&b.selector===s.selector);if(!known)return;
            let nodes;try{nodes=document.querySelectorAll(s.selector)}catch{return}
            if(nodes.length!==1||!(nodes[0]===root||root.contains(nodes[0])))return;locate(nodes[0]);
            if(e.data.select===true){selecting=true;send({type:'di-generation-selection',selection:s})}
          });
          document.addEventListener('click',e=>{
            if(!selecting)return;let n=e.target;let bound=n;
            while(bound&&bound!==document.body){
              const b=index.bindings.find(a=>bound.matches(a.selector)&&(bound===e.target||a.selector!==rootSelector));
              if(b){if(!b.nodeId||document.querySelectorAll(b.selector).length!==1)return;e.preventDefault();e.stopImmediatePropagation();send({type:'di-generation-selection',selection:{nodeId:b.nodeId,selector:b.selector,label:b.label,revision:index.revision}});return}
              bound=bound.parentElement;
            }
            while(n&&n!==document.body){
              const hit=index.bindings.find(b=>b.nodeId&&n.matches(b.selector)&&document.querySelectorAll(b.selector).length===1);
              const native=index.nodes.find(a=>n.getAttribute('data-di-source')===a.id&&n.getAttribute('data-di-source-revision')===index.revision);
              if(native&&document.querySelectorAll(native.selector).length!==1)return;
              if(hit||native){e.preventDefault();e.stopImmediatePropagation();const a=hit?{nodeId:hit.nodeId,selector:hit.selector,label:hit.label}:{nodeId:native.id,selector:native.selector,label:native.label};send({type:'di-generation-selection',selection:{...a,revision:index.revision}});return}
              if(n.hasAttribute('data-component')||n.hasAttribute('data-slot'))return;n=n.parentElement;
            }
          },true);
        })()` }];
      },
      configureServer(server) { server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/__dev/')) { res.statusCode = 404; res.end(); return; }
        res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'");
        next();
      }); },
    }, ...(config.plugins || [])],
    server: { ...config.server, host: '127.0.0.1', port: 0, strictPort: false, hmr: false, cors: false,
      fs: { ...config.server?.fs, deny: [...(config.server?.fs?.deny || ['.env', '.env.*', '*.{crt,pem}', '**/.git/**']), '**/.dev-inspector/**'] },
      watch: { ...config.server?.watch, ignored: ['**/.dev-inspector/**'] } },
  });
  const close = preview.close.bind(preview);
  preview.close = async () => { try { await close(); } finally { fs.rmSync(cacheDirectory, { recursive: true, force: true }); } };
  try {
    await preview.listen();
    const target = [...overlay.keys()].find(file => /\.tsx$/.test(file));
    if (target) {
      const relative = path.relative(path.resolve(config.root || process.cwd()), target);
      const sourceUrl = relative.startsWith('..') ? `/@fs/${target}` : `/${relative.split(path.sep).join('/')}`;
      // Scan the candidate graph before the first browser load, rather than the on-disk baseline.
      await preview.transformRequest(sourceUrl);
      if (typeof preview.waitForRequestsIdle !== 'function') throw new Error('当前 Vite 不支持候选依赖预热；请使用已验证的试点 Vite 版本');
      await preview.waitForRequestsIdle();
    }
  } catch (error) { await preview.close(); throw error; }
  const address = preview.httpServer?.address();
  if (!address || typeof address === 'string') { await preview.close(); throw new Error('候选预览服务未启动'); }
  return { server: preview, url: `http://127.0.0.1:${address.port}${new URL(options.target.url, 'http://localhost').pathname}` };
}

export async function typecheckFiles(root: string, files: Record<string, string | null>, options: GenerationOptions, impact?: { pages: string[] }) {
  const ts = (await import('typescript')).default;
  const configFile = ts.findConfigFile(root, ts.sys.fileExists, 'tsconfig.json');
  const config = configFile ? ts.readConfigFile(configFile, ts.sys.readFile).config : {};
  const parsed = ts.parseJsonConfigFileContent(config, ts.sys, root);
  const compilerOptions = { ...parsed.options, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, skipLibCheck: true, noEmit: true, ...options.compilerOptions };
  const host = ts.createCompilerHost(compilerOptions);
  const oldRead = host.readFile.bind(host); const oldExists = host.fileExists.bind(host);
  host.readFile = file => Object.prototype.hasOwnProperty.call(files, path.resolve(file)) ? files[path.resolve(file)] ?? undefined : oldRead(file);
  host.fileExists = file => Object.prototype.hasOwnProperty.call(files, path.resolve(file)) ? files[path.resolve(file)] !== null : oldExists(file);
  const pages = impact?.pages.map(page => path.resolve(root, page)) || [];
  const program = ts.createProgram([...Object.keys(files).filter(file => /\.tsx?$/.test(file)), ...pages], compilerOptions, host);
  // Impact mode reports each affected page file on its own; the shared candidate itself is checked first.
  const diagnostics = impact ? [...new Set(pages)].flatMap(page => { const source = program.getSourceFile(page); return source ? [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)] : []; }) : ts.getPreEmitDiagnostics(program);
  if (impact) {
    const failed = [...new Set(diagnostics.map(item => item.file ? path.relative(root, item.file.fileName) : ''))].filter(Boolean);
    const first = diagnostics[0];
    return { name: '受影响页面类型检查', required: true, status: !pages.length ? 'not_run' : diagnostics.length ? 'failed' : 'passed',
      detail: !pages.length ? '未能统计受影响页面文件（宿主未登记页面目录，或没有页面引用该共享文件），不能应用。'
        : diagnostics.length ? `未通过 ${failed.length} / ${pages.length} 个页面文件：${failed.join('、')}\n首条错误：${first.file ? path.relative(root, first.file.fileName) : ''}: ${ts.flattenDiagnosticMessageText(first.messageText, '\n')}`
        : `${pages.length} 个受影响页面文件全部通过：${impact.pages.join('、')}` } as GenerationCheck;
  }
  const details = diagnostics.slice(0, 20).map(item => `${item.file ? path.relative(root, item.file.fileName) : ''}: ${ts.flattenDiagnosticMessageText(item.messageText, '\n')}`).join('\n');
  return { name: '候选 TypeScript 检查', required: true, status: diagnostics.length ? 'failed' : 'passed', detail: details || '独立编译候选及其真实导入，未写入正式源码。' } as GenerationCheck;
}

export async function closePreviews(previews: Map<string, { server: ViteDevServer }>) {
  await Promise.allSettled([...previews.values()].map(item => item.server.close())); previews.clear();
}
export function writeEvidence(directory: string, name: string, value: unknown) {
  fs.mkdirSync(directory, { recursive: true }); fs.writeFileSync(path.join(directory, name), JSON.stringify(value, null, 2));
}

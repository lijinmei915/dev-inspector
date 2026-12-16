import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DemoApp } from './DemoApp';
import './demo.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DemoApp />
  </StrictMode>,
);

// Inspector 只在 dev 挂载；生产构建与候选预览（DEV=false）都不包含检查器。
if (import.meta.env.DEV) {
  void Promise.all([
    import('@lijinmei-810/dev-inspector'),
    import('@lijinmei-810/dev-inspector/style.css'),
    import('./dev-inspector.config'),
  ]).then(([{ mountDevInspector },, { default: config }]) => mountDevInspector(config));
}
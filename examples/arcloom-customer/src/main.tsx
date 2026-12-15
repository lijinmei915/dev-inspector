import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { deriveThemeSeedVariables } from '@/lib/theme-derivation';
import 'virtual:arcloom-pilot.css';
import { CustomerListPage } from './pages/customer-list';

// The project chooses the existing demo's brand through Arcloom's theme API.
// The source theme and Inspector theme are not edited.
for (const [name, value] of Object.entries(deriveThemeSeedVariables('#6d5dfc'))) {
  document.documentElement.style.setProperty(name, value);
}

createRoot(document.getElementById('root')!).render(<StrictMode><CustomerListPage /></StrictMode>);

if (import.meta.env.DEV) {
  void Promise.all([
    import('@lijinmei-810/dev-inspector'),
    import('@lijinmei-810/dev-inspector/style.css'),
    import('./dev-inspector.config'),
  ]).then(([{ mountDevInspector },, { default: config }]) => mountDevInspector(config));
}

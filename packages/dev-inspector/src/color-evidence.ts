import { normalizeColor, resolveColorReference, selectorPriority } from './color-model';
import type { ReferenceCandidate } from './color-model';

const properties = ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'];
const authored = (style: CSSStyleDeclaration, prop: string): ReferenceCandidate | undefined => {
  const shorthand = prop === 'background-color' ? 'background' : prop.startsWith('border-') ? 'border' : '';
  let value = style.getPropertyValue(prop) || (shorthand && style.getPropertyValue(shorthand));
  if (value && prop.startsWith('border-')) {
    const refs = [...value.matchAll(/var\(\s*(--[\w-]+)(?:\s*,[^)]+)?\)/g)];
    // A border shorthand's single color reference is distinct from width/style.
    if (refs.length === 1 && !/^var\(/.test(value)) value = refs[0][0];
  }
  return value ? { value: value.trim(), important: style.getPropertyPriority(prop) === 'important' || (!!shorthand && style.getPropertyPriority(shorthand) === 'important') } : undefined;
};

export function createColorEvidence(doc: Document, insideInspector: (el: Element) => boolean) {
  const rules: CSSStyleRule[] = [];
  let uncertain = false;
  const walk = (list: CSSRuleList) => {
    for (const rule of Array.from(list)) {
      if (rule instanceof CSSStyleRule) {
        if (properties.some(prop => authored(rule.style, prop))) rules.push(rule);
      } else if (rule instanceof CSSMediaRule) {
        if (matchMedia(rule.conditionText).matches) walk(rule.cssRules);
      } else if (rule instanceof CSSSupportsRule) {
        if (CSS.supports(rule.conditionText)) walk(rule.cssRules);
      } else if (rule instanceof CSSImportRule) {
        try { if (rule.styleSheet && (!rule.media.mediaText || matchMedia(rule.media.mediaText).matches)) walk(rule.styleSheet.cssRules); } catch { uncertain = true; }
      } else if ('cssRules' in rule) uncertain = true;
    }
  };
  for (const sheet of Array.from(doc.styleSheets)) {
    if (sheet.disabled || (sheet.media.mediaText && !matchMedia(sheet.media.mediaText).matches)) continue;
    try { walk(sheet.cssRules); } catch { uncertain = true; }
  }
  const matching = new WeakMap<Element, CSSStyleRule[]>();
  const binding = (el: Element, prop: string): { token: string | null; known: boolean; potentialTokens?: string[] } => {
    let matched = matching.get(el);
    if (!matched) {
      matched = rules.filter(rule => { try { return el.matches(rule.selectorText); } catch { return false; } });
      matching.set(el, matched);
    }
    const candidates = matched.flatMap(rule => {
      const declaration = authored(rule.style, prop);
      if (!declaration) return [];
      const priorities = rule.selectorText.split(',').filter(selector => { try { return el.matches(selector); } catch { return false; } }).map(selectorPriority);
      const priority = priorities.length && priorities.every(p => p) ? priorities.reduce<number[]>((best, p) => (p!.map((v, i) => v - best[i]).find(v => v !== 0) || 0) > 0 ? p! : best, [0, 0, 0]) : undefined;
      return [{ ...declaration, priority }];
    });
    const inline = el instanceof HTMLElement || el instanceof SVGElement ? authored(el.style, prop) : undefined;
    if (!candidates.length && !inline && prop === 'color' && el.parentElement) return binding(el.parentElement, prop);
    const result = resolveColorReference(candidates, inline, uncertain);
    const potentialTokens = !result.known ? [...new Set([...candidates, ...(inline ? [inline] : [])].flatMap(c => [...c.value.matchAll(/var\(\s*(--[\w-]+)/g)].map(m => m[1])))] : [];
    return { ...result, potentialTokens };
  };
  let index: Map<string, { targets: Set<Element>; unknown: boolean }> | null = null;
  const usage = (token: string, origin: 'project' | 'inspector', backgroundOnly = false): Element[] | null => {
    if (!index) {
      index = new Map();
      for (const el of [doc.body, ...Array.from(doc.body.querySelectorAll('*'))]) {
        if (!el || el.closest('[data-di-library-sample]')) continue;
        const scope = insideInspector(el) ? 'inspector' : 'project';
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility !== 'visible' || !el.getClientRects().length) continue;
        for (const prop of properties) {
          const ref = binding(el, prop);
          const actual = normalizeColor(cs.getPropertyValue(prop));
          const expected = ref.token ? normalizeColor(cs.getPropertyValue(ref.token)) : '';
          if (ref.token && actual === expected) {
            const key = `${scope}:${prop}:${ref.token}`;
            const item = index.get(key) || { targets: new Set<Element>(), unknown: false };
            item.targets.add(el); index.set(key, item);
          }
          if (!ref.known || (ref.token && actual !== expected)) {
            const key = `${scope}:${prop}:unknown:${normalizeColor(cs.getPropertyValue(prop))}`;
            index.set(key, { targets: new Set(), unknown: true });
            for (const token of [...(ref.potentialTokens || []), ...(ref.token ? [ref.token] : [])]) {
              index.set(`${scope}:${prop}:unknown-token:${token}`, { targets: new Set(), unknown: true });
            }
          }
        }
      }
    }
    const value = normalizeColor(getComputedStyle(origin === 'project' ? doc.documentElement : doc.querySelector('.di-panel') || doc.documentElement).getPropertyValue(token));
    const props = backgroundOnly ? ['background-color'] : properties;
    if (uncertain || props.some(prop => index!.has(`${origin}:${prop}:unknown:${value}`) || index!.has(`${origin}:${prop}:unknown-token:${token}`))) return null;
    return [...new Set(props.flatMap(prop => [...(index!.get(`${origin}:${prop}:${token}`)?.targets || [])]))];
  };
  return { binding, usage };
}

export function discoverUnboundBackgrounds(doc: Document) {
  const assets = new Map<string, { value: string; selectors: string[]; origin: 'project' | 'inspector' }>();
  const walk = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) {
        const value = rule.style.getPropertyValue('background') || rule.style.getPropertyValue('background-color') || rule.style.getPropertyValue('background-image');
        if (!value || /^var\(/.test(value.trim()) || (value.includes('var(') && !/gradient\(|url\(/i.test(value)) || ['none', 'initial', 'inherit', 'unset', 'revert'].includes(value.trim())) continue;
        const origin = /\.di-|dev-inspector/.test(rule.selectorText) ? 'inspector' : 'project';
        const normalized = CSS.supports('color', value) ? normalizeColor(value) : value.trim();
        const key = `${origin}:${normalized}`;
        const item = assets.get(key) || { value: normalized, selectors: [], origin };
        if (item.selectors.length < 4) item.selectors.push(rule.selectorText);
        assets.set(key, item);
      } else if ('cssRules' in rule) { try { walk((rule as CSSGroupingRule).cssRules); } catch { /* no invented entries */ } }
    }
  };
  for (const sheet of Array.from(doc.styleSheets)) { try { walk(sheet.cssRules); } catch { /* unavailable */ } }
  // Inline and dynamically inserted business backgrounds are also unbound assets.
  for (const el of [doc.body, ...Array.from(doc.body.querySelectorAll('[style]'))]) {
    if (!el || !(el instanceof HTMLElement) || el.closest('.di-panel,.di-label,.di-style-overlay,.di-trigger')) continue;
    const value = el.style.background || el.style.backgroundColor || el.style.backgroundImage;
    if (!value || value.includes('var(')) continue;
    const normalized = CSS.supports('color', value) ? normalizeColor(value) : value.trim(), key = `project:${normalized}`;
    if (!assets.has(key)) assets.set(key, { value: normalized, selectors: [el.id ? `#${el.id}` : el.tagName.toLowerCase()], origin: 'project' });
  }
  return [...assets.values()];
}

export function scanProjectColorTokens(doc: Document): Array<{ token: string; value: string }> {
  const names = new Set<string>();
  const walk = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule && rule.selectorText.split(',').some(s => s.trim() === ':root' || s.trim() === 'html')) {
        for (const prop of Array.from(rule.style)) if (prop.startsWith('--') && !prop.startsWith('--di-')) names.add(prop);
      } else if (rule instanceof CSSMediaRule) { if (matchMedia(rule.conditionText).matches) walk(rule.cssRules); }
      else if (rule instanceof CSSSupportsRule) { if (CSS.supports(rule.conditionText)) walk(rule.cssRules); }
    }
  };
  for (const sheet of Array.from(doc.styleSheets)) { try { walk(sheet.cssRules); } catch { /* Unreadable sources are not invented. */ } }
  for (const prop of Array.from(doc.documentElement.style)) if (prop.startsWith('--') && !prop.startsWith('--di-')) names.add(prop);
  const style = getComputedStyle(doc.documentElement);
  return [...names].map(token => ({ token, value: style.getPropertyValue(token).trim() })).filter(item => item.value && CSS.supports('color', item.value));
}

export function scanBackgroundReferences(doc: Document): Set<string> {
  const tokens = new Set<string>();
  const walk = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule && !/\.di-|dev-inspector/.test(rule.selectorText)) {
        const value = rule.style.getPropertyValue('background') || rule.style.getPropertyValue('background-color') || rule.style.getPropertyValue('background-image');
        for (const [, token] of value.matchAll(/var\(\s*(--[\w-]+)/g)) tokens.add(token);
      } else if ('cssRules' in rule) { try { walk((rule as CSSGroupingRule).cssRules); } catch { /* unknown */ } }
    }
  };
  for (const sheet of Array.from(doc.styleSheets)) { try { walk(sheet.cssRules); } catch { /* unknown */ } }
  for (const el of [doc.body, ...Array.from(doc.body.querySelectorAll('[style]'))]) {
    if (!(el instanceof HTMLElement) || el.closest('.di-panel,.di-trigger,.di-label,.di-style-overlay')) continue;
    for (const [, token] of (el.style.background || el.style.backgroundColor || '').matchAll(/var\(\s*(--[\w-]+)/g)) tokens.add(token);
  }
  return tokens;
}

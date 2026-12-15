import type { PaletteGroup } from './config';

// A color's alpha is part of its identity. Keep the old opaque #rrggbb format.
export function normalizeColor(value: string): string {
  const raw = value.trim();
  const lower = raw.toLowerCase();
  if (lower === 'transparent') return 'transparent';
  if (/^#[\da-f]{3,4}$/i.test(raw)) return normalizeColor('#' + [...lower.slice(1)].map(c => c + c).join(''));
  if (/^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(raw)) {
    if (raw.length === 7) return lower;
    return rgba([0, 2, 4].map(i => parseInt(raw.slice(1 + i, 3 + i), 16)), parseInt(raw.slice(7), 16) / 255);
  }
  const match = raw.match(/^rgba?\(([^)]+)\)$/i);
  if (match) {
    const parts = match[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length !== 3 && parts.length !== 4) return raw;
    const rgb = parts.slice(0, 3).map(v => Number.parseFloat(v) * (v.endsWith('%') ? 2.55 : 1));
    const alpha = parts[3] === undefined ? 1 : Number.parseFloat(parts[3]) / (parts[3].endsWith('%') ? 100 : 1);
    if ([...rgb, alpha].every(Number.isFinite)) return rgba(rgb, alpha);
  }
  return raw;
}

function rgba(rgb: number[], alpha: number) {
  const channels = rgb.map(v => Math.round(Math.max(0, Math.min(255, v))));
  const a = Number(Math.max(0, Math.min(1, alpha)).toFixed(6));
  if (a === 0) return 'transparent';
  if (a === 1) return '#' + channels.map(v => v.toString(16).padStart(2, '0')).join('');
  return `rgba(${channels.join(', ')}, ${a})`;
}

export type ColorRole = {
  token: string;
  label: string;
  value: string;
  usage: string;
  group: string;
};

// Stable identifiers, rather than equal values, define role identity.
export function buildColorRoles(palette: PaletteGroup[], labels: Record<string, string>, discovered: Array<{ token: string; value: string }> = []): ColorRole[] {
  const roles = new Map<string, ColorRole>();
  for (const group of palette) for (const color of group.colors) {
    if (!color.token || roles.has(color.token)) continue;
    roles.set(color.token, { token: color.token, label: labels[color.token] || color.label || color.token, value: discovered.find(item => item.token === color.token)?.value || color.val, usage: color.usage || `${group.group} / ${labels[color.token] || color.label}`, group: group.group });
  }
  for (const color of discovered) if (!roles.has(color.token)) {
    roles.set(color.token, { ...color, label: labels[color.token] || color.token, usage: labels[color.token] || '未登记中文用途', group: '项目变量' });
  }
  return [...roles.values()];
}

export function resolveRoleLabel(value: string, roles: ColorRole[], binding: string | null, resolve: (value: string) => string = normalizeColor) {
  const normalized = resolve(value);
  const explicit = value.trim().match(/^var\(\s*(--[\w-]+)/)?.[1] || binding;
  const role = explicit ? roles.find(role => role.token === explicit && resolve(role.value) === normalized) : null;
  return role ? { role, candidates: [] } : { role: null, candidates: roles.filter(role => resolve(role.value) === normalized) };
}

export type ReferenceCandidate = { value: string; important: boolean; priority?: number[] };

export function selectorPriority(selector: string): number[] | null {
  // Functional selectors, nesting, namespaces and escapes require a full parser.
  if (/[()\\&|]/.test(selector)) return null;
  const attrs = selector.match(/\[[^\]]*\]/g)?.length || 0;
  const plain = selector.replace(/\[[^\]]*\]/g, '');
  return [
    plain.match(/#[\w-]+/g)?.length || 0,
    attrs + (plain.match(/\.[\w-]+|(?<!:):[\w-]+/g)?.length || 0),
    (plain.match(/(^|[\s>+~])[a-z][\w-]*/gi)?.length || 0) + (plain.match(/::[\w-]+/g)?.length || 0),
  ];
}

// Deliberately conservative: unsupported/competing declarations are unknown,
// not a guessed winner from stylesheet order or equal computed colors.
export function resolveColorReference(candidates: ReferenceCandidate[], inline?: ReferenceCandidate, uncertain = false): { token: string | null; known: boolean } {
  if (uncertain) return { token: null, known: false };
  const important = candidates.filter(c => c.important);
  const relevant = inline && (inline.important || !important.length) ? [inline] : important.length ? important : candidates;
  let values = [...new Set(relevant.map(c => c.value.trim()))];
  if (values.length > 1 && relevant.every(c => c.priority)) {
    let winner = relevant[0];
    for (const candidate of relevant.slice(1)) {
      const delta = candidate.priority!.map((value, i) => value - winner.priority![i]).find(n => n !== 0) || 0;
      if (delta >= 0) winner = candidate;
    }
    values = [winner.value.trim()];
  }
  if (values.length !== 1) return { token: null, known: values.length === 0 };
  const token = values[0].match(/^var\(\s*(--[\w-]+)(?:\s*,[\s\S]+)?\s*\)$/)?.[1];
  return { token: token || null, known: !!token || !values[0].includes('var(') };
}

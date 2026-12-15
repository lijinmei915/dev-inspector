import { normalizeColor } from './color-model';
import {
  BUTTON_VARIANT_CLASS_BY_KEY,
  BUTTON_VARIANT_CLASS_NAMES,
  getClasses,
  getComponentClasses,
} from './component-identity';
import type { BadgeStatusKey, ButtonVariantKey, CardVariantKey } from './component-identity';
import type { ComponentCapability, ComponentTextSlotDefinition } from './capabilities';

export type ButtonSizeKey = 's' | 'm' | 'l';
export type IconColorKey = 'default' | 'muted' | 'brand' | 'success' | 'warning' | 'danger';

export function getComponentSlotElement(root: Element, slot: ComponentTextSlotDefinition): Element | null {
  try {
    return root.querySelector(slot.selector);
  } catch {
    return null;
  }
}

export function getComponentSlotValues(root: Element, slots: ComponentTextSlotDefinition[] = []): Record<string, string> {
  return Object.fromEntries(slots.map(slot => [
    slot.key,
    (getComponentSlotElement(root, slot)?.textContent ?? '').trim(),
  ]));
}

export const BUTTON_VARIANT_OPTIONS: { key: ButtonVariantKey; label: string }[] = [
  { key: 'primary', label: '主按钮' },
  { key: 'secondary', label: '次按钮' },
  { key: 'ghost', label: '幽灵' },
  { key: 'text', label: '文字' },
];

export const BUTTON_SIZE_OPTIONS: { key: ButtonSizeKey; label: string; minHeight: string; padding: string; fontSize: string }[] = [
  { key: 's', label: 'S', minHeight: '34px', padding: '0 16px', fontSize: '13px' },
  { key: 'm', label: 'M', minHeight: '42px', padding: '0 24px', fontSize: '14px' },
  { key: 'l', label: 'L', minHeight: '48px', padding: '0 28px', fontSize: '15px' },
];

export function normalizeButtonVariant(variant: string): ButtonVariantKey {
  return BUTTON_VARIANT_OPTIONS.some(option => option.key === variant)
    ? variant as ButtonVariantKey
    : 'secondary';
}

export function getButtonVariantClass(el: Element): string {
  const classes = getClasses(el);
  return classes.find(className => BUTTON_VARIANT_CLASS_NAMES.has(className))
    ?? classes.find(className => /(button|btn)/i.test(className) && /primary|secondary|ghost|text|outline/i.test(className))
    ?? '';
}

export function setButtonVariantOnTargets(targets: Element[], variant: ButtonVariantKey, restoreClass?: string) {
  targets.forEach(target => {
    const el = target as HTMLElement;
    Array.from(el.classList).forEach(className => {
      const isKnownVariant = BUTTON_VARIANT_CLASS_NAMES.has(className);
      const isButtonVariant = /(button|btn)/i.test(className) && /primary|secondary|ghost|text|outline/i.test(className);
      if (isKnownVariant || isButtonVariant) el.classList.remove(className);
    });
    const nextClass = restoreClass === undefined ? BUTTON_VARIANT_CLASS_BY_KEY[variant] : restoreClass;
    if (nextClass) el.classList.add(nextClass);
  });
}

export function inferButtonSize(el: Element): ButtonSizeKey {
  const height = Number.parseFloat(getComputedStyle(el).height);
  if (height <= 36) return 's';
  if (height <= 44) return 'm';
  return 'l';
}

export function getButtonSizeOption(size: ButtonSizeKey) {
  return BUTTON_SIZE_OPTIONS.find(option => option.key === size) ?? BUTTON_SIZE_OPTIONS[1];
}

export function setButtonSizeOnTargets(targets: Element[], size: ButtonSizeKey) {
  const option = getButtonSizeOption(size);
  targets.forEach(target => {
    const el = target as HTMLElement;
    el.style.setProperty('min-height', option.minHeight);
    el.style.setProperty('padding', option.padding);
    el.style.setProperty('font-size', option.fontSize);
  });
}

export function clearButtonSizeOnTargets(targets: Element[]) {
  targets.forEach(target => {
    const el = target as HTMLElement;
    el.style.removeProperty('min-height');
    el.style.removeProperty('padding');
    el.style.removeProperty('font-size');
  });
}

export const ICON_SIZE_OPTIONS: { key: ButtonSizeKey; label: string; size: string }[] = [
  { key: 's', label: 'S', size: '16px' },
  { key: 'm', label: 'M', size: '20px' },
  { key: 'l', label: 'L', size: '24px' },
];

export const ICON_COLOR_OPTIONS: { key: IconColorKey; label: string; value: string }[] = [
  { key: 'default', label: '默认', value: 'var(--color-text-default, #334155)' },
  { key: 'muted', label: '弱化', value: 'var(--color-text-muted, #64748b)' },
  { key: 'brand', label: '品牌', value: 'var(--color-brand-primary, #6d5dfc)' },
  { key: 'success', label: '成功', value: 'var(--color-success, #10a56f)' },
  { key: 'warning', label: '警告', value: 'var(--color-warning, #f59e0b)' },
  { key: 'danger', label: '危险', value: 'var(--color-danger, #ef4444)' },
];

export function inferIconSize(el: Element): ButtonSizeKey {
  const cs = getComputedStyle(el);
  const size = Number.parseFloat(cs.width || cs.height);
  if (size <= 17) return 's';
  if (size <= 21) return 'm';
  return 'l';
}

export function inferIconColor(el: Element): IconColorKey {
  const color = normalizeColor(getComputedStyle(el).color);
  if (color === '#64748b') return 'muted';
  if (color === '#6d5dfc' || color === '#7c3aed') return 'brand';
  if (color === '#10a56f' || color === '#16a34a') return 'success';
  if (color === '#f59e0b' || color === '#d97706') return 'warning';
  if (color === '#ef4444' || color === '#dc2626') return 'danger';
  return 'default';
}

export function setIconSizeOnTargets(targets: Element[], size: ButtonSizeKey) {
  const option = ICON_SIZE_OPTIONS.find(item => item.key === size) ?? ICON_SIZE_OPTIONS[1];
  targets.forEach(target => {
    const el = target as HTMLElement;
    el.style.setProperty('width', option.size);
    el.style.setProperty('height', option.size);
  });
}

export function clearIconSizeOnTargets(targets: Element[]) {
  targets.forEach(target => {
    const el = target as HTMLElement;
    el.style.removeProperty('width');
    el.style.removeProperty('height');
  });
}

export function setIconColorOnTargets(targets: Element[], color: IconColorKey) {
  const option = ICON_COLOR_OPTIONS.find(item => item.key === color) ?? ICON_COLOR_OPTIONS[0];
  targets.forEach(target => (target as HTMLElement).style.setProperty('color', option.value));
}

export function clearIconColorOnTargets(targets: Element[]) {
  targets.forEach(target => (target as HTMLElement).style.removeProperty('color'));
}

export const BADGE_STATUS_OPTIONS: { key: BadgeStatusKey; label: string }[] = [
  { key: 'default', label: '默认' },
  { key: 'progress', label: '进行中' },
  { key: 'success', label: '成功' },
  { key: 'warning', label: '警告' },
  { key: 'danger', label: '危险' },
];

export const BADGE_STATUS_CLASS_BY_KEY: Record<BadgeStatusKey, string> = {
  default: '',
  progress: 'status-badge--progress',
  success: 'status-badge--done',
  warning: 'status-badge--warning',
  danger: 'status-badge--danger',
};

export const BADGE_STATUS_CLASS_NAMES = new Set([
  ...Object.values(BADGE_STATUS_CLASS_BY_KEY).filter(Boolean),
  'badge--default',
  'badge--progress',
  'badge--success',
  'badge--warning',
  'badge--danger',
  'tag--default',
  'tag--progress',
  'tag--success',
  'tag--warning',
  'tag--danger',
  'chip--default',
  'chip--progress',
  'chip--success',
  'chip--warning',
  'chip--danger',
]);

export const BADGE_SIZE_OPTIONS: { key: ButtonSizeKey; label: string; minHeight: string; padding: string; fontSize: string }[] = [
  { key: 's', label: 'S', minHeight: '20px', padding: '0 8px', fontSize: '11px' },
  { key: 'm', label: 'M', minHeight: '24px', padding: '0 12px', fontSize: '12px' },
  { key: 'l', label: 'L', minHeight: '28px', padding: '0 14px', fontSize: '13px' },
];

export function getBadgeStatusClass(el: Element): string {
  const classes = getClasses(el);
  return classes.find(className => BADGE_STATUS_CLASS_NAMES.has(className)) ?? '';
}

export function setBadgeStatusOnTargets(targets: Element[], status: BadgeStatusKey, restoreClass?: string) {
  targets.forEach(target => {
    const el = target as HTMLElement;
    Array.from(el.classList).forEach(className => {
      const isKnownStatus = BADGE_STATUS_CLASS_NAMES.has(className);
      const isBadgeStatus = /(badge|tag|chip)/i.test(className) && /(default|progress|processing|info|done|success|complete|completed|warning|warn|danger|error|destructive)/i.test(className);
      if (isKnownStatus || isBadgeStatus) el.classList.remove(className);
    });
    const nextClass = restoreClass === undefined ? BADGE_STATUS_CLASS_BY_KEY[status] : restoreClass;
    if (nextClass) el.classList.add(nextClass);
  });
}

export function inferBadgeSize(el: Element): ButtonSizeKey {
  const height = Number.parseFloat(getComputedStyle(el).height);
  if (height <= 22) return 's';
  if (height <= 26) return 'm';
  return 'l';
}

export function setBadgeSizeOnTargets(targets: Element[], size: ButtonSizeKey) {
  const option = BADGE_SIZE_OPTIONS.find(item => item.key === size) ?? BADGE_SIZE_OPTIONS[1];
  targets.forEach(target => {
    const el = target as HTMLElement;
    el.style.setProperty('min-height', option.minHeight);
    el.style.setProperty('padding', option.padding);
    el.style.setProperty('font-size', option.fontSize);
  });
}

export function clearBadgeSizeOnTargets(targets: Element[]) {
  targets.forEach(target => {
    const el = target as HTMLElement;
    el.style.removeProperty('min-height');
    el.style.removeProperty('padding');
    el.style.removeProperty('font-size');
  });
}

export const CARD_VARIANT_OPTIONS: { key: CardVariantKey; label: string; modifier?: string }[] = [
  { key: 'default', label: '默认' },
  { key: 'compact', label: '紧凑', modifier: 'compact' },
  { key: 'floating', label: '浮起', modifier: 'floating' },
  { key: 'emphasis', label: '强调', modifier: 'emphasis' },
];

export function getCardDisplayLabel(variant: string): string {
  return CARD_VARIANT_OPTIONS.find(option => option.key === variant)?.label ?? variant;
}

export function getCardVariantClass(el: Element): string {
  return getClasses(el).find(className => (
    /card/i.test(className)
    && /--(compact|floating|emphasis)$/i.test(className)
  )) ?? '';
}

export function getCardBaseClass(el: Element): string {
  return getComponentClasses(el).find(className => /card/i.test(className) && !className.includes('--'))
    ?? 'card';
}

export function setCardVariantOnTargets(targets: Element[], variant: CardVariantKey, restoreClass?: string) {
  targets.forEach(target => {
    const el = target as HTMLElement;
    Array.from(el.classList).forEach(className => {
      if (/card/i.test(className) && /--(compact|floating|emphasis)$/i.test(className)) {
        el.classList.remove(className);
      }
    });

    const nextClass = restoreClass === undefined
      ? CARD_VARIANT_OPTIONS.find(option => option.key === variant)?.modifier
      : restoreClass;
    if (nextClass && restoreClass === undefined) {
      el.classList.add(`${getCardBaseClass(el)}--${nextClass}`);
    } else if (nextClass) {
      el.classList.add(nextClass);
    }
  });
}

export function getComponentSizeControlOptions(capability: ComponentCapability | null): { key: ButtonSizeKey; label: string; title: string }[] {
  if (capability?.sizeKind === 'icon') {
    return ICON_SIZE_OPTIONS.map(option => ({ key: option.key, label: option.label, title: `${option.label} · ${option.size}` }));
  }
  if (capability?.sizeKind === 'badge') {
    return BADGE_SIZE_OPTIONS.map(option => ({ key: option.key, label: option.label, title: `${option.label} · ${option.minHeight}` }));
  }
  return BUTTON_SIZE_OPTIONS.map(option => ({ key: option.key, label: option.label, title: `${option.label} · ${option.minHeight}` }));
}

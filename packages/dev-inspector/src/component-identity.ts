export function getClasses(el: Element): string[] {
  return Array.from(el.classList).filter(c => !c.startsWith('di-'));
}

export const STATE_CLASS_NAMES = new Set([
  'active', 'selected', 'current', 'open', 'expanded', 'collapsed',
  'disabled', 'enabled', 'checked', 'focus', 'focused', 'hover', 'pressed',
  'loading', 'error', 'success', 'warning',
]);

export function isStateClass(className: string): boolean {
  return STATE_CLASS_NAMES.has(className)
    || className.startsWith('is-')
    || className.startsWith('has-')
    || className.startsWith('state-')
    || className.endsWith('--active')
    || className.endsWith('--selected')
    || className.endsWith('--current')
    || className.endsWith('--open')
    || className.endsWith('--disabled');
}

export function getPrimitiveClasses(el: Element): string[] {
  const classes = getClasses(el);
  if (el.tagName.toLowerCase() === 'svg' && classes.includes('lucide')) {
    return ['lucide'];
  }
  return [];
}

export function getComponentClasses(el: Element): string[] {
  const primitiveClasses = getPrimitiveClasses(el);
  if (primitiveClasses.length) return primitiveClasses;

  const classes = getClasses(el);
  const cardBaseClass = classes.find(className =>
    isCardRootClass(className)
    && !className.includes('--'),
  );
  if (cardBaseClass) return [cardBaseClass];

  const badgeBaseClass = classes.find(className =>
    /(^|[-_])(badge|tag|chip)([-_]|$)/i.test(className)
    && !className.includes('--')
    && !/(default|progress|processing|info|done|success|complete|completed|warning|warn|danger|error|destructive)/i.test(className),
  );
  if (badgeBaseClass) return [badgeBaseClass];

  const componentClasses = classes.filter(c =>
    !isStateClass(c)
    && !/^lucide(-|$)/.test(c)
  );
  return componentClasses.length ? componentClasses : classes;
}

export function getStateClasses(el: Element): string[] {
  return getClasses(el).filter(c => !/^lucide(-|$)/.test(c));
}

export const CARD_ROOT_CLASS_NAMES = new Set(['task-card']);

export function getRegisteredComponentType(el: Element): string {
  return (el.getAttribute('data-component') || '').trim();
}

const TABLE_TAGS = new Set(['table', 'caption', 'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td']);
const TABLE_ROLES = new Set(['table', 'grid', 'treegrid', 'rowgroup', 'row', 'cell', 'gridcell', 'columnheader', 'rowheader']);
export function isTableStructure(el: Element): boolean {
  return TABLE_TAGS.has(el.tagName.toLowerCase()) || TABLE_ROLES.has(el.getAttribute('role') || '')
    || el.getAttribute('data-slot') === 'table-container';
}

export function isCardRootClass(className: string): boolean {
  return CARD_ROOT_CLASS_NAMES.has(className) || /(^|[-_])card($|--)/i.test(className);
}

export type InspectorComponentMeta = {
  name: string;
  type: string;
  layer: 'Component' | 'Primitive';
  editingModel?: 'builtin' | 'external';
  variant: string;
  state: string;
};

export function classIncludes(classes: string[], pattern: RegExp): boolean {
  return classes.some(className => pattern.test(className));
}

export function inferVariantFromClasses(classes: string[]): string {
  const variantClass = classes.find(className =>
    /(^|[-_])(primary|secondary|ghost|text|link|outline|solid|soft|danger|success|warning)([-_]|$)/i.test(className),
  );
  if (!variantClass) return 'default';
  const match = variantClass.match(/primary|secondary|ghost|text|link|outline|solid|soft|danger|success|warning/i);
  return match?.[0].toLowerCase() ?? 'default';
}

export function inferStateFromElement(el: Element, classes: string[]): string {
  if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return 'disabled';
  const stateClass = classes.find(isStateClass);
  if (!stateClass) return 'default';
  return stateClass.replace(/^(is-|has-|state-)/, '').replace(/^.+--/, '');
}

export function getComponentStateLabel(state: string): string {
  const map: Record<string, string> = {
    default: '默认',
    selected: '选中',
    active: '激活',
    disabled: '禁用',
    open: '展开',
    current: '当前',
  };
  return map[state] ?? state;
}

export function getInspectorComponentMeta(el: Element): InspectorComponentMeta | null {
  const tag = el.tagName.toLowerCase();
  const classes = getClasses(el);
  const componentClasses = getComponentClasses(el);
  const registeredComponentType = getRegisteredComponentType(el);

  if (isTableStructure(el) && registeredComponentType.toLowerCase() === 'card') return null;

  if (registeredComponentType) {
    const type = registeredComponentType;
    return {
      name: getRegisteredComponentName(type, el.getAttribute('data-di-name'), componentClasses),
      type,
      layer: 'Component',
      editingModel: (type === 'Button' && classes.some(name => BUTTON_VARIANT_CLASS_NAMES.has(name)))
        || (type === 'Card' && classes.includes('task-card'))
        || (type === 'Badge' && classes.includes('status-badge'))
        || (type === 'Icon' && classes.includes('lucide'))
        || (type === 'Form' && classes.includes('demo-form')) ? 'builtin' : 'external',
      variant: el.getAttribute('data-di-variant')?.trim() || el.getAttribute('data-variant')?.trim() || inferVariantFromClasses(classes),
      state: inferStateFromElement(el, classes),
    };
  }

  if (isTableStructure(el)) return null;

  if (tag === 'svg' && classes.includes('lucide')) {
    const iconClass = classes.find(className => /^lucide-/.test(className));
    return {
      name: iconClass ?? 'lucide',
      type: 'Icon',
      layer: 'Primitive',
      variant: iconClass ? iconClass.replace(/^lucide-/, '') : 'default',
      state: inferStateFromElement(el, classes),
    };
  }

  if (tag === 'button' || classIncludes(classes, /(^|[-_])(btn|button)([-_]|$)/i)) {
    const name = componentClasses.find(className => /(button|btn)/i.test(className)) ?? componentClasses[0] ?? 'button';
    return {
      name,
      type: 'Button',
      layer: 'Component',
      variant: inferVariantFromClasses(classes),
      state: inferStateFromElement(el, classes),
    };
  }

  // Surface utilities can decorate any DOM node; only known card roots get card controls.
  if (classes.some(className => CARD_ROOT_CLASS_NAMES.has(className))) {
    return {
      name: componentClasses.find(className => isCardRootClass(className)) ?? componentClasses[0] ?? 'card',
      type: 'Card',
      layer: 'Component',
      variant: inferCardVariant(classes),
      state: inferStateFromElement(el, classes),
    };
  }

  if (tag === 'form' || classIncludes(classes, /(^|[-_])(form|form-section|field-group)([-_]|$)/i)) {
    return {
      name: componentClasses.find(className => /form/i.test(className)) ?? componentClasses[0] ?? 'form',
      type: 'Form',
      layer: 'Component',
      variant: 'default',
      state: inferStateFromElement(el, classes),
    };
  }

  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    return {
      name: componentClasses[0] ?? tag,
      type: 'Control',
      layer: 'Primitive',
      variant: tag,
      state: inferStateFromElement(el, classes),
    };
  }

  if (classIncludes(classes, /(^|[-_])(badge|tag|chip)([-_]|$)/i)) {
    return {
      name: componentClasses[0] ?? 'badge',
      type: 'Badge',
      layer: 'Component',
      variant: inferBadgeStatus(classes),
      state: inferStateFromElement(el, classes),
    };
  }

  return null;
}

export type ButtonVariantKey = 'primary' | 'secondary' | 'ghost' | 'text';

export type CardVariantKey = 'default' | 'compact' | 'floating' | 'emphasis';

export const BUTTON_VARIANT_CLASS_BY_KEY: Record<ButtonVariantKey, string> = {
  primary: 'primary-btn',
  secondary: 'secondary-button',
  ghost: 'ghost-button',
  text: 'text-button',
};

export const BUTTON_VARIANT_CLASS_NAMES = new Set([
  ...Object.values(BUTTON_VARIANT_CLASS_BY_KEY),
  'secondary-btn',
  'outline-button',
  'outline-btn',
  'btn-primary',
  'btn-secondary',
  'btn-ghost',
  'btn-text',
]);

export function inferCardVariant(classes: string[]): CardVariantKey {
  if (classIncludes(classes, /--compact$/i)) return 'compact';
  if (classIncludes(classes, /--floating$/i)) return 'floating';
  if (classIncludes(classes, /--emphasis$/i)) return 'emphasis';
  return 'default';
}

export function getRegisteredComponentName(type: string, declaredName: string | null, classes: string[]): string {
  if (declaredName?.trim()) return declaredName.trim();
  const aliases = type === 'Button' ? ['button', 'btn'] : [type.toLowerCase()];
  return classes.find(name => /^[a-zA-Z0-9_-]+$/.test(name)
    && name.toLowerCase().split(/[-_]+/).some(part => aliases.includes(part))) ?? type.toLowerCase();
}

export type BadgeStatusKey = 'default' | 'progress' | 'success' | 'warning' | 'danger';

export function inferBadgeStatus(classes: string[]): BadgeStatusKey {
  if (classIncludes(classes, /(^|[-_])(progress|processing|info)([-_]|$)/i)) return 'progress';
  if (classIncludes(classes, /(^|[-_])(done|success|complete|completed)([-_]|$)/i)) return 'success';
  if (classIncludes(classes, /(^|[-_])(warning|warn)([-_]|$)/i)) return 'warning';
  if (classIncludes(classes, /(^|[-_])(danger|error|destructive)([-_]|$)/i)) return 'danger';
  return 'default';
}

const COMPONENT_ATTRIBUTE_ONLY_NAMES_BY_TYPE: Record<string, Set<string>> = {
  button: new Set([
    'primary',
    'secondary',
    'ghost',
    'text',
    'link',
    'outline',
    'solid',
    'soft',
    'danger',
    'success',
    'warning',
  ]),
  badge: new Set([
    'default',
    'progress',
    'processing',
    'info',
    'done',
    'success',
    'complete',
    'completed',
    'warning',
    'warn',
    'danger',
    'error',
    'destructive',
  ]),
};

function getControlDisplayName(meta: InspectorComponentMeta): string {
  const controlType = meta.variant && meta.variant !== 'default' ? meta.variant : meta.type.toLowerCase();
  for (const suffix of ['input', 'textarea', 'select']) {
    const tail = `-${suffix}`;
    if (meta.name.endsWith(tail)) {
      const base = meta.name.slice(0, -tail.length);
      return base ? `${suffix}-${base}` : suffix;
    }
  }
  return meta.name === controlType ? controlType : `${controlType}-${meta.name}`;
}

export function getComponentDisplayName(meta: InspectorComponentMeta): string {
  if (meta.type === 'Control') return getControlDisplayName(meta);
  if (meta.layer === 'Primitive') return meta.name;
  const type = meta.type.toLowerCase();
  if (meta.name.toLowerCase() === type) return type;
  const suffixes = type === 'button'
    ? ['button', 'btn']
    : type === 'badge'
    ? ['badge', 'tag', 'chip']
    : [type];

  for (const suffix of suffixes) {
    const tail = `-${suffix}`;
    if (meta.name.endsWith(tail)) {
      const base = meta.name.slice(0, -tail.length);
      if (COMPONENT_ATTRIBUTE_ONLY_NAMES_BY_TYPE[type]?.has(base.toLowerCase())) return type;
      return base ? `${type}-${base}` : meta.name;
    }
  }

  return meta.name.startsWith(`${type}-`) ? meta.name : `${type}-${meta.name}`;
}

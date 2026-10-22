/** Resolve an instance without widening a "current element" task to its peers. */
export function getUniqueElementSelector(el: Element, preferred: string): string {
  const doc = el.ownerDocument;
  const escape = (value: string) => {
    try { return CSS.escape(value); } catch { return value.replace(/[^a-zA-Z0-9_-]/g, '\\$&'); }
  };
  const isUnique = (selector: string) => {
    try {
      const matches = doc.querySelectorAll(selector);
      return matches.length === 1 && matches[0] === el;
    } catch {
      return false;
    }
  };
  // Anchor instance selectors in the host tree, so Inspector previews and
  // another component group cannot widen a previously unique leaf selector.
  let anchor: Element | null = el;
  while (anchor && !anchor.id) anchor = anchor.parentElement;
  if (anchor) {
    const steps: string[] = [];
    let node: Element | null = el;
    while (node && node !== anchor) {
      const siblings = Array.from(node.parentElement?.children ?? []).filter(child => child.tagName === node!.tagName);
      const type = node.getAttribute('data-component');
      const base = type ? `[data-component=${JSON.stringify(type)}]` : node.tagName.toLowerCase();
      steps.unshift(`${base}${siblings.length > 1 ? `:nth-of-type(${siblings.indexOf(node) + 1})` : ''}`);
      node = node.parentElement;
    }
    const candidate = [`#${escape(anchor.id)}`, ...steps].join(' > ');
    if (isUnique(candidate)) return candidate;
  }
  const componentType = el.getAttribute('data-component');
  const semanticSelector = componentType ? `[data-component=${JSON.stringify(componentType)}]` : '';
  if (semanticSelector && isUnique(semanticSelector)) return semanticSelector;
  if (!semanticSelector && preferred.length <= 256 && isUnique(preferred)) return preferred;

  const path: string[] = [];
  let cursor: Element | null = el;
  while (cursor) {
    const tag = cursor.tagName.toLowerCase();
    const siblings = cursor.parentElement
      ? Array.from(cursor.parentElement.children).filter(child => child.tagName === cursor!.tagName)
      : [cursor];
    const position = siblings.length > 1 ? `:nth-of-type(${siblings.indexOf(cursor) + 1})` : '';
    const classes = Array.from(cursor.classList).filter(name => !name.startsWith('di-'));
    const type = cursor.getAttribute('data-component');
    const base = type
      ? `[data-component=${JSON.stringify(type)}]`
      : classes.length && classes.length <= 3 ? `.${classes.map(escape).join('.')}` : tag;
    path.unshift(`${base}${position}`);
    if (cursor.id) {
      const candidate = [`#${escape(cursor.id)}`, ...path.slice(1)].join(' > ');
      if (isUnique(candidate)) return candidate;
    }
    const candidate = path.join(' > ');
    if (isUnique(candidate)) return candidate;
    cursor = cursor.parentElement;
  }
  return path.join(' > ');
}

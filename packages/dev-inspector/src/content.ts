const DECORATIVE_TAGS = new Set(['svg', 'script', 'style', 'kbd']);
const previews = new WeakMap<Element, {
  nodes: Text[];
  originalValues: string[];
  lastValues: string[];
}>();

function getEditableTextNodes(root: Element): Text[] {
  const nodes: Text[] = [];
  const visit = (parent: Element) => {
    Array.from(parent.childNodes).forEach(node => {
      if (node.nodeType === 3) {
        if (node.nodeValue?.trim()) nodes.push(node as Text);
        return;
      }
      if (node.nodeType !== 1) return;
      const child = node as Element;
      if (DECORATIVE_TAGS.has(child.tagName.toLowerCase())
        || child.getAttribute('aria-hidden') === 'true'
        || child.hasAttribute('hidden')
        || child.hasAttribute('data-component')) return;
      visit(child);
    });
  };
  visit(root);
  return nodes;
}

export function getEditableText(root: Element): string {
  return getEditableTextNodes(root).map(node => node.nodeValue).join('').trim();
}

/** Keep icons, registered children and wrappers intact during a text preview. */
export function setEditableText(root: Element, value: string): void {
  let preview = previews.get(root);
  if (!preview || !preview.nodes.every((node, index) => root.contains(node) && node.nodeValue === preview!.lastValues[index])) {
    const nodes = getEditableTextNodes(root);
    if (!nodes.length) {
      if (!value) return;
      const node = root.ownerDocument.createTextNode('');
      root.appendChild(node);
      nodes.push(node);
    }
    const originalValues = nodes.map(node => node.nodeValue ?? '');
    preview = { nodes, originalValues, lastValues: originalValues };
    previews.set(root, preview);
  }
  const restore = value === preview.originalValues.join('').trim();
  preview.nodes.forEach((node, index) => {
    node.nodeValue = restore ? preview!.originalValues[index] : index === 0 ? value : '';
  });
  preview.lastValues = preview.nodes.map(node => node.nodeValue ?? '');
}

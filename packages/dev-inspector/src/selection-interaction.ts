import { getInspectorComponentMeta, isTableStructure } from './component-identity';

const TABLE_ROOT = 'table, [role="table"], [role="grid"], [role="treegrid"]';
const TABLE_CELL = 'td, th, [role="cell"], [role="gridcell"], [role="columnheader"], [role="rowheader"]';
const TABLE_ROW = 'tr, [role="row"]';
const TABLE_GROUP = 'thead, tbody, tfoot, [role="rowgroup"]';
const TEXT_TARGET = 'h1,h2,h3,h4,h5,h6,p,span,strong,em,label,a';
const HOST_ROOT = 'html, body, body > #root, body > #app';

const compactName = (value?: string | null) => {
  const normalized = value?.replace(/\s+/g, ' ').trim() || '';
  return normalized.length > 26 ? normalized.slice(0, 26) + '…' : normalized;
};

export function getSelectionName(element: Element): string {
  const explicit = compactName(element.getAttribute('data-di-name'));
  if (explicit) return explicit;

  const ariaName = compactName(element.getAttribute('aria-label'));
  const tag = element.tagName.toLowerCase();
  const role = element.getAttribute('role');
  const text = () => compactName(element.textContent);
  const withRole = (name: string, label: string) => name ? (name.endsWith(label) ? name : name + label) : label;

  if (element.matches(TABLE_ROOT)) return ariaName || '表格';
  if (element.matches(TABLE_CELL)) {
    if (ariaName) return ariaName;
    if (tag === 'th' || role === 'columnheader' || role === 'rowheader') return text() || '表头单元格';
    const row = element.closest('tr');
    const table = element.closest('table');
    const column = row && Array.from(row.cells).indexOf(element as HTMLTableCellElement);
    const header = column != null && column >= 0 ? table?.tHead?.rows[0]?.cells[column] : undefined;
    return compactName(header?.textContent) || (column != null && column >= 0 ? `第 ${column + 1} 列单元格` : '单元格');
  }
  if (element.matches(TABLE_ROW)) {
    if (ariaName) return ariaName;
    if (element.closest('thead')) return '表头行';
    if (element.closest('tfoot')) return '表尾行';
    const siblings = Array.from(element.parentElement?.children || []).filter(item => item.matches(TABLE_ROW));
    return `第 ${siblings.indexOf(element) + 1} 行`;
  }
  if (element.matches(TABLE_GROUP)) return ariaName || (tag === 'thead' ? '表头' : tag === 'tfoot' ? '表尾' : '表体');
  if (isTableStructure(element)) return ariaName || (tag === 'caption' ? '表格标题' : '表格容器');

  const meta = getInspectorComponentMeta(element);
  if (meta?.type === 'Button' || tag === 'button' || role === 'button') return withRole(ariaName || text(), '按钮');
  if (meta?.type === 'Badge') return withRole(ariaName || text(), '标签');
  if (ariaName) return ariaName;
  if (meta?.type === 'Card') return withRole(compactName(element.querySelector('h1,h2,h3,h4,h5,h6')?.textContent), '卡片');
  if (meta?.type === 'Icon' || tag === 'svg') return '图标';
  if (tag === 'input' || tag === 'textarea') return compactName(element.getAttribute('placeholder')) || (tag === 'textarea' ? '多行输入框' : '输入框');
  if (tag === 'select') return '下拉选择';
  if (tag === 'img') return compactName(element.getAttribute('alt')) || '图片';
  if (tag === 'form') return '表单';
  if (element.matches(TEXT_TARGET)) return text() || (tag === 'a' ? '链接' : '文本');
  return ({ main: '页面主体', nav: '导航', aside: '侧栏', header: '页头', footer: '页尾', section: '页面区块' } as Record<string, string>)[tag] || '容器';
}

export function resolveSelectionTarget(raw: Element, drillIn = false): Element | null {
  // SVG paths and decorative icons should not become accidental hit targets.
  const hit = raw.closest('svg') || raw;
  const table = hit.closest(TABLE_ROOT);
  if (drillIn) {
    const cell = hit.closest(TABLE_CELL);
    if (cell && table) return cell;
    return hit.matches(HOST_ROOT) ? null : hit;
  }
  let cursor: Element | null = hit;
  while (cursor && !cursor.matches(HOST_ROOT)) {
    if (cursor === table) return cursor;
    const meta = getInspectorComponentMeta(cursor);
    // A table's content belongs to the table by default, except real controls.
    if (meta && (!table || cursor.matches('button, [role="button"]'))) {
      if (meta.type !== 'Icon' || !cursor.closest('button, [role="button"], a')) return cursor;
    }
    if (!table && cursor.matches('[role="button"], a[href]')) return cursor;
    cursor = cursor.parentElement;
  }
  // Blank space and page shells are not objects: fall back to whole-page mode.
  const resolved = table || hit;
  return resolved.matches(HOST_ROOT) ? null : resolved;
}

/**
 * Selection path for navigation: consecutive anonymous wrappers ("容器" with no
 * name, component or label) collapse to the innermost one, and wrappers with the
 * same box as their child are skipped, so "容器 › 容器" never shows up as
 * indistinguishable levels.
 */
export function getSelectionLevels(element: Element): Element[] {
  const anonymous = (el: Element) => getSelectionName(el) === '容器' && !getInspectorComponentMeta(el);
  const sameBox = (a: Element, b: Element) => {
    const r = a.getBoundingClientRect(), q = b.getBoundingClientRect();
    return Math.abs(r.left - q.left) < 1 && Math.abs(r.top - q.top) < 1 && Math.abs(r.width - q.width) < 1 && Math.abs(r.height - q.height) < 1;
  };
  const path = getSelectionPath(element);
  // Also drop anonymous wrappers that exactly hug their child: selecting them changes nothing visible.
  return path.filter((el, index) => {
    if (el === element || !anonymous(el)) return true;
    const child = path[index + 1];
    return !child || !(sameBox(el, child) || (child !== element && anonymous(child)));
  });
}

/** Hover hint for objects whose inner content needs a second gesture. */
export function getSelectionHint(element: Element): string | null {
  return element.matches(TABLE_ROOT) ? '双击选单元格' : null;
}

export function getSelectionPath(element: Element): Element[] {
  const table = element.closest(TABLE_ROOT);
  const path = [element];
  let cursor = element.parentElement;
  while (cursor && !cursor.matches(HOST_ROOT)) {
    // Omit the table's anonymous body wrapper but keep a visible header or footer.
    if (cursor.tagName.toLowerCase() !== 'tbody') path.unshift(cursor);
    if (cursor === table) break;
    cursor = cursor.parentElement;
  }
  return path;
}

type StyleValue = { value: string; priority: string };
type PreviewTarget = { styles: Map<string, StyleValue>; classes?: Set<string>; original?: string };
type PreviewRecord = { key: string; prop: string; order: number; targets: Map<Element, PreviewTarget> };
type ClassBaseline = { initial: Set<string>; touched: Set<string> };

const classesOf = (element: Element) => new Set(Array.from(element.classList).filter(name => !name.startsWith('di-')));
const styleOf = (element: Element, prop: string): StyleValue => ({
  value: (element as HTMLElement).style.getPropertyValue(prop),
  priority: (element as HTMLElement).style.getPropertyPriority(prop),
});
const writeStyle = (element: Element, prop: string, saved: StyleValue) => {
  if (saved.value) (element as HTMLElement).style.setProperty(prop, saved.value, saved.priority);
  else (element as HTMLElement).style.removeProperty(prop);
};

/** Reversible preview layers, independent of the currently selected object. */
export class PreviewHistory {
  private records = new Map<string, PreviewRecord>();
  private styles = new WeakMap<Element, Map<string, StyleValue>>();
  private classes = new WeakMap<Element, Map<string, ClassBaseline>>();
  private descriptions = new WeakMap<Element, Map<string, string>>();
  private order = 0;

  apply(key: string, prop: string, elements: Element[], mutate: () => void, options: { styles?: string[]; classes?: boolean; describe?: (element: Element) => string } = {}) {
    const id = `${key}\0${prop}`;
    const record = this.records.get(id) ?? { key, prop, order: 0, targets: new Map<Element, PreviewTarget>() };
    record.order = ++this.order;
    const beforeClasses = new Map<Element, Set<string>>();
    for (const element of elements) {
      const target: PreviewTarget = record.targets.get(element) ?? { styles: new Map<string, StyleValue>() };
      if (target.original === undefined && options.describe) {
        const descriptions = this.descriptions.get(element) ?? new Map<string, string>();
        if (!descriptions.has(prop)) descriptions.set(prop, options.describe(element));
        this.descriptions.set(element, descriptions);
        target.original = descriptions.get(prop);
      }
      const styles = this.styles.get(element) ?? new Map<string, StyleValue>();
      for (const name of options.styles ?? []) {
        if (!styles.has(name)) styles.set(name, styleOf(element, name));
      }
      this.styles.set(element, styles);
      if (options.classes) {
        const before = classesOf(element);
        beforeClasses.set(element, before);
        const baselines = this.classes.get(element) ?? new Map<string, ClassBaseline>();
        if (!baselines.has(prop)) baselines.set(prop, { initial: before, touched: new Set() });
        this.classes.set(element, baselines);
      }
      record.targets.set(element, target);
    }
    mutate();
    for (const element of elements) {
      const target = record.targets.get(element)!;
      for (const name of options.styles ?? []) target.styles.set(name, styleOf(element, name));
      if (options.classes) {
        const before = beforeClasses.get(element)!;
        const after = classesOf(element);
        const baseline = this.classes.get(element)!.get(prop)!;
        for (const name of new Set([...before, ...after])) {
          if (before.has(name) !== after.has(name)) baseline.touched.add(name);
        }
        target.classes = after;
      }
    }
    this.records.set(id, record);
  }

  originalValues(key: string, prop: string): string[] {
    return [...(this.records.get(`${key}\0${prop}`)?.targets.values() ?? [])]
      .flatMap(target => target.original === undefined ? [] : [target.original]);
  }

  restore(key: string, prop: string): boolean {
    const id = `${key}\0${prop}`;
    const record = this.records.get(id);
    if (!record) return false;
    this.records.delete(id);
    const remaining = [...this.records.values()].sort((a, b) => b.order - a.order);
    for (const [element, target] of record.targets) {
      if (!remaining.some(other => other.prop === prop && other.targets.has(element))) this.descriptions.get(element)?.delete(prop);
      for (const name of target.styles.keys()) {
        const upper = remaining.find(other => other.targets.get(element)?.styles.has(name));
        const saved = upper?.targets.get(element)?.styles.get(name) ?? this.styles.get(element)?.get(name);
        if (saved) writeStyle(element, name, saved);
        if (!upper) this.styles.get(element)?.delete(name);
      }
      if (target.classes) {
        const baseline = this.classes.get(element)?.get(prop);
        if (!baseline) continue;
        const upper = remaining.find(other => other.prop === prop && other.targets.get(element)?.classes);
        const desired = upper?.targets.get(element)?.classes ?? baseline.initial;
        for (const name of baseline.touched) {
          if (desired.has(name)) element.classList.add(name);
          else element.classList.remove(name);
        }
        if (!upper) this.classes.get(element)?.delete(prop);
      }
    }
    return true;
  }

  prune(drafts: Record<string, { changes: { prop: string }[] }>) {
    for (const record of [...this.records.values()]) {
      if (!drafts[record.key]?.changes.some(change => change.prop === record.prop)) this.restore(record.key, record.prop);
    }
  }
}

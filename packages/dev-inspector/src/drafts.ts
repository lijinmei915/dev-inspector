export type LocalDraftChange = {
  prop: string;
  from: string;
  val: string;
  label?: string;
  fromKey?: string;
  valueKey?: string;
};
export type LocalDraftEntry = {
  key: string;
  selector: string;
  targetLabel: string;
  scopeLabel: string;
  changes: LocalDraftChange[];
  updatedAt: number;
};

export type DraftTargetInfo = Pick<LocalDraftEntry, 'key' | 'selector' | 'targetLabel' | 'scopeLabel'>;

/** Retain the original baseline when the same property is edited repeatedly. */
export function mergeDraftChanges(
  drafts: Record<string, LocalDraftEntry>,
  info: DraftTargetInfo,
  changes: LocalDraftChange[],
  updatedAt: number,
): Record<string, LocalDraftEntry> {
  const existing = drafts[info.key];
  const mergedByProp = new Map(existing?.changes.map(change => [change.prop, change]) ?? []);
  changes.forEach(change => {
    const previous = mergedByProp.get(change.prop);
    const from = previous?.from ?? change.from;
    const fromKey = previous?.fromKey ?? previous?.from ?? change.fromKey ?? change.from;
    if ((change.valueKey ?? change.val) === fromKey) {
      mergedByProp.delete(change.prop);
    } else {
      mergedByProp.set(change.prop, {
        ...change, from,
        ...(change.fromKey !== undefined || previous?.fromKey !== undefined ? { fromKey } : {}),
      });
    }
  });
  if (!mergedByProp.size) {
    if (!existing) return drafts;
    const next = { ...drafts };
    delete next[info.key];
    return next;
  }
  const next = { ...info, changes: Array.from(mergedByProp.values()) };
  const comparableExisting = existing ? {
    key: existing.key,
    selector: existing.selector,
    targetLabel: existing.targetLabel,
    scopeLabel: existing.scopeLabel,
    changes: existing.changes,
  } : null;
  if (JSON.stringify(comparableExisting) === JSON.stringify(next)) return drafts;
  return { ...drafts, [info.key]: { ...next, updatedAt } };
}

export function isInstanceContentChange(prop: string): boolean {
  return prop === 'component-text' || prop.startsWith('component-slot:');
}

export function mergeScopedDraftChanges(
  drafts: Record<string, LocalDraftEntry>,
  current: DraftTargetInfo,
  scoped: DraftTargetInfo,
  changes: LocalDraftChange[],
  updatedAt: number,
): Record<string, LocalDraftEntry> {
  if (current.key === scoped.key) return mergeDraftChanges(drafts, current, changes, updatedAt);
  const withContent = mergeDraftChanges(drafts, current, changes.filter(change => isInstanceContentChange(change.prop)), updatedAt);
  return mergeDraftChanges(withContent, scoped, changes.filter(change => !isInstanceContentChange(change.prop)), updatedAt);
}

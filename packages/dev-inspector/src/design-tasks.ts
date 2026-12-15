export type DesignTaskTarget = { selector: string; targetLabel: string; scopeLabel: string };
export type PageSnapshot = ReturnType<typeof captureTaskPage>;
export type DesignTask = {
  id: string; status: 'pending' | 'running' | 'review' | 'failed' | 'accepted' | 'changes_requested';
  createdAt: string; page: string; prompt: string; targets: DesignTaskTarget[];
  guidance: { source: string; revision: string; constraints: string[]; acceptance: string[] };
  baseline: PageSnapshot; after?: PageSnapshot;
  sourceFile: string; beforeSource: string;
  result?: { summary: string; limitations: string; afterSource: string; checks: { name: string; status: string; detail: string }[] };
  feedback: { note: string; at: string }[];
  screenshots?: { before?: string; after?: string };
};

export function captureTaskPage(targets: DesignTaskTarget[]) {
  return {
    capturedAt: new Date().toISOString(), url: location.href,
    viewport: { width: innerWidth, height: innerHeight, scale: devicePixelRatio },
    brand: getComputedStyle(document.documentElement).getPropertyValue('--arc-color-seed-brand').trim(),
    targets: targets.map(target => {
      try {
        const nodes = [...document.querySelectorAll(target.selector)].filter(node => !node.closest('.di-panel'));
        return { selector: target.selector, matched: nodes.length, samples: nodes.slice(0, 10).map(node => {
          const rect = node.getBoundingClientRect(); const style = getComputedStyle(node);
          const row = node.querySelector('tbody tr');
          return { text: (node.textContent || '').slice(0, 1200), width: rect.width, height: rect.height,
            background: style.backgroundColor, color: style.color, density: node.getAttribute('data-density'),
            rowHeight: row?.getBoundingClientRect().height ?? null };
        }) };
      } catch { return { selector: target.selector, matched: 0, samples: [], error: '选择器无法解析' }; }
    }),
  };
}

export async function taskRequest(endpoint: string, suffix = '', payload?: unknown) {
  const url = new URL(endpoint, location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith('/__dev/')) throw new Error('设计任务只能使用当前项目开发接口');
  const response = await fetch(`${url.pathname}${suffix}`, payload === undefined
    ? { cache: 'no-store' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '任务请求失败');
  return data;
}

/** `open: false` saves quietly, without bringing up the relay task panel. */
export async function submitDesignTask(endpoint: string, prompt: string, targets: DesignTaskTarget[], { open = true } = {}) {
  const task = await taskRequest(endpoint, '', { prompt, targets, page: location.href, baseline: captureTaskPage(targets) });
  if (open) window.dispatchEvent(new CustomEvent('dev-inspector:task-saved', { detail: task.id }));
  return task as DesignTask;
}

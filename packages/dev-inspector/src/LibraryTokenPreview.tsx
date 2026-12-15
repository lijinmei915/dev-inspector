import type { CSSProperties } from 'react';
import { normalizeColor } from './color-model';

export type LibraryPreviewItem = {
  id: string;
  category: 'background' | 'color' | 'typography' | 'appearance' | 'space' | 'radius' | 'shadow';
  categoryLabel: string;
  name: string;
  label?: string;
  value: string;
  rawValue?: string;
  previewValue?: string;
  sampleStyle?: CSSProperties;
  usage: string;
  origin?: 'project' | 'inspector';
};

type SceneSlot = 'page' | 'surface' | 'control' | 'tag' | 'menu' | 'action' | 'hover';

// Only declared role names describe these illustrative slots. Unknown roles stay
// in the complete gallery; equal colors never determine a role or its identity.
function sceneSlot(item: LibraryPreviewItem): SceneSlot | null {
  if (item.category !== 'background' || !item.name.startsWith('--')) return null;
  const label = item.label || '';
  if (/悬停/.test(label)) return 'hover';
  if (/菜单|选中/.test(label)) return 'menu';
  if (/主操作|主按钮/.test(label)) return 'action';
  if (/控件|输入/.test(label)) return 'control';
  if (/标签|成功|进行中|警告|危险|弱品牌/.test(label)) return 'tag';
  if (/页面/.test(label)) return 'page';
  if (/容器|卡片|面板|浮层/.test(label)) return 'surface';
  return null;
}

function cssValue(property: string, value = ''): string | undefined {
  const raw = value.trim();
  // Catalog assets remain visible as metadata, but previews must not request
  // external images or inherit an unrelated variable from the Inspector theme.
  if (!raw || /url\s*\(|image-set\s*\(|var\s*\(/i.test(raw) || /^(inherit|initial|unset|revert(?:-layer)?|currentcolor)$/i.test(raw)) return undefined;
  return CSS.supports(property, raw) ? raw : undefined;
}

function background(item: LibraryPreviewItem): string | undefined {
  return cssValue('background', item.previewValue || item.rawValue || item.value);
}

function foreground(value?: string): string {
  const normalized = normalizeColor(value || '');
  const rgb = /^#([\da-f]{6})$/i.exec(normalized);
  const rgba = /^rgba\(([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)\)$/.exec(normalized);
  if (!rgb && !rgba) return 'var(--di-color-text-primary)';
  const [r, g, b] = rgb
    ? [0, 2, 4].map(offset => parseInt(rgb[1].slice(offset, offset + 2), 16))
    : [1, 2, 3].map(index => Number(rgba![index]) * Number(rgba![4]) + 255 * (1 - Number(rgba![4])));
  return r * 0.299 + g * 0.587 + b * 0.114 < 145
    ? 'var(--di-color-surface-raised)'
    : 'var(--di-color-text-primary)';
}

function sampleStyle(item: LibraryPreviewItem): CSSProperties | undefined {
  if (item.sampleStyle) return item.sampleStyle;
  const value = item.rawValue || item.value;
  if (item.category === 'radius') return { borderRadius: cssValue('border-radius', value) };
  if (item.category === 'shadow') return { boxShadow: cssValue('box-shadow', value) };
  if (item.category === 'typography') {
    const [size, weight] = item.value.split(/\s*\/\s*/);
    return { fontSize: cssValue('font-size', size), fontWeight: cssValue('font-weight', weight), color: cssValue('color', item.previewValue) };
  }
  // Edited compound presets may no longer have complete structured metadata.
  // Do not keep showing the original preset after the draft changes its value.
  return undefined;
}

function TokenSample({ item }: { item: LibraryPreviewItem }) {
  const value = item.rawValue || item.value;
  const style = sampleStyle(item);
  if (item.category === 'background') {
    const fill = background(item);
    const transparent = normalizeColor(fill || '') === 'transparent' || normalizeColor(fill || '').startsWith('rgba(');
    return <span className={`di-library-visual-sample${transparent ? ' di-library-visual-sample--checker' : ''}`}>
      {fill ? <span className="di-library-visual-background" style={{ background: fill, color: foreground(fill) }}><span>内容区域</span></span>
        : <span className="di-library-visual-unavailable">背景资产 · 查看明细</span>}
    </span>;
  }
  if (item.category === 'color') {
    const color = cssValue('color', item.previewValue || value);
    if (/边框/.test(item.label || '')) return <span className="di-library-visual-sample"><span className="di-library-visual-object" style={{ borderColor: color }}>边框示例</span></span>;
    return <span className="di-library-visual-sample" style={{ background: foreground(color) }}><span className="di-library-visual-color" style={{ color }}>Aa 文字示例</span></span>;
  }
  if (item.category === 'typography') return <span className="di-library-visual-sample" style={{ background: foreground(String(style?.color || item.previewValue || '')) }}><span className="di-library-visual-text" style={style}>让设计更清晰</span></span>;
  if (item.category === 'space') {
    const gap = cssValue('gap', value);
    return <span className="di-library-visual-sample"><span className="di-library-visual-spacing" style={{ gap: gap ? `clamp(0px, ${gap}, 64px)` : undefined }}><i /><i /></span></span>;
  }
  if (item.category === 'appearance' && !style) return <span className="di-library-visual-sample"><span className="di-library-visual-unavailable">外观草稿 · 查看明细</span></span>;
  return <span className="di-library-visual-sample"><span className="di-library-visual-object" style={{ ...style, ...(style?.backgroundColor ? { color: foreground(String(style.backgroundColor)) } : {}) }}>{item.category === 'radius' ? '圆角' : item.category === 'shadow' ? '浮层' : '内容卡片'}</span></span>;
}

export function LibraryTokenPreview({ items, selectedId, onSelect }: {
  items: LibraryPreviewItem[];
  selectedId?: string;
  onSelect: (id: string) => void;
}) {
  const selected = items.find(item => item.id === selectedId);
  const origin = selected?.origin || 'project';
  const scene = new Map<SceneSlot, LibraryPreviewItem>();
  items.filter(item => (item.origin || 'project') === origin).forEach(item => {
    const slot = sceneSlot(item);
    if (slot && background(item) && !scene.has(slot)) scene.set(slot, item);
  });
  const selectedSlot = selected && sceneSlot(selected);
  if (selected && selectedSlot && background(selected)) scene.set(selectedSlot, selected);
  const regionStyle = (slot: SceneSlot): CSSProperties | undefined => {
    const item = scene.get(slot);
    const fill = item && background(item);
    return fill ? { background: fill, color: foreground(fill) } : undefined;
  };
  const regionButton = (slot: SceneSlot, content: string, className = '') => {
    const item = scene.get(slot);
    return item ? <button type="button" className={`di-library-scene-region ${className}`}
      aria-pressed={item.id === selectedId} onClick={() => onSelect(item.id)}
      data-token-id={item.id} style={regionStyle(slot)}>
      <span>{content}</span><small>{item.label || item.name}</small>
    </button> : null;
  };
  const groups = [...new Set(items.map(item => item.category))];
  return <div className="di-library-visual-content" data-di-library-sample="true">
    {scene.size > 0 ? <section className="di-library-scene" aria-label="背景场景预览">
      <div className="di-library-visual-heading"><strong>背景场景</strong><span>{origin === 'inspector' ? 'Inspector 自身' : '当前项目'} · 用途示意</span></div>
      <div className="di-library-scene-page" style={regionStyle('page')}>
        {regionButton('page', '工作台', 'di-library-scene-page-title')}
        <div className={`di-library-scene-card${scene.get('surface')?.id === selectedId ? ' di-library-scene-card--selected' : ''}`} style={regionStyle('surface')}>
          {regionButton('surface', '任务详情', 'di-library-scene-card-title')}
          <div className="di-library-scene-status">{regionButton('tag', '状态标签')}</div>
          <p>新品铺货节奏</p>
          <span className="di-library-scene-copy">建议先补齐主推款，再补充安全库存。</span>
          {regionButton('control', '请输入门店名称')}
          {regionButton('menu', '策略生成')}
          <div className="di-library-scene-actions">{regionButton('action', '生成建议')}{regionButton('hover', '查看详情')}</div>
        </div>
      </div>
      <p className="di-library-visual-note">点击区域查看角色与参数，所有角色仍在下方保留。</p>
    </section> : null}
    {groups.map(category => <section className="di-library-visual-group" key={category} aria-label={`${items.find(item => item.category === category)?.categoryLabel}预览`}>
      <div className="di-library-visual-heading"><strong>{items.find(item => item.category === category)?.categoryLabel}</strong><span>{items.filter(item => item.category === category).length} 个资源{category === 'space' ? ' · 间距示意最大 64px' : ''}</span></div>
      <div className="di-library-visual-grid">
        {items.filter(item => item.category === category).map(item => <button type="button" key={item.id}
          className="di-library-visual-tile" aria-pressed={selectedId === item.id} data-token-id={item.id}
          onClick={() => onSelect(item.id)}>
          <TokenSample item={item} />
          <span className="di-library-visual-label">{item.label || item.name}</span>
          <span className="di-library-visual-value">{item.value}</span>
          <small>{item.origin === 'inspector' ? 'Inspector 自身' : '当前项目'}</small>
        </button>)}
      </div>
    </section>)}
    {!items.length ? <div className="di-library-workbench-empty">没有匹配的资源</div> : null}
  </div>;
}

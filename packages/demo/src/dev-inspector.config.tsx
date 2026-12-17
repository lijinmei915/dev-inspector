import { defineDevInspectorConfig } from '@lijinmei-810/dev-inspector';
import { demoComponentPreviews } from './demo-components';
import componentSpec from './component-spec.json';

// 组件规范只维护 component-spec.json 这一份：服务端读同一个文件，设计库展示读这里合并后的预览。
// 合并只发生在 Inspector 配置里，demo 生产代码不带规范数据。
const specComponents: Record<string, string> = { Button: 'DemoButton', Card: 'DemoTaskCard', Form: 'DemoForm' };
const previewsWithSpec = demoComponentPreviews.map(preview => {
  const spec = componentSpec.components.find(item => item.component === specComponents[preview.type]);
  return spec ? { ...preview, props: spec.props, slots: spec.slots, source: spec.source as 'project' | 'external' } : preview;
});

export default defineDevInspectorConfig({
  generationEndpoint: '/__dev/generation',
  componentMappings: [
    {
      id: 'external-banner',
      type: 'ExternalBanner',
      label: '外部横幅',
      category: 'display',
      selector: '.external-banner',
      status: 'pending',
      summary: '外部项目映射确认示例',
      tokenRefs: ['--color-brand-primary'],
    },
  ],
  componentPreviews: previewsWithSpec,
  tokens: {
    colorPalette: [
      {
        group: '背景',
        colors: [
          { label: '页面背景', val: '#f8fafc', token: '--color-bg' },
          { label: '容器背景', val: '#ffffff', token: '--color-surface' },
          { label: '控件背景', val: '#ffffff', token: '--color-control-surface' },
          { label: '主操作背景', val: '#6d5dfc', token: '--color-brand-primary' },
          { label: '弱品牌背景', val: '#ede9fe', token: '--color-brand-soft' },
          { label: '成功背景', val: '#b7f7d2', token: '--color-success-soft' },
          { label: '进行中背景', val: '#dbeafe', token: '--color-progress-soft' },
          { label: '警告背景', val: '#fef3c7', token: '--color-warning-soft' },
          { label: '危险背景', val: '#fee2e2', token: '--color-danger-soft' },
          { label: '半透明容器背景', val: 'rgba(255, 255, 255, 0.72)', token: '--color-surface-translucent' },
          { label: '普通标签背景', val: '#f1f5f9', token: '--color-tag-surface' },
          { label: '菜单选中背景', val: '#f5f3ff', token: '--color-menu-selected' },
          { label: '悬停背景', val: '#faf5ff', token: '--color-hover-surface' },
          { label: '强调卡片背景', val: '#f8f7ff', token: '--color-card-emphasis' },
        ],
      },
      {
        group: '文字',
        colors: [
          { label: '主要文字', val: '#0f172a', token: '--color-text-strong' },
          { label: '默认文字', val: '#334155', token: '--color-text-default' },
          { label: '次要文字', val: '#64748b', token: '--color-text-muted' },
        ],
      },
      {
        group: '边框',
        colors: [
          { label: '默认边框', val: '#eef2f7', token: '--color-border-default' },
          { label: '控件边框', val: '#dbe3ef', token: '--color-border-control' },
        ],
      },
    ],
    tokenLabels: {
      '--color-bg': '页面背景',
      '--color-surface': '容器背景',
      '--color-control-surface': '控件背景',
      '--color-brand-primary': '主操作背景',
      '--color-brand-soft': '弱品牌背景',
      '--color-success-soft': '成功背景',
      '--color-progress-soft': '进行中背景',
      '--color-warning-soft': '警告背景',
      '--color-danger-soft': '危险背景',
      '--color-surface-translucent': '半透明容器背景',
      '--color-tag-surface': '普通标签背景',
      '--color-menu-selected': '菜单选中背景',
      '--color-hover-surface': '悬停背景',
      '--color-card-emphasis': '强调卡片背景',
      '--color-text-strong': '主要文字',
      '--color-text-default': '默认文字',
      '--color-text-muted': '次要文字',
      '--color-border-default': '默认边框',
      '--color-border-control': '控件边框',
    },
    containerStyles: [
      {
        key: 'card-container',
        label: '卡片容器',
        backgroundColor: '#ffffff',
        backgroundVar: '--color-surface',
        borderColor: '#eef2f7',
        colorVar: '--color-border-default',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderRadius: '8px',
        usage: '任务卡片、表单容器',
      },
      {
        key: 'control-container',
        label: '控件容器',
        backgroundColor: '#ffffff',
        backgroundVar: '--color-surface',
        borderColor: '#dbe3ef',
        colorVar: '--color-border-control',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderRadius: '8px',
        usage: '输入框、次级按钮',
      },
      {
        key: 'primary-action',
        label: '主操作容器',
        backgroundColor: '#6d5dfc',
        backgroundVar: '--color-brand-primary',
        borderColor: 'transparent',
        colorVar: 'transparent',
        borderWidth: '0px',
        borderStyle: 'none',
        borderRadius: '8px',
        usage: '主按钮、文字按钮',
      },
    ],
    typographyStyles: [
      {
        key: 'task-title',
        label: '任务标题',
        value: '17px',
        fontWeight: '700',
        color: '#0f172a',
        colorVar: '--color-text-strong',
        usage: '任务卡片标题',
      },
      {
        key: 'card-title',
        label: '卡片标题',
        value: '15px',
        fontWeight: '600',
        color: '#0f172a',
        colorVar: '--color-text-strong',
        usage: '卡片、模块标题',
      },
      {
        key: 'card-desc',
        label: '卡片正文',
        value: '13px',
        fontWeight: '400',
        color: '#64748b',
        colorVar: '--color-text-muted',
        usage: '卡片描述、正文说明',
      },
      {
        key: 'button-text',
        label: '按钮文字',
        value: '14px',
        fontWeight: '600',
        color: '#ffffff',
        colorVar: '--color-white',
        usage: '主操作按钮文字',
      },
    ],
    shadowTokens: [
      {
        cssVar: '--shadow-card',
        value: '0 14px 42px rgba(15, 23, 42, 0.08)',
        label: '柔和',
        usage: '任务卡片、表单容器',
      },
      {
        cssVar: '--shadow-floating',
        value: '0 26px 58px rgba(15, 23, 42, 0.15)',
        label: '浮起',
        usage: '浮层、悬浮卡片',
      },
      {
        cssVar: '--shadow-emphasis',
        value: '0 18px 48px rgba(109, 93, 252, 0.16)',
        label: '强调',
        usage: '选中态、品牌强调',
      },
    ],
  },
});

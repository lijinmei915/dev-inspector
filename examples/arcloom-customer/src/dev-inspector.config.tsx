import { defineDevInspectorConfig } from '@lijinmei-810/dev-inspector';
import { Button } from '@/components/ui/button';
import guidance from 'virtual:arcloom-pilot-context';

const colors = [
  { label: '页面背景', token: '--arc-color-surface-page' },
  { label: '控件背景', token: '--arc-color-surface-control' },
  { label: '容器背景', token: '--arc-color-surface-raised' },
  { label: '主操作背景', token: '--arc-color-action-primary' },
  { label: '主要文字', token: '--arc-color-text-primary' },
  { label: '默认边框', token: '--arc-color-border-default' },
].map(item => ({ ...item, val: `var(${item.token})` }));

export default defineDevInspectorConfig({
  designGuidance: guidance,
  designTaskEndpoint: '/__dev/design-tasks',
  generationEndpoint: '/__dev/generation',
  componentMappings: [
    { id: 'customer-table', type: 'ArcloomDataTable', label: '客户表格', category: 'display', selector: '[data-slot="table"]', status: 'confirmed', summary: '项目9真实 DataTable；密度用已有 density API，当前实例修改落在试点调用处。' },
  ],
  componentPreviews: [{ type: 'Button', label: '项目9按钮', category: 'action', selector: '[data-component="Button"]', variants: [
    { id: 'default', label: '主操作', propsLabel: 'variant=default / size=sm', render: () => <Button size="sm">新增客户</Button> },
    { id: 'outline', label: '次操作', propsLabel: 'variant=outline / size=sm', render: () => <Button variant="outline" size="sm">取消</Button> },
  ] }],
  tokens: {
    colorPalette: [{ group: 'Arcloom 项目角色', colors }],
    tokenLabels: Object.fromEntries(colors.map(item => [item.token, item.label])),
    radiusPresets: [], spaceSteps: [], borderWidthSteps: [], containerStyles: [], borderStyles: [],
    typographyStyles: [], fontSizeOptions: [], fontWeightOptions: [], shadowTokens: [], typographyTokens: [],
  },
});

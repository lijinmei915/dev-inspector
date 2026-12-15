"use client"
// @generated arcloom:list-page —— 由 `npm run gen:list-page` 产出，结构勿手改，只填 columns/数据（见 docs/PAGES.md）。

import { useState } from "react"

import { CrmAppShell } from "@/components/recipes/crm-app-shell"
import { ListPageHeader } from "@/components/recipes/list-page-header"
import { ListToolbar } from "@/components/recipes/list-toolbar"
import { DataTable, type Column } from "@/components/recipes/data-table"
import { Pagination } from "@/components/ui/pagination"
import { Button } from "@/components/ui/button"
import { PlusIcon } from "@/lib/icons"
import { Tag } from "@/components/ui/tag"

// 客户列表页 —— 由 `npm run gen:list-page` 生成（模板见 scripts/gen-list-page.mjs）。
// 只改 columns / rows / 配置；结构勿动（拼装规则见 docs/PAGES.md）。

type CustomerRow = { id: number; name: string; phone: string; status: 'active' | 'paused'; owner: string }

// All records are synthetic; no customer service or database is connected.
const initialRows: CustomerRow[] = [
  { id: 1, name: "示例客户 · 青禾商贸", phone: "010-0000-0001", status: 'active', owner: '演示负责人甲' },
  { id: 2, name: "示例客户 · 山岚食品", phone: "010-0000-0002", status: 'paused', owner: '演示负责人乙' },
  { id: 3, name: "示例客户 · 云杉供应链", phone: "010-0000-0003", status: 'active', owner: '演示负责人甲' },
  { id: 4, name: "示例客户 · 星野零售", phone: "010-0000-0004", status: 'active', owner: '演示负责人乙' },
  { id: 5, name: "示例客户 · 南风百货", phone: "010-0000-0005", status: 'paused', owner: '演示负责人甲' },
  { id: 6, name: "示例客户 · 松间配送", phone: "010-0000-0006", status: 'active', owner: '演示负责人乙' },
]

const columns: Column<CustomerRow>[] = [
  { key: "name", header: "客户名称", sortable: true, sortValue: r => r.name, cell: r => r.name },
  { key: "phone", header: "电话（示例）", dataType: 'identifier', cell: r => r.phone },
  { key: "status", header: "状态", dataType: 'status', cell: r => <Tag variant={r.status === 'active' ? 'success' : 'secondary'}>{r.status === 'active' ? '启用' : '停用'}</Tag> },
  { key: "owner", header: "负责人", cell: r => r.owner },
]

const headerViews = [{ key: "all", label: "全部客户" }, { key: 'active', label: '启用客户' }, { key: 'paused', label: '停用客户' }]
const searchScopes = [{ key: "name", label: "客户名称" }, { key: 'phone', label: '电话' }]

function CustomerListPage() {
  const [q, setQ] = useState("")
  const [scope, setScope] = useState("name")
  const [headerView, setHeaderView] = useState("all")
  const [selected, setSelected] = useState<Set<string | number>>(new Set())
  const [rows, setRows] = useState(initialRows)
  const [page, setPage] = useState(1)
  const filtered = rows.filter(row => (headerView === 'all' || row.status === headerView)
    && String(row[scope === 'phone' ? 'phone' : 'name']).toLowerCase().includes(q.trim().toLowerCase()))
  const pageSize = 3
  const visibleRows = filtered.slice((page - 1) * pageSize, page * pageSize)
  function addExampleCustomer() {
    setRows(prev => [...prev, { id: prev.length + 1, name: `新增示例客户 ${prev.length + 1}`, phone: '010-0000-0000', status: 'active', owner: '演示负责人甲' }])
    setQ(''); setHeaderView('all'); setPage(1)
  }

  return (
    <CrmAppShell>
      <ListPageHeader
        title="客户管理（示例数据）"
        views={headerViews}
        view={headerView}
        onViewChange={value => { setHeaderView(value); setPage(1) }}
        actions={
          <>
            <Button size="sm" onClick={addExampleCustomer}><PlusIcon data-icon="inline-start" />新增客户</Button>
          </>
        }
      />
      <ListToolbar
        search={q}
        onSearchChange={value => { setQ(value); setPage(1) }}
        scope={scope}
        scopes={searchScopes}
        onScopeChange={value => { setScope(value); setPage(1) }}
        searchPlaceholder="搜索示例客户"
      />
      <div className="min-h-0 flex-1 overflow-auto">
        <DataTable
          columns={columns}
          data={visibleRows}
          rowKey={(r) => r.id}
          selectable
          selected={selected}
          onSelectedChange={setSelected}
          density="compact"
        />
      </div>
      <div className="flex shrink-0 items-center justify-between border-t border-border-subtle px-4 py-2.5">
        <span className="text-caption text-muted-foreground">已选 {selected.size} 项</span>
        <Pagination page={page} total={filtered.length} pageSize={pageSize} onPageChange={setPage} />
      </div>
    </CrmAppShell>
  )
}

export { CustomerListPage }

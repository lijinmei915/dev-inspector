import { useState } from 'react';
type Customer = {id:number;name:string};
const initialRows: Customer[] = Array.from({length:6},(_,i)=>({id:i+1,name:`合成客户 ${i+1}`}));
function CustomerListPage(){
  const [rows,setRows]=useState(initialRows),[q,setQ]=useState(''),[page,setPage]=useState(1),[selected,setSelected]=useState<number[]>([]);
  const filtered=rows.filter(row=>row.name.includes(q)),visible=filtered.slice((page-1)*3,page*3);
  function addExampleCustomer(){setRows(prev=>[...prev,{id:prev.length+1,name:`新增示例客户 ${prev.length+1}`}]);setQ('');setPage(1)}
  return <main><header><h1>客户列表</h1><button onClick={addExampleCustomer}>新增客户</button></header>
    <input placeholder="搜索示例客户" value={q} onChange={event=>{setQ(event.target.value);setPage(1)}}/>
    <table><thead><tr><th><input type="checkbox" aria-label="全选" checked={visible.length>0&&visible.every(row=>selected.includes(row.id))} onChange={event=>setSelected(event.target.checked?visible.map(row=>row.id):[])}/></th><th>客户名称</th></tr></thead>
      <tbody>{visible.map(row=><tr key={row.id}><td><input type="checkbox" aria-label="选择行" checked={selected.includes(row.id)} onChange={event=>setSelected(prev=>event.target.checked?[...prev,row.id]:prev.filter(id=>id!==row.id))}/></td><td>{row.name}</td></tr>)}</tbody></table>
    <footer><span>已选 {selected.length} 项</span><button disabled={page===1} onClick={()=>setPage(prev=>prev-1)}>上一页</button><button disabled={page*3>=filtered.length} onClick={()=>setPage(prev=>prev+1)}>下一页</button></footer>
  </main>
}
export {CustomerListPage};

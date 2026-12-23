import { useCallback, useEffect, useRef, useState } from 'react'

type Table={name:string;rows:number;sample_allowed:boolean;columns:{name:string;type:string}[]}
type Store={id:string;file:string;persistent:boolean;available:boolean;file_bytes:number;wal_bytes:number;tables:Table[];views:{name:string;rows:number;stored_in:string}[];error?:string}
type Catalog={databases:Store[];checked_at:string;notes:string[];flow:string[]}
type Page={database:string;table:string;storage:string;columns:string[];rows:Record<string,unknown>[];total:number;offset:number;limit:number;checked_at:string}
async function read<T>(path:string,signal?:AbortSignal):Promise<T>{const response=await fetch(path,{credentials:'include',signal});if(!response.ok){const value=await response.json().catch(()=>({}));throw new Error(typeof value.detail==='string'?value.detail:`Backend returned ${response.status}`)}return response.json() as Promise<T>}
const formatBytes=(value:number)=>value>=1048576?`${(value/1048576).toFixed(1)} MB`:`${(value/1024).toFixed(1)} KB`
const button='min-h-11 rounded-xl border border-[#bacbbf] bg-white px-4 text-sm font-bold text-[#254735] disabled:opacity-50'

export default function DatabaseExplorer(){
  const [catalog,setCatalog]=useState<Catalog|null>(null)
  const [database,setDatabase]=useState('operations')
  const [table,setTable]=useState('complaints')
  const [page,setPage]=useState<Page|null>(null)
  const [offset,setOffset]=useState(0)
  const [revision,setRevision]=useState(0)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [live,setLive]=useState(true)
  useEffect(()=>{const controller=new AbortController();void read<Catalog>('/api/admin/storage',controller.signal).then(setCatalog).catch(e=>{if(!controller.signal.aborted)setError(e.message)});return()=>controller.abort()},[revision])
  const load=useCallback(async(signal?:AbortSignal)=>{setBusy(true);try{const value=await read<Page>(`/api/admin/storage/${encodeURIComponent(database)}/${encodeURIComponent(table)}?offset=${offset}&limit=20`,signal);if(!signal?.aborted){setPage(value);setError('')}}catch(e){if(!signal?.aborted){setPage(null);setError(e instanceof Error?e.message:'Database unavailable')}}finally{if(!signal?.aborted)setBusy(false)}},[database,table,offset])
  const selected=catalog?.databases.find(store=>store.id===database)
  const protectedTable=selected?.tables.some(t=>t.name===table&&!t.sample_allowed)
  useEffect(()=>{if(protectedTable){setPage(null);return}const controller=new AbortController();void load(controller.signal);const timer=live?setInterval(()=>void load(controller.signal),5000):undefined;return()=>{controller.abort();if(timer)clearInterval(timer)}},[load,live,protectedTable,revision])
  function selectStore(store:Store){setDatabase(store.id);setTable(store.views[0]?.name||store.tables[0]?.name||'');setOffset(0);setPage(null);setError('')}
  return <section aria-label="SQLite database explorer" className="space-y-4 text-[#263a31]">
    <header><p className="text-xs font-extrabold uppercase tracking-widest">Admin · read-only · actual SQLite data</p><h1 className="mt-1 font-display text-3xl">How GridSense stores data</h1><p className="mt-2 text-sm">The browser sends requests to FastAPI. The backend commits records to SQLite files on this computer. Refreshing the website does not erase those files.</p></header>
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#eaf2ec] p-3 text-sm">{(catalog?.flow||['Browser form','FastAPI','SQLite file','Agents and dashboard']).map((step,i)=><span key={step}>{i>0?'→ ':''}<strong>{step}</strong></span>)}</div>
    <div className="flex flex-wrap items-center gap-3"><button className={button} type="button" disabled={busy} onClick={()=>setRevision(value=>value+1)}>Refresh database</button><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={live} onChange={e=>setLive(e.target.checked)}/>Auto-refresh records every 5 seconds</label><small>Read-only view: no SQL editor or delete controls.</small></div>
    {error&&<p role="alert" className="rounded-xl bg-[#fff0e8] p-3 text-sm">{error}</p>}
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{catalog?.databases.map(store=><button key={store.id} type="button" aria-pressed={store.id===database} disabled={!store.available} onClick={()=>selectStore(store)} className={`rounded-xl border p-3 text-left text-sm disabled:opacity-60 ${store.id===database?'border-[#2b6650] bg-[#e5f1e8]':'border-[#d8e2d9] bg-white'}`}><strong className="block">{store.file}</strong><span className="block">{store.available?`${store.tables.length} tables · ${store.persistent?'saved on disk':'in memory only'}`:'Not configured or unavailable'}</span>{store.persistent&&<small>File {formatBytes(store.file_bytes)} · WAL {formatBytes(store.wal_bytes)}</small>}</button>)}</div>
    {selected&&<><div className="flex flex-wrap items-end justify-between gap-3"><label className="grid gap-1 text-sm font-bold">Table or stored records<select className="min-h-11 rounded-xl border bg-white p-2" value={table} onChange={e=>{setTable(e.target.value);setOffset(0);setPage(null)}}>{selected.tables.map(t=><option key={t.name} value={t.name}>{t.name} · {t.rows.toLocaleString()} rows</option>)}{selected.views.map(v=><option key={v.name} value={v.name}>{v.name} · JSON in operations_state</option>)}</select></label><p className="text-sm">Source: <strong>{selected.file}</strong></p></div>
    {database==='operations'&&<p className="rounded-xl bg-[#fff5d9] p-3 text-sm"><strong>Storage format:</strong> operations_state has one physical row containing a JSON snapshot. Complaints, tasks, reviews and audit events are records inside that JSON. Selecting “complaints” expands those stored records for inspection.</p>}
    {protectedTable?<p className="rounded-xl bg-[#eef0ed] p-4 text-sm">Authentication records are private. The database card and table selector show the actual counts; session hashes and account identifiers are hidden.</p>:page&&<><div className="flex flex-wrap justify-between gap-2 text-sm" role="status"><strong>{page.total.toLocaleString()} stored records · {page.storage}</strong><span>Read from SQLite: {new Date(page.checked_at).toLocaleTimeString()}</span></div><div className="max-h-[420px] overflow-auto rounded-xl border border-[#d8e2d9]"><table className="w-full text-left text-xs"><thead className="sticky top-0 bg-[#e8f0e9]"><tr>{page.columns.map(col=><th key={col} className="whitespace-nowrap px-3 py-3">{col}</th>)}</tr></thead><tbody>{page.rows.map((row,index)=><tr key={index} className="border-t border-[#e2e8e2]">{page.columns.map(col=><td key={col} className="max-w-64 break-words px-3 py-2">{row[col]===null||row[col]===undefined?'—':String(row[col])}</td>)}</tr>)}</tbody></table>{page.rows.length===0&&<p className="p-4 text-sm">No stored records in this view yet.</p>}</div><div className="flex flex-wrap items-center gap-3"><button className={button} disabled={offset===0||busy} onClick={()=>setOffset(value=>Math.max(0,value-20))}>Previous records</button><span className="text-sm">{page.total?offset+1:0}–{Math.min(offset+20,page.total)} of {page.total.toLocaleString()}</span><button className={button} disabled={offset+20>=page.total||busy} onClick={()=>setOffset(value=>value+20)}>Next records</button></div></>}
    {selected.tables.find(t=>t.name===table)&&<details className="rounded-xl border p-3 text-sm"><summary className="cursor-pointer font-bold">Stored table columns and SQLite types</summary><p className="mt-2">{selected.tables.find(t=>t.name===table)?.columns.map(c=>`${c.name}: ${c.type}`).join(' · ')}</p></details>}</>}
    <aside className="rounded-xl bg-[#f1f4ef] p-4 text-sm"><strong>Demo sequence</strong><ol className="mt-2 list-decimal space-y-1 pl-5"><li>Keep this view open as admin.</li><li>Submit a synthetic complaint in a second service-desk tab and note its ticket ID.</li><li>Watch it appear in the complaints JSON view, then inspect audit and agent events.</li><li>Refresh the page: the saved record is still present. Persistent files also survive a backend restart.</li></ol><p className="mt-3">A WAL file holds recent database writes until SQLite checkpoints them into the main file. Counts include committed WAL records, even when the main file still looks small in Explorer.</p></aside>
  </section>
}

export function DatabaseExplorerButton(){
  const [open,setOpen]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{if(open)dialog.current?.showModal();else dialog.current?.close()},[open])
  return <><button type="button" className={button} onClick={()=>setOpen(true)}>Database explorer</button><dialog ref={dialog} aria-label="Database explorer" onCancel={()=>setOpen(false)} className="m-auto max-h-[92dvh] w-[min(1180px,calc(100%-24px))] overflow-y-auto rounded-2xl border border-[#c6d2c8] bg-white p-5 backdrop:bg-black/40"><div className="mb-3 flex justify-end"><button type="button" className={button} onClick={()=>setOpen(false)}>Close database explorer</button></div>{open&&<DatabaseExplorer/>}</dialog></>
}

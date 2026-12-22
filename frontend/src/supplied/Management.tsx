import { useEffect, useRef, useState } from 'react'
import { fieldGroups, moduleMetrics, initialRecords, districts, normalise, shutdownConflicts, type Entry, type Log } from './ManagementData'
import ManagementInsights from './ManagementInsights'
import { expandWorkspace, personnelWork, workbookHistory, workSummary } from './WorkspaceSeed'

type RecordRow = [id: string, name: string, area: string, detail: string, status: string]
type Directory = { label: string; title: string; description: string; detail: string; rows: RecordRow[] }

export const directories: Directory[] = [
  {
    label: 'Managers', title: 'Manager Management', description: 'Manage district leadership, responsibilities, and operational performance.', detail: 'Assigned division',
    rows: [['MGR-104','Ananya Rao','Visakhapatnam','Waltair division','Active'],['MGR-112','Vikram Naidu','NTR','Vijayawada urban division','Active'],['MGR-127','Meera Devi','Tirupati','Tirupati rural division','On leave']],
  },
  {
    label: 'Engineers', title: 'Engineering Team Management', description: 'Review engineering assignments, asset coverage, and technical workload.', detail: 'Specialization',
    rows: [['ENG-207','Harika Reddy','NTR','Feeder protection','Assigned'],['ENG-215','Kiran Babu','Kakinada','Load analysis','Available'],['ENG-229','Lakshmi Priya','Guntur','Distribution maintenance','Assigned']],
  },
  {
    label: 'Field Technicians', title: 'Field Operations Management', description: 'Allocate field work and review availability without tracking personal locations.', detail: 'Skill / operational area',
    rows: [['TEC-303','Arjun Raju','Visakhapatnam','Transformer service · Waltair','On inspection'],['TEC-317','Nisha Rao','Krishna','Metering · Machilipatnam','Available'],['TEC-322','Ravi Teja','Tirupati','Feeder inspection · Renigunta','Assigned']],
  },
  {
    label: 'Complaints', title: 'Complaint Management Centre', description: 'Triage consumer reports, review evidence, and prepare updates without confirming unverified outages.', detail: 'Report details',
    rows: [['CMP-419','Power cut','NTR','Patamata · Service ••••4281','Unverified'],['CMP-424','Low voltage','Guntur','Nallapadu · Service ••••7132','Investigating'],['CMP-437','Meter problem','Tirupati','Renigunta · Service ••••6095','Awaiting verification']],
  },
  {
    label: 'Consumers', title: 'Consumer Database Management', description: 'Review service connections, tariffs, and asset mapping with masked consumer identifiers.', detail: 'Consumer category',
    rows: [['CON-531','Consumer ••284','NTR','Residential · Service ••••4281','Active'],['CON-542','Consumer ••617','Guntur','Agricultural · Service ••••7132','Active'],['CON-549','Consumer ••823','Tirupati','Commercial · Service ••••6095','Pending']],
  },
  {
    label: 'Feeders', title: 'Feeder Network Management', description: 'Review feeder loading, district coverage, and illustrative demand scenarios.', detail: 'Substation',
    rows: [['FDR-610','Patamata 11 kV','NTR','6.9 / 8.0 MW','High load'],['FDR-623','Waltair 11 kV','Visakhapatnam','4.3 / 8.0 MW','Operational'],['FDR-634','Renigunta 11 kV','Tirupati','3.8 / 6.0 MW','Under maintenance']],
  },
  {
    label: 'Transformers', title: 'Transformer Asset Management', description: 'Review transformer capacity, loading, maintenance and feeder connections.', detail: 'Location',
    rows: [['TRF-728','Patamata DTR 04','NTR','228 / 250 kVA · FDR-610','High load'],['TRF-732','Waltair DTR 07','Visakhapatnam','174 / 250 kVA · FDR-623','Operational'],['TRF-741','Renigunta DTR 02','Tirupati','83 / 100 kVA · FDR-634','Under inspection']],
  },
  {
    label: 'State Electricity', title: 'Andhra Pradesh Electricity Snapshot', description: 'Compare illustrative peak demand and demand served across selected areas. This is not live telemetry.', detail: 'Peak demand / served',
    rows: [['AP-NORTH','Northern coastal','Visakhapatnam','1,430 / 1,415 MW','15 MW gap'],['AP-EAST','Godavari region','Kakinada','1,105 / 1,099 MW','6 MW gap'],['AP-CENTRAL','Central region','NTR','1,860 / 1,837 MW','23 MW gap'],['AP-SOUTH','Southern region','Tirupati','1,210 / 1,204 MW','6 MW gap'],['AP-WEST','Western region','Kurnool','920 / 918 MW','2 MW gap']],
  },
  {
    label: 'Inspections', title: 'Inspection & Maintenance Control', description: 'Allocate inspections, record evidence, and review maintenance recommendations.', detail: 'Asset / assigned engineer',
    rows: [['INS-812','Feeder protection review','NTR','FDR-610 · ENG-207','In progress'],['INS-829','Transformer condition check','Tirupati','TRF-741 · ENG-229','Awaiting review'],['INS-835','Preventive inspection','Visakhapatnam','FDR-623 · ENG-215','Scheduled']],
  },
  {
    label: 'Assign Roles', title: 'User Roles & Permissions', description: 'Explore sample roles and edit their demo permissions. No actual account access changes here.', detail: 'Example access scope',
    rows: [['MGR-104','District Manager','Visakhapatnam','District operations and approvals','Assigned'],['ENG-207','Engineer','NTR','Assigned assets and inspections','Assigned'],['TEC-317','Field Technician','Krishna','Assigned field tasks only','Assigned'],['OPS-901','Control Room Operator','Guntur','Complaint triage and draft updates','Assigned']],
  },
  {
    label: 'Planned Shutdowns', title: 'Planned Shutdown Management', description: 'Plan draft windows, verify mapped coverage, and review schedule conflicts.', detail: 'Maintenance reason',
    rows: [['SDN-951','Patamata · FDR-610','NTR','Monday, 09:00–11:30','Draft'],['SDN-962','Renigunta · TRF-741','Tirupati','Wednesday, 10:00–12:00','Pending approval'],['SDN-974','Waltair · FDR-623','Visakhapatnam','Friday, 08:30–10:30','Draft']],
  },
  {label:'Support Staff',title:'Customer Support Staff Directory',description:'Browse fictional support staff, availability, specialties and linked work outcomes.',detail:'Specialty',rows:[]},
  {label:'Support Work',title:'Customer Support Work Register',description:'Inspect sample work, completion targets and cases waiting on an external dependency.',detail:'Work source',rows:[]},
  {label:'Workbook History',title:'2025 Fault & Maintenance Archive',description:'Historical synthetic events from the supplied workbook. These records are not active outages, verified incidents or published shutdowns.',detail:'Record type',rows:[]},
]

const field = 'min-h-11 w-full min-w-0 rounded-xl border border-[#dfe3d9] bg-white px-3 text-sm font-semibold'
const card = 'min-w-0 rounded-[24px] border border-white bg-[#fbfbf8] p-4 shadow-[0_5px_16px_#34382b0b] sm:p-5'
const button = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-sm font-extrabold hover:brightness-95'
const format = (value: string) => value.replace(/^(\d{4}-\d{2}-\d{2})T/, '$1 · ')

export const seedWorkspace = () => expandWorkspace(directories.map((item,i) => initialRecords(i,item.rows)))

export default function Management({ index, recordId, workspace, close, go, update, logs }: { index:number;recordId:string|null;workspace:Entry[][];close:()=>void;go:(index:number,id?:string)=>void;update:(index:number,record:Entry,message:string)=>void;logs:Log[] }) {
  const item=directories[index]
  const extra=fieldGroups[index]
  const all=workspace[index]
  const [query,setQuery]=useState('')
  const [global,setGlobal]=useState(false)
  const [filters,setFilters]=useState<Record<string,string>>({})
  const [page,setPage]=useState(0)
  const [detail,setDetail]=useState<string|null>(recordId)
  const [editing,setEditing]=useState<Entry|null>(null)
  const [drawer,setDrawer]=useState(false)
  const [error,setError]=useState('')
  const dialog=useRef<HTMLDialogElement>(null)
  const recordTrigger=useRef<HTMLElement|null>(null)
  const rows=(global?workspace.flatMap((entries,i)=>entries.map(row=>({row,i}))):all.map(row=>({row,i:index}))).filter(({row})=>normalise(Object.entries(row).filter(([key])=>key!=='photo').map(([,value])=>value).join(' ')).includes(normalise(query))&&Object.entries(filters).every(([key,value])=>!value||row[key]===value))
  const filtered=rows.filter(({i})=>i===index).map(({row})=>row)
  const pageSize=24,pageCount=Math.max(1,Math.ceil(rows.length/pageSize)),currentPage=Math.min(page,pageCount-1)
  const visibleRows=rows.slice(currentPage*pageSize,(currentPage+1)*pageSize)
  useEffect(()=>{setPage(0)},[query,global,filters])
  const openRecord=(id:string)=>{recordTrigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setDetail(id)}
  const launch=(i:number,id:string)=>i===index?openRecord(id):go(i,id)
  const selected=all.find(row=>row.id===detail)
  useEffect(()=>{
    if (editing) dialog.current?.showModal()
    else dialog.current?.close()
  },[!!editing])
  const add=(base:Partial<Entry>={})=>{
    setError('')
    setEditing({id:'',name:'',area:districts[0],info:'',status:extra.status[0],...base})
  }
  const save=(row:Entry)=>{
    const errorText=validate(index,row,editing?.id,workspace)
    if (errorText){setError(errorText);return}
    update(index,row,editing?.id?'Updated sample record':'Created sample record');setEditing(null);setDetail(row.id)
  }
  const choices = ['area','division','status','priority','assigned','category','feeder','role'].map(key=>[key,[...new Set((global?workspace.flat():all).map(x=>x[key]).filter(Boolean))].sort()] as const).filter(([,values])=>values.length)
  const addLabel = ['Add new manager','Add engineer','Add technician','Register complaint','Register consumer','Add feeder','Add transformer','','Create inspection','Create demo user','Plan shutdown'][index]
  const cols=extra.fields.filter(([, , , table])=>table)
  const openEdit=(row:Entry)=>{setError('');setEditing(row)}
  const node=(i:number)=> <button key={i} type="button" aria-current={i===index?'page':undefined} onClick={()=>{setDrawer(false);go(i)}} className={`min-h-11 w-full cursor-pointer rounded-xl px-3 text-left text-sm font-extrabold ${i===index?'bg-sector-charcoal text-white':'hover:bg-[#edf0e8]'}`}><span aria-hidden="true" className="mr-2 text-xs">{String(i+1).padStart(2,'0')}</span>{directories[i].label}</button>
  return <section id="management-directory" aria-labelledby="management-heading" className="min-h-[75vh] border-t border-white bg-sector-ivory px-3 py-4 text-sector-charcoal sm:px-5 sm:py-5">
    <div className="grid items-start gap-4 xl:grid-cols-[190px_minmax(0,1fr)]">
      <aside className="sticky top-3 hidden rounded-[22px] border border-white bg-[#fbfbf8] p-2 shadow-sm xl:block"><p className="px-3 py-2 text-xs font-extrabold tracking-[.13em] text-muted uppercase">Workspace</p><nav aria-label="Workspace modules">{directories.map((_,i)=>node(i))}</nav></aside>
      <div className="min-w-0 space-y-4">
        <header className="rounded-[24px] border border-white bg-[radial-gradient(ellipse_at_100%_0%,#d8e9eb,transparent_70%),linear-gradient(150deg,#fcfbf4,#f0f1e6)] p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="rounded-full bg-white px-3 py-1.5 text-xs font-extrabold tracking-wide">ADMIN CONTROL CENTRE · SYNTHETIC DEMO</span><div className="flex flex-wrap gap-2"><button type="button" onClick={()=>setDrawer(true)} className={`${button} bg-white xl:hidden`}>Modules</button><button type="button" onClick={close} className={`${button} bg-white`}>Back to dashboard</button></div></div>
          <h1 id="management-heading" tabIndex={-1} className="mt-3 font-display text-[clamp(2rem,5vw,3.35rem)] leading-none tracking-[-.055em]">{item.title}</h1>
          <p className="mt-2 max-w-3xl text-sm font-semibold text-muted sm:text-base">{item.description}</p>
          <p className="mt-1 text-sm font-bold text-muted">Andhra Pradesh · authenticated SQLite planning data. No live telemetry or published notices.</p>
        </header>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">{moduleMetrics(index,workspace,filtered).map(([label,value],i)=><div key={label} className={card}><span className={`mb-2 block h-1 w-8 rounded-full ${['bg-sector-blue','bg-sector-green','bg-sector-yellow','bg-sector-orange'][i%4]}`}/><p className="font-display text-3xl leading-none tracking-tight">{value}</p><p className="mt-1 text-sm font-bold text-muted">{label}</p></div>)}</div>
        <ManagementInsights index={index} rows={filtered} workspace={workspace} logs={logs} open={openRecord} update={update}/>
        {(index===5||index===6)&&<WorkbookLoad rows={filtered.filter(row=>row.source==='2025 workbook')}/>}
        <div className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-display text-2xl">{index<3||index===4?'Directory':index===9?'Demo users':'Register'}</h2><p role="status" className="text-sm text-muted">{rows.length} matching {rows.length===1?'record':'records'}</p></div>{addLabel&&<button className={`${button} bg-sector-blue`} type="button" onClick={()=>add()}>{addLabel}</button>}</div>
          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <input className={field} type="search" aria-label="Search workspace" placeholder="Search names, IDs, service numbers or locations" value={query} onChange={e=>setQuery(e.target.value)}/>
            <label className="flex min-h-11 items-center gap-2 rounded-xl bg-[#eef0e8] px-3 text-sm font-extrabold"><input type="checkbox" className="size-4 accent-[#27313b]" checked={global} onChange={e=>{setGlobal(e.target.checked);setFilters({})}}/> Search all modules</label>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-6">{choices.map(([key,values])=><label className="min-w-0 text-sm font-bold" key={key}>{({area:'District',assigned:'Assigned employee'} as Record<string,string>)[key]??key[0].toUpperCase()+key.slice(1)}<select className={`${field} mt-1`} value={filters[key]??''} onChange={e=>setFilters(old=>({...old,[key]:e.target.value}))}><option value="">All</option>{values.map(value=><option key={value}>{value}</option>)}</select></label>)}<label className="min-w-0 text-sm font-bold">Date<input type="date" className={`${field} mt-1`} value={filters.date??''} onChange={e=>setFilters(old=>({...old,date:e.target.value}))}/></label></div>
          {rows.length ? <>
            <div className="mt-4 hidden overflow-x-auto rounded-lg md:block"><table className="w-full text-left text-sm"><thead className="bg-[#edf0e8]"><tr>{['Record','District',global?'Module':item.detail,...(global?[]:cols.map(([,label])=>label)),'Status','Details'].map(label=><th key={label} scope="col" className="whitespace-nowrap px-3 py-2.5 font-extrabold">{label}</th>)}</tr></thead><tbody className="divide-y divide-[#e7eae1]">{visibleRows.map(({row,i})=><tr key={`${i}-${row.id}`}><td className="min-w-36 px-3 py-2 font-extrabold">{row.name}<span className="block text-muted">{row.id}</span></td><td className="px-3 py-2">{row.area}</td><td className="min-w-28 px-3 py-2">{global?directories[i].label:row.info}</td>{!global&&cols.map(([key])=><td key={key} className="min-w-28 px-3 py-2">{format(row[key]||'—')}</td>)}<td className="px-3 py-2"><Status value={row.status}/></td><td className="px-3 py-1"><button type="button" onClick={()=>launch(i,row.id)} aria-label={`Open ${row.id}`} className={`${button} bg-[#edf0e8]`}>Open</button></td></tr>)}</tbody></table></div>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 md:hidden">{visibleRows.map(({row,i})=><li key={`${i}-${row.id}`}><button type="button" onClick={()=>launch(i,row.id)} className="w-full cursor-pointer rounded-xl bg-[#edf0e8] p-3 text-left text-sm"><strong className="block">{row.name}</strong><span className="block text-muted">{row.id} · {row.area}</span><span className="mt-1 block">{row.info}</span><span className="mt-2 block"><Status value={row.status}/></span></button></li>)}</ul>
            {pageCount>1&&<nav className="mt-3 flex flex-wrap items-center justify-between gap-2" aria-label="Record pages"><p role="status" className="text-sm text-muted">{currentPage*pageSize+1}–{Math.min(rows.length,(currentPage+1)*pageSize)} of {rows.length}</p><div className="flex gap-2"><button type="button" className={`${button} bg-sector-ivory disabled:opacity-60`} disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Previous</button><button type="button" className={`${button} bg-sector-sky disabled:opacity-60`} disabled={currentPage+1>=pageCount} onClick={()=>setPage(currentPage+1)}>Next</button></div></nav>}
          </> : <p className="mt-4 rounded-xl bg-[#eef1e9] p-4 text-sm font-semibold text-muted">No sample records match your filters.</p>}
        </div>
        {selected&&<section ref={element=>{if(element && element.dataset.open!==selected.id){element.dataset.open=selected.id;requestAnimationFrame(()=>element.focus())}}} tabIndex={-1} className={card} aria-label={`${selected.name} profile`}>
          <div className="flex flex-wrap items-center justify-between gap-2"><div><span className="text-xs font-extrabold tracking-wide text-muted uppercase">{selected.id} · Sample profile</span><h2 className="font-display text-3xl">{selected.name}</h2></div><button className={`${button} bg-[#edf0e8]`} onClick={()=>{setDetail(null);const trigger=recordTrigger.current;if(trigger?.isConnected&&!trigger.closest('[aria-label$=" profile"]'))trigger.focus();else document.getElementById('management-heading')?.focus()}} type="button">Close profile</button></div>
          <dl className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{[['area','District'],['info',item.detail],['status','Status'],...extra.fields].map(([key,label])=><div key={key} className="min-w-0 rounded-xl bg-[#edf0e8] p-3 text-sm"><dt className="text-muted">{label}</dt><dd className="mt-0.5 break-words font-extrabold">{format(selected[key]||'Not recorded')}</dd></div>)}</dl>
          {!!selected.photo&&<EvidencePhoto key={selected.photo} photo={selected.photo}/>}
          <ProfileExtras index={index} row={selected} workspace={workspace} logs={logs} launch={launch}/>
          <div className="mt-3 flex flex-wrap gap-2">{index!==7&&index<12&&selected.source!=='2025 workbook'&&selected.source!=='canonical-complaint'&&<button type="button" className={`${button} bg-sector-blue`} onClick={()=>openEdit(selected)}>Edit / assign record</button>}
            {[3,5,6].includes(index)&&selected.source!=='2025 workbook'&&<button type="button" className={`${button} bg-sector-orange`} onClick={()=>{const asset=index===3?selected.feeder:selected.id;if(!asset)return;update(8,{id:`INS-${Date.now().toString().slice(-7)}`,name:`Review ${asset}`,area:selected.area,info:asset,status:'Pending',asset,category:'Fault Investigation',assigned:selected.assigned,priority:'High',date:new Date().toISOString().slice(0,10)},'Prepared demo inspection request');go(8)}}>Request demo inspection</button>}</div>
        </section>}
      </div>
    </div>
    {drawer&&<Drawer close={()=>setDrawer(false)}>{directories.map((_,i)=>node(i))}</Drawer>}
    <dialog ref={dialog} onCancel={()=>setEditing(null)} className="fixed inset-0 m-auto max-h-[calc(100dvh-24px)] w-[min(680px,calc(100%-24px))] overflow-y-auto rounded-[24px] border border-white bg-[#fbfbf8] p-4 text-sector-charcoal shadow-2xl backdrop:bg-[#27313b70] sm:p-5" aria-labelledby="record-editor-title">
      {editing&&<Editor key={editing.id || 'new'} record={editing} index={index} item={item} workspace={workspace} error={error} save={save} cancel={()=>setEditing(null)}/>}
    </dialog>
  </section>
}

function Drawer({children,close}:{children:React.ReactNode;close:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{ref.current?.showModal()},[])
  return <dialog ref={ref} onCancel={close} onClick={e=>{if(e.target===e.currentTarget)close()}} className="fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[min(300px,90vw)] overflow-y-auto rounded-r-[24px] bg-[#fbfbf8] p-3 backdrop:bg-[#27313b70]" aria-label="Workspace modules"><button type="button" onClick={close} className={`${button} mb-2 bg-[#edf0e8]`}>Close modules</button><nav aria-label="Mobile workspace modules">{children}</nav></dialog>
}

function Editor({record,index,item,workspace,error,save,cancel}:{record:Entry;index:number;item:Directory;workspace:Entry[][];error:string;save:(row:Entry)=>void;cancel:()=>void}) {
  const [draft,setDraft]=useState(record)
  const [fileError,setFileError]=useState('')
  const set=(key:string,value:string)=>setDraft(old=>({...old,[key]:value}))
  const extra=fieldGroups[index]
  const assets=[...workspace[5],...workspace[6]]
  return <form onSubmit={e=>{e.preventDefault();save({...draft,id:draft.id.trim().toUpperCase(),name:draft.name.trim()})}}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id="record-editor-title" className="font-display text-2xl">{record.id?'Edit demo record':'Add demo record'}</h2><button type="button" className={`${button} bg-[#edf0e8]`} onClick={cancel}>Cancel</button></div>
    <p className="mb-3 text-sm text-muted">Use synthetic information only. Draft changes are saved in local SQLite and audited. Operational verification uses dedicated routes.</p>
    <div className="grid gap-2.5 sm:grid-cols-2">
      <label className="text-sm font-bold">Record ID<input className={`${field} mt-1`} autoFocus required maxLength={32} pattern="[A-Za-z0-9-]+" readOnly={!!record.id} value={draft.id} onChange={e=>set('id',e.target.value)}/></label>
      <label className="text-sm font-bold">{index===4?'Masked consumer name':'Record name'}<input className={`${field} mt-1`} required maxLength={110} value={draft.name} onChange={e=>set('name',e.target.value)}/></label>
      <label className="text-sm font-bold">District<select className={`${field} mt-1`} required value={draft.area} disabled={index===10} onChange={e=>set('area',e.target.value)}>{districts.map(value=><option key={value}>{value}</option>)}</select></label>
      <label className="text-sm font-bold">Status<select className={`${field} mt-1`} value={draft.status} onChange={e=>set('status',e.target.value)}>{extra.status.map(value=><option key={value}>{value}</option>)}</select></label>
      <label className="text-sm font-bold">{item.detail}<input className={`${field} mt-1`} value={draft.info} onChange={e=>set('info',e.target.value)}/></label>
      {extra.fields.map(([key,label,type])=><label key={key} className={`text-sm font-bold ${type==='textarea'?'sm:col-span-2':''}`}>{label}{index===10&&key==='asset'?<select required className={`${field} mt-1`} value={draft.asset??''} onChange={e=>{const asset=assets.find(row=>row.id===e.target.value);setDraft(old=>({...old,asset:asset?.id||'',area:asset?.area||old.area,village:asset?.village||'',street:asset?.street||'',consumers:asset?.consumers||'',assigned:asset?.assigned||''}))}}><option value="">Choose mapped asset</option>{assets.map(asset=><option key={asset.id} value={asset.id}>{asset.id} · {asset.name}</option>)}</select>:Array.isArray(type)?<select className={`${field} mt-1`} value={draft[key]??''} onChange={e=>set(key,e.target.value)}><option value="">Choose {label.toLowerCase()}</option>{type.map(value=><option key={value}>{value}</option>)}</select>:type==='textarea'?<textarea className={`${field} mt-1 py-2`} maxLength={1200} rows={2} value={draft[key]??''} onChange={e=>set(key,e.target.value)}/>:<input className={`${field} mt-1`} readOnly={index===10&&['village','street','consumers'].includes(key)} required={index===10&&['start','end','assigned'].includes(key)} type={type||'text'} min={type==='number'?0:undefined} step={type==='number'?'any':undefined} value={draft[key]??''} onChange={e=>set(key,e.target.value)}/>}</label>)}
      {index===8&&<label className="text-sm font-bold sm:col-span-2">Inspection photo · local preview only<input className={`${field} mt-1 py-2`} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>3_000_000||!['image/jpeg','image/png','image/webp'].includes(file.type)){setFileError('Choose a JPG, PNG or WebP under 3 MB.');return}setFileError('');const reader=new FileReader();reader.onload=()=>set('photo',String(reader.result));reader.readAsDataURL(file)}}/></label>}
    </div>
    {(error||fileError)&&<p role="alert" className="mt-3 rounded-xl bg-[#f7e6d3] p-3 text-sm font-bold">{error||fileError}</p>}
    <button type="submit" className={`${button} mt-4 bg-sector-blue`}>Save demo record</button>
  </form>
}

function validate(index:number,row:Entry,previous:string|undefined,workspace:Entry[][]) {
  if(!row.id||!row.name)return 'Provide a record ID and name.'
  if(workspace[index].some(item=>item.id===row.id&&item.id!==previous))return 'That record ID already exists.'
  if(index===4&&!/^Consumer [•*]{2,}\d{2,4}$/i.test(row.name))return 'Use an alias such as Consumer ••123, not a real name.'
  if([3,4].includes(index)&&row.service&&!/^[•*]{3,}\d{2,4}$/.test(row.service))return 'Use a masked service number such as ••••4281.'
  if((row.status==='Resolved – Verified (demo)'||row.status==='Reviewed (demo)')&&(!row.evidence?.trim()||row.evidence.startsWith('Consumer report only.')))return 'Record independent sample field evidence before marking the demo review complete.'
  if(index===10){
    const asset=[...workspace[5],...workspace[6]].find(item=>item.id===row.asset)
    if(!asset||!asset.village||!asset.street||asset.area!==row.area||asset.village!==row.village||asset.street!==row.street)return 'Choose an asset with recorded district, village and street coverage.'
    if(!row.start||!row.end||row.start>=row.end)return 'Enter an end time after the start time (IST).'
    if(!workspace[1].some(engineer=>engineer.id===row.assigned&&engineer.area===row.area))return 'Assign an engineer from the same district. Use their employee ID.'
    const existing=workspace[10].find(other=>other.id===previous)
    if(row.status==='Approved (demo)'&&!['Pending approval','Approved (demo)'].includes(existing?.status||''))return 'Save as pending approval before explicitly approving this demo window.'
    if(row.status==='Active (demo)'&&!['Approved (demo)','Active (demo)'].includes(existing?.status||''))return 'Approve this demo window before marking it active.'
    if(row.status==='Completed (demo)'&&!['Active (demo)','Completed (demo)'].includes(existing?.status||''))return 'Mark this demo window active before completing it.'
    const conflicts=shutdownConflicts(row,workspace)
    if(['Approved (demo)','Active (demo)'].includes(row.status)&&conflicts.length)return `Resolve overlapping asset coverage first: ${conflicts.map(other=>other.id).join(', ')}.`
  }
  return ''
}

function EvidencePhoto({photo}:{photo:string}) {
  const [failed,setFailed]=useState(false)
  return failed?<p className="mt-3 text-sm text-muted">Evidence preview unavailable.</p>:<img src={photo} onError={()=>setFailed(true)} alt="Locally attached demonstration inspection evidence" className="mt-3 max-h-48 max-w-full rounded-xl object-contain"/>
}

function ProfileExtras({index,row,workspace,logs,launch}:{index:number;row:Entry;workspace:Entry[][];logs:Log[];launch:(i:number,id:string)=>void}) {
  const linked=workspace.flatMap((entries,i)=>entries.filter(item=>item.id!==row.id&&(item.assigned===row.id||item.technician===row.id||item.manager===row.id||item.supervisor===row.id||item.asset===row.id||item.feeder===row.id||item.transformer===row.id||item.connectionId===row.id||[row.assigned,row.technician,row.manager,row.supervisor,row.asset,row.feeder,row.transformer,row.connectionId].includes(item.id)||!item.connectionId&&!!row.service&&item.service===row.service&&item.area===row.area)).map(item=>({i,item})))
  const districtRows=(i:number)=>workspace[i].filter(item=>item.area===row.area)
  const inspections=workspace[8].filter(item=>item.assigned===row.id||item.technician===row.id)
  const conflicts=index===10?shutdownConflicts(row,workspace):[]
  const work=workSummary(personnelWork(index,row.id,workspace))
  return <div className="mt-4 space-y-2 text-sm">
    {index===0&&<p className="font-extrabold">District workload: {districtRows(1).length} engineers · {districtRows(2).length} technicians · {districtRows(3).length} complaints · {districtRows(10).filter(x=>x.status==='Pending approval').length} pending approvals · {districtRows(8).filter(x=>x.status==='Reviewed (demo)').length} reviewed inspections</p>}
    {[1,2].includes(index)&&<p className="font-extrabold">Inspection workload: {inspections.filter(x=>x.status!=='Reviewed (demo)').length} open · {inspections.filter(x=>x.status==='Reviewed (demo)').length} completed · {inspections.filter(x=>x.priority==='Critical').length} critical</p>}
    {[0,1,2,11].includes(index)&&<section className="rounded-xl bg-sector-ivory p-3"><h3 className="font-extrabold">Sample work outcomes</h3><p>{work.assigned} work items · {work.open} open · {work.completed} with completion dates · {work.holds} external holds · {work.rework} with rework recorded.</p><p className="mt-1">{work.rate===null?'Not enough dated completions to calculate an on-time rate.':`${work.rate.toFixed(1)}% on time (${work.onTime} of ${work.scored} comparable completions).`} External holds and missing dates are not scored. This is not an employee rating.</p></section>}
    {row.source==='2025 workbook'&&<p className="text-muted">2025 synthetic workbook · fictional location · {row.sourceStatus?`source status: ${row.sourceStatus}`:'not a live reading or event'}.</p>}
    {index===4&&<p className="font-extrabold">Consumption history: {row.usage||'Not recorded'} {row.usage?'kWh at the latest sample reading.':''} Meter identifiers are not exposed.</p>}
    {index===10&&row.start&&row.end&&<p className="font-extrabold">Estimated duration: {Math.max(0,(Date.parse(row.end+'+05:30')-Date.parse(row.start+'+05:30'))/3600000).toFixed(1)} hours · notifications remain drafts.</p>}
    {!!conflicts.length&&<p className="rounded-lg bg-[#f5e3c8] p-2 font-extrabold">Conflicting windows: {conflicts.map(item=>item.id).join(', ')}</p>}
    <h3 className="font-extrabold">Linked records</h3>{linked.length?<><div className="flex flex-wrap gap-2">{linked.slice(0,24).map(({i,item})=><button type="button" key={`${i}-${item.id}`} className={`${button} bg-[#edf0e8]`} onClick={()=>launch(i,item.id)}>{item.id} · {item.status}</button>)}</div>{linked.length>24&&<p className="text-muted">Showing 24 of {linked.length} links. Use the workspace search to find more.</p>}</>:<p className="text-muted">No linked records in the demonstration dataset.</p>}
    <h3 className="font-extrabold">Activity history</h3>{logs.filter(log=>log.id===row.id&&log.index===index).map((log,i)=><p key={i} className="text-muted">{log.message} · {new Date(log.time).toLocaleString()}</p>)}<p className="text-muted">Initial sample record · illustrative baseline</p>
  </div>
}

function WorkbookLoad({rows}:{rows:Entry[]}){
  const [pick,setPick]=useState('')
  const [month,setMonth]=useState('2025-12')
  const asset=rows.find(row=>row.id===pick)??rows[0]
  if(!asset)return null
  const months=workbookHistory(asset.id)
  const selected=months.find(item=>item.month===month)??months.at(-1)
  if(!selected)return null
  const transformer=asset.id.startsWith('T-'), max=Math.max(1,...months.map(item=>item.peak))
  const utilization=transformer?null:selected.peak/(Number(asset.rating)*1000)*100
  return <section className={card}><h2 className="font-display text-2xl">2025 workbook load history</h2><p className="mt-1 text-sm text-muted">Synthetic hourly readings, aggregated into calendar months. Fictional workbook locations are kept separate from operational demo districts.</p><div className="mt-3 grid gap-2 sm:grid-cols-2"><label className="text-sm font-bold">Historical asset<select className={`${field} mt-1`} value={asset.id} onChange={e=>setPick(e.target.value)}>{rows.map(row=><option key={row.id} value={row.id}>{row.id} · {row.name}</option>)}</select></label><label className="text-sm font-bold">Month<select className={`${field} mt-1`} value={selected.month} onChange={e=>setMonth(e.target.value)}>{months.map(item=><option key={item.month}>{item.month}</option>)}</select></label></div><div className="mt-3 flex h-24 items-end gap-1 rounded-xl bg-sector-ivory p-2" aria-label="Monthly peak load"><>{months.map(item=><button type="button" key={item.month} className={`h-full min-w-0 flex-1 cursor-pointer content-end rounded-md ${item.month===selected.month?'bg-sector-yellow':'bg-white'}`} aria-pressed={item.month===selected.month} aria-label={`${item.month}, peak ${item.peak.toFixed(2)} kW`} onClick={()=>setMonth(item.month)}><span className="block rounded-t bg-sector-blue" style={{height:`${100*item.peak/max}%`}}/></button>)}</></div><p className="mt-2 text-sm font-bold" aria-live="polite">{selected.count} hourly readings · {selected.average.toFixed(2)} kW average · {selected.peak.toFixed(2)} kW peak · {selected.energy.toLocaleString('en-IN',{maximumFractionDigits:2})} kWh for the month.</p><p className="mt-1 text-sm text-muted">{utilization===null?'Transformer utilization is unavailable: power factor or measured kVA is not in the workbook.':`${utilization.toFixed(2)}% peak utilization (peak kW ÷ rated kW).`} {asset.historicalAlerts} source alerts across 2025; these are not verified faults.</p></section>
}

function Status({value}:{value:string}) {
  const attention = /high|pending|unverified|maintenance|investigating|awaiting|gap/i.test(value)
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold ${attention ? 'bg-[#faebca] text-[#68481f]' : 'bg-[#e2ecdf] text-[#36523c]'}`}>{value}</span>
}

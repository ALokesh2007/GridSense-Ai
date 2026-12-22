import AccountSettings from './AccountSettings'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { fieldGroups, type Entry, type Log } from './ManagementData'
import { areas, modules, registers, today, isOpen, scoped, matches, overviewMetrics, managerMetrics, columns, scopedValue, risk } from './ManagerData'
import { NetworkMap, LoadScenario, RegionalReports } from './ManagerVisuals'

export const surface='min-w-0 rounded-[24px] border border-white bg-white p-4 shadow-[0_5px_16px_#34382b0b] sm:p-5'
export const button='inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-sector-ivory px-4 text-sm font-extrabold hover:brightness-95'
export const action=`${button} bg-sector-blue`
export const input='min-h-11 w-full min-w-0 rounded-xl border border-sector-charcoal/25 bg-white px-3 text-sm font-semibold'
export const title='font-display text-[24px] leading-tight tracking-[-.035em]'
const subtitle='Monitor electricity distribution operations, supervise technical teams, manage consumer complaints and coordinate infrastructure across your assigned region.'
const tones=['bg-sector-sky','bg-sector-green','bg-sector-yellow','bg-sector-orange']
const paths = {
  overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  engineer:'M3 17v-2h18v2H3z M5 15v-2a7 7 0 0 1 5-7m4 0a7 7 0 0 1 5 7v2 M10 12V5h4v7',
  tools:'m14 6 4 4 3-3a6 6 0 0 1-8 8l-6 6-4-4 6-6a6 6 0 0 1 8-8z',
  message:'M4 4h16v12H9l-5 4z M8 8h8m-8 4h6',
  people:'M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m19 0v-2a4 4 0 0 0-3-4 M13 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0m3-3a3.5 3.5 0 0 1 0 7',
  bolt:'m13 2-9 12h7l-1 8 10-12h-7l1-8z',
  layers:'m12 3 9 5-9 5-9-5 9-5z M3 12l9 5 9-5M3 16l9 5 9-5',
  checklist:'M9 5H5v16h14V5h-4 M9 3h6v4H9z M8 13l2 2 5-5',
  hierarchy:'M9 3h6v6H9z M3 16h6v5H3z M15 16h6v5h-6z M12 9v4m-6 3v-3h12v3',
  chart:'M4 3v17h17 M7 15l4-5 4 2 5-6',
  search:'M16 16l5 5 M18 11a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
  bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0',
  sun:'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8zm0-6v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  arrow:'M6 18 18 6M8 6h10v10', menu:'M4 6h16M4 12h16M4 18h16', close:'m6 6 12 12M18 6 6 18', pin:'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 0 1 16 0z M12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
}
export function Glyph({name,size=18}:{name:keyof typeof paths;size?:number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d={paths[name]}/></svg>
}

type Link=(i:number,id?:string)=>void
type Update=(i:number,row:Entry,message:string)=>void
type RefRow={i:number;row:Entry}
type Alert={key:string;i:number;id:string;label:string;detail:string;attention?:boolean}

export default function ManagerCentre({workspace,logs,update,exit}:{workspace:Entry[][];logs:Log[];update:Update;exit:()=>void}) {
  const [mod,setMod]=useState(0)
  const [district,setDistrict]=useState('')
  const [division,setDivision]=useState('')
  const [detail,setDetail]=useState<RefRow|null>(null)
  const [search,setSearch]=useState('')
  const [searchOpen,setSearchOpen]=useState(false)
  const [panel,setPanel]=useState<'menu'|'alerts'|'profile'|'settings'|null>(null)
  const [read,setRead]=useState<string[]>([])
  const [dense,setDense]=useState(false)
  const [onlyUnread,setOnlyUnread]=useState(false)
  const [feedback,setFeedback]=useState('')
  const h=useRef<HTMLHeadingElement>(null)
  const current=modules.find(item=>item.id===mod)??modules[0]
  const region=workspace.map((rows,i)=>i===7||i===9?[]:rows.filter(row=>scoped(row,district,division)))
  const allowed=workspace.map((rows,i)=>registers.includes(i)?rows.filter(row=>scoped(row,'','')):[])
  const manager=workspace[0].find(row=>row.id==='MGR-112')
  const alerts=buildAlerts(region,logs)
  const unread=alerts.filter(item=>!read.includes(item.key)).length
  const found=search.trim()?allowed.flatMap((rows,i)=>rows.filter(row=>matches(row,search)).map(row=>({i,row}))).slice(0,12):[]
  const active=detail&&region[detail.i]?.find(row=>row.id===detail.row.id)
  useEffect(()=>{h.current?.focus();},[mod])
  const go:Link=(i,id)=>{
    if(!modules.some(item=>item.id===i))return
    if(id){
      const row=allowed[i]?.find(item=>item.id===id)
      if(!row)return
      if(!scoped(row,district,division)){setDistrict(row.area);setDivision(row.division)}
      setDetail({i,row})
    }else setDetail(null)
    setPanel(null);setSearchOpen(false);setSearch('');setFeedback('');setMod(i)
  }
  const save:Update=(i,row,message)=>{
    const previous=workspace[i].find(item=>item.id===row.id)
    if(!registers.includes(i)||!scoped(row,'','')||(previous&&!scoped(previous,'','')))return
    update(i,row,`Manager demo · ${message}`)
    setFeedback(`${message}. Shared with the Admin demo in this session.`)
  }
  const nav=<nav aria-label="Manager modules" className="space-y-1">{modules.map(item=><button key={item.id} type="button" aria-current={mod===item.id?'page':undefined} onClick={()=>go(item.id)} className={`flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-extrabold ${mod===item.id?'bg-sector-charcoal text-white':'hover:bg-sector-ivory'}`}><span className={mod===item.id?'text-sector-sky':'text-sector-charcoal'}><Glyph name={item.icon} size={17}/></span>{item.label}</button>)}</nav>
  return <main className="mx-auto max-w-[1600px] px-3 py-4 text-sector-charcoal sm:px-6 sm:py-6 lg:px-8 lg:py-7 print:max-w-none print:p-0">
    <header className="relative z-20 flex flex-wrap items-center gap-2 rounded-[24px] border border-white bg-white px-3 py-2 shadow-[0_5px_16px_#34382b0b] sm:px-4 print:hidden">
      <button type="button" onClick={()=>go(0)} aria-label="Kinetiq Manager overview" className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-1"><span className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-sector-yellow to-sector-orange"><Glyph name="sun" size={19}/></span><span className="font-display text-2xl tracking-[-.05em]">Kinetiq<span className="text-sector-charcoal">.</span></span></button>
      <span className="hidden border-l border-sector-ivory px-2 text-sm font-extrabold xl:block">Manager Control Centre</span>
      <button type="button" className={`${button} xl:hidden`} onClick={()=>setPanel('menu')} aria-haspopup="dialog"><Glyph name="menu"/> Modules</button>
      <div className="relative order-last w-full min-w-0 sm:order-none sm:flex-1" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setSearchOpen(false)}} onKeyDown={e=>{if(e.key==='Escape'){setSearchOpen(false);e.stopPropagation()}}}>
        <div className="relative"><span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center"><Glyph name="search" size={16}/></span><input type="search" aria-label="Global search in assigned regions" aria-expanded={searchOpen&&!!search.trim()} aria-controls="manager-search-results" placeholder="Search people, assets, complaints…" className={`${input} bg-sector-ivory pl-9`} value={search} onChange={e=>{setSearch(e.target.value);setSearchOpen(true)}} onFocus={()=>setSearchOpen(true)}/></div>
        <div id="manager-search-results" hidden={!searchOpen||!search.trim()} className="absolute inset-x-0 top-full z-30 mt-2 max-h-[55dvh] overflow-y-auto rounded-2xl border border-sector-charcoal/15 bg-white p-2 shadow-lg">{found.length?found.map(({i,row})=><button key={`${i}-${row.id}`} onClick={()=>go(i,row.id)} type="button" className="block min-h-11 w-full cursor-pointer rounded-xl px-3 py-2 text-left text-sm hover:bg-sector-ivory"><strong>{row.name}</strong><span className="block text-muted">{row.id} · {row.area} · {modules.find(item=>item.id===i)?.label}</span></button>):<p className="p-3 text-sm text-muted">No matching records in your demo scope.</p>}</div>
      </div>
      <div className="ml-auto flex items-center gap-1.5">
        <button type="button" className={`${button} relative size-11 px-0`} onClick={()=>setPanel('alerts')} aria-haspopup="dialog" aria-label={`Notifications, ${unread} unread`}><Glyph name="bell"/>{unread>0&&<span className="absolute right-1 top-0 rounded-full bg-sector-orange px-1 text-xs">{unread}</span>}</button>
        <button type="button" className={`${button} px-2.5`} onClick={()=>setPanel('profile')} aria-haspopup="dialog" aria-label="Manager profile"><span className="grid size-7 place-items-center rounded-full bg-sector-sky text-xs">VN</span><span className="hidden sm:inline">{manager?.name||'Manager profile'}</span></button>
      </div>
    </header>
    <div className="mt-3 grid items-start gap-3 xl:grid-cols-[223px_minmax(0,1fr)] print:block">
      <aside className={`${surface} sticky top-4 hidden max-h-[calc(100dvh-2rem)] overflow-y-auto p-2.5 xl:block print:hidden`}><p className="px-2.5 pb-2 pt-1 text-xs font-extrabold uppercase tracking-[.15em] text-muted">Manager workspace</p>{nav}<button type="button" onClick={exit} className={`${button} mt-3 w-full justify-between`}>Return to Admin <Glyph name="arrow" size={15}/></button></aside>
      <div className="min-w-0 space-y-3">
        <section className="rounded-[24px] border border-white bg-gradient-to-br from-white via-sector-ivory to-sector-sky p-4 shadow-[0_5px_16px_#34382b0b] sm:p-6 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="rounded-full bg-white px-3 py-1.5 text-xs font-extrabold uppercase tracking-[.12em]">Andhra Pradesh · Manager workspace</span><span className="rounded-full bg-sector-yellow px-3 py-1.5 text-xs font-extrabold">Authenticated · synthetic data</span></div>
          <h1 ref={h} tabIndex={-1} className="mt-3 font-display text-[clamp(2.15rem,5vw,3.7rem)] leading-[.97] tracking-[-.055em]">{current.title}</h1>
          <p className="mt-2 max-w-3xl text-sm font-semibold sm:text-base">{mod===0?subtitle:'View and coordinate sample operations within your assigned regions.'}</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <label className="min-w-0 text-sm font-extrabold">Assigned district<select className={`${input} mt-1`} value={district} onChange={e=>{setDistrict(e.target.value);setDivision('');setDetail(null)}}><option value="">All assigned districts</option>{areas.map(a=><option key={a.district}>{a.district}</option>)}</select></label>
            <label className="min-w-0 text-sm font-extrabold">Assigned division<select className={`${input} mt-1`} value={division} onChange={e=>{setDivision(e.target.value);setDetail(null)}}><option value="">All assigned divisions</option>{areas.filter(a=>!district||a.district===district).map(a=><option key={a.division}>{a.division}</option>)}</select></label>
            <div className="rounded-xl bg-white px-3 py-2 text-sm"><span className="block text-muted">Operational region</span><strong>{areas.filter(a=>(!district||a.district===district)&&(!division||a.division===division)).map(a=>a.region).join(' / ')}</strong></div>
            <div className="rounded-xl bg-white px-3 py-2 text-sm"><span className="block text-muted">Employee ID</span><strong>{manager?.id||'MGR-112'}</strong></div>
          </div>
          <p className="mt-3 text-sm text-muted">Demo scope only, not security enforcement. Changes reset on reload.</p>
        </section>
        {feedback&&<p role="status" className="rounded-xl bg-sector-green p-3 text-sm font-bold print:hidden">{feedback}</p>}
        {mod===0?<Overview workspace={region} alerts={alerts} go={go} select={(area,division)=>{setDistrict(area);setDivision(division)}} showAlerts={()=>setPanel('alerts')}/>
          :mod===12?<RegionalReports workspace={region} stateRows={workspace[7]} go={go} scope={[district,division].filter(Boolean).join(' · ')||'All assigned regions'}/>
          :<Register key={`${mod}-${district}-${division}`} index={mod} workspace={region} all={allowed} active={active?{i:detail!.i,row:active}:null} compact={dense} logs={logs} go={go} update={save} clear={()=>setDetail(null)} regionArea={areas.find(a=>(!district||a.district===district)&&(!division||a.division===division))??areas[0]}/>}
      </div>
    </div>
    {panel==='menu'&&<Modal title="Manager modules" drawer close={()=>setPanel(null)}>{nav}<button type="button" onClick={exit} className={`${button} mt-3 w-full`}>Return to Admin</button></Modal>}
    {panel==='alerts'&&<Modal title="Notifications & alerts" close={()=>setPanel(null)}><div className="flex flex-wrap gap-2"><button type="button" className={button} aria-pressed={onlyUnread} onClick={()=>setOnlyUnread(!onlyUnread)}>{onlyUnread?'Show all':'Show unread only'}</button><button type="button" className={action} onClick={()=>setRead(prev=>[...new Set([...prev,...alerts.map(item=>item.key)])])}>Mark all as read</button></div><div className="mt-3"><Activity alerts={alerts.filter(item=>!onlyUnread||!read.includes(item.key))} read={read} open={item=>{setRead(prev=>[...prev,item.key]);go(item.i,item.id)}}/></div></Modal>}
    {panel==='profile'&&<Modal title="Manager profile" close={()=>setPanel(null)}><div className="rounded-xl bg-sector-ivory p-4 text-sm"><strong className="block text-lg">{manager?.name||'Demo manager'}</strong><p>{manager?.id||'MGR-112'} · Regional Operations Manager</p><p className="mt-2">{areas.map(a=>`${a.district} · ${a.division}`).join(' / ')}</p></div><div className="mt-3 flex flex-wrap gap-2"><button type="button" className={action} onClick={()=>setPanel('settings')}>Profile Settings</button><button type="button" className={button} onClick={exit}>Logout of demo workspace</button></div><p className="mt-2 text-sm text-muted">Logout returns to the Admin preview. There is no authenticated session.</p></Modal>}
    {panel==='settings'&&<Modal title="Profile Settings" close={()=>setPanel(null)}><AccountSettings/><label className="flex min-h-11 items-center gap-2 text-sm font-bold"><input type="checkbox" checked={dense} onChange={e=>setDense(e.target.checked)} className="size-4 accent-sector-charcoal"/> Compact directory rows</label><label className="flex min-h-11 items-center gap-2 text-sm font-bold"><input type="checkbox" checked={onlyUnread} onChange={e=>setOnlyUnread(e.target.checked)} className="size-4 accent-sector-charcoal"/> Show unread alerts by default</label><p className="mt-2 text-sm text-muted">Display preferences apply only while this demo workspace is open.</p></Modal>}
  </main>
}

function Modal({title:heading,children,close,drawer=false}:{title:string;children:ReactNode;close:()=>void;drawer?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const el=ref.current;el?.showModal();return()=>el?.close()},[])
  return <dialog ref={ref} aria-label={heading} onCancel={e=>{e.preventDefault();close()}} className={`fixed overflow-y-auto border border-white bg-white p-4 text-sector-charcoal shadow-2xl backdrop:bg-sector-charcoal/50 ${drawer?'inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[min(310px,90vw)] rounded-r-[24px]':'inset-0 m-auto max-h-[calc(100dvh-24px)] w-[min(720px,calc(100%-24px))] rounded-[24px] sm:p-6'}`}>
    <div className="mb-3 flex items-center justify-between gap-2"><h2 className={title}>{heading}</h2><button type="button" autoFocus className={`${button} size-11 px-0`} aria-label="Close dialog" onClick={close}><Glyph name="close"/></button></div>{children}
  </dialog>
}

function buildAlerts(rows:Entry[][],logs:Log[]):Alert[] {
  const alert=(i:number,row:Entry,label:string,attention=false):Alert=>({key:`${i}-${row.id}-${label}`,i,id:row.id,label,detail:`${row.id} · ${row.area} · ${row.status}`,attention})
  return [
    ...logs.flatMap(log=>{const row=rows[log.index]?.find(item=>item.id===log.id);return row&&registers.includes(log.index)?[{...alert(log.index,row,log.message),key:`${log.id}-${log.time}-${log.message}`}]:[]}),
    ...rows[3].filter(isOpen).map(row=>alert(3,row,row.priority==='Critical'?'Critical complaint · unverified':'Consumer complaint',true)),
    ...rows[5].filter(row=>risk(row)==='High'||row.status==='High load').map(row=>alert(5,row,'Feeder overload scenario',true)),
    ...rows[6].filter(row=>risk(row)==='High'||row.status==='High load').map(row=>alert(6,row,'Transformer load warning · sample',true)),
    ...rows[8].filter(isOpen).map(row=>alert(8,row,row.status==='Awaiting review'?'Inspection report awaiting review':'Field inspection update',row.priority==='Critical')),
    ...rows[5].filter(row=>row.status==='Under maintenance').map(row=>alert(5,row,'Maintenance activity')),
  ]
}
function Activity({alerts,read=[],open}:{alerts:Alert[];read?:string[];open:(alert:Alert)=>void}) {
  return alerts.length?<ul className="divide-y divide-sector-charcoal/10">{alerts.map(item=><li key={item.key}><button type="button" onClick={()=>open(item)} className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl px-2 py-2 text-left text-sm hover:bg-sector-ivory"><span className={`size-2.5 shrink-0 rounded-full ${read.includes(item.key)?'bg-sector-ivory':item.attention?'bg-sector-orange':'bg-sector-blue'}`}/><span className="min-w-0 flex-1"><strong className="block break-words">{item.label}</strong><span className="text-muted">{item.detail}</span></span><Glyph name="arrow" size={14}/></button></li>)}</ul>:<p className="p-2 text-sm text-muted">No updates match this view.</p>
}

function Overview({workspace,alerts,go,select,showAlerts}:{workspace:Entry[][];alerts:Alert[];go:Link;select:(area:string,division:string)=>void;showAlerts:()=>void}) {
  const metrics=overviewMetrics(workspace)
  const infrastructure=[...workspace[5],...workspace[6]], open=workspace[3].filter(isOpen)
  const statuses:[string,number,string][]=[['Normal operations',infrastructure.filter(row=>row.status==='Operational').length,tones[1]],['High-load assets',infrastructure.filter(row=>row.status==='High load').length,tones[2]],['Assets requiring attention',infrastructure.filter(row=>['Attention required','Inspection required','Under inspection'].includes(row.status)).length,tones[3]],['Pending field inspections',workspace[8].filter(isOpen).length,tones[0]],['Active complaints',open.length,tones[3]],['Upcoming maintenance',workspace[10].filter(row=>row.start?.slice(0,10)>=today()&&row.status!=='Completed (demo)').length,tones[2]]]
  const high=infrastructure.filter(row=>risk(row)==='High')
  return <>
    <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-4">{metrics.map(([i,label,count],n)=><button className={`${surface} cursor-pointer text-left hover:bg-sector-ivory`} key={label} onClick={()=>go(i)} type="button"><span className={`mb-2 grid size-8 place-items-center rounded-full ${tones[n%4]}`}><Glyph name={modules.find(item=>item.id===i)?.icon??'overview'} size={16}/></span><span className="block font-display text-4xl leading-none tracking-tight">{count}</span><span className="mt-1 block text-sm font-bold text-muted">{label}</span></button>)}</div>
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <NetworkMap workspace={workspace} go={go} select={select}/>
      <section className={surface}><h2 className={title}>Operational status</h2><p className="mt-1 text-sm text-muted">Current state of the scoped demo register.</p><dl className="mt-3 divide-y divide-sector-charcoal/10">{statuses.map(([label,value,tone])=><div key={label} className="flex min-h-11 items-center gap-2 py-1 text-sm"><span aria-hidden="true" className={`size-2.5 rounded-full ${tone}`}/><dt className="flex-1 font-bold">{label}</dt><dd className="font-display text-xl">{value}</dd></div>)}</dl></section>
    </div>
    <div className="grid gap-3 lg:grid-cols-2"><section className={surface}><div className="flex flex-wrap items-center justify-between gap-1"><h2 className={title}>Recent activity</h2><button type="button" onClick={showAlerts} className={button}>All notifications</button></div><Activity alerts={alerts.slice(0,5)} open={item=>go(item.i,item.id)}/></section>
      <section className={`${surface} bg-gradient-to-br from-white to-sector-sky`}><span className="rounded-full bg-sector-yellow px-3 py-1 text-xs font-extrabold">RULE-BASED · NOT AI</span><h2 className={`${title} mt-2`}>Operational review suggestions</h2><p className="mt-2 text-sm font-semibold">{high.length?`Review load assumptions for ${high.map(row=>row.id).join(', ')}. Their 24-hour sample scenarios reach or exceed rated capacity.`:'No assets reach their rating in the current 24-hour sample scenario.'}</p><p className="mt-2 text-sm">{open.length?`Check field evidence for ${open.length} open consumer reports. A shared asset or address does not verify a common fault.`:'No open consumer reports in the current selection.'}</p><p className="mt-3 text-sm font-bold">No live or independently verified operational facts are available in this demo.</p></section></div>
  </>
}

const closed = ['Resolved – Verified (demo)','Reviewed (demo)']
const baseNames:Record<number,string>={1:'Engineering specialization',2:'Skill category',3:'Original complaint',4:'Connection summary',5:'Substation',6:'Asset location',8:'Inspection summary'}
const addText:Record<number,string>={1:'Add Engineer',2:'Add Field Technician',8:'Create Inspection Request'}
const profileFields:Record<number,string[]>={1:['division','substation','contact','supervisor','feeder','transformer','responsibility'],2:['division','village','supervisor','asset','contact','responsibility'],3:['consumer','service','category','village','street','date','reported','feeder','transformer','assigned','priority','evidence','draft'],4:['category','service','village','street','feeder','transformer','tariff','usage','interruptions','maintenance'],5:['voltage','rating','load','peak','prediction','transformers','consumers','assigned','recommendation'],6:['feeder','rating','load','peak','prediction','consumers','date','assigned','evidence','recommendation'],8:['category','asset','village','assigned','technician','priority','date','equipment','readings','evidence','recommendation','followup']}
const labels:Record<string,string>={prediction:'Scenario peak',division:'Division',recommendation:'Maintenance recommendation',status:'Status',area:'District',roleRequest:'Admin role change request'}

function Register({index,workspace,all,active,compact,logs,go,update,clear,regionArea}:{index:number;workspace:Entry[][];all:Entry[][];active:RefRow|null;compact:boolean;logs:Log[];go:Link;update:Update;clear:()=>void;regionArea:typeof areas[number]}) {
  const [query,setQuery]=useState('')
  const [status,setStatus]=useState('')
  const [editing,setEditing]=useState<RefRow|null>(null)
  const [request,setRequest]=useState<{row:Entry;i:number;kind:string}|null>(null)
  const [local,setLocal]=useState<RefRow|null>(null)
  const [photoError,setPhotoError]=useState(false)
  const focus=useRef<HTMLElement>(null)
  const trigger=useRef<HTMLElement|null>(null)
  const source:RefRow[]=index===11?[1,2].flatMap(i=>workspace[i].map(row=>({i,row:{...row,staffRole:i===1?'Engineer':'Field Technician',workload:String(workspace[8].filter(item=>isOpen(item)&&(item.assigned===row.id||item.technician===row.id)).length)}}))):workspace[index].map(row=>({i:index,row}))
  const rows=source.filter(({row})=>matches(row,query)&&(!status||row.status===status))
  const selected=active??(local&&source.find(({row})=>row.id===local.row.id))??null
  const sel=selected?.row
  const selectedIndex=selected?.i??index
  useEffect(()=>{setPhotoError(false);if(sel?.id)focus.current?.focus()},[sel?.id])
  const open:Link=(i,id)=>{
    if(id&&(i===index||index===11)){
      const found=source.find(item=>item.i===i&&item.row.id===id)
      if(found){trigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;clear();setLocal(found);return}
    }
    go(i,id)
  }
  const make=(i:number,base:Partial<Entry>={})=>{
    const prefix=i===1?'ENG':i===2?'TEC':'INS'
    setEditing({i,row:{id:`${prefix}-${Date.now().toString(36).toUpperCase()}`,name:'',info:'',area:regionArea.district,division:regionArea.division,status:fieldGroups[i].status[0],...base}})
  }
  const related=sel?workspace.flatMap((items,i)=>registers.includes(i)?items.filter(row=>row.id!==sel.id&&row.area===sel.area&&(row.source===sel.id||row.assigned===sel.id||row.technician===sel.id||row.supervisor===sel.id||row.asset===sel.id||row.feeder===sel.id||row.transformer===sel.id||[sel.assigned,sel.supervisor,sel.technician,sel.asset,sel.feeder,sel.transformer,sel.source].includes(row.id)||!!row.service&&row.service===sel.service)).map(row=>({i,row})):[]):[]
  const metric=index===11?[['Engineers',workspace[1].length],['Field technicians',workspace[2].length],['Open assignments',workspace[8].filter(isOpen).length],['Role requests pending',source.filter(({row})=>row.roleRequest).length]] as [string,number][]:managerMetrics(index,workspace,rows.map(({row})=>row))
  return <>
    <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">{metric.map(([label,value],n)=><div key={label} className={surface}><span className={`mb-2 block h-1 w-8 rounded-full ${tones[n%4]}`}/><p className="font-display text-3xl leading-none">{value}</p><p className="mt-1 text-sm font-bold text-muted">{label}</p></div>)}</div>
    {[2,5,6].includes(index)&&<div className={`grid gap-3 ${index===2?'':'lg:grid-cols-2'}`}>
      <NetworkMap workspace={workspace} go={open} mode={index}/>
      {index!==2&&<LoadScenario rows={rows.map(({row})=>row)} index={index}/>}
    </div>}
    {index===3&&<ComplaintReview rows={rows.map(({row})=>row)} open={open}/>}
    {index===8&&<section className={surface}><h2 className={title}>Inspection workflow</h2><ol className="mt-2 flex flex-wrap gap-2">{['Identify asset','Review load and faults','Review suggestions','Assign engineer','Allocate technician','Collect evidence','Review findings','Approve or escalate','Update asset history'].map((step,i)=><li key={step} className="rounded-full bg-sector-ivory px-3 py-2 text-sm font-bold">{i+1}. {step}</li>)}</ol><p className="mt-2 text-sm text-muted">Assignments require a human decision. No dispatch messages are sent.</p></section>}
    {index===11&&<section className={surface}><h2 className={title}>Operational team hierarchy</h2><p className="mt-1 text-sm text-muted">Assign work, not account privileges. Permanent roles remain with Admin.</p><div className="mt-3 rounded-xl bg-sector-charcoal px-4 py-2 text-sm font-bold text-white">Regional Manager</div><div className="mt-2 grid gap-2 sm:grid-cols-2">{[['Engineers','Monitor feeders and transformers · Investigate faults · Lead technical inspections'],['Field Technicians','Inspect feeders and transformers · Conduct maintenance visits · Collect field evidence']].map(([label,info],i)=><div key={label} className={`rounded-xl p-3 text-sm ${tones[i]}`}><strong>{label}</strong><p className="mt-1">{info}</p></div>)}</div></section>}
    {sel&&<section ref={focus} tabIndex={-1} className={surface} aria-label={`${sel.name} profile`}><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-extrabold uppercase tracking-wide text-muted">{sel.id} · Sample record</p><h2 className={title}>{sel.name}</h2></div><button className={button} type="button" onClick={()=>{clear();setLocal(null);trigger.current?.focus()}}>Close record</button></div>
      <div className="mt-2 flex flex-wrap gap-2"><span className="rounded-full bg-sector-sky px-3 py-1 text-sm font-bold">{sel.status}</span><span className="rounded-full bg-sector-ivory px-3 py-1 text-sm font-bold">{sel.area} · {sel.division}</span></div>
      <dl className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{[['info',baseNames[selectedIndex]],...(profileFields[selectedIndex]??[]).map(key=>[key,labels[key]??fieldGroups[selectedIndex].fields.find(field=>field[0]===key)?.[1]??key]),...['roleRequest','adminEscalation','mappingRequest'].filter(key=>sel[key]).map(key=>[key,labels[key]??(key==='adminEscalation'?'Pending Admin escalation':'Pending mapping correction')])].map(([key,label])=><div key={key} className="min-w-0 rounded-xl bg-sector-ivory p-3 text-sm"><dt className="text-muted">{label}</dt><dd className="break-words font-extrabold">{scopedValue(sel,key)}</dd></div>)}</dl>
      {sel.photo&&(photoError?<p className="mt-3 text-sm text-muted">Evidence image unavailable.</p>:<img src={sel.photo} onError={()=>setPhotoError(true)} alt="Synthetic inspection evidence" className="mt-3 max-h-52 max-w-full rounded-xl object-contain"/>)}
      {selectedIndex===4&&<p className="mt-3 text-sm text-muted">Only the latest synthetic reading is available. Meter identifiers and personal account data are not shown.</p>}
      {selectedIndex===3&&<p className="mt-3 rounded-xl bg-sector-yellow p-3 text-sm font-bold">Triage suggestion: compare asset, location and timing, then request field evidence. Similar wording cannot verify a fault.</p>}
      {[5,6].includes(selectedIndex)&&<p className="mt-3 rounded-xl bg-sector-sky p-3 text-sm font-bold">24-hour scenario risk: {risk(sel)}. Review sample ratings and corroborate any abnormal loading before escalating.</p>}
      <div className="mt-3 flex flex-wrap gap-2">{selectedIndex!==4&&<button type="button" className={action} onClick={()=>setEditing({i:selectedIndex,row:sel})}>{index===11?'Assign responsibilities':selectedIndex===8?'Review / edit inspection':'Edit / assign record'}</button>}
        {[3,5,6].includes(selectedIndex)&&<button type="button" className={`${button} bg-sector-orange`} onClick={()=>{const assetId=selectedIndex===3?sel.transformer||sel.feeder:sel.id;const asset=[...workspace[5],...workspace[6]].find(item=>item.id===assetId);make(8,{name:`Review ${assetId||sel.id}`,info:`Requested from ${sel.id}`,source:sel.id,asset:asset?.id||'',area:sel.area,division:sel.division,assigned:sel.assigned||'',village:sel.village||'',category:'Fault Investigation',date:today(),priority:sel.priority||'High'})}}>Request inspection</button>}
        {index===11&&<button type="button" className={`${button} bg-sector-orange`} onClick={()=>setRequest({i:selectedIndex,row:sel,kind:'roleRequest'})}>Request role change from Admin</button>}
        {selectedIndex===4&&<button type="button" className={action} onClick={()=>setRequest({i:4,row:sel,kind:'mappingRequest'})}>Request mapping correction</button>}
        {[3,5,6,8].includes(selectedIndex)&&<button type="button" className={button} onClick={()=>setRequest({i:selectedIndex,row:sel,kind:'adminEscalation'})}>Prepare escalation to Admin</button>}
      </div>
      <h3 className="mt-4 text-sm font-extrabold">Linked records and history</h3><div className="mt-2 flex flex-wrap gap-2">{related.length?related.map(({i,row})=><button key={`${i}-${row.id}`} className={button} type="button" onClick={()=>open(i,row.id)}>{row.id} · {row.status}</button>):<p className="text-sm text-muted">No linked records in the sample register.</p>}</div>
      {logs.filter(log=>log.id===sel.id&&log.index===selectedIndex).slice(0,6).map(log=><p className="mt-2 text-sm text-muted" key={`${log.time}-${log.message}`}>{log.message} · {new Date(log.time).toLocaleString()}</p>)}
    </section>}
    <section className={surface}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className={title}>{index===11?'Staff directory':index===3||index===8?'Regional register':'Regional directory'}</h2><p role="status" className="mt-1 text-sm text-muted">{rows.length} matching {rows.length===1?'record':'records'}</p></div>{addText[index]&&<button className={action} type="button" onClick={()=>make(index)}>{addText[index]}</button>}</div>
      <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(140px,220px)]"><input className={input} type="search" aria-label="Search this register" placeholder="Filter by name, ID or assignment" value={query} onChange={e=>setQuery(e.target.value)}/><select className={input} aria-label="Filter by status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{[...new Set(source.map(({row})=>row.status))].map(value=><option key={value}>{value}</option>)}</select></div>
      {rows.length?<><div className="mt-3 hidden overflow-x-auto rounded-xl md:block" tabIndex={0} aria-label="Scrollable records table"><table className="w-full text-left text-sm"><thead className="bg-sector-ivory"><tr>{['Record','District',...(columns[index]??[]).map(([,label])=>label),'Status','Record details'].map(label=><th key={label} scope="col" className="whitespace-nowrap px-3 py-2">{label}</th>)}</tr></thead><tbody className="divide-y divide-sector-charcoal/10">{rows.map(({i,row})=><tr key={`${i}-${row.id}`}><th scope="row" className="min-w-34 px-3 text-left">{row.name}<span className="block text-muted">{row.id}</span></th><td className="px-3">{row.area}</td>{(columns[index]??[]).map(([key])=><td className={`${compact?'py-1':'py-3'} min-w-25 max-w-72 px-3`} key={key}>{scopedValue(row,key)}</td>)}<td className="min-w-28 px-3 font-bold">{row.status}</td><td className="px-3 py-1"><button type="button" className={button} onClick={()=>open(i,row.id)} aria-label={`Open ${row.id}`}>Open</button></td></tr>)}</tbody></table></div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 md:hidden">{rows.map(({i,row})=><button type="button" key={`${i}-${row.id}`} className="min-h-11 cursor-pointer rounded-xl bg-sector-ivory p-3 text-left text-sm" onClick={()=>open(i,row.id)}><strong className="block">{row.name}</strong><span className="block text-muted">{row.id} · {row.area}</span><span className="mt-1 block font-bold">{row.status}</span></button>)}</div></>:<p className="mt-3 rounded-xl bg-sector-ivory p-3 text-sm text-muted">No sample records match this selection.</p>}
    </section>
    {editing&&<RecordEditor key={`${editing.i}-${editing.row.id}`} record={editing} workspace={all} close={()=>setEditing(null)} save={(i,row)=>{const existing=all[i].some(item=>item.id===row.id);update(i,row,`${existing?'Updated':'Created'} ${row.id}${row.status?' · '+row.status:''}`);setEditing(null);if(scoped(row,regionArea.district,regionArea.division)&&index===11)setLocal({i,row});else go(i,row.id)}}/>}
    {request&&<DraftRequest kind={request.kind} close={()=>setRequest(null)} save={text=>{update(request.i,{...request.row,[request.kind]:text},`Pending Admin review · ${requestLabels[request.kind]} · ${text}`);setRequest(null)}}/>}
  </>
}

function ComplaintReview({rows,open}:{rows:Entry[];open:Link}) {
  const group=new Map<string,Entry[]>()
  for(const row of rows.filter(isOpen)){if(row.feeder&&row.date){const key=`${row.feeder} · ${row.village||row.area} · ${row.date}`;group.set(key,[...(group.get(key)??[]),row])}}
  return <section className={surface}><span className="rounded-full bg-sector-yellow px-3 py-1 text-xs font-extrabold">RULE-BASED · NO VERIFIED OUTAGES</span><h2 className={`${title} mt-2`}>Complaint intelligence</h2><p className="mt-1 text-sm text-muted">Potential matches use feeder, location and date, not wording alone. Search supports known English, Telugu and Romanised Telugu terms.</p>
    {[...group].filter(([,values])=>values.length>1).map(([key,values])=><div key={key} className="mt-2 rounded-xl bg-sector-ivory p-3 text-sm"><strong>{values.length} reports to compare · {key}</strong><div className="mt-2 flex flex-wrap gap-2">{values.map(row=><button type="button" key={row.id} className={action} onClick={()=>open(3,row.id)}>{row.id}</button>)}</div></div>)}
    {![...group.values()].some(values=>values.length>1)&&<p className="mt-2 text-sm text-muted">No potential groups in this selection.</p>}
  </section>
}

const requestLabels:Record<string,string>={roleRequest:'Role change request',mappingRequest:'Connection mapping correction',adminEscalation:'Admin escalation'}
function DraftRequest({kind,close,save}:{kind:string;close:()=>void;save:(text:string)=>void}) {
  const [value,setValue]=useState('')
  return <Modal title={requestLabels[kind]} close={close}><form onSubmit={e=>{e.preventDefault();if(value.trim())save(value.trim())}}><p className="mb-3 text-sm text-muted">A draft is added to the shared demo record and audit history. No messages or approvals are sent.</p><label className="text-sm font-bold">Reason / requested action<textarea required className={`${input} mt-1 py-2`} rows={4} maxLength={500} value={value} onChange={e=>setValue(e.target.value)}/></label><button type="submit" className={`${action} mt-3`}>Save for Admin review</button></form></Modal>
}

function RecordEditor({record,workspace,close,save}:{record:RefRow;workspace:Entry[][];close:()=>void;save:Update}) {
  const {i}=record
  const [row,setRow]=useState(record.row)
  const [error,setError]=useState('')
  const [confirmed,setConfirmed]=useState(false)
  const existing=workspace[i].some(item=>item.id===row.id)
  const same=(index:number)=>workspace[index].filter(item=>item.area===row.area&&item.division===row.division)
  const set=(key:string,value:string)=>setRow(prev=>({...prev,[key]:value}))
  const fields=fieldGroups[i].fields.filter(([key])=>key!=='division'&&!(i===1&&key==='supervisor')&&!(i===3&&['consumer','service','feeder','transformer'].includes(key))&& !([5,6].includes(i)&&!['assigned','recommendation'].includes(key)))
  const optional=[...fields,...(i===5?[['recommendation','Maintenance recommendation','textarea'] as [string,string,string]]:[])]
  const submit=()=>{
    if(!row.name.trim()){setError('Enter a record name.');return}
    if(closed.includes(row.status)&&row.status!==record.row.status&&(!confirmed||!row.evidence?.trim()||row.evidence.startsWith('Consumer report only.'))){setError('Add independent sample field evidence and confirm human review.');return}
    if(i===8&&!row.asset){setError('Select a feeder or transformer in the assigned division.');return}
    if(row.assigned&&row.assigned!==record.row.assigned&&!same(1).some(item=>item.id===row.assigned)){setError('Choose an engineer from the same division.');return}
    save(i,{...row,name:row.name.trim()},'')
  }
  return <Modal title={existing?'Edit operational record':'Create operational record'} close={close}><form onSubmit={e=>{e.preventDefault();submit()}}>
    <p className="mb-3 text-sm text-muted">Synthetic information only. Saving never dispatches staff, sends a notice, or changes account access.</p>
    <div className="grid gap-2.5 sm:grid-cols-2">
      <label className="text-sm font-bold">Name<input required maxLength={100} className={`${input} mt-1`} value={row.name} onChange={e=>set('name',e.target.value)}/></label>
      <label className="text-sm font-bold">Assigned district and division<select className={`${input} mt-1`} value={row.area} disabled={existing&&![1,2].includes(i)} onChange={e=>{const area=areas.find(item=>item.district===e.target.value);if(area)setRow(prev=>({...prev,area:area.district,division:area.division,assigned:'',supervisor:'',asset:'',feeder:'',transformer:'',technician:'',substation:'',village:''}))}}>{areas.map(a=><option key={a.district} value={a.district}>{a.district} · {a.division}</option>)}</select></label>
      <label className="text-sm font-bold">Work status<select className={`${input} mt-1`} value={row.status} onChange={e=>set('status',e.target.value)}>{fieldGroups[i].status.map(value=><option key={value}>{value}</option>)}</select></label>
      <label className="text-sm font-bold">{baseNames[i]}<input className={`${input} mt-1`} maxLength={150} value={row.info} onChange={e=>set('info',e.target.value)}/></label>
      {optional.map(([key,label,type])=>{
        const related=key==='assigned'||(key==='supervisor'&&i===2)?same(1):key==='technician'?same(2):key==='feeder'?same(5):key==='transformer'?same(6):key==='asset'?[...same(5),...same(6)]:null
        const choices=related?.map(item=>({value:item.id,label:`${item.id} · ${item.name}`}))??(Array.isArray(type)?type.map(value=>({value,label:value})):null)
        const value=row[key]||''
        return <label className={`min-w-0 text-sm font-bold ${type==='textarea'?'sm:col-span-2':''}`} key={key}>{key==='assigned'?'Assigned engineer':label}{choices?<select className={`${input} mt-1`} value={value} onChange={e=>set(key,e.target.value)}><option value="">Not assigned</option>{value&&!choices.some(item=>item.value===value)&&<option value={value}>{value} (existing)</option>}{choices.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select>:type==='textarea'?<textarea className={`${input} mt-1 py-2`} maxLength={1200} rows={2} value={value} onChange={e=>set(key,e.target.value)}/>:<input className={`${input} mt-1`} type={typeof type==='string'?type:'text'} min={type==='number'?0:undefined} step={type==='number'?'any':undefined} value={value} onChange={e=>set(key,e.target.value)}/>}</label>
      })}
      {i===8&&<label className="text-sm font-bold sm:col-span-2">Evidence photo · local only<input type="file" accept="image/jpeg,image/png,image/webp" className={`${input} mt-1 py-2`} onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>3000000||!['image/jpeg','image/png','image/webp'].includes(file.type)){setError('Choose a JPG, PNG or WebP under 3 MB.');return}setError('');const reader=new FileReader();reader.onload=()=>set('photo',String(reader.result));reader.readAsDataURL(file)}}/></label>}
    </div>
    {closed.includes(row.status)&&row.status!==record.row.status&&<label className="mt-3 flex min-h-11 items-center gap-2 rounded-xl bg-sector-yellow px-3 text-sm font-extrabold"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I reviewed independent field evidence for this demo record.</label>}
    {error&&<p role="alert" className="mt-3 rounded-xl bg-sector-orange p-3 text-sm font-bold">{error}</p>}
    <button type="submit" className={`${action} mt-3`}>Save demo changes</button>
  </form></Modal>
}

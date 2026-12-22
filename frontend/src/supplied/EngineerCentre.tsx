import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Entry, Log } from './ManagementData'
import { action, button, Glyph, input, surface, title } from './ManagerCentre'
import { isOpen, risk } from './ManagerData'
import { alertRisk, byAsset, engineerScope, engineeringAlerts, metrics, modules, number, relatedReports, techSearch, type Alert, type Metric, type Open, type Ref } from './EngineerData'
import EngineerWorkbench from './EngineerWorkbench'
import EngineerReports from './EngineerReports'

export const note='mt-1 text-sm text-muted'
export const colors=['bg-sector-sky','bg-sector-green','bg-sector-yellow','bg-sector-orange']
export type Write=(i:number,row:Entry,message:string)=>void
const intro='Monitor electrical infrastructure, investigate network faults, coordinate field operations and ensure reliable electricity distribution.'

export default function EngineerCentre({workspace,logs,update,exit}:{workspace:Entry[][];logs:Log[];update:Write;exit:()=>void}) {
  const [page,setPage]=useState(0)
  const [selected,setSelected]=useState<Ref|null>(null)
  const [dialog,setDialog]=useState<'nav'|'alerts'|'profile'|'assistant'|null>(null)
  const [read,setRead]=useState<string[]>([])
  const [q,setQ]=useState('')
  const [lookup,setLookup]=useState(false)
  const [notice,setNotice]=useState('')
  const heading=useRef<HTMLHeadingElement>(null)
  const {engineer,manager,rows}=engineerScope(workspace)
  const alerts=engineeringAlerts(rows,logs)
  const unread=alerts.filter(item=>!read.includes(item.key)).length
  const results=q.trim()?techSearch(rows,q).slice(0,10):[]
  const current=modules.find(item=>item.id===page)
  const active=selected?rows[selected.i].find(row=>row.id===selected.row.id):undefined
  useEffect(()=>{if(!selected)heading.current?.focus()},[page,selected])
  const go:Open=(i,id)=>{
    if(id){const row=rows[i]?.find(item=>item.id===id);if(!row)return;setSelected({i,row});setPage(i)}
    else{setSelected(null);setPage(i)}
    setDialog(null);setLookup(false);setQ('');setNotice('')
  }
  const write:Write=(i,row,message)=>{
    if(!engineer||row.area!==engineer.area||row.division!==engineer.division)return
    const exists=workspace[i].some(r=>r.id===row.id)
    if(exists&&!rows[i].some(r=>r.id===row.id))return
    if(!exists&&i!==8)return
    if(i===8&&(row.assigned!==engineer.id||!byAsset(rows,row.asset)||!!row.technician&&!rows[2].some(r=>r.id===row.technician)))return
    update(i,row,`Engineer demo · ${message}`)
    setSelected({i,row});setPage(i);setNotice(`${message}. Shared with Manager and Admin in this session.`)
  }
  const nav=<nav aria-label="Engineer modules" className="space-y-1">{modules.map(item=><button key={item.id} type="button" aria-current={page===item.id?'page':undefined} onClick={()=>go(item.id)} className={`flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-extrabold ${page===item.id?'bg-sector-charcoal text-white':'hover:bg-sector-ivory'}`}><span className={page===item.id?'text-sector-sky':''}><Glyph name={item.icon} size={17}/></span>{item.label}</button>)}</nav>
  return <main className="mx-auto max-w-[1600px] px-3 py-4 text-sector-charcoal sm:px-6 sm:py-6 lg:px-8 lg:py-7">
    <header className="relative z-20 flex flex-wrap items-center gap-2 rounded-[24px] border border-white bg-white px-3 py-2 shadow-[0_5px_16px_#34382b0b] sm:px-4">
      <button type="button" onClick={()=>go(0)} aria-label="Kinetiq Engineer overview" className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-1"><span className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-sector-yellow to-sector-orange"><Glyph name="sun" size={19}/></span><span className="font-display text-2xl tracking-[-.05em]">Kinetiq.</span></button>
      <span className="hidden border-l border-sector-ivory px-2 text-sm font-extrabold xl:block">Engineer Control Centre</span>
      <button type="button" className={`${button} xl:hidden`} onClick={()=>setDialog('nav')} aria-haspopup="dialog"><Glyph name="menu"/> Modules</button>
      <div className="relative order-last w-full min-w-0 sm:order-none sm:flex-1" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setLookup(false)}} onKeyDown={e=>{if(e.key==='Escape')setLookup(false)}}>
        <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center"><Glyph name="search" size={16}/></span><input type="search" aria-label="Search assigned engineering records" aria-controls="engineer-search" aria-expanded={lookup&&!!q.trim()} placeholder="Search assets, complaints, inspections…" className={`${input} bg-sector-ivory pl-9`} value={q} onChange={e=>{setQ(e.target.value);setLookup(true)}} onFocus={()=>setLookup(true)}/>
        <div id="engineer-search" hidden={!lookup||!q.trim()} className="absolute inset-x-0 top-full z-30 mt-2 max-h-[55dvh] overflow-y-auto rounded-2xl border border-sector-charcoal/15 bg-white p-2 shadow-lg">{results.length?results.map(({i,row})=><button key={`${i}-${row.id}`} onClick={()=>go(i,row.id)} type="button" className="block min-h-11 w-full cursor-pointer rounded-xl px-3 py-2 text-left text-sm hover:bg-sector-ivory"><strong>{row.name}</strong><span className="block text-muted">{row.id} · {modules.find(item=>item.id===i)?.label}</span></button>):<p className="p-3 text-sm text-muted">No matches in your engineering assignment.</p>}</div>
      </div>
      <div className="ml-auto flex items-center gap-1.5"><button type="button" aria-haspopup="dialog" aria-label={`Notifications, ${unread} unread`} onClick={()=>setDialog('alerts')} className={`${button} relative size-11 px-0`}><Glyph name="bell"/>{unread>0&&<span className="absolute right-1 top-0 rounded-full bg-sector-orange px-1 text-xs">{unread}</span>}</button><button type="button" onClick={()=>setDialog('profile')} aria-haspopup="dialog" aria-label="Engineer profile" className={`${button} px-2.5`}><span className="grid size-7 place-items-center rounded-full bg-sector-sky"><Glyph name="engineer" size={16}/></span><span className="hidden sm:inline">{engineer?.name??'Engineer profile'}</span></button></div>
    </header>
    <div className="mt-3 grid items-start gap-3 xl:grid-cols-[224px_minmax(0,1fr)]">
      <aside className={`${surface} sticky top-4 hidden max-h-[calc(100dvh-2rem)] overflow-y-auto p-2.5 xl:block`}><p className="px-2.5 pb-2 pt-1 text-xs font-extrabold uppercase tracking-[.15em] text-muted">Engineer workspace</p>{nav}<div className="mt-3 space-y-1 border-t border-sector-charcoal/10 pt-2"><button type="button" aria-current={page===12?'page':undefined} className={`${button} w-full justify-start ${page===12?'bg-sector-charcoal text-white':''}`} onClick={()=>go(12)}><Glyph name="chart" size={16}/> Reports & analytics</button><button type="button" className={`${button} w-full justify-start`} onClick={exit}>Return to Admin <Glyph name="arrow" size={15}/></button></div></aside>
      <div className="min-w-0 space-y-3">
        <section className="rounded-[24px] border border-white bg-gradient-to-br from-white via-sector-ivory to-sector-sky p-4 shadow-[0_5px_16px_#34382b0b] sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="rounded-full bg-white px-3 py-1.5 text-xs font-extrabold uppercase tracking-[.12em]">Andhra Pradesh · Engineering operations</span><span className="rounded-full bg-sector-yellow px-3 py-1.5 text-xs font-extrabold">Authenticated · synthetic data</span></div>
          <h1 ref={heading} tabIndex={-1} className="mt-3 font-display text-[clamp(2rem,5vw,3.65rem)] leading-[.98] tracking-[-.055em]">{current?.title??'Engineering Reports & Analytics'}</h1>
          <p className="mt-2 max-w-3xl text-sm font-semibold sm:text-base">{page===0?intro:'Review sample records within your engineering assignment.'}</p>
          <div className="mt-4"><EngineerIdentity engineer={engineer} manager={manager}/></div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-muted">Assignment-scoped preview, not security enforcement. Edits reset on reload.</p><button type="button" className={action} onClick={()=>setDialog('assistant')} aria-haspopup="dialog"><Glyph name="search" size={16}/> Engineering Intelligence</button></div>
        </section>
        {notice&&<p role="status" className="rounded-xl bg-sector-green p-3 text-sm font-bold">{notice}</p>}
        {page===0?<Overview rows={rows} alerts={alerts} go={go} assistant={()=>setDialog('assistant')} showAlerts={()=>setDialog('alerts')}/>:page===12?<EngineerReports rows={rows} go={go}/>:<EngineerWorkbench key={page} page={page} rows={rows} record={active&&selected?{i:selected.i,row:active}:null} engineer={engineer} go={go} closeRecord={()=>setSelected(null)} write={write}/>}
      </div>
    </div>
    {dialog==='nav'&&<EngineerDialog heading="Engineer modules" drawer close={()=>setDialog(null)}>{nav}<button type="button" className={`${button} mt-2 w-full`} onClick={()=>go(12)}><Glyph name="chart"/> Reports & analytics</button><button type="button" className={`${button} mt-2 w-full`} onClick={exit}>Return to Admin</button></EngineerDialog>}
    {dialog==='alerts'&&<EngineerDialog heading="Engineering notifications" close={()=>setDialog(null)}><button type="button" className={action} onClick={()=>setRead(alerts.map(item=>item.key))}>Mark all as read</button><div className="mt-3"><AlertList alerts={alerts} read={read} go={item=>{setRead(prev=>[...prev,item.key]);go(item.i,item.id)}}/></div></EngineerDialog>}
    {dialog==='profile'&&<EngineerDialog heading="Engineer profile" close={()=>setDialog(null)}><EngineerIdentity engineer={engineer} manager={manager}/><button type="button" onClick={exit} className={`${button} mt-3`}>Leave demo workspace</button></EngineerDialog>}
    {dialog==='assistant'&&<EngineerDialog heading="Kinetiq Engineering Intelligence" close={()=>setDialog(null)}><Assistant rows={rows} go={go}/></EngineerDialog>}
  </main>
}

function EngineerIdentity({engineer,manager}:{engineer?:Entry;manager?:Entry}) {
  if(!engineer)return <p className="rounded-xl bg-white p-3 text-sm font-bold">No demo assignment is available.</p>
  return <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4 2xl:grid-cols-7">{[['Engineer',engineer.name],['Employee ID',engineer.id],['District',engineer.area],['Division',engineer.division],['Substation',engineer.substation],['Designation',engineer.info],['Assigned Manager',manager?.name],['Availability',engineer.status]].map(([label,value])=><div key={label} className="min-w-0 rounded-xl bg-white px-3 py-2 text-sm"><dt className="text-muted">{label}</dt><dd className="break-words font-extrabold">{value||'Unassigned'}</dd></div>)}</dl>
}

export function EngineerDialog({heading,children,close,drawer=false}:{heading:string;children:ReactNode;close:()=>void;drawer?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const el=ref.current;el?.showModal();return()=>el?.close()},[])
  return <dialog ref={ref} aria-label={heading} onCancel={e=>{e.preventDefault();close()}} className={`fixed overflow-y-auto border border-white bg-white p-4 text-sector-charcoal shadow-2xl backdrop:bg-sector-charcoal/50 ${drawer?'inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[min(320px,92vw)] rounded-r-[24px]':'inset-0 m-auto max-h-[calc(100dvh-24px)] w-[min(720px,calc(100%-24px))] rounded-[24px] sm:p-6'}`}><div className="mb-3 flex items-center justify-between gap-2"><h2 className={title}>{heading}</h2><button type="button" autoFocus className={`${button} size-11 shrink-0 px-0`} aria-label="Close dialog" onClick={close}><Glyph name="close"/></button></div>{children}</dialog>
}

export function EngineeringMetrics({items,go}:{items:Metric[];go?:Open}) {
  return <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-4">{items.map(([label,value,i],n)=>{
    const content=<><span className={`mb-2 grid size-8 place-items-center rounded-full ${colors[n%4]}`}><Glyph name={modules.find(item=>item.id===i)?.icon??'chart'} size={16}/></span><span className="block font-display text-4xl leading-none tracking-tight">{value}</span><span className="mt-1 block text-sm font-bold text-muted">{label}</span></>
    return go&&i!=null?<button key={label} onClick={()=>go(i)} type="button" className={`${surface} cursor-pointer text-left hover:bg-sector-ivory`}>{content}</button>:<div key={label} className={surface}>{content}</div>
  })}</div>
}

function AlertList({alerts,read=[],go}:{alerts:Alert[];read?:string[];go:(alert:Alert)=>void}) {
  return alerts.length?<ul className="divide-y divide-sector-charcoal/10">{alerts.map(item=><li key={item.key}><button type="button" className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl px-2 py-2 text-left text-sm hover:bg-sector-ivory" onClick={()=>go(item)}><span className={`size-2.5 shrink-0 rounded-full ${read.includes(item.key)?'bg-sector-ivory':'bg-sector-orange'}`}/><span className="min-w-0 flex-1"><strong className="block break-words">{item.label}</strong><span className="text-muted">{item.detail}</span></span><Glyph name="arrow" size={14}/></button></li>)}</ul>:<p className={note}>No activity in this assignment.</p>
}

function Overview({rows,alerts,go,assistant,showAlerts}:{rows:Entry[][];alerts:Alert[];go:Open;assistant:()=>void;showAlerts:()=>void}) {
  const network=[...rows[5],...rows[6]]
  const statuses:[string,number][]=[['Normal network operations',network.filter(row=>row.status==='Operational').length],['High feeder load',rows[5].filter(row=>row.status==='High load').length],['Transformer overload scenarios',rows[6].filter(alertRisk).length],['Potential repeated fault reports',rows[3].filter(row=>relatedReports(row,rows).length).length],['Pending technical investigations',rows[3].filter(isOpen).length],['Maintenance required / underway',network.filter(row=>/maintenance|attention required/i.test(row.status)).length]]
  return <><EngineeringMetrics items={metrics(0,rows)} go={go}/><div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"><EngineeringMap rows={rows} go={go}/><section className={surface}><h2 className={title}>Engineering status</h2><p className={note}>Counts from assigned sample records.</p><dl className="mt-3 divide-y divide-sector-charcoal/10">{statuses.map(([label,value],n)=><div key={label} className="flex min-h-11 items-center gap-2 py-1 text-sm"><span className={`size-2.5 shrink-0 rounded-full ${colors[n%4]}`}/><dt className="flex-1 font-bold">{label}</dt><dd className="font-display text-xl">{value}</dd></div>)}</dl></section></div>
    <div className="grid gap-3 lg:grid-cols-2"><section className={surface}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className={title}>Recent activities</h2><button type="button" className={button} onClick={showAlerts}>All notifications</button></div><AlertList alerts={alerts.slice(0,6)} go={item=>go(item.i,item.id)}/></section>
      <section className={`${surface} bg-gradient-to-br from-white to-sector-sky`}><span className="rounded-full bg-sector-yellow px-3 py-1 text-xs font-extrabold">RULE-BASED · NOT AI</span><h2 className={`${title} mt-2`}>Kinetiq Engineering Intelligence</h2><p className="mt-2 text-sm font-semibold">{network.filter(alertRisk).length} modeled capacity alerts · {rows[3].filter(isOpen).length} open consumer reports.</p><p className="mt-2 text-sm">Compare sample ratings, reported conditions, and linked field evidence before escalating. No outages or restorations are verified by this tool.</p><button type="button" className={`${action} mt-3`} onClick={assistant}>Open engineering assistant</button></section></div></>
}

export function EngineeringMap({rows,go,mode=0}:{rows:Entry[][];go:Open;mode?:number}) {
  const [layer,setLayer]=useState(0)
  const show=(n:number)=>layer===0||layer===n
  const groups=[
    {i:5,label:'Substation → feeders',color:colors[0],records:rows[5]},
    {i:6,label:'Distribution transformers',color:colors[1],records:rows[6]},
    {i:4,label:'Connected consumer areas',color:'bg-white',records:[...new Map(rows[4].map(r=>[r.village,r])).values()]},
    {i:3,label:'Reported faults · unverified',color:colors[3],records:rows[3].filter(isOpen)},
    {i:8,label:'Field tasks · work sites only',color:colors[2],records:rows[8].filter(isOpen)},
  ].filter(({i})=>mode===2||mode===11?i===8:mode===6?i===5||i===6||i===4:mode===5?i===5||i===6:show(i))
  return <section className={surface}><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className={title}>{mode===2||mode===11?'Field assignments map':mode===6?'Transformer network map':mode===5?'Feeder network map':'Assigned network map'}</h2><p className={note}>Schematic · no GPS, live telemetry, or authoritative coverage.</p></div><span className="rounded-full bg-sector-sky px-3 py-1.5 text-xs font-extrabold">ASSIGNMENT ONLY</span></div>
    {!mode&&<div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Network layers">{[[0,'All layers'],[5,'Feeders'],[6,'Transformers'],[4,'Consumer areas'],[3,'Reports'],[8,'Field tasks']].map(([id,label])=><button key={id} type="button" aria-pressed={layer===id} className={`${button} aria-pressed:bg-sector-charcoal aria-pressed:text-white`} onClick={()=>setLayer(Number(id))}>{label}</button>)}</div>}
    <div className="relative isolate mt-3 overflow-hidden rounded-2xl border border-sector-blue/35 bg-sector-ivory p-3"><svg aria-hidden="true" viewBox="0 0 540 200" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 -z-10 h-full w-full"><path d="m14 38 121-28 104 15 149-9 133 48-27 97-86 25-102-12-119 16-104-26-50-62Z" fill="#B9DCEB" fillOpacity=".52" stroke="#77B6CF" strokeDasharray="5 4"/><path d="M30 113h88l55-39h111l62 49h159m-332-49V35m111 39 30-41m32 90-34 45m108-45v-51" fill="none" stroke="#77B6CF" strokeWidth="2.5"/><circle cx="173" cy="74" r="7" fill="#F5D36B" stroke="#27313B"/><circle cx="346" cy="123" r="7" fill="#91B9A0" stroke="#27313B"/></svg>
      <div className="grid gap-2 sm:grid-cols-2">{groups.map(group=><div key={group.i} className="min-w-0 rounded-xl bg-white/90 p-2"><p className="px-1 text-sm font-extrabold">{group.label}</p>{group.i===5&&group.records[0]&&<p className="px-1 text-sm text-muted">{group.records[0].info}</p>}<div className="mt-1 flex flex-wrap gap-1">{group.records.length?group.records.map(row=><button type="button" className={`${button} ${group.color} px-2.5`} key={row.id} onClick={()=>go(group.i,row.id)}>{group.i===4?(row.village||row.id):group.i===8?`${row.id} · ${row.village||row.area}`:row.id}</button>):<span className="px-1 text-sm text-muted">No records</span>}</div></div>)}</div>
    </div>
  </section>
}

function Assistant({rows,go}:{rows:Entry[][];go:Open}) {
  const [text,setText]=useState('')
  const [request,setRequest]=useState('')
  const all=[5,6,3,8].flatMap(i=>rows[i].map(row=>({i,row})))
  const terms=request.toLowerCase()
  const ids:string[]=terms.match(/\b(?:fdr|trf|cmp|ins)-\w+\b/g)??[]
  const exact=all.filter(({row})=>ids.includes(row.id.toLowerCase())||terms.includes(row.name.toLowerCase()))
  const selected=(ids.length||exact.length?exact:/transformer|overload/i.test(terms)?all.filter(({i})=>i===6):/feeder|load/i.test(terms)?all.filter(({i})=>i===5):/fault|complaint|voltage/i.test(terms)?all.filter(({i})=>i===3):/maintenance|inspection|report/i.test(terms)?all.filter(({i})=>i===8):[]).slice(0,5)
  return <><span className="rounded-full bg-sector-yellow px-3 py-1 text-xs font-extrabold">RULE-BASED PREVIEW · NO AI SERVICE</span><p className={`${note} mt-3`}>Retrieves assigned sample records by ID, asset type, or topic. It cannot control equipment, verify faults, or make safety decisions.</p>
    <form className="mt-3 flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();setRequest(text.trim())}}><input className={`${input} flex-1 basis-56`} required placeholder="Ask about an asset or investigation" aria-label="Ask Engineering Intelligence" value={text} onChange={e=>setText(e.target.value)}/><button className={action} type="submit">Review records</button></form>
    <div className="mt-2 flex flex-wrap gap-1">{[...(rows[6][0]?[`Review load for ${rows[6][0].id}`]:[]),'Summarize technical complaints','Compare inspection reports'].map(value=><button key={value} type="button" className={button} onClick={()=>{setText(value);setRequest(value)}}>{value}</button>)}</div>
    {request&&<div className="mt-3 space-y-2" role="status">{selected.length?selected.map(({i,row})=>{const asset=i===3?byAsset(rows,row.transformer||row.feeder):undefined;return <div key={row.id} className="rounded-xl bg-sector-ivory p-3 text-sm"><h3 className="font-extrabold">{row.id} · {row.name}</h3><p className="mt-1"><strong>Sample record:</strong> {i===5||i===6?`Load ${number(row.load)} of ${number(row.rating)} ${i===5?'MW':'kVA'}; historical peak ${number(row.peak)}.`:i===3?`${row.status}. ${relatedReports(row,rows).length} other reports match the asset, area, and date.${asset?` Scoped asset: ${asset.id}.`:''}`:`${row.status}. ${row.evidence?'Field notes are recorded.':'No field notes are recorded.'}`}</p><p className="mt-1"><strong>Suggested review:</strong> {i===5||i===6?`${risk(row)} scenario risk. Compare the sample peak to rating, and verify the underlying measurements before escalation.`:i===3?'Check linked inspections and field evidence. Matching text or location does not prove an outage.':'Compare field observations, measurements, and asset history before submitting a recommendation.'}</p><button className={`${button} mt-2 bg-white`} type="button" onClick={()=>go(i,row.id)}>Open source record</button></div>}):<p className="rounded-xl bg-sector-ivory p-3 text-sm">No assigned records match. Try a listed asset ID or one of the suggested topics.</p>}</div>}
  </>
}

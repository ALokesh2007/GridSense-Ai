import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Entry, Log } from './ManagementData'
import { action, button, Glyph, input, surface, title } from './ManagerCentre'
import { MessageComposer, RegisterComplaint, choice } from './SupportForms'
import SupportReports from './SupportReports'
import { assignment, asDate, categories, connectionFor, consumerTypes, displayCategory, inScope, instant, interpret, maskedContact, messages, milestones, openComplaint, related, relatedInspections, safeService, stamp, statusOf, supportAlerts, supportModules, supportStages, timestamp, urgent, verified, word, type Navigate, type Page, type Write } from './SupportData'

const note='mt-1 text-sm text-muted'
const tones=['bg-sector-sky','bg-sector-green','bg-sector-yellow','bg-sector-orange']
const subtitle='Receive consumer complaints, coordinate service requests, track electricity-related issues and ensure timely communication with consumers.'
type Alert=ReturnType<typeof supportAlerts>[number]
type Action={kind:string;row:Entry;staff?:Entry}

export default function CustomerSupport({workspace,logs,update,exit}:{workspace:Entry[][];logs:Log[];update:Write;exit:()=>void}) {
  const [page,setPage]=useState<Page>('overview')
  const [id,setId]=useState('')
  const [connectionId,setConnectionId]=useState('')
  const [portal,setPortal]=useState(false)
  const [panel,setPanel]=useState<'nav'|'alerts'|'assistant'|'profile'|null>(null)
  const [workflow,setWorkflow]=useState<Action|null>(null)
  const [notice,setNotice]=useState('')
  const [read,setRead]=useState<string[]>([])
  const [lookup,setLookup]=useState('')
  const [searchOpen,setSearchOpen]=useState(false)
  const h=useRef<HTMLHeadingElement>(null)
  const complaints=workspace[3].filter(inScope).sort((a,b)=>timestamp(b)-timestamp(a))
  const consumers=workspace[4].filter(inScope)
  const alerts=supportAlerts(complaints,workspace,logs)
  const unread=alerts.filter(item=>!read.includes(item.key)).length
  const selected=complaints.find(row=>row.id===id)
  const found=lookup.trim()?complaints.filter(row=>word(`${row.id} ${row.name} ${row.village} ${row.street} ${row.service}`).includes(word(lookup))).slice(0,8):[]
  const current=supportModules.find(item=>item[0]===page)??supportModules[0]
  useEffect(()=>{if(!id)h.current?.focus()},[page,id])
  const go:Navigate=(next,id='')=>{setPage(next);setId(id);setLookup('');setSearchOpen(false);setPanel(null);setWorkflow(null);setNotice('');if(next!=='register'){setConnectionId('');setPortal(false)}}
  const register=(consumer?:Entry,simulate=false)=>{go('register');setConnectionId(consumer?.id||'');setPortal(simulate)}
  const write:Write=(i,row,message)=>{
    if(!inScope(row)||i!==3&&i!==4)return
    const before=workspace[i].find(item=>item.id===row.id)
    if(i===3&&(before?!inScope(before)||before.status!==row.status:row.status!=='New'))return
    if(i===3&&before&&before.assigned!==row.assigned&&(before.assigned||!before.registeredAt||assignment(before,workspace)?.id!==row.assigned))return
    if(i===3&&row.supportClosed==='1'&&!verified(row))return
    if(i===4&&(!before||!inScope(before)))return
    void Promise.resolve(update(i,row,`Support demo · ${message}`)).then(saved =>
      setNotice(saved ? `${message}. Saved to the backend for review.` : 'The backend did not save this update. Review the error banner.'))
  }
  const openAlert=(item:Alert)=>{setRead(prev=>[...prev,item.key]);go('tracking',item.id)}
  const nav=<nav aria-label="Customer Support modules" className="space-y-1">{supportModules.map(([key,label,,icon])=><button key={key} type="button" aria-current={page===key?'page':undefined} onClick={()=>key==='register'?register():go(key)} className={`flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-extrabold ${page===key?'bg-sector-charcoal text-white':'hover:bg-sector-ivory'}`}><span className={page===key?'text-sector-sky':''}><Glyph name={icon} size={17}/></span>{label}</button>)}</nav>
  return <main className="mx-auto max-w-[1600px] px-3 py-4 text-sector-charcoal sm:px-6 sm:py-6 lg:px-8 lg:py-7">
    <header className="relative z-20 flex flex-wrap items-center gap-2 rounded-[24px] border border-white bg-white px-3 py-2 shadow-[0_5px_16px_#34382b0b] sm:px-4">
      <button type="button" onClick={()=>go('overview')} aria-label="Kinetiq Customer Support overview" className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-1"><span className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-sector-yellow to-sector-orange"><Glyph name="sun" size={19}/></span><span className="font-display text-2xl tracking-[-.05em]">Kinetiq.</span></button>
      <span className="hidden border-l border-sector-ivory px-2 text-sm font-extrabold xl:block">Customer Support Centre</span>
      <button type="button" className={`${button} xl:hidden`} onClick={()=>setPanel('nav')} aria-haspopup="dialog"><Glyph name="menu"/> Modules</button>
      <div className="relative order-last w-full min-w-0 sm:order-none sm:flex-1" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setSearchOpen(false)}} onKeyDown={e=>{if(e.key==='Escape')setSearchOpen(false)}}>
        <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center"><Glyph name="search" size={16}/></span><input type="search" aria-label="Search Customer Support complaints" aria-controls="support-search" aria-expanded={searchOpen&&!!lookup.trim()} placeholder="Search complaints, service suffix, locations…" className={`${input} bg-sector-ivory pl-9`} value={lookup} onChange={e=>{setLookup(e.target.value);setSearchOpen(true)}} onFocus={()=>setSearchOpen(true)}/>
        <div id="support-search" hidden={!searchOpen||!lookup.trim()} className="absolute inset-x-0 top-full z-30 mt-2 max-h-[55dvh] overflow-y-auto rounded-2xl border border-sector-charcoal/15 bg-white p-2 shadow-lg">{found.length?found.map(row=><button key={row.id} type="button" onClick={()=>go('tracking',row.id)} className="block min-h-11 w-full cursor-pointer rounded-xl px-3 py-2 text-left text-sm hover:bg-sector-ivory"><strong>{row.name}</strong><span className="block text-muted">{row.id} · {row.area} · {statusOf(row,workspace)}</span></button>):<p className="p-3 text-sm text-muted">No assigned complaints match.</p>}</div>
      </div>
      <div className="ml-auto flex gap-1.5"><button type="button" className={`${button} relative size-11 px-0`} aria-label={`Notifications, ${unread} unread`} aria-haspopup="dialog" onClick={()=>setPanel('alerts')}><Glyph name="bell"/>{unread>0&&<span className="absolute right-1 top-0 rounded-full bg-sector-orange px-1 text-xs">{unread}</span>}</button><button type="button" className={`${button} px-2.5`} aria-label="Customer Support profile" aria-haspopup="dialog" onClick={()=>setPanel('profile')}><span className="grid size-7 place-items-center rounded-full bg-sector-sky text-xs">IR</span><span className="hidden sm:inline">Isha Rao</span></button></div>
    </header>
    <div className="mt-3 grid items-start gap-3 xl:grid-cols-[225px_minmax(0,1fr)]">
      <aside className={`${surface} sticky top-4 hidden max-h-[calc(100dvh-2rem)] overflow-y-auto p-2.5 xl:block`}><p className="px-2.5 pb-2 pt-1 text-xs font-extrabold uppercase tracking-[.15em] text-muted">Service workspace</p>{nav}<button type="button" onClick={exit} className={`${button} mt-3 w-full justify-between`}>Return to Admin <Glyph name="arrow" size={15}/></button></aside>
      <div className="min-w-0 space-y-3">
        <section className="rounded-[24px] border border-white bg-gradient-to-br from-white via-sector-ivory to-sector-sky p-4 shadow-[0_5px_16px_#34382b0b] sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="rounded-full bg-white px-3 py-1.5 text-xs font-extrabold uppercase tracking-[.12em]">Andhra Pradesh · Consumer services</span><span className="rounded-full bg-sector-yellow px-3 py-1.5 text-xs font-extrabold">Authenticated · synthetic data</span></div>
          <h1 ref={h} tabIndex={-1} className="mt-3 font-display text-[clamp(2.1rem,5vw,3.65rem)] leading-[.98] tracking-[-.055em]">{current[2]}</h1>
          <p className="mt-2 max-w-3xl text-sm font-semibold sm:text-base">{page==='overview'?subtitle:'Work with masked sample records within the support team’s assigned service areas.'}</p>
          {page==='overview'&&<Profile/>}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-muted">SQLite planning records and server role checks. No live utility feed or outgoing messages.</p><button className={action} type="button" onClick={()=>setPanel('assistant')} aria-haspopup="dialog"><Glyph name="search" size={16}/> Customer Support Assistant</button></div>
        </section>
        {notice&&<p role="status" className="rounded-xl bg-sector-green p-3 text-sm font-bold">{notice}</p>}
        {page==='overview'&&<Overview complaints={complaints} workspace={workspace} go={go} register={()=>register()}/>}
        {page==='inbox'&&<Inbox complaints={complaints} workspace={workspace} go={go} register={()=>register()} portal={()=>register(consumers.find(row=>row.area==='Tirupati'),true)}/>}
        {page==='register'&&<RegisterComplaint key={`${connectionId}-${portal}`} connections={consumers} complaints={complaints} selected={consumers.find(row=>row.id===connectionId)} portal={portal} create={(row,message)=>write(3,row,message)} open={(next,communicate)=>go(communicate?'communications':'tracking',next)}/>}
        {page==='consumers'&&<Consumers consumers={consumers} complaints={complaints} selectedId={id} go={go} register={register} update={(row,message)=>write(4,row,message)}/>}
        {page==='tracking'&&<><Tracking row={selected} complaints={complaints} workspace={workspace} logs={logs} go={go} workflow={setWorkflow} write={(row,message)=>write(3,row,message)}/><ComplaintTable label="Track another complaint" rows={complaints} workspace={workspace} open={next=>go('tracking',next)}/></>}
        {(page==='technicians'||page==='engineers')&&<Coordination key={page} technicians={page==='technicians'} workspace={workspace} complaints={complaints} go={go} workflow={setWorkflow}/>}
        {page==='communications'&&<Communications row={selected} complaints={complaints} alerts={alerts} read={read} markAll={()=>setRead(alerts.map(item=>item.key))} openAlert={openAlert} workspace={workspace} go={go} write={(row,message)=>write(3,row,message)}/>}
        {page==='reports'&&<SupportReports rows={complaints} workspace={workspace} go={go}/>}
      </div>
    </div>
    {panel==='nav'&&<Dialog heading="Customer Support modules" drawer close={()=>setPanel(null)}>{nav}<button className={`${button} mt-3 w-full`} onClick={exit} type="button">Return to Admin</button></Dialog>}
    {panel==='alerts'&&<Dialog heading="Customer Support notifications" close={()=>setPanel(null)}><button className={action} type="button" onClick={()=>setRead(alerts.map(item=>item.key))}>Mark all as read</button><div className="mt-3"><Alerts alerts={alerts} read={read} open={openAlert}/></div></Dialog>}
    {panel==='profile'&&<Dialog heading="Customer Support profile" close={()=>setPanel(null)}><Profile/><button className={`${button} mt-3`} type="button" onClick={exit}>Leave demo workspace</button></Dialog>}
    {panel==='assistant'&&<Dialog heading="Kinetiq Customer Support AI" close={()=>setPanel(null)}><Assistant rows={complaints} workspace={workspace} go={go}/></Dialog>}
    {workflow&&<FollowUp workflow={workflow} close={()=>setWorkflow(null)} save={(next,message)=>{write(3,next,message);setWorkflow(null)}}/>}
  </main>
}

function Profile() {
  return <dl className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-3 2xl:grid-cols-6">{[['Support employee','Isha Rao'],['Employee ID','SUP-104'],['Assigned team','Consumer Care · AP'],['Districts / divisions','NTR · Tirupati · Guntur'],['Availability','Available'],['Assigned manager','Regional Support Lead']].map(([label,value])=><div key={label} className="min-w-0 rounded-xl bg-white px-3 py-2 text-sm"><dt className="text-muted">{label}</dt><dd className="font-extrabold">{value}</dd></div>)}</dl>
}
function Dialog({heading,children,close,drawer=false}:{heading:string;children:ReactNode;close:()=>void;drawer?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return()=>dialog?.close()},[])
  return <dialog ref={ref} aria-label={heading} onCancel={e=>{e.preventDefault();close()}} className={`fixed overflow-y-auto border border-white bg-white p-4 text-sector-charcoal shadow-2xl backdrop:bg-sector-charcoal/50 ${drawer?'inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[min(320px,92vw)] rounded-r-[24px]':'inset-0 m-auto max-h-[calc(100dvh-24px)] w-[min(720px,calc(100%-24px))] rounded-[24px] sm:p-6'}`}><div className="mb-3 flex items-center justify-between gap-2"><h2 className={title}>{heading}</h2><button type="button" autoFocus className={`${button} size-11 shrink-0 px-0`} aria-label="Close dialog" onClick={close}><Glyph name="close"/></button></div>{children}</dialog>
}

function Metrics({items,onClick}:{items:[string,number][];onClick?:(label:string)=>void}) {
  return <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-4">{items.map(([label,value],n)=>{const content=<><span className={`mb-2 grid size-8 place-items-center rounded-full ${tones[n%4]}`}><Glyph name={n%2?'message':'overview'} size={16}/></span><span className="block font-display text-4xl leading-none tracking-tight">{value}</span><span className="mt-1 block text-sm font-bold text-muted">{label}</span></>;return onClick?<button type="button" className={`${surface} cursor-pointer text-left hover:bg-sector-ivory`} onClick={()=>onClick(label)} key={label}>{content}</button>:<div className={surface} key={label}>{content}</div>})}</div>
}
function Overview({complaints,workspace,go,register}:{complaints:Entry[];workspace:Entry[][];go:Navigate;register:()=>void}) {
  const count=(fn:(row:Entry)=>boolean)=>complaints.filter(fn).length
  const priority=complaints.filter(row=>urgent(row,complaints))
  const items:[string,number][]=[['Total complaints received',complaints.length],['New complaints',count(row=>statusOf(row,workspace)==='New')],['Unassigned complaints',count(row=>openComplaint(row)&&!row.assigned)],['Under investigation',count(row=>row.status==='Investigating')],['Technician assignments',count(row=>relatedInspections(row,workspace).some(item=>item.technician))],['Pending field verification',count(row=>row.status==='Awaiting verification')],['Verified resolutions',count(verified)],['Escalated complaints',count(row=>!!row.escalatedAt)]]
  return <><Metrics items={items} onClick={label=>go(label==='Total complaints received'||label==='New complaints'?'inbox':'tracking')}/>
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]"><section className={surface}><h2 className={title}>Complaint status overview</h2><p className={note}>Derived from the shared complaint and inspection registers.</p><dl className="mt-3 divide-y divide-sector-charcoal/10">{supportStages.map((stage,i)=><div key={stage} className="flex min-h-10 items-center gap-2 py-1 text-sm"><span className={`size-2.5 rounded-full ${tones[i%4]}`}/><dt className="flex-1 font-bold">{stage}</dt><dd className="font-display text-xl">{count(row=>statusOf(row,workspace)===stage)}</dd></div>)}</dl></section>
    <section className={`${surface} bg-gradient-to-br from-white to-sector-sky`}><span className="rounded-full bg-sector-yellow px-3 py-1 text-xs font-extrabold">SESSION TRIAGE</span><h2 className={`${title} mt-2`}>Urgent complaints</h2><p className="mt-2 font-display text-4xl">{priority.length}</p><p className="text-sm font-bold">open reports need a priority review</p><p className={`${note} mt-2`}>Priority is based on consumer reports and sample records. No outage is confirmed.</p><div className="mt-3 grid gap-2">{priority.slice(0,5).map(row=><button type="button" className={`${button} justify-between bg-white text-left`} key={row.id} onClick={()=>go('tracking',row.id)}>{row.id} · {displayCategory(row)} <Glyph name="arrow" size={14}/></button>)}</div><button type="button" className={`${action} mt-3`} onClick={register}>Register a complaint</button></section></div>
    <ComplaintTable label="Recent complaints" rows={complaints.slice(0,6)} workspace={workspace} open={id=>go('tracking',id)}/></>
}

function ComplaintTable({label,rows,workspace,open}:{label:string;rows:Entry[];workspace:Entry[][];open:(id:string)=>void}) {
  return <section className={surface}><h2 className={title}>{label}</h2><p className={note} role="status">{rows.length} {rows.length===1?'complaint':'complaints'}</p>
    {rows.length?<><div tabIndex={0} aria-label={label+' table'} className="mt-3 hidden overflow-x-auto rounded-xl md:block"><table className="w-full text-left text-sm"><thead className="bg-sector-ivory"><tr>{['Complaint','Consumer','Category','District / village','Reported (IST)','Priority','Engineer','Status','Open'].map(item=><th key={item} scope="col" className="whitespace-nowrap px-3 py-2">{item}</th>)}</tr></thead><tbody className="divide-y divide-sector-charcoal/10">{rows.map(row=><tr key={row.id}><th scope="row" className="min-w-32 px-3 text-left">{row.name}<span className="block text-muted">{row.id}</span></th><td className="min-w-28 px-3">{connectionFor(row,workspace)?.name||row.consumer||'Masked consumer'}</td><td className="px-3">{displayCategory(row)}</td><td className="min-w-26 px-3">{row.area} · {row.village||'—'}</td><td className="min-w-26 px-3">{row.date} {row.reported}</td><td className="px-3 font-bold">{row.priority||'Routine'}</td><td className="px-3">{row.assigned||'Unassigned'}</td><td className="min-w-28 px-3 font-bold">{statusOf(row,workspace)}</td><td className="px-3 py-1"><button className={button} type="button" onClick={()=>open(row.id)} aria-label={`Open ${row.id}`}>Open</button></td></tr>)}</tbody></table></div>
    <div className="mt-3 grid gap-2 sm:grid-cols-2 md:hidden">{rows.map(row=><button type="button" key={row.id} onClick={()=>open(row.id)} className="min-h-11 cursor-pointer rounded-xl bg-sector-ivory p-3 text-left text-sm"><strong className="block">{row.id} · {row.name}</strong><span className="block text-muted">{row.area} · {row.village}</span><span className="mt-1 block font-bold">{statusOf(row,workspace)} · {row.priority||'Routine'}</span></button>)}</div></>:<p className="mt-3 rounded-xl bg-sector-ivory p-3 text-sm text-muted">No complaints match the selection.</p>}
  </section>
}

function Inbox({complaints,workspace,go,register,portal}:{complaints:Entry[];workspace:Entry[][];go:Navigate;register:()=>void;portal:()=>void}) {
  const [view,setView]=useState('All complaints')
  const [filter,setFilter]=useState<Record<string,string>>({})
  const [areaGroups,setAreaGroups]=useState<{groups:{feeder_id:string;asset_id:string;area:string;issue:string;report_count:number;mapping_review_required:boolean;complaint_ids:string[]}[];unresolved:{complaint_id:string;reason:string}[]} | null>(null)
  useEffect(()=>{let live=true;fetch('/api/complaints/area-groups',{credentials:'include'}).then(r=>r.ok?r.json():Promise.reject()).then(data=>{if(live)setAreaGroups(data)}).catch(()=>{if(live)setAreaGroups(null)});return()=>{live=false}},[complaints.length])
  const rows=complaints.filter(row=>(view==='All complaints'||view==='New'?view!=='New'||statusOf(row,workspace)==='New':view==='Urgent'?urgent(row,complaints):openComplaint(row))&&Object.entries(filter).every(([key,value])=>!value||(key==='category'?displayCategory(row):row[key])===value))
  return <><section className={surface}><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className={title}>Incoming complaint inbox</h2><p className={note}>A simulated consumer submission appears here immediately. No external portal or app is connected.</p></div><div className="flex flex-wrap gap-2"><button className={button} type="button" onClick={portal}>Simulate portal intake</button><button className={action} type="button" onClick={register}>Register complaint</button></div></div>
    <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Inbox view">{['All complaints','New','Urgent','Pending'].map(item=><button className={`${button} aria-pressed:bg-sector-charcoal aria-pressed:text-white`} type="button" key={item} aria-pressed={view===item} onClick={()=>setView(item)}>{item}</button>)}</div>
    <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-6">{[['area','District'],['village','Village'],['feeder','Feeder'],['transformer','Transformer'],['category','Category'],['priority','Priority']].map(([key,label])=><label key={key} className="min-w-0 text-sm font-bold">{label}<select className={`${input} mt-1`} value={filter[key]||''} onChange={e=>setFilter(prev=>({...prev,[key]:e.target.value}))}><option value="">All</option>{choice([...new Set(complaints.map(row=>key==='category'?displayCategory(row):row[key]).filter(Boolean))].sort())}</select></label>)}<label className="min-w-0 text-sm font-bold">Submitted date<input className={`${input} mt-1`} type="date" value={filter.date||''} onChange={e=>setFilter(prev=>({...prev,date:e.target.value}))}/></label></div>
  </section>{areaGroups&&<section className={surface}><h2 className={title}>Area and asset review groups</h2><p className={note}>Same feeder, transformer, area, issue and recent time window. Similar wording does not confirm an outage.</p><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{areaGroups.groups.slice(0,9).map(group=><div className="rounded-xl bg-sector-ivory p-3 text-sm" key={`${group.feeder_id}-${group.asset_id}-${group.area}-${group.issue}`}><strong>{group.area} · {group.asset_id} / {group.feeder_id}</strong><span className="block">{group.report_count} reports · {group.issue}</span><span className="block text-muted">{group.mapping_review_required?'Mapping needs staff review':'Service mapping matched'} · outage unconfirmed</span></div>)}</div>{areaGroups.unresolved.length>0&&<p className="mt-3 text-sm font-bold">{areaGroups.unresolved.length} report(s) need location or service mapping before grouping.</p>}</section>}<ComplaintTable label="Inbox results" rows={rows} workspace={workspace} open={id=>go('tracking',id)}/></>
}

function Facts({items}:{items:[string,string|undefined][]}) {
  return <dl className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{items.map(([label,value])=><div key={label} className="min-w-0 rounded-xl bg-sector-ivory p-3 text-sm"><dt className="text-muted">{label}</dt><dd className="mt-0.5 whitespace-pre-wrap break-words font-extrabold">{value||'Not recorded'}</dd></div>)}</dl>
}

function Tracking({row,complaints,workspace,logs,go,workflow,write}:{row?:Entry;complaints:Entry[];workspace:Entry[][];logs:Log[];go:Navigate;workflow:(action:Action)=>void;write:(row:Entry,message:string)=>void}) {
  const [photoError,setPhotoError]=useState('')
  const ref=useRef<HTMLElement>(null)
  useEffect(()=>{if(row?.id)ref.current?.focus()},[row?.id])
  if(!row)return <section className={surface}><h2 className={title}>Track a complaint</h2><p className={note}>Select a complaint below to view its timeline and technical updates.</p></section>
  const connection=connectionFor(row,workspace)
  const team=assignment(row,workspace)
  const inspections=relatedInspections(row,workspace)
  const inspectionsReported=inspections.filter(item=>item.evidence||item.readings||item.photo)
  const permittedTechs=workspace[2].filter(item=>inScope(item)&&item.area===row.area&&item.division===row.division)
  const technician=permittedTechs.find(item=>item.id===row.technician||inspections.some(job=>job.technician===item.id))
  const completed=[true,true,!!row.registeredAt,!!row.assigned,inspections.some(job=>job.technicianNotified),inspections.some(job=>job.status==='In progress'||job.evidence),inspections.some(job=>job.status==='Reviewed (demo)'||job.engineeringReview==='Technical review complete (demo)'),verified(row),row.consumerAcknowledged==='1',verified(row)&&row.supportClosed==='1']
  const history=logs.filter(item=>item.id===row.id&&item.index===3)
  const relatedRows=related(row,complaints)
  const active=verified(row)?false:true
  const register=()=>write({...row,registeredAt:stamp(),...(row.firstResponseAt?{}:{firstResponseAt:stamp()})},`Registered existing complaint ${row.id}`)
  const forward=()=>{
    if(!row.registeredAt||row.assigned||!team)return
    write({...row,assigned:team.id,forwardedAt:stamp(),...(row.firstResponseAt?{}:{firstResponseAt:stamp()})},`Forwarded ${row.id} to Engineer ${team.id}`)
  }
  return <section ref={ref} tabIndex={-1} className={surface} aria-label={`${row.id} complaint detail`}>
    <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-extrabold uppercase tracking-wide text-muted">{row.id} · {statusOf(row,workspace)}</p><h2 className={`${title} mt-1`}>{row.name}</h2><p className={note}>{row.date} · {row.reported||'Time not recorded'} IST · {row.channel||'Existing sample record'}</p></div><button type="button" className={button} onClick={()=>go('tracking')}>Back to tracking list</button></div>
    <ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">{milestones.map((step,n)=><li key={step} className={`flex items-start gap-2 rounded-xl p-2 text-sm ${completed[n]?'bg-sector-green':'bg-sector-ivory'}`}><span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-white text-xs font-extrabold">{n+1}</span><span><strong className="block">{step}</strong><span>{completed[n]?'Recorded':'Not recorded'}</span></span></li>)}</ol>
    <Facts items={[['Masked consumer',connection?.name||row.consumer],['Masked service number',safeService(row.service||'')],['Masked contact',maskedContact(row.contactMasked||connection?.supportContact||'')],['Consumer category',row.consumerCategory||connection?.category],['District / division',`${row.area} · ${row.division||'—'}`],['Village / street',[row.village,row.street].filter(Boolean).join(' · ')],['Category',displayCategory(row)],['Priority',row.priority],['Consumer description',row.description||row.info],['Preferred language',row.language],['Location check',row.locationCheck||'Preloaded sample mapping'],['Matching assets',[row.feeder,row.transformer].filter(Boolean).join(' · ')],['Engineer',row.assigned?`${team?.name||row.assigned} · ${row.assigned}`:undefined],['Technician',technician?.name],['Last updated',history[0]?instant(history[0].time):timestamp(row)?instant(timestamp(row)):undefined],['Follow-up date',row.followup],['Field confirmation',row.evidence],['Engineering notes',row.engineeringNotes],['Consumer feedback',row.consumerFeedback]]}/>
    {row.photo&&(photoError===row.id?<p className={note}>Photo preview unavailable.</p>:<img src={row.photo} onError={()=>setPhotoError(row.id)} alt="Synthetic consumer attachment" className="mt-3 max-h-56 max-w-full rounded-xl object-contain"/>)}
    {inspections.length>0&&<div className="mt-3 rounded-xl bg-sector-sky p-3 text-sm"><h3 className="font-extrabold">Linked field reports</h3><ul className="mt-1 space-y-1">{inspections.map(item=><li key={item.id}>{item.id} · {item.status} · {item.date||'Date not set'}{inspectionsReported.includes(item)?` · ${item.evidence||item.readings||'Photo attached'}`:''}</li>)}</ul></div>}
    <div className="mt-3 flex flex-wrap gap-2">
      {!row.registeredAt&&active&&<button className={action} type="button" onClick={register}>Register this complaint</button>}
      {active&&!row.assigned&&row.registeredAt&&<button className={action} type="button" onClick={team?forward:()=>workflow({kind:'Request engineering routing',row})}>{team?`Forward to ${team.id}`:'Request engineering routing'}</button>}
      {active&&row.assigned&&<button type="button" className={button} onClick={()=>workflow({kind:'Request technical status',row,staff:team})}>Follow up with Engineer</button>}
      {active&&technician&&<button type="button" className={button} onClick={()=>workflow({kind:'Request field status',row,staff:technician})}>Follow up with Technician</button>}
      {active&&<button type="button" className={`${button} bg-sector-orange`} onClick={()=>workflow({kind:'Escalate complaint',row})}>Escalate complaint</button>}
      <button type="button" className={button} onClick={()=>go('communications',row.id)}>Prepare consumer update</button><button type="button" className={button} onClick={()=>workflow({kind:'Record consumer feedback',row})}>Record feedback</button>
      {verified(row)&&row.supportClosed!=='1'&&<button type="button" className={action} onClick={()=>workflow({kind:'Record administrative closure',row})}>Record closure after verification</button>}
    </div>
    <p className={`${note} mt-3`}>Support actions can follow up and record correspondence. Only authorized technical verification can resolve a complaint.</p>
    {relatedRows.length>0&&<div className="mt-3"><strong className="text-sm">Potentially related · not merged</strong><div className="mt-1 flex flex-wrap gap-2">{relatedRows.map(other=><button key={other.id} className={button} type="button" onClick={()=>go('tracking',other.id)}>{other.id}</button>)}</div></div>}
    {history.length>0&&<div className="mt-3"><h3 className="font-extrabold">Shared activity timeline</h3><ul className="mt-1 divide-y divide-sector-charcoal/10">{history.slice(0,12).map((log,i)=><li key={`${log.time}-${i}`} className="py-2 text-sm"><strong>{log.message}</strong><span className="block text-muted">{instant(log.time)} IST</span></li>)}</ul></div>}
  </section>
}

function FollowUp({workflow:{kind,row,staff},close,save}:{workflow:Action;close:()=>void;save:(row:Entry,message:string)=>void}) {
  const [text,setText]=useState('')
  const [date,setDate]=useState(row.followup||'')
  const [confirm,setConfirm]=useState(false)
  const closes=kind==='Record administrative closure'
  const submit=()=>{
    if(!text.trim()||closes&&(!verified(row)||!confirm))return
    const next:Entry={...row,followup:date,supportNote:text.trim()}
    if(kind==='Escalate complaint')next.escalatedAt=stamp()
    if(kind==='Record consumer feedback')next.consumerFeedback=text.trim()
    if(closes){next.supportClosed='1';next.consumerAcknowledged='1';next.consumerFeedback=text.trim()}
    save(next,`${kind} · ${row.id}${staff?` · ${staff.id}`:''} · ${text.trim().slice(0,180)}`)
  }
  return <Dialog heading={kind} close={close}><form onSubmit={e=>{e.preventDefault();submit()}}><p className={note}>{row.id} · {staff?`${staff.name} · ${staff.id}`:'Shared workflow note'}. No messages are delivered and no technical assignments change.</p><label className="mt-3 block text-sm font-bold">{closes?'Record consumer acknowledgement':'Reason / update'}<textarea required rows={4} maxLength={700} className={`${input} mt-1 py-2`} value={text} onChange={e=>setText(e.target.value)}/></label><label className="mt-2 block text-sm font-bold">Expected follow-up date<input type="date" className={`${input} mt-1`} value={date} onChange={e=>setDate(e.target.value)}/></label>
    {closes&&<label className="mt-2 flex min-h-11 items-center gap-2 text-sm font-bold"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)} required/> I reviewed the recorded technical confirmation and consumer acknowledgement.</label>}<button className={`${action} mt-3`} type="submit">Save workflow update</button></form></Dialog>
}

function Consumers({consumers,complaints,selectedId,go,register,update}:{consumers:Entry[];complaints:Entry[];selectedId:string;go:Navigate;register:(row:Entry)=>void;update:(row:Entry,message:string)=>void}) {
  const [query,setQuery]=useState('')
  const [editing,setEditing]=useState(false)
  const [contact,setContact]=useState('')
  const [error,setError]=useState('')
  const selected=consumers.find(row=>row.id===selectedId)
  const filtered=consumers.filter(row=>word(`${row.name} ${row.id} ${row.service} ${row.supportContact||''} ${row.village} ${row.street} ${row.area}`).includes(word(query)))
  const associated=(consumer:Entry)=>complaints.filter(row=>consumer.area===row.area&&(row.connectionId?row.connectionId===consumer.id:!!row.service&&safeService(row.service)===safeService(consumer.service||'')))
  const records=selected?associated(selected):[]
  return <><Metrics items={ [['Total consumers',consumers.length],...consumerTypes.map((label):[string,number]=>[label,consumers.filter(row=>row.category===label).length]),['Consumers with open complaints',consumers.filter(row=>associated(row).some(openComplaint)).length]] }/>
    {selected&&<section className={surface}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className={title}>{selected.name} · {selected.id}</h2><button className={button} type="button" onClick={()=>go('consumers')}>Close profile</button></div><Facts items={[['Service number',safeService(selected.service||'')],['Contact',maskedContact(selected.supportContact||'')],['Connection status',selected.status],['Consumer category',selected.category],['District / division',`${selected.area} · ${selected.division}`],['Village / street',`${selected.village} · ${selected.street}`],['Feeder',selected.feeder],['Transformer',selected.transformer],['Supply interruption records',selected.interruptions]]}/>
      <div className="mt-3 flex flex-wrap gap-2"><button type="button" className={action} onClick={()=>register(selected)}>Register new complaint</button><button className={button} type="button" onClick={()=>{setEditing(true);setContact(selected.supportContact||'');setError('')}}>Update masked contact</button>{records[0]&&<button type="button" className={button} onClick={()=>go('communications',records[0].id)}>Prepare communication</button>}</div>
      <p className={`${note} mt-3`}>{records.filter(openComplaint).length} active · {records.filter(verified).length} technically verified · {records.reduce((sum,row)=>sum+messages(row).length,0)} communication drafts / requests.</p>
      <div className="mt-2 flex flex-wrap gap-2">{records.map(row=><button key={row.id} type="button" className={button} onClick={()=>go('tracking',row.id)}>{row.id} · {verified(row)?'Verified':'Open'}</button>)}</div>
    </section>}
    <section className={surface}><h2 className={title}>Consumer directory</h2><input type="search" className={`${input} mt-3`} aria-label="Search consumer directory" placeholder="Search alias, service suffix, contact suffix or address" value={query} onChange={e=>setQuery(e.target.value)}/><div className="mt-3 grid gap-2 sm:grid-cols-2">{filtered.map(row=><button key={row.id} type="button" onClick={()=>go('consumers',row.id)} className="min-h-11 cursor-pointer rounded-xl bg-sector-ivory p-3 text-left text-sm"><strong className="block">{row.name} · {safeService(row.service||'')}</strong><span className="block">{row.area} · {row.division} · {row.village}</span><span className="block text-muted">{row.category} · {row.status} · {row.feeder||'No feeder'} / {row.transformer||'No transformer'}</span></button>)}{!filtered.length&&<p className={note}>No matching consumers.</p>}</div></section>
    {editing&&selected&&<Dialog heading="Update masked consumer contact" close={()=>setEditing(false)}><form onSubmit={e=>{e.preventDefault();if(contact&&!/^[•*]{4,}\d{2,4}$/.test(contact)){setError('Use a masked value like ••••••4821, not a real number.');return}update({...selected,supportContact:maskedContact(contact)},`Updated masked contact for ${selected.id}`);setEditing(false)}}><label className="block text-sm font-bold">Masked mobile number<input className={`${input} mt-1`} value={contact} onChange={e=>setContact(e.target.value)}/></label>{error&&<p role="alert" className="mt-2 text-sm font-bold">{error}</p>}<button className={`${action} mt-3`} type="submit">Save demo contact</button></form></Dialog>}
  </>
}

function Coordination({technicians,workspace,complaints,go,workflow}:{technicians:boolean;workspace:Entry[][];complaints:Entry[];go:Navigate;workflow:(action:Action)=>void}) {
  const [area,setArea]=useState('')
  const [person,setPerson]=useState('')
  const [caseId,setCaseId]=useState('')
  const staff=workspace[technicians?2:1].filter(row=>inScope(row)&&(!area||area===row.area))
  const active=staff.find(row=>row.id===person)
  const casesFor=(staffRow:Entry)=>complaints.filter(row=>row.area===staffRow.area&&row.division===staffRow.division&&(technicians?(row.technician===staffRow.id||relatedInspections(row,workspace).some(job=>job.technician===staffRow.id)):row.assigned===staffRow.id))
  const available=active?casesFor(active):[]
  const row=available.find(item=>item.id===caseId)||available[0]
  const inspections=row?relatedInspections(row,workspace):[]
  const tasks=active?workspace[8].filter(job=>job.area===active.area&&job.division===active.division&&(technicians?job.technician===active.id:job.assigned===active.id)):[]
  return <><section className={surface}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className={title}>{technicians?'Authorized field coordination':'Technical routing desk'}</h2><p className={note}>Work contact and operational information only. No access to employee accounts or HR data.</p></div><label className="text-sm font-bold">District <select className="min-h-11 rounded-xl border border-sector-charcoal/25 bg-white px-3 text-sm" value={area} onChange={e=>{setArea(e.target.value);setPerson('');setCaseId('')}}><option value="">All assigned</option>{choice([...new Set(workspace[technicians?2:1].filter(inScope).map(item=>item.area))])}</select></label></div>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">{staff.map(item=><button type="button" key={item.id} aria-pressed={person===item.id} className="min-h-11 cursor-pointer rounded-xl bg-sector-ivory p-3 text-left text-sm aria-pressed:bg-sector-sky" onClick={()=>{setPerson(item.id);setCaseId('')}}><strong>{item.name} · {item.id}</strong><span className="block">{item.division} · {item.village||item.area}</span><span className="block text-muted">{item.status} · {casesFor(item).filter(openComplaint).length} open complaint(s)</span></button>)}{!staff.length&&<p className={note}>No staff in the filtered area.</p>}</div>
  </section>
  {active&&<section className={surface}><h2 className={title}>{active.name} · {active.id}</h2><Facts items={[['Operational contact',active.contact],['Availability',active.status],['Assigned division',active.division],['Operational area',active.village||active.area],['Engineer supervisor',technicians?workspace[1].find(item=>item.id===active.supervisor&&inScope(item)&&item.area===active.area)?.name:undefined],['Current work',tasks.map(job=>`${job.id} · ${job.status}`).join(' / ')],['Pending technical reviews',String(tasks.filter(job=>job.status==='Awaiting review').length)]]}/>
    <label className="mt-3 block text-sm font-bold">Linked complaint<select className={`${input} mt-1`} value={row?.id||''} onChange={e=>setCaseId(e.target.value)}>{available.length?available.map(item=><option key={item.id} value={item.id}>{item.id} · {item.name}</option>):<option value="">No linked complaints</option>}</select></label>
    {row&&<><Facts items={[['Complaint ID',row.id],['Category',displayCategory(row)],['Consumer location',[row.village,row.street].filter(Boolean).join(' · ')],['Related infrastructure',[row.feeder,row.transformer].filter(Boolean).join(' · ')],['Priority',row.priority],['Requested inspection date',inspections[0]?.date],['Operational instructions',inspections[0]?.instructions],['Engineer feedback',row.engineeringNotes]]}/>
      <div className="mt-3 flex flex-wrap gap-2">{(technicians?['Share complaint details','Request field status','Request inspection update','Forward additional consumer information']:['Share complaint history','Request technical status','Request fault verification','Escalate complaint']).map(kind=><button type="button" className={button} onClick={()=>workflow({kind,row,staff:active})} key={kind}>{kind}</button>)}<button type="button" className={action} onClick={()=>go('tracking',row.id)}>{technicians?'View field report':'View complaint timeline'}</button></div></>}
    <p className={`${note} mt-3`}>These actions create an internal demo note. Support cannot select or dispatch technicians.</p>
  </section>}
  {!technicians&&<ComplaintTable label="Complaints awaiting engineering routing" rows={complaints.filter(item=>!item.assigned&&openComplaint(item))} workspace={workspace} open={id=>go('tracking',id)}/>}
  {technicians&&<section className={surface}><h2 className={title}>Field handoff</h2><ol className="mt-2 flex flex-wrap gap-2">{['Capture report','Check location and assets','Route to Engineering','Engineer assigns technician','Technician submits findings','Engineering reviews','Support prepares update'].map((step,i)=><li className="rounded-full bg-sector-ivory px-3 py-2 text-sm font-bold" key={step}>{i+1}. {step}</li>)}</ol></section>}
  </>
}

function Alerts({alerts,read,open}:{alerts:Alert[];read:string[];open:(item:Alert)=>void}) {
  return alerts.length?<ul className="divide-y divide-sector-charcoal/10">{alerts.slice(0,30).map(item=><li key={item.key}><button type="button" className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl px-2 py-2 text-left text-sm hover:bg-sector-ivory" onClick={()=>open(item)}><span className={`size-2.5 shrink-0 rounded-full ${read.includes(item.key)?'bg-sector-ivory':'bg-sector-orange'}`}/><span className="min-w-0 flex-1"><strong className="block break-words">{item.label}</strong><span className="text-muted">{item.id} · {item.time?`${instant(item.time)} IST`:'Time not recorded'} · {read.includes(item.key)?'Read':'Unread'}</span></span><Glyph name="arrow" size={14}/></button></li>)}</ul>:<p className={note}>No incoming notifications.</p>
}

function Communications({row,complaints,alerts,read,markAll,openAlert,workspace,go,write}:{row?:Entry;complaints:Entry[];alerts:Alert[];read:string[];markAll:()=>void;openAlert:(item:Alert)=>void;workspace:Entry[][];go:Navigate;write:(row:Entry,message:string)=>void}) {
  const sent=complaints.flatMap(entry=>messages(entry).map(item=>({entry,item}))).sort((a,b)=>b.item.time-a.item.time)
  return <><div className="grid gap-3 lg:grid-cols-2"><section className={surface}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className={title}>Incoming notifications</h2><button className={button} onClick={markAll} type="button">Mark all as read</button></div><div className="mt-2"><Alerts alerts={alerts} read={read} open={openAlert}/></div></section>
    <section className={surface}><h2 className={title}>Consumer communication</h2><p className={note}>Multilingual templates · English, Telugu, Hindi and Romanised Telugu.</p><label className="mt-3 block text-sm font-bold">Choose complaint<select className={`${input} mt-1`} value={row?.id||''} onChange={e=>go('communications',e.target.value)}><option value="">Select complaint</option>{complaints.map(item=><option key={item.id} value={item.id}>{item.id} · {item.name}</option>)}</select></label>
      {row&&<div className="mt-3"><MessageComposer key={row.id} row={row} hasInspection={relatedInspections(row,workspace).length>0} save={write}/></div>}
    </section></div>
    <section className={surface}><h2 className={title}>Outgoing drafts and approval queue</h2><p className={note}>This preview never delivers messages. Items awaiting approval are not sent.</p><ul className="mt-2 divide-y divide-sector-charcoal/10">{sent.map(({entry,item},i)=><li key={`${entry.id}-${item.time}-${i}`} className="py-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><strong>{entry.id} · {item.kind} · {item.lang}</strong><span className="rounded-full bg-sector-yellow px-2 py-1 text-xs font-extrabold">{item.state}</span></div><p lang={item.lang==='Telugu'?'te':item.lang==='Hindi'?'hi':'en'} className="mt-1 break-words font-['Manrope','Noto_Sans_Telugu','Noto_Sans_Devanagari',sans-serif]">{item.text}</p><p className={note}>{instant(item.time)} IST</p><button className={`${button} mt-1`} type="button" onClick={()=>go('tracking',entry.id)}>Open complaint</button></li>)}</ul>{!sent.length&&<p className={note}>No communication drafts yet.</p>}</section>
  </>
}

function Assistant({rows,workspace,go}:{rows:Entry[];workspace:Entry[][];go:Navigate}) {
  const example='Ma village lo current ledu, morning nunchi problem undi.'
  const [text,setText]=useState('')
  const [question,setQuestion]=useState('')
  const id=question.match(/\bCMP-[A-Z0-9]+\b/i)?.[0].toUpperCase()
  const item=rows.find(row=>row.id===id)
  const prediction=interpret(item?.description||item?.category||question)
  const similar=item?related(item,rows):rows.filter(row=>displayCategory(row)===prediction.category)
  const team=item?assignment(item,workspace):undefined
  return <><span className="rounded-full bg-sector-yellow px-3 py-1 text-xs font-extrabold">RULE-BASED PREVIEW · NO AI SERVICE</span><p className={`${note} mt-3`}>Matches known English, Telugu and Romanised Telugu phrases or an assigned complaint ID. Review original submissions; this is not full translation or outage verification.</p>
    <form onSubmit={e=>{e.preventDefault();setQuestion(text.trim())}}><label className="mt-3 block text-sm font-bold">Complaint text or complaint ID<textarea className={`${input} mt-1 py-2 font-['Manrope','Noto_Sans_Telugu',sans-serif]`} required rows={3} maxLength={600} value={text} onChange={e=>setText(e.target.value)}/></label><div className="mt-2 flex flex-wrap gap-2"><button type="submit" className={action}>Review wording</button><button type="button" className={button} onClick={()=>{setText(example);setQuestion(example)}}>Try Romanised Telugu example</button></div></form>
    {question&&<div className="mt-3 rounded-xl bg-sector-ivory p-3 text-sm" role="status">{id&&!item?<p>No assigned complaint matches that ID.</p>:<><h3 className="font-extrabold">Suggested interpretation</h3><p className="mt-1">{prediction.summary}</p><p className="mt-1"><strong>Suggested category:</strong> {prediction.category}. {item&&urgent(item,rows)?'Review the priority promptly.':'Assess priority using evidence and critical-service impact.'}</p><p className="mt-1"><strong>Routing:</strong> {team?`${team.id} · ${team.division}`:'Confirm the service and location before recommending a team.'}{item?.feeder?` Sample feeder ${item.feeder}.`:''}{item?.transformer?` Sample transformer ${item.transformer}.`:''}</p><p className="mt-2 text-muted">{item?'Linked history is available on the complaint.':'Category matches are not evidence of duplicates.'} Never merge records or confirm an outage based on a text match.</p><div className="mt-2 flex flex-wrap gap-2">{[...(item?[item]:[]),...similar.slice(0,4)].map(row=><button className={button} key={row.id} type="button" onClick={()=>go('tracking',row.id)}>{row.id}</button>)}</div></>}</div>}
  </>
}

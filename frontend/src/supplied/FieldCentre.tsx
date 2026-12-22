import { useEffect, useRef, useState } from 'react'
import type { Entry, Log } from './ManagementData'
import { action, button, Glyph, input, surface, title } from './ManagerCentre'
import { FieldDialog, fieldNote as note } from './FieldEvidence'
import FieldWorkspace, { FieldMap, TaskList } from './FieldWorkspace'
import { applyFieldAction, complete, fieldDate, fieldEvents, fieldModules, fieldScope, nameStatus, pending, urgentTask, type Action, type Event, type Go, type Page, type Scope, type Write } from './FieldData'

const subtitle='Monitor assigned electrical assets, perform field inspections, investigate technical issues and submit verified field reports.'
const colors=['bg-sector-sky','bg-sector-green','bg-sector-yellow','bg-sector-orange']
const fmt=(time:number)=>time?new Date(time).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST':'Time not recorded'

export default function FieldCentre({workspace,logs,update,exit}:{workspace:Entry[][];logs:Log[];update:Write;exit:()=>void}) {
  const [page,setPage]=useState<Page>('overview')
  const [id,setId]=useState('')
  const [notice,setNotice]=useState('')
  const [modal,setModal]=useState<'nav'|'assistant'|'profile'|null>(null)
  const [read,setRead]=useState<string[]>([])
  const [search,setSearch]=useState('')
  const [lookup,setLookup]=useState(false)
  const ref=useRef<HTMLHeadingElement>(null)
  const scope=fieldScope(workspace)
  const events=fieldEvents(scope.tasks,logs)
  const unread=events.filter(event=>event.direction==='Incoming'&&!read.includes(event.key)).length
  const current=fieldModules.find(item=>item[0]===page)
  const {technician,engineer}=scope
  const matches=search.trim()?scope.tasks.filter(row=>`${row.id} ${row.name} ${row.source} ${row.asset} ${row.village}`.toLowerCase().includes(search.toLowerCase().trim())).slice(0,7):[]
  useEffect(()=>{if(!id)ref.current?.focus()},[page,id])
  const go:Go=(next,key='')=>{setPage(next);setId(key);setNotice('');setLookup(false);setSearch('');setModal(null)}
  const write=(taskId:string,command:Action)=>{
    const row=scope.tasks.find(task=>task.id===taskId)
    if(!row)return 'This task is not assigned to this demo technician.'
    const result=applyFieldAction(row,command)
    if('error' in result)return result.error
    void Promise.resolve(update(8,result.row,`Field demo · ${result.message}`)).then(saved =>
      setNotice(saved ? `${result.message}. Saved as an unverified SQLite draft.` : 'The backend did not save this field draft. Review the error banner.'))
  }
  const nav=<nav aria-label="Field Technician modules" className="space-y-1">{fieldModules.map(([key,label,,glyph])=><button key={key} type="button" onClick={()=>go(key)} aria-current={page===key?'page':undefined} className={`flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-extrabold ${page===key?'bg-sector-charcoal text-white':'hover:bg-sector-ivory'}`}><span className={page===key?'text-sector-sky':''}><Glyph name={glyph} size={17}/></span>{label}</button>)}</nav>
  return <main className="mx-auto max-w-[1600px] px-3 py-4 text-sector-charcoal sm:px-6 sm:py-6 lg:px-8 lg:py-7">
    <header className="relative z-20 flex flex-wrap items-center gap-2 rounded-[24px] border border-white bg-white px-3 py-2 shadow-[0_5px_16px_#34382b0b] sm:px-4">
      <button type="button" onClick={()=>go('overview')} aria-label="Kinetiq Field overview" className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-1"><span className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-sector-yellow to-sector-orange"><Glyph name="sun" size={19}/></span><span className="font-display text-2xl tracking-[-.05em]">Kinetiq.</span></button>
      <span className="hidden border-l border-sector-ivory px-2 text-sm font-extrabold xl:block">Field Operations Centre</span>
      <button type="button" aria-haspopup="dialog" className={`${button} xl:hidden`} onClick={()=>setModal('nav')}><Glyph name="menu"/> Modules</button>
      <div className="relative order-last w-full min-w-0 sm:order-none sm:flex-1" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setLookup(false)}} onKeyDown={e=>{if(e.key==='Escape')setLookup(false)}}>
        <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center"><Glyph name="search" size={16}/></span><input type="search" aria-label="Search assigned work" aria-controls="field-search" aria-expanded={lookup&&!!search.trim()} placeholder="Search task, complaint, asset or work site…" className={`${input} bg-sector-ivory pl-9`} value={search} onChange={e=>{setSearch(e.target.value);setLookup(true)}} onFocus={()=>setLookup(true)}/>
        <div id="field-search" hidden={!lookup||!search.trim()} className="absolute inset-x-0 top-full z-30 mt-2 max-h-[55dvh] overflow-y-auto rounded-2xl border border-sector-charcoal/15 bg-white p-2 shadow-lg">{matches.length?matches.map(row=><button className="block min-h-11 w-full cursor-pointer rounded-xl px-3 py-2 text-left text-sm hover:bg-sector-ivory" key={row.id} type="button" onClick={()=>go('tasks',row.id)}><strong>{row.name}</strong><span className="block text-muted">{row.id} · {row.asset} · {nameStatus(row)}</span></button>):<p className="p-3 text-sm text-muted">No matches within your assignments.</p>}</div>
      </div>
      <div className="ml-auto flex gap-1.5"><button type="button" aria-label={`Field notifications, ${unread} unread`} className={`${button} relative size-11 px-0`} onClick={()=>go('notifications')}><Glyph name="bell"/>{unread>0&&<span className="absolute right-1 top-0 rounded-full bg-sector-orange px-1 text-xs">{unread}</span>}</button><button type="button" aria-haspopup="dialog" aria-label="Field Technician profile" onClick={()=>setModal('profile')} className={`${button} px-2.5`}><span className="grid size-7 place-items-center rounded-full bg-sector-sky"><Glyph name="tools" size={16}/></span><span className="hidden sm:inline">{technician?.name||'Technician profile'}</span></button></div>
    </header>
    <div className="mt-3 grid items-start gap-3 xl:grid-cols-[230px_minmax(0,1fr)]">
      <aside className={`${surface} sticky top-4 hidden max-h-[calc(100dvh-2rem)] overflow-y-auto p-2.5 xl:block`}><p className="px-2.5 pb-2 pt-1 text-xs font-extrabold uppercase tracking-[.15em] text-muted">Field workspace</p>{nav}<div className="mt-3 grid gap-1 border-t border-sector-charcoal/10 pt-2"><button type="button" aria-current={page==='performance'?'page':undefined} className={`${button} justify-start ${page==='performance'?'bg-sector-charcoal text-white':''}`} onClick={()=>go('performance')}><Glyph name="chart" size={16}/> Field performance</button><button className={`${button} justify-between`} type="button" onClick={exit}>Return to Admin <Glyph name="arrow" size={15}/></button></div></aside>
      <div className="min-w-0 space-y-3">
        <section className="rounded-[24px] border border-white bg-gradient-to-br from-white via-sector-ivory to-sector-sky p-4 shadow-[0_5px_16px_#34382b0b] sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="rounded-full bg-white px-3 py-1.5 text-xs font-extrabold uppercase tracking-[.12em]">Andhra Pradesh · Field operations</span><span className="rounded-full bg-sector-yellow px-3 py-1.5 text-xs font-extrabold">Authenticated · synthetic data</span></div>
          <h1 ref={ref} tabIndex={-1} className="mt-3 font-display text-[clamp(2.1rem,5vw,3.65rem)] leading-[.98] tracking-[-.055em]">{current?.[2]||'Field Performance Analytics'}</h1>
          <p className="mt-2 max-w-3xl text-sm font-semibold sm:text-base">{page==='overview'?subtitle:'Work with assigned tasks and sample site information only.'}</p>
          {page==='overview'&&<><p className="mt-2 text-sm font-extrabold">Welcome back! Here are your assigned field activities and infrastructure updates.</p><Identity scope={scope}/></>}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-muted">Server-scoped assignments. No live dispatch or location tracking.</p><button type="button" className={action} onClick={()=>setModal('assistant')} aria-haspopup="dialog"><Glyph name="search" size={16}/> Field Intelligence</button></div>
        </section>
        {notice&&<p className="rounded-xl bg-sector-green p-3 text-sm font-bold" role="status">{notice}</p>}
        {page==='overview'?<Overview scope={scope} go={go} assistant={()=>setModal('assistant')}/>:page==='notifications'?<Notifications events={events} read={read} markAll={()=>setRead(events.map(event=>event.key))} open={event=>{setRead(prev=>[...prev,event.key]);go('tasks',event.task.id)}}/>:<FieldWorkspace key={page} page={page} id={id} scope={scope} logs={logs} go={go} write={write}/>}
      </div>
    </div>
    {modal==='nav'&&<FieldDialog heading="Field Technician modules" drawer close={()=>setModal(null)}>{nav}<button type="button" className={`${button} mt-2 w-full`} onClick={()=>go('performance')}><Glyph name="chart"/> Field performance</button><button type="button" className={`${button} mt-2 w-full`} onClick={exit}>Return to Admin</button></FieldDialog>}
    {modal==='profile'&&<FieldDialog heading="Field Technician profile" close={()=>setModal(null)}><Identity scope={scope}/><p className={note}>{engineer?`Operational supervisor: ${engineer.id}.`:'No supervisor recorded.'}</p><button type="button" className={`${button} mt-3`} onClick={exit}>Leave demo workspace</button></FieldDialog>}
    {modal==='assistant'&&<FieldDialog heading="Kinetiq Field Intelligence" close={()=>setModal(null)}><Assistant scope={scope} go={go}/></FieldDialog>}
  </main>
}

function Identity({scope:{technician,engineer,tasks}}:{scope:Scope}) {
  const pairs=[['Technician',technician?.name],['Employee ID',technician?.id],['Designation',technician?.info],['Assigned district',technician?.area],['Assigned division',technician?.division],['Substation',engineer?.substation],['Assigned Engineer',engineer?.name],['Availability',technician?.status],['Duty status',tasks.some(row=>row.status==='In progress')?'Field visit in progress':technician?'On assigned duty':'Not recorded']]
  return <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{pairs.map(([label,value])=><div key={label} className="min-w-0 rounded-xl bg-white px-3 py-2 text-sm"><dt className="text-muted">{label}</dt><dd className="break-words font-extrabold">{value||'Not recorded'}</dd></div>)}</dl>
}
export function FieldMetrics({items,go}:{items:[string,number|string,Page?][];go?:Go}) {
  return <div className="grid gap-2 min-[420px]:grid-cols-2 lg:grid-cols-4">{items.map(([label,value,next],i)=>{const content=<><span className={`mb-2 grid size-8 place-items-center rounded-full ${colors[i%4]}`}><Glyph name={i%2?'checklist':'overview'} size={16}/></span><span className="block font-display text-3xl leading-none">{value}</span><span className="mt-1 block text-sm font-bold text-muted">{label}</span></>;return next&&go?<button className={`${surface} cursor-pointer text-left hover:bg-sector-ivory`} type="button" key={label} onClick={()=>go(next)}>{content}</button>:<div key={label} className={surface}>{content}</div>})}</div>
}
function Overview({scope,go,assistant}:{scope:Scope;go:Go;assistant:()=>void}) {
  const {tasks}=scope
  const count=(predicate:(row:Entry)=>boolean)=>tasks.filter(predicate).length
  const urgent=tasks.filter(row=>!complete(row)&&urgentTask(row))
  return <><FieldMetrics items={[['Assigned tasks',tasks.length,'tasks'],['New assignments',count(row=>pending(row)&&!row.acknowledgedAt),'tasks'],['Pending inspections',count(pending),'inspections'],['Inspections in progress',count(row=>row.status==='In progress'),'inspections'],['Completed tasks',count(complete),'reports'],['Urgent fault investigations',urgent.length,'faults'],['Reports awaiting review',count(row=>row.status==='Awaiting review'),'reports'],['Overdue tasks',count(row=>!complete(row)&&row.status!=='Awaiting review'&&!!row.date&&row.date<fieldDate()),'tasks']]} go={go}/>
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"><FieldMap scope={scope} go={go}/><section className={`${surface} bg-gradient-to-br from-white to-sector-sky`}><span className="rounded-full bg-sector-yellow px-3 py-1 text-xs font-extrabold">PRIORITY QUEUE</span><h2 className={`${title} mt-2`}>Urgent field activities</h2><p className={note}>Assigned priority work, not verified outages.</p><div className="mt-2 grid gap-1.5">{urgent.length?urgent.map(row=><button type="button" onClick={()=>go('tasks',row.id)} className={`${button} justify-between bg-white text-left`} key={row.id}><span>{row.id} · {row.name}</span><Glyph name="arrow" size={14}/></button>):<p className={note}>No urgent assignments in this preview.</p>}</div><button className={`${action} mt-3`} type="button" onClick={assistant}>Review with Field Intelligence</button></section></div>
    <TaskList heading="Today's schedule" rows={tasks.filter(row=>row.date===fieldDate())} go={id=>go('tasks',id)} empty="No inspections scheduled today (IST)."/>
  </>
}
function Notifications({events,read,markAll,open}:{events:Event[];read:string[];markAll:()=>void;open:(event:Event)=>void}) {
  const [direction,setDirection]=useState('All')
  const [unreadOnly,setUnreadOnly]=useState(false)
  const isUnread=(event:Event)=>event.direction==='Incoming'&&!read.includes(event.key)
  const filtered=events.filter(event=>(direction==='All'||event.direction===direction)&&(!unreadOnly||isUnread(event)))
  return <section className={surface}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className={title}>Assignment activity</h2><p className={note}>Incoming Engineer updates and outgoing field notes. No external alerts are delivered.</p></div><button type="button" className={action} onClick={markAll}>Mark all as read</button></div>
    <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Notification direction">{['All','Incoming','Outgoing'].map(value=><button key={value} className={`${button} aria-pressed:bg-sector-charcoal aria-pressed:text-white`} type="button" aria-pressed={direction===value} onClick={()=>{setDirection(value);if(value==='Outgoing')setUnreadOnly(false)}}>{value}</button>)}{direction!=='Outgoing'&&<button className={`${button} aria-pressed:bg-sector-charcoal aria-pressed:text-white`} type="button" aria-pressed={unreadOnly} onClick={()=>setUnreadOnly(!unreadOnly)}>Unread only</button>}</div>
    <ul className="mt-2 divide-y divide-sector-charcoal/10">{filtered.map(event=><li key={event.key}><button type="button" onClick={()=>open(event)} className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl p-2 text-left text-sm hover:bg-sector-ivory"><span className={`size-2.5 shrink-0 rounded-full ${isUnread(event)?'bg-sector-orange':'bg-sector-ivory'}`}/><span className="min-w-0 flex-1"><strong className="block break-words">{event.label}</strong><span className="block text-muted">{event.direction} · {event.direction==='Outgoing'?'Recorded':isUnread(event)?'Unread':'Read'} · {event.task.id}{event.task.source?` · ${event.task.source}`:''} · {event.task.priority||'Routine'} · {fmt(event.time)}</span></span><Glyph name="arrow" size={14}/></button></li>)}</ul>
    {!filtered.length&&<p className={note}>No activity matches this view.</p>}
  </section>
}
function Assistant({scope,go}:{scope:Scope;go:Go}) {
  const [text,setText]=useState('')
  const [asked,setAsked]=useState('')
  const id=asked.match(/\b(?:INS|TRF|FDR|CMP)-[A-Z0-9]+\b/i)?.[0].toUpperCase()
  const task=scope.tasks.find(row=>[row.id,row.source,row.asset].includes(id||'' )&&!!id)??(!id?scope.tasks.find(row=>/transformer/i.test(asked)&&row.asset?.startsWith('TRF-')||/feeder/i.test(asked)&&row.asset?.startsWith('FDR-'))||scope.tasks[0]:undefined)
  const asset=task&&scope.assets.find(row=>row.id===task.asset)
  const complaint=task&&scope.complaints.find(row=>row.id===task.source)
  return <><span className="rounded-full bg-sector-yellow px-3 py-1 text-xs font-extrabold">RULE-BASED PREVIEW · NO AI SERVICE</span><p className={`${note} mt-3`}>Looks up assigned sample tasks and asset IDs. It cannot provide electrical operating instructions, full translation, or safety approvals.</p><form className="mt-3 flex flex-wrap gap-2" onSubmit={event=>{event.preventDefault();setAsked(text.trim())}}><input className={`${input} flex-1 basis-56`} aria-label="Ask Field Intelligence" required placeholder="Enter a task ID or asset question" value={text} onChange={e=>setText(e.target.value)}/><button className={action} type="submit">Review assignment</button></form><button className={`${button} mt-2`} type="button" onClick={()=>{const question='Ee transformer ki repeated high load alerts enduku vastunnayi?';setText(question);setAsked(question)}}>Try Romanised Telugu example</button>
    {asked&&<div role="status" className="mt-3 rounded-xl bg-sector-ivory p-3 text-sm">{task?<><h3 className="font-extrabold">{task.id} · {task.name}</h3><p className="mt-1"><strong>Recorded assignment:</strong> {task.instructions||'No task instructions recorded. Request clarification.'}</p>{complaint&&<p className="mt-1"><strong>Consumer report:</strong> {complaint.id} · {complaint.category||complaint.name}. Not a verified fault.</p>}{asset&&<p className="mt-1"><strong>Sample asset record:</strong> {asset.id}. Recorded load {asset.load||'not recorded'}, historical peak {asset.peak||'not recorded'}, rating {asset.rating||'not recorded'} {asset.id.startsWith('TRF')?'kVA':'MW'}. Repeated overload is not established by these values.</p>}<p className="mt-2"><strong>Suggested next step:</strong> Check which checklist observations are missing and submit the recorded evidence for Engineer review. Do not operate equipment or infer restoration.</p><button className={`${button} mt-2 bg-white`} type="button" onClick={()=>go('tasks',task.id)}>Open source assignment</button></>:<p>No assigned record matches that ID.</p>}</div>}
  </>
}

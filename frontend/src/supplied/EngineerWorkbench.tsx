import { useEffect, useRef, useState } from 'react'
import { priority, type Entry } from './ManagementData'
import { action, button, input, surface, title } from './ManagerCentre'
import { colors, EngineerDialog, EngineeringMap, EngineeringMetrics, note, type Write } from './EngineerCentre'
import { columns, isOpen, matches, risk, scopedValue, today } from './ManagerData'
import { LoadScenario } from './ManagerVisuals'
import { byAsset, metrics, number, relatedReports, taskTypes, type Open, type Ref } from './EngineerData'

const registerTitles:Record<number,string>={2:'Assigned technician directory',3:'Technical complaint register',4:'Assigned consumer connections',5:'Feeder register',6:'Transformer register',8:'Technical inspection register',11:'Team task register'}
type Edit={kind:'task';row?:Entry;source?:Ref;technician?:string}|{kind:'notes';record:Ref}
const technicalReopen='Reinspection requested (demo)'

export default function EngineerWorkbench({page,rows,record,engineer,go,closeRecord,write}:{page:number;rows:Entry[][];record:Ref|null;engineer?:Entry;go:Open;closeRecord:()=>void;write:Write}) {
  const [search,setSearch]=useState('')
  const [status,setStatus]=useState('')
  const [editing,setEditing]=useState<Edit|null>(null)
  const [photoFailed,setPhotoFailed]=useState(false)
  const detail=useRef<HTMLElement>(null)
  const trigger=useRef<HTMLElement|null>(null)
  const i=page===11?8:page
  const all=rows[i]
  const filtered=all.filter(row=>matches(row,search)&&(!status||row.status===status))
  const currentCols=(i===2?[['contact','Work contact'],['division','Division'],['village','Area'],['task','Current task'],['taskPriority','Task priority'],['lastUpdate','Last recorded status']]:i===3?[['consumerCategory','Consumer category'],...columns[3].filter(([key])=>key!=='consumer')]:i===6?[...columns[6],['lastInspection','Last completed inspection']]:columns[i]??[]) as [string,string][]
  const open:Open=(index,id)=>{trigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;go(index,id)}
  const row=record?.row
  useEffect(()=>{setPhotoFailed(false);if(row?.id)detail.current?.focus()},[row?.id])
  const asset=row&&record&&([5,6].includes(record.i)?row:byAsset(rows,row.asset||row.suspectedAsset||row.transformer||row.feeder))
  const related=record?linked(record,rows):[]
  function value(entry:Entry,key:string) {
    if(key==='task'||key==='taskPriority'||key==='lastUpdate'){
      const task=rows[8].filter(r=>r.technician===entry.id).sort((a,b)=>(b.date||'').localeCompare(a.date||''))[0]
      return key==='lastUpdate'?task?.status||'No task update':key==='taskPriority'?task?.priority||'—':task?.id||'—'
    }
    if(key==='consumerCategory')return rows[4].find(r=>entry.service&&r.service===entry.service)?.category||'Not recorded'
    if(key==='lastInspection')return rows[8].filter(r=>r.asset===entry.id&&!isOpen(r)).map(r=>r.date).filter(Boolean).sort().at(-1)||'Not recorded'
    return scopedValue(entry,key)
  }
  return <>
    <EngineeringMetrics items={metrics(page,rows)}/>
    {[2,5,6,11].includes(page)&&<div className={`grid gap-3 ${page===5||page===6?'lg:grid-cols-2':''}`}><EngineeringMap rows={rows} go={open} mode={page}/>{[5,6].includes(page)&&<LoadScenario index={page} rows={filtered}/>}</div>}
    {page===3&&<section className={surface}><span className="rounded-full bg-sector-yellow px-3 py-1 text-xs font-extrabold">MATCHES ARE NOT VERIFIED FAULTS</span><h2 className={`${title} mt-2`}>Fault pattern review</h2><p className={note}>Potential relationships are based on recorded asset, village, and date. Wording alone is never evidence of an outage.</p><div className="mt-2 flex flex-wrap gap-2">{rows[3].filter(r=>relatedReports(r,rows).length).map(r=><button key={r.id} type="button" className={button} onClick={()=>open(3,r.id)}>{r.id} · {relatedReports(r,rows).length} possible matches</button>)}</div></section>}
    {page===8&&<section className={surface}><h2 className={title}>Technical inspection workflow</h2><ol className="mt-2 flex flex-wrap gap-2">{['Review asset history','Compare load patterns','Review fault records','Define purpose','Assign technician','Receive observations','Review photos and readings','Record findings','Recommend maintenance','Submit to Manager'].map((step,n)=><li key={step} className="rounded-full bg-sector-ivory px-3 py-2 text-sm font-bold">{n+1}. {step}</li>)}</ol><p className={note}>Technical review is not approval. Assignments are recorded, not dispatched.</p></section>}
    {page===11&&<section className={surface}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className={title}>Engineering team structure</h2><p className={note}>{engineer?.name||'Assigned engineer'} · only assigned technicians are available for tasks.</p></div><button type="button" className={action} disabled={!engineer} onClick={()=>setEditing({kind:'task'})}>Assign field task</button></div><div className="mt-3 grid gap-2 sm:grid-cols-2">{rows[2].map((tech,n)=>{const tasks=rows[8].filter(t=>t.technician===tech.id);return <button key={tech.id} type="button" onClick={()=>open(2,tech.id)} className={`${colors[n%4]} min-h-11 cursor-pointer rounded-xl p-3 text-left text-sm`}><strong>{tech.name} · {tech.id}</strong><span className="block">{tasks.filter(isOpen).length} open · {tasks.filter(t=>!isOpen(t)).length} completed</span><span className="mt-1 block">{tech.responsibility||'No assigned responsibilities recorded.'}</span></button>})}</div></section>}
    {row&&record&&<section ref={detail} tabIndex={-1} aria-label={`${row.id} technical detail`} className={surface}>
      <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-extrabold uppercase tracking-wide text-muted">{row.id} · Synthetic technical record</p><h2 className={`${title} mt-1`}>{row.name}</h2><p className={note}>{row.status} · {row.area} · {row.division}</p></div><button className={button} type="button" onClick={()=>{closeRecord();if(trigger.current?.isConnected)requestAnimationFrame(()=>trigger.current?.focus())}}>Close record</button></div>
      <DetailFields record={record} rows={rows}/>
      {record.i===3&&<div className="mt-3 rounded-xl bg-sector-yellow p-3 text-sm"><strong>Investigation guidance · not verified</strong><p className="mt-1">Review source report, scope and inspection evidence. Do not infer restoration from a status update or similar wording.</p><p className="mt-1">{relatedReports(row,rows).length} other report(s) match by asset, village and date.</p></div>}
      {asset&&[3,5,6].includes(record.i)&&<div className="mt-3 rounded-xl bg-sector-sky p-3 text-sm"><strong>Sample asset reading · {asset.id}</strong><p className="mt-1">Rated capacity {number(asset.rating)} · recorded load {number(asset.load)} · historical peak {number(asset.peak)} · scenario risk {risk(asset)}.</p><p className="mt-1">{asset.consumers||'Unknown'} modeled connections. Not a verified count of affected consumers.</p></div>}
      {row.photo&&(photoFailed?<p className={note}>Evidence image unavailable.</p>:<img src={row.photo} onError={()=>setPhotoFailed(true)} alt="Synthetic field inspection evidence" className="mt-3 max-h-52 max-w-full rounded-xl object-contain"/>)}
      <div className="mt-3 flex flex-wrap gap-2">{record.i===2&&<button className={action} type="button" onClick={()=>setEditing({kind:'task',technician:row.id})}>Assign inspection task</button>}
        {record.i===8&&isOpen(row)&&<button className={action} type="button" onClick={()=>setEditing({kind:'task',row})}>Edit / reassign task</button>}
        {[3,5,6].includes(record.i)&&<button className={action} type="button" onClick={()=>setEditing({kind:'task',source:record})}>Request site inspection</button>}
        {record.i!==2&&<button className={button} type="button" onClick={()=>setEditing({kind:'notes',record})}>{record.i===4?'Report mapping issue to Manager':record.i===8?'Review evidence / submit report':record.i===3?'Update investigation':'Add findings / escalate'}</button>}
        {record.i===3&&['New','Unverified'].includes(row.status)&&<button className={`${button} bg-sector-orange`} type="button" onClick={()=>write(3,{...row,status:'Investigating'},`Started investigation for ${row.id}`)}>Start investigation</button>}
      </div>
      <h3 className="mt-4 text-sm font-extrabold">Related records & field history</h3>
      <div className="mt-2 flex flex-wrap gap-2">{related.length?related.map(({i,row:r})=><button key={`${i}-${r.id}`} className={button} type="button" onClick={()=>open(i,r.id)}>{r.id} · {r.status}</button>):<p className="text-sm text-muted">No related assigned records.</p>}</div>
    </section>}
    {row&&record&&[5,6].includes(record.i)&&<LoadScenario key={row.id} index={record.i} rows={[row]}/>}
    <section className={surface}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className={title}>{registerTitles[page]}</h2><p className={note} role="status">{filtered.length} matching {filtered.length===1?'record':'records'}</p></div>{page===8&&<button className={action} type="button" disabled={!engineer} onClick={()=>setEditing({kind:'task'})}>Create inspection</button>}</div>
      <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(140px,215px)]"><input className={input} type="search" aria-label="Search this register" placeholder="Filter by name, ID, service suffix or location" value={search} onChange={e=>setSearch(e.target.value)}/><select className={input} aria-label="Filter register by status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{[...new Set(all.map(r=>r.status))].map(s=><option key={s}>{s}</option>)}</select></div>
      {filtered.length?<><div className="mt-3 hidden overflow-x-auto rounded-xl md:block" tabIndex={0} aria-label="Scrollable engineering table"><table className="w-full text-left text-sm"><thead className="bg-sector-ivory"><tr>{['Record','District',...currentCols.map(([,label])=>label),'Status','Details'].map(label=><th key={label} scope="col" className="whitespace-nowrap px-3 py-2">{label}</th>)}</tr></thead><tbody className="divide-y divide-sector-charcoal/10">{filtered.map(r=><tr key={r.id}><th scope="row" className="min-w-36 px-3">{r.name}<span className="block text-muted">{r.id}</span></th><td className="px-3">{r.area}</td>{currentCols.map(([key])=><td key={key} className="min-w-24 px-3 py-3">{value(r,key)}</td>)}<td className="min-w-28 px-3 font-bold">{r.status}</td><td className="px-3 py-1"><button className={button} type="button" onClick={()=>open(i,r.id)} aria-label={`Open ${r.id}`}>Open</button></td></tr>)}</tbody></table></div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 md:hidden">{filtered.map(r=><button type="button" key={r.id} className="min-h-11 cursor-pointer rounded-xl bg-sector-ivory p-3 text-left text-sm" onClick={()=>open(i,r.id)}><strong className="block">{r.name}</strong><span className="block text-muted">{r.id} · {r.area}</span><span className="mt-1 block font-bold">{r.status}</span></button>)}</div></>:<p className="mt-3 rounded-xl bg-sector-ivory p-3 text-sm text-muted">No assigned records match this selection.</p>}
    </section>
    {engineer&&editing?.kind==='task'&&<TaskForm editing={editing} rows={rows} engineer={engineer} close={()=>setEditing(null)} save={(next,message)=>{write(8,next,message);setEditing(null)}}/>}
    {editing?.kind==='notes'&&<NotesForm record={editing.record} rows={rows} close={()=>setEditing(null)} save={(next,message)=>{write(editing.record.i,next,message);setEditing(null)}}/>}
  </>
}

function linked({i,row}:Ref,rows:Entry[][]):Ref[] {
  const data=[2,3,4,5,6,8].flatMap(index=>rows[index].map(r=>({i:index,row:r})))
  return data.filter(({row:r,i:index})=>r.id!==row.id&&((i===8&&[row.asset,row.technician,row.source].includes(r.id))||(i===2&&(r.technician===row.id||row.asset===r.id))||
    (i===3&&(relatedReports(row,rows).some(report=>report.id===r.id)||[row.feeder,row.transformer,row.suspectedAsset,row.technician].includes(r.id)||r.source===row.id||index===8&&[row.feeder,row.transformer].includes(r.asset)))||
    (i===4&&([row.feeder,row.transformer].includes(r.id)||!!row.service&&r.service===row.service))||
    ([5,6].includes(i)&&(r.feeder===row.id||r.transformer===row.id||r.asset===row.id||row.feeder===r.id))))
}

function DetailFields({record:{i,row},rows}:{record:Ref;rows:Entry[][]}) {
  const common:[string,string][]=[['Engineering notes',row.engineeringNotes],['Maintenance recommendation',row.recommendation],['Manager review',row.managerReview]]
  const fields:Record<number,[string,string][]> = {
    2:[['Work contact',row.contact],['Assigned area',row.village],['Assigned asset',row.asset],['Responsibilities',row.responsibility],['Subordinate assignments',String(rows[8].filter(r=>r.technician===row.id).length)]],
    3:[['Original complaint',row.info||row.name],['Consumer category',rows[4].find(r=>row.service&&r.service===row.service)?.category||'Not recorded'],['Service number',row.service],['Village / street',[row.village,row.street].filter(Boolean).join(' · ')],['Reported (IST)',[row.date,row.reported].filter(Boolean).join(' · ')],['Feeder',row.feeder],['Transformer',row.transformer],['Suspected asset',row.suspectedAsset],['Field technician',row.technician],['Priority',row.priority],['Field evidence',row.evidence],...common],
    4:[['Masked service number',row.service],['Consumer category',row.category],['Tariff',row.tariff],['Village / street',[row.village,row.street].filter(Boolean).join(' · ')],['Feeder',row.feeder],['Transformer',row.transformer],['Latest sample usage',row.usage?`${row.usage} kWh`:''],['Supply interruptions',row.interruptions],['Meter information','Meter identifiers are withheld'],['Mapping correction request',row.mappingRequest]],
    5:[['Substation',row.info],['Voltage',row.voltage?`${row.voltage} kV`:''],['Rated capacity',`${number(row.rating)} MW`],['Current load',`${number(row.load)} MW`],['Historical peak',`${number(row.peak)} MW`],['Transformers',row.transformers],['Connected consumers',row.consumers],...common],
    6:[['Connected feeder',row.feeder],['Location',row.village],['Installed',row.date],['Capacity',`${number(row.rating)} kVA`],['Load',`${number(row.load)} kVA`],['Historical peak',`${number(row.peak)} kVA`],['Capacity utilization',Number(row.rating)>0?`${Math.round(Number(row.load)/Number(row.rating)*100)}%`:''],['Fault history',row.evidence],...common],
    8:[['Asset',row.asset],['Task category',row.category],['Technician',row.technician],['Location',row.village],['Priority',row.priority],['Scheduled date',row.date],['Technical instructions',row.instructions],['Condition',row.equipment],['Measurements',row.readings],['Technician field notes',row.evidence],['Technical review',row.engineeringReview],...common],
  }
  return <dl className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{(fields[i]||[]).map(([label,value])=><div key={label} className="min-w-0 rounded-xl bg-sector-ivory p-3 text-sm"><dt className="text-muted">{label}</dt><dd className="mt-0.5 break-words font-extrabold">{value||'Not recorded'}</dd></div>)}</dl>
}

function TaskForm({editing,rows,engineer,close,save}:{editing:Extract<Edit,{kind:'task'}>;rows:Entry[][];engineer:Entry;close:()=>void;save:(row:Entry,message:string)=>void}) {
  const assets=[...rows[5],...rows[6]]
  const source=editing.source?.row
  const initial=editing.row
  const [draft,setDraft]=useState(()=>({asset:initial?.asset??(source?[source.id,source.suspectedAsset,source.transformer,source.feeder].find(id=>assets.some(a=>a.id===id))??'':''),technician:initial?.technician||editing.technician||source?.technician||'',category:initial?.category|| (editing.source?.i===3?'Fault Investigation':'Routine Inspection'),location:initial?.village||source?.village||'',priority:initial?.priority||source?.priority||'Routine',date:initial?.date||today(),instructions:initial?.instructions||''}))
  const [error,setError]=useState('')
  const set=(key:keyof typeof draft,value:string)=>setDraft(old=>({...old,[key]:value}))
  const submit=()=>{
    const asset=assets.find(r=>r.id===draft.asset)
    if(!asset||!rows[2].some(r=>r.id===draft.technician)||!draft.location.trim()||!draft.instructions.trim()){setError('Select an assigned asset and technician, and enter a location and instructions.');return}
    if(draft.category==='Feeder Inspection'&&!rows[5].includes(asset)||draft.category==='Transformer Inspection'&&!rows[6].includes(asset)){setError('Select an asset that matches the inspection type.');return}
    const id=initial?.id??`INS-${Date.now().toString(36).toUpperCase()}`
    save({...initial,id,name:initial?.name||`${draft.category} · ${asset.id}`,info:asset.id,area:engineer.area,division:engineer.division,status:initial?.status||'Pending',source:initial?.source||source?.id||'',assigned:engineer.id,asset:asset.id,technician:draft.technician,category:draft.category,date:draft.date,village:draft.location.trim(),priority:draft.priority,instructions:draft.instructions.trim()},`${initial?'Updated':'Assigned'} inspection ${id} to ${draft.technician}`)
  }
  return <EngineerDialog heading={initial?'Edit field assignment':'Allocate an inspection task'} close={close}><form onSubmit={e=>{e.preventDefault();submit()}}><p className={note}>Only assigned assets and subordinate technicians are available. No dispatch occurs.</p><div className="mt-3 grid gap-2.5 sm:grid-cols-2">
    <label className="text-sm font-bold">Field technician<select required className={`${input} mt-1`} value={draft.technician} onChange={e=>set('technician',e.target.value)}><option value="">Select assigned technician</option>{rows[2].map(r=><option key={r.id} value={r.id}>{r.name} · {r.id}</option>)}</select></label>
    <label className="text-sm font-bold">Task category<select className={`${input} mt-1`} value={draft.category} onChange={e=>set('category',e.target.value)}>{taskTypes.map(item=><option key={item}>{item}</option>)}</select></label>
    <label className="text-sm font-bold">Feeder / transformer<select required disabled={!!initial} className={`${input} mt-1`} value={draft.asset} onChange={e=>{const asset=assets.find(r=>r.id===e.target.value);setDraft(old=>({...old,asset:e.target.value,location:asset?.village||old.location}))}}><option value="">Select assigned asset</option>{assets.map(r=><option key={r.id} value={r.id}>{r.id} · {r.name}</option>)}</select></label>
    <label className="text-sm font-bold">Inspection location<input className={`${input} mt-1`} required maxLength={110} value={draft.location} onChange={e=>set('location',e.target.value)}/></label>
    <label className="text-sm font-bold">Priority<select className={`${input} mt-1`} value={draft.priority} onChange={e=>set('priority',e.target.value)}>{priority.map(p=><option key={p}>{p}</option>)}</select></label>
    <label className="text-sm font-bold">Due date<input type="date" required className={`${input} mt-1`} value={draft.date} onChange={e=>set('date',e.target.value)}/></label>
    <label className="text-sm font-bold sm:col-span-2">Technical instructions<textarea className={`${input} mt-1 py-2`} rows={3} required maxLength={800} value={draft.instructions} onChange={e=>set('instructions',e.target.value)}/></label>
  </div>{error&&<p className="mt-2 rounded-xl bg-sector-orange p-3 text-sm font-bold" role="alert">{error}</p>}<button type="submit" className={`${action} mt-3`}>Save demo assignment</button></form></EngineerDialog>
}

function NotesForm({record:{i,row},rows,close,save}:{record:Ref;rows:Entry[][];close:()=>void;save:(row:Entry,message:string)=>void}) {
  const [text,setText]=useState(i===4?'':row.engineeringNotes||'')
  const [recommendation,setRecommendation]=useState(row.recommendation||'')
  const [choice,setChoice]=useState(i===4?'Mapping correction request':'Save notes')
  const [suspected,setSuspected]=useState(row.suspectedAsset||'')
  const [tech,setTech]=useState(row.technician||'')
  const [severity,setSeverity]=useState(row.priority||'Routine')
  const [error,setError]=useState('')
  const actions=i===4?['Mapping correction request']:i===3?['Save notes','Awaiting field verification','Submit to Manager','Escalate to Manager']:i===8&&isOpen(row)?['Save notes','Request additional evidence','Request reinspection','Mark technical review complete','Submit to Manager','Escalate to Manager']:['Save notes','Submit to Manager','Escalate to Manager']
  const submit=()=>{
    if(!text.trim()){setError('Add an engineering note describing the evidence or concern.');return}
    if(i===8&&choice==='Mark technical review complete'&&!(row.evidence?.trim()||row.readings?.trim()||row.photo)){setError('Technical review requires existing inspection evidence, measurements or a photo.');return}
    let next={...row}
    if(i===4)next={...next,mappingRequest:text.trim(),managerReview:'Mapping correction pending Manager review'}
    else{
      next={...next,engineeringNotes:text.trim(),recommendation:recommendation.trim()}
      if(i===3)next={...next,suspectedAsset:suspected,technician:tech,priority:severity}
      if(i===3&&isOpen(row)&&choice==='Awaiting field verification')next.status='Awaiting verification'
      if(i===8&&isOpen(row)){
        if(choice==='Mark technical review complete')next={...next,engineeringReview:'Technical review complete (demo)',status:'Awaiting review'}
        if(choice==='Request additional evidence'||choice==='Request reinspection')next={...next,engineeringReview:choice==='Request reinspection'?technicalReopen:'Additional evidence requested (demo)',status:choice==='Request reinspection'?'Pending':'In progress'}
        if(choice==='Submit to Manager')next.status='Awaiting review'
      }
      if(choice==='Submit to Manager'||choice==='Escalate to Manager')next.managerReview=`${choice} · pending (demo)`
    }
    save(next,`${row.id} · ${choice} · ${text.trim().slice(0,250)}`)
  }
  return <EngineerDialog heading={i===4?'Report connection mapping issue':'Record technical findings'} close={close}><form onSubmit={e=>{e.preventDefault();submit()}}>
    <p className={note}>Updates are shared as demo records. They never verify an outage, declare restoration, or approve work.</p>
    <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
      <label className="text-sm font-bold">Workflow action<select className={`${input} mt-1`} value={choice} onChange={e=>setChoice(e.target.value)}>{actions.map(a=><option key={a}>{a}</option>)}</select></label>
      {i===3&&<><label className="text-sm font-bold">Suspected asset<select className={`${input} mt-1`} value={suspected} onChange={e=>setSuspected(e.target.value)}><option value="">Not identified</option>{[...rows[5],...rows[6]].map(r=><option key={r.id} value={r.id}>{r.id} · {r.name}</option>)}</select></label><label className="text-sm font-bold">Field technician<select className={`${input} mt-1`} value={tech} onChange={e=>setTech(e.target.value)}><option value="">Unassigned</option>{rows[2].map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label className="text-sm font-bold">Complaint priority<select className={`${input} mt-1`} value={severity} onChange={e=>setSeverity(e.target.value)}>{priority.map(p=><option key={p}>{p}</option>)}</select></label></>}
      <label className="text-sm font-bold sm:col-span-2">{i===4?'Mapping correction requested':'Engineering note / evidence reference'}<textarea required rows={4} className={`${input} mt-1 py-2`} maxLength={1200} value={text} onChange={e=>setText(e.target.value)}/></label>
      {i!==4&&<label className="text-sm font-bold sm:col-span-2">Maintenance recommendation<textarea rows={2} className={`${input} mt-1 py-2`} maxLength={800} value={recommendation} onChange={e=>setRecommendation(e.target.value)}/></label>}
    </div>{error&&<p className="mt-2 rounded-xl bg-sector-orange p-3 text-sm font-bold" role="alert">{error}</p>}<button type="submit" className={`${action} mt-3`}>Save technical update</button>
  </form></EngineerDialog>
}

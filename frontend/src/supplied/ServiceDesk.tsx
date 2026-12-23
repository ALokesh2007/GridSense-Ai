import { placeName } from './placeNames'
import { DatabaseExplorerButton } from './DatabaseExplorer'
import { AccountSettingsButton } from './AccountSettings'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import './service-desk.css'
import WeatherForecast, { type WeatherPrediction } from './WeatherForecast'

type Citation = {source_id:string; text:string; citation:string; kind:string}
type Case = {
  id:string; type:string; location:string; status:string; asset:string; feeder:string
  description:string; mapping_review_required:boolean
  journey:{
    stage:string; version:number; draft:string|null; approved_update?:string
    assignee_id:string|null; photos?:{id:string}[]
    routing?:{queue:string; priority:string}
    recommendation?:{draft:string; evidence:Citation[]; retrieval_method?:string; policy_conflict?:boolean}
    events:{at:string; stage:string; note?:string}[]
  }
}
type Area = {area:string; feeders:number; transformers:number; services:number; mapping_conflicts:number; historical_complaints:number; reported_overload_alerts:number; assets:{id:string; kind:string; capacity:number; unit:string}[]}
type Report = {active:boolean; source?:string; assets?:number; services?:number; hourly_readings?:number; mapping_conflict_count?:number; history_end?:string}
type Context = {role:string; sample_service:string; sample_location:string; workbook:Report; technicians:{id:string; name:string}[]}
type Forecast = {asset_id:string; as_of:string; capacity:number; capacity_unit:string; utilization_comparable:boolean; horizons:{horizon:string; predicted_peak_kw:number; peak_utilization_pct:number|null; risk:string}[]; values:{date:string; peak_kw:number; upper_kw:number; lower_kw:number}[]; holdout_mae_kw:number; recent_average_mae_kw:number; uncertainty:string; limitations:string[]; weather_forecast?:WeatherPrediction}
const csrf = () => decodeURIComponent(document.cookie.split('; ').find(part=>part.startsWith('gridsense_csrf='))?.split('=')[1]??'')
async function call<T>(path:string, method='GET', body?:unknown):Promise<T>{
  const headers:Record<string,string> = {Accept:'application/json'}
  if(method!=='GET') headers['X-CSRF-Token']=csrf()
  if(body && !(body instanceof FormData)) headers['Content-Type']='application/json'
  const response=await fetch(path,{method,credentials:'include',headers,body:body instanceof FormData?body:body===undefined?undefined:JSON.stringify(body)})
  const result=await response.json().catch(()=>({}))
  if(!response.ok)throw new Error(typeof result.detail==='string'?result.detail:`Request failed (${response.status})`)
  return result as T
}
const stages:Record<string,string>={staff_review:'Staff review',recommended:'Recommendation ready',field_followup:'Field follow-up',photo_submitted:'Completion evidence',resolution_draft:'Draft awaiting approval',completion_approved:'Completion approved'}

export default function ServiceDesk({role}:{role:string}){
  const [view,setView]=useState<'cases'|'areas'>('cases')
  const [context,setContext]=useState<Context|null>(null),[cases,setCases]=useState<Case[]>([]),[areas,setAreas]=useState<Area[]>([])
  const [selected,setSelected]=useState(()=>{const reference=new URLSearchParams(window.location.search).get('complaint')||'';return /^C-\d+$/.test(reference)?reference:''}),[area,setArea]=useState(''),[asset,setAsset]=useState(''),[forecast,setForecast]=useState<Forecast|null>(null)
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[note,setNote]=useState(''),[assignee,setAssignee]=useState(''),[verified,setVerified]=useState(false)
  const [intake,setIntake]=useState({message:'',location:'',service_number:'',issue:'Low voltage'}),[draft,setDraft]=useState(false),[reply,setReply]=useState('')
  const [mappingService,setMappingService]=useState('')
  const staff=['admin','manager','engineer','support'].includes(role), admin=['admin','manager'].includes(role), technical=['admin','manager','engineer'].includes(role)
  const refresh=useCallback(async()=>{
    const [ctx,queue]=await Promise.all([call<Context>('/api/service-desk/context'),call<{items:Case[]}>('/api/service-desk/queue')])
    setContext(ctx);setCases(queue.items)
    if(staff)setAreas((await call<{items:Area[]}>('/api/datasets/workbook/areas')).items)
  },[staff])
  useEffect(()=>{let active=true;const load=()=>refresh().catch(err=>{if(active)setError(err.message)});void load();const timer=setInterval(()=>{if(!document.hidden)void load()},10000);return()=>{active=false;clearInterval(timer)}},[refresh])
  const current=cases.find(row=>row.id===selected), currentArea=areas.find(row=>row.area===area)
  async function run(work:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await work()}catch(err){setError(err instanceof Error?err.message:'Request failed')}finally{setBusy(false)}}
  function change(key:string,value:string){setIntake(prev=>({...prev,[key]:value}));setDraft(false);setReply('')}
  async function prepare(event:FormEvent){event.preventDefault();await run(async()=>{const response=await call<{reply:string;draft:typeof intake}>('/api/service-desk/assistant','POST',intake);setIntake(response.draft);setReply(response.reply);setDraft(true)})}
  async function submit(){await run(async()=>{const result=await call<Case>('/api/service-desk/intake','POST',intake);setSelected(result.id);setNotice(`${result.id} entered the staff queue.`);setDraft(false);setIntake(prev=>({...prev,message:''}));await refresh()})}
  async function decide(action:string){if(!current)return;await run(async()=>{await call(`/api/service-desk/${current.id}/decision`,'POST',{action,version:current.journey.version,note,assignee_id:assignee,evidence_verified:verified});setNote('');setVerified(false);await refresh();setNotice('The case was updated.')})}
  async function upload(file:File){if(!current)return;await run(async()=>{const form=new FormData();form.append('file',file);await call(`/api/service-desk/${current.id}/photos`,'POST',form);await refresh();setNotice('Photo uploaded. Admin review is required.')})}
  async function predict(){if(!asset)return;await run(async()=>{setForecast(await call<Forecast>(`/api/datasets/workbook/forecast/${encodeURIComponent(asset)}`))})}
  const report=context?.workbook
  return <section className="service-desk" aria-label="Complaint journey and area intelligence">
    <header className="sd-header">{role==='admin'&&<DatabaseExplorerButton/>}<AccountSettingsButton/><div><p className="sd-eyebrow">GridSense · Connected service desk</p><h2>{role==='consumer'?'Report a problem. Track every step.':'From complaint to reviewed completion.'}</h2><p>Customer intake → evidence review → admin follow-up → technician photo → admin draft and approval.</p></div><button disabled={busy} onClick={()=>void run(refresh)}>Refresh queue</button></header>
    {error&&<p role="alert" className="sd-error">{error}</p>}{notice&&<p role="status" className="sd-notice">{notice}</p>}
    {staff&&<nav aria-label="Service desk pages" className="sd-inline">
      <button aria-pressed={view==='cases'} onClick={()=>setView('cases')}>Complaint cases</button>
      <button aria-pressed={view==='areas'} onClick={()=>setView('areas')}>Area distribution & forecasts</button>
    </nav>}
    {staff&&view==='areas'&&<details className="sd-data" open><summary>Area distribution & load predictions · supplied workbook</summary>
      <div className="sd-stats">{[['Assets',report?.assets],['Sample services',report?.services],['Hourly readings',report?.hourly_readings],['Source mapping conflicts',report?.mapping_conflict_count]].map(([label,value])=><div key={String(label)}><strong>{Number(value??0).toLocaleString()}</strong><span>{label}</span></div>)}</div>
      <p className="sd-muted">{report?.source??'No workbook imported'} · history through {report?.history_end??'unknown'}. All records are synthetic. Alert area disagreements stay flagged.</p>
      {role==='admin'&&<label className="sd-upload">Import or replace the source workbook<input disabled={busy} type="file" accept=".xlsx" onChange={event=>{const file=event.target.files?.[0];if(file)void run(async()=>{const form=new FormData();form.append('file',file);await call('/api/datasets/workbook','POST',form);await refresh();setForecast(null);setNotice('Workbook validated and imported. Prior recommendations need fresh review.')});event.target.value=''}}/></label>}
      <div className="sd-area-grid">{areas.map(row=><button key={row.area} aria-pressed={area===row.area} onClick={()=>{setArea(row.area);setAsset(row.assets.find(item=>item.kind==='feeder')?.id??'');setForecast(null)}}><strong>{row.area}</strong><span>{row.feeders} feeder · {row.transformers} transformers</span><b>{row.services} services</b><i style={{width:`${Math.max(8,100*row.services/Math.max(...areas.map(item=>item.services)))}%`}}/></button>)}</div>
      {currentArea&&<div className="sd-forecast"><h3>{currentArea.area} · distribution</h3><p>{currentArea.assets.filter(item=>item.kind==='feeder').map(item=>item.id).join(', ')} → {currentArea.assets.filter(item=>item.kind==='transformer').map(item=>item.id).join(', ')} → {currentArea.services} service records</p>
        <p className="sd-muted">{currentArea.historical_complaints} historical complaints · {currentArea.reported_overload_alerts} reported alerts linked by asset ID</p>
        {technical&&<><div className="sd-inline"><label>Forecast asset<select aria-label="Forecast asset" value={asset} onChange={event=>{setAsset(event.target.value);setForecast(null)}}>{currentArea.assets.map(item=><option key={item.id} value={item.id}>{item.id} · {item.capacity} {item.unit}</option>)}</select></label><button disabled={busy||!asset} onClick={()=>void predict()}>Calculate forecast</button></div>
        {forecast&&<><p className="sd-muted">Daily peak kW forecast after {forecast.as_of}; historical simulation. Holdout MAE {forecast.holdout_mae_kw} kW · recent-average baseline {forecast.recent_average_mae_kw} kW.</p><div className="sd-stats">{forecast.horizons.map(item=><div key={item.horizon}><span>{item.horizon}</span><strong>{item.predicted_peak_kw} kW</strong><span>{item.peak_utilization_pct==null?'Utilization needs power factor':`${item.peak_utilization_pct}% of rated capacity`} · {item.risk.replaceAll('_',' ')}</span></div>)}</div><ForecastChart forecast={forecast}/><WeatherForecast prediction={forecast.weather_forecast}/><p className="sd-muted">{forecast.uncertainty} {forecast.limitations.join(' ')}</p></>}
        </>}
      </div>}
    </details>}
    {view==='cases'&&<div className="sd-columns">
      {['consumer','support','admin','manager'].includes(role)&&<form onSubmit={prepare} className="sd-card"><p className="sd-eyebrow">Customer intake assistant</p><h3>Tell us what happened</h3><p className="sd-muted">English, Telugu or Romanised Telugu. Check the draft before submitting.</p><button type="button" onClick={()=>{setIntake(prev=>({...prev,service_number:context?.sample_service??'',location:context?.sample_location??''}));setDraft(false)}}>Use assigned sample service</button><label>Service number<input value={intake.service_number} onChange={event=>change('service_number',event.target.value)} maxLength={64}/></label><label>Area / locality<input required value={intake.location} onChange={event=>change('location',event.target.value)} maxLength={200}/></label><label>Issue<select value={intake.issue} onChange={event=>change('issue',event.target.value)}>{['Low voltage','Power Cut','Meter Issue','Damaged Supply Equipment','Other'].map(value=><option key={value}>{value}</option>)}</select></label><label>Your message<textarea required minLength={10} maxLength={1000} rows={3} value={intake.message} onChange={event=>change('message',event.target.value)} placeholder="Example: market daggara voltage takkuva undi"/></label><button disabled={busy} type="submit">Prepare complaint draft</button>{reply&&<p role="status">{reply}</p>}{draft&&<button className="sd-primary" disabled={busy} type="button" onClick={()=>void submit()}>Confirm and submit complaint</button>}</form>}
      <div className="sd-card sd-queue"><p className="sd-eyebrow">{role==='technician'?'Assigned field cases':role==='consumer'?'My submitted cases':'Staff review queue'}</p><h3>{cases.length} case{cases.length===1?'':'s'}</h3><p className="sd-muted">Updates refresh every 10 seconds.</p>{!cases.length&&<p>No cases in this queue yet.</p>}{cases.map(row=><button className="sd-case" key={row.id} aria-pressed={selected===row.id} onClick={()=>{setSelected(row.id);setNote('');setVerified(false)}}><strong>{row.id} · {row.type}</strong><span>{placeName(row.location)} · {row.asset??'mapping required'}</span><b>{stages[row.journey.stage]}</b></button>)}</div>
      {current&&<article className="sd-card sd-detail"><p className="sd-eyebrow">{current.id} · version {current.journey.version}</p><h3>{stages[current.journey.stage]}</h3><p>{current.description}</p><p>{placeName(current.location)} · {current.feeder} → {current.asset}</p>{current.mapping_review_required&&<p className="sd-error">Service mapping requires staff verification before follow-up.</p>}
        {admin&&current.mapping_review_required&&['staff_review','recommended'].includes(current.journey.stage)&&<div><label>Verified service number<input value={mappingService} onChange={event=>setMappingService(event.target.value)} placeholder="SVC-00001"/></label><button disabled={busy||!mappingService||note.trim().length<10} onClick={()=>void run(async()=>{await call(`/api/service-desk/${current.id}/mapping`,'POST',{version:current.journey.version,service_number:mappingService,verification_note:note});await refresh();setNote('');setNotice('Mapping corrected; prepare a new recommendation.')})}>Save verified service mapping</button></div>}
        {current.journey.routing&&<p className="sd-muted">Routed to {current.journey.routing.queue.replaceAll('_',' ')} · {current.journey.routing.priority} priority</p>}
        {current.journey.recommendation&&<details>
          <summary>RAG recommendation & cited evidence</summary>
          <p>{current.journey.recommendation.draft}</p>
          <p className="sd-muted">{current.journey.recommendation.retrieval_method}</p>
          {current.journey.recommendation.policy_conflict&&<p className="sd-error">Operating rules disagree. Review the applicable version.</p>}
          {current.journey.recommendation.evidence.map((item,index)=><details key={`${item.source_id}-${index}`}><summary>{item.kind} · {item.citation}</summary><p>{item.text}</p></details>)}
        </details>}
        {current.journey.photos&&current.journey.photos.length>0&&role!=='support'&&<div className="sd-photos">{current.journey.photos.map(photo=><a key={photo.id} target="_blank" rel="noreferrer" href={`/api/service-desk/${current.id}/photos/${photo.id}`}><img alt="Technician completion evidence, awaiting authorised verification" src={`/api/service-desk/${current.id}/photos/${photo.id}`}/></a>)}</div>}
        {role==='technician'&&['field_followup','photo_submitted'].includes(current.journey.stage)&&<label className="sd-upload">Upload completion photo<input disabled={busy} type="file" accept="image/jpeg,image/png" onChange={event=>{const file=event.target.files?.[0];if(file)void upload(file);event.target.value=''}}/><span>JPEG or PNG, up to 5 MB. Admin prepares the draft after reviewing evidence.</span></label>}
        {(current.journey.draft||current.journey.approved_update)&&<p className="sd-draft">{current.journey.draft||current.journey.approved_update}</p>}
        {technical&&<label>Review / verification note<textarea rows={3} maxLength={1500} value={note} onChange={event=>setNote(event.target.value)}/></label>}
        <div className="sd-actions">{technical&&['staff_review','recommended'].includes(current.journey.stage)&&<button disabled={busy} onClick={()=>void decide('recommend')}>Prepare RAG recommendation</button>}
          {admin&&current.journey.stage==='recommended'&&<><label>Technician<select aria-label="Technician" value={assignee} onChange={event=>setAssignee(event.target.value)}><option value="">Select technician</option>{context?.technicians.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}</select></label><button disabled={busy||!assignee||current.mapping_review_required} onClick={()=>void decide('advance')}>Approve field follow-up</button></>}
          {admin&&current.journey.stage==='photo_submitted'&&<button disabled={busy} onClick={()=>void decide('prepare_draft')}>Prepare completion draft</button>}
          {admin&&current.journey.stage==='resolution_draft'&&<><label className="sd-check"><input type="checkbox" checked={verified} onChange={event=>setVerified(event.target.checked)}/>I verified the completion evidence and recorded my findings.</label><button className="sd-primary" disabled={busy||!verified||note.trim().length<10} onClick={()=>void decide('approve')}>Approve completion</button></>}
          {admin&&['photo_submitted','resolution_draft'].includes(current.journey.stage)&&<button disabled={busy} onClick={()=>void decide('request_evidence')}>Request more evidence</button>}
        </div><ol className="sd-timeline">{current.journey.events.map((event,index)=><li key={index}><strong>{stages[event.stage]??event.stage}</strong><span>{new Date(event.at).toLocaleString()}{event.note?` · ${event.note}`:''}</span></li>)}</ol>
      </article>}
    </div>}
  </section>
}

function ForecastChart({forecast}:{forecast:Forecast}){
  const max=Math.max(...forecast.values.map(row=>row.upper_kw),forecast.utilization_comparable?forecast.capacity:0)*1.08
  const point=(value:number,index:number)=>`${20+index*660/29},${180-value/max*155}`
  return <figure><svg viewBox="0 0 710 205" role="img" aria-label={`${forecast.asset_id} 30-day daily peak forecast in kW, with uncertainty bounds`}><path d={`M ${forecast.values.map((row,index)=>point(row.upper_kw,index)).join(' L ')} L ${forecast.values.map((_,index)=>{const i=29-index;return point(forecast.values[i].lower_kw,i)}).join(' L ')} Z`} fill="#cde9e4"/>{forecast.utilization_comparable&&<line x1="20" x2="680" y1={180-forecast.capacity/max*155} y2={180-forecast.capacity/max*155} stroke="#c25942" strokeDasharray="6 5"/>}<polyline points={forecast.values.map((row,index)=>point(row.peak_kw,index)).join(' ')} fill="none" stroke="#17655b" strokeWidth="3"/><text x="20" y="202" fontSize="12">{forecast.values[0].date}</text><text x="575" y="202" fontSize="12">{forecast.values[29].date}</text></svg><figcaption>Green: daily peak prediction and uncertainty. Red dashed: feeder capacity, where units match.</figcaption></figure>
}

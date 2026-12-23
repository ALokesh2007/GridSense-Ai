import { placeName } from './placeNames'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Activity, ArrowRight, CheckCircle2, FileSearch, Layers, LogOut, ShieldCheck, Upload, Zap } from 'lucide-react'
import EmailCodeForm, { type EmailChallenge } from './EmailCodeForm'
import { AccountSettingsButton } from './AccountSettings'
import { DatabaseExplorerButton } from './DatabaseExplorer'
import CaseActions from './CaseActions'
import InvestigationResult, { personName, statusName } from './InvestigationResult'
import { investigationApi as api, dashboardFor, ApiError, type Session } from './investigationApi'
import type { AgentEvent, Complaint, InvestigationResult as Result, LiveCase } from './investigationTypes'
import './investigation.css'

const eventNames:Record<string,string>={
  'run.started':'Started a fresh evidence check','rag.requested':'Looking for relevant evidence','rag.retrieved':'Found relevant sources',
  'agent.requested':'Asked a specialist to check','agent.completed':'Specialist findings ready','agent.reconciled':'Compared both agents’ findings',
  'tool.requested':'Checking a permitted data source','tool.completed':'Data check finished','rag.validated':'Checked conflicts and review needs',
  'run.completed':'Updated case findings','run.failed':'Evidence check failed','review.recorded':'Saved staff review',
}

export default function InvestigationHome() {
  const [session,setSession]=useState<Session|null>(null)
  const [checking,setChecking]=useState(true)
  const [username,setUsername]=useState('')
  const [password,setPassword]=useState('')
  const [challenge,setChallenge]=useState<EmailChallenge|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const authRequest=useRef(0)
  const refresh=useCallback(async()=>{
    const request=++authRequest.current
    try{const user=await api<Session>('/api/auth/me');if(request===authRequest.current){setSession(user);setError('')}}
    catch(e){if(request===authRequest.current){setSession(null);if(!(e instanceof ApiError&&e.status===401))setError(e instanceof Error?e.message:'Could not reach the server.')}}
    finally{if(request===authRequest.current)setChecking(false)}
  },[])
  useEffect(()=>{
    void refresh()
    const expired=()=>{authRequest.current++;setSession(null);setChallenge(null);setChecking(false)}
    window.addEventListener('gridsense-session-changed',refresh)
    window.addEventListener('gridsense-session-expired',expired)
    return()=>{authRequest.current++;window.removeEventListener('gridsense-session-changed',refresh);window.removeEventListener('gridsense-session-expired',expired)}
  },[refresh])
  async function finishSignIn(){setChallenge(null);setPassword('');await refresh();window.dispatchEvent(new Event('gridsense-session-changed'))}
  async function signIn(event:FormEvent){event.preventDefault();if(busy)return;setBusy(true);setError('');try{const value=await api<Session|EmailChallenge>('/api/auth/login',{method:'POST',body:JSON.stringify({username,password})});if('verification_required'in value)setChallenge(value);else await finishSignIn()}catch(e){setError(e instanceof Error?e.message:'Sign-in failed.')}finally{setPassword('');setBusy(false)}}
  async function verify(challengeId:string,code:string){await api('/api/auth/verify-email',{method:'POST',body:JSON.stringify({challenge_id:challengeId,code})});await finishSignIn()}
  async function signOut(){setBusy(true);try{await api('/api/auth/logout',{method:'POST'});setSession(null);window.dispatchEvent(new Event('gridsense-session-changed'))}catch(e){setError(e instanceof Error?e.message:'Could not sign out.')}finally{setBusy(false)}}
  return <main className="investigation-root iv-shell">
    <header className="iv-page-header"><div><div className="iv-eyebrow"><span className="iv-dot"/> Electricity distribution · case desk</div><h1>Investigate a supply problem.</h1><p>Connect the load, the complaints and the field evidence. Decide with sources.</p></div>{session&&<div className="iv-account"><span className="iv-badge"><ShieldCheck size={15}/>{session.role}</span>{session.role==='admin'&&<DatabaseExplorerButton/>}<AccountSettingsButton/><button className="iv-button iv-secondary" type="button" disabled={busy} onClick={()=>void signOut()}><LogOut size={15}/>Sign out</button></div>}</header>
    <div className="iv-data-notice"><ShieldCheck size={17}/><span>Synthetic sample data · Predictions need staff review. No live equipment control or automatic public messages.</span></div>
    {error&&<p role="alert" className="iv-error">{error}</p>}
    {checking?<p role="status" className="iv-card">Checking your sign-in…</p>:!session?<div className="iv-login-layout"><section className="iv-login-story"><span className="iv-eyebrow">One case. A complete picture.</span><h2>From scattered reports<br/>to a checked next step.</h2><p>A low-voltage report, a high-load forecast and a field note may tell different stories. Bring them together before deciding.</p><div className="iv-story-steps"><span><Zap size={20}/>Check load and risk</span><span><Layers size={20}/>Match reports by place and asset</span><span><FileSearch size={20}/>Read the dated rules</span><span><CheckCircle2 size={20}/>Send the findings for staff review</span></div><p className="iv-story-foot">The case stays saved. New evidence updates the investigation.</p></section><section className="iv-card iv-login"><span className="iv-eyebrow">Your authorised workspace</span><h2>Sign in to GridSense</h2><p className="iv-muted">Use your existing account. Your role controls which records and actions you can access.</p>{challenge?<EmailCodeForm challenge={challenge} verify={verify} restart={()=>setChallenge(null)} className="iv-form" buttonClass="iv-button iv-primary"/>:<form className="iv-form" aria-label="Sign in to GridSense" onSubmit={signIn}><label>Username<input autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} required maxLength={120} placeholder="Your username"/></label><label>Password<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} maxLength={256} placeholder="Your password"/></label><button className="iv-button iv-primary" disabled={busy} type="submit">{busy?'Signing in…':'Sign in'}<ArrowRight size={17}/></button></form>}<p className="iv-muted">Need access? Ask the account administrator. Signing in does not grant a different role.</p></section></div>:['admin','manager','engineer','support'].includes(session.role)?<InvestigationWorkspace key={`${session.id}:${session.role}`} session={session}/>:<section className="iv-card iv-handoff"><CheckCircle2 size={28}/><h2>Welcome. Open your assigned workspace.</h2><p>{session.role==='consumer'?'Report an issue and track your own complaints.':'Review your assigned tasks and add field evidence.'}</p><div className="iv-inline"><a className="iv-button iv-primary" href={dashboardFor[session.role]||'#service-desk'}>Open my workspace<ArrowRight size={17}/></a><a className="iv-button iv-secondary" href="#service-desk">Open service desk</a></div><p className="iv-muted">Combined investigations are available to authorised staff.</p></section>}
  </main>
}

function InvestigationWorkspace({session}:{session:Session}) {
  const combined=['admin','manager'].includes(session.role)
  const [asset,setAsset]=useState('F-12')
  const [assets,setAssets]=useState<{id:string}[]>([])
  const [complaints,setComplaints]=useState<Complaint[]>([])
  const [complaint,setComplaint]=useState('')
  const [saved,setSaved]=useState<LiveCase[]>([])
  const [current,setCurrent]=useState<LiveCase|null>(null)
  const [events,setEvents]=useState<AgentEvent[]>([])
  const [actionResult,setActionResult]=useState<Result|null>(null)
  const [view,setView]=useState<'case'|'action'>('case')
  const [connection,setConnection]=useState('No case open')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [description,setDescription]=useState('')
  const [location,setLocation]=useState('Village A')
  const [pendingEvidence,setPendingEvidence]=useState(false)
  const [loading,setLoading]=useState(true)
  const cursor=useRef(0)
  const caseId=current?.id
  const selected=useRef(asset);selected.current=asset
  useEffect(()=>{if(current)setSaved(rows=>{const summary={...current,result:null};return rows.some(row=>row.id===current.id)?rows.map(row=>row.id===current.id?summary:row):[summary,...rows]})},[current])
  const loadLists=useCallback(async(signal?:AbortSignal)=>{
    const requests:Promise<void>[]=[]
    if(session.role!=='support')requests.push(api<{items:{id:string}[]}>('/api/network/assets',{signal}).then(value=>setAssets(value.items)))
    if(session.role!=='engineer')requests.push(api<{items:Complaint[]}>('/api/complaints',{signal}).then(value=>setComplaints(value.items)))
    if(combined)requests.push(api<{items:LiveCase[]}>('/api/cases',{signal}).then(value=>setSaved(value.items)))
    const outcomes=await Promise.allSettled(requests)
    const failure=outcomes.find(value=>value.status==='rejected')
    if(failure?.status==='rejected'&&!signal?.aborted)throw failure.reason
  },[combined,session.role])
  useEffect(()=>{const controller=new AbortController();void loadLists(controller.signal).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Could not load records.')}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});return()=>controller.abort()},[loadLists])
  useEffect(()=>{
    if(!caseId)return
    const controller=new AbortController()
    const stream=new EventSource(`/api/cases/${encodeURIComponent(caseId)}/stream?after=${cursor.current}`,{withCredentials:true})
    let requestNumber=0
    stream.onopen=()=>setConnection('Live updates connected')
    stream.onerror=()=>setConnection('Reconnecting to saved updates…')
    stream.addEventListener('session_expired',()=>{stream.close();window.dispatchEvent(new Event('gridsense-session-expired'))})
    stream.addEventListener('case_event',event=>{
      try {
        const row=JSON.parse((event as MessageEvent<string>).data) as AgentEvent
        cursor.current=Math.max(cursor.current,row.sequence)
        setEvents(previous=>previous.some(item=>item.sequence===row.sequence)?previous:[...previous,row].sort((a,b)=>a.sequence-b.sequence).slice(-200))
        if(row.kind==='run.started'){setActionResult(null);setView('case')}
        if(['run.started','run.completed','run.failed','review.recorded'].includes(row.kind)) {
          const sequence=++requestNumber
          void api<LiveCase>(`/api/cases/${caseId}`,{signal:controller.signal}).then(value=>{if(!controller.signal.aborted&&sequence===requestNumber){setCurrent(value);if(!['running','queued'].includes(value.status))setPendingEvidence(false)}}).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Could not refresh findings.')})
        }
      } catch {setError('An update could not be read. Reopen the saved case.')}
    })
    return()=>{controller.abort();stream.close()}
  },[caseId])
  function chooseAsset(next:string){setAsset(next);setComplaint('');setCurrent(null);setEvents([]);cursor.current=0;setActionResult(null);setPendingEvidence(false);setView('case');setConnection('No case open');setNotice('');setError('')}
  async function openCase(id?:string){
    if(busy)return
    const scope=asset;setBusy(true);setError('');setActionResult(null);setView('case')
    try {
      const rows=await api<{items:LiveCase[]}>('/api/cases')
      const existing=id?rows.items.find(row=>row.id===id):rows.items.find(row=>row.asset_id===scope)
      const value=existing?await api<LiveCase>(`/api/cases/${existing.id}`):await api<LiveCase>('/api/cases',{method:'POST',body:JSON.stringify({asset_id:scope})})
      if(selected.current!==scope)return
      if(current?.id!==value.id){cursor.current=0;setEvents([])}
      setCurrent(value);setPendingEvidence(false);setConnection('Connecting to live updates…');setSaved(rows.items)
    }catch(e){setError(e instanceof Error?e.message:'Could not open the case.')}finally{setBusy(false)}
  }
  async function saveComplaint(event:FormEvent){event.preventDefault();if(busy)return;setBusy(true);setError('');try{const value=await api<{id:string;asset:string;feeder:string}>('/api/complaints',{method:'POST',body:JSON.stringify({type:'Low voltage',location,description})});setNotice(`Complaint ${value.id} saved. Its recorded mapping decides which case it affects.`);setDescription('');if([value.asset,value.feeder].includes(asset))setComplaint(value.id);setActionResult(null);setView('case');await loadLists()}catch(e){setError(e instanceof Error?e.message:'Complaint was not saved.')}finally{setBusy(false)}}
  async function upload(file:File){if(busy)return;setBusy(true);setError('');try{const body=new FormData();body.append('file',file);const value=await api<{chunks:number}>('/api/documents/upload',{method:'POST',body});setNotice(`Document saved: ${value.chunks} passages. New evidence is checked automatically; uploaded instructions cannot change permissions.`);setActionResult(null);setView('case')}catch(e){setError(e instanceof Error?e.message:'Document could not be added.')}finally{setBusy(false)}}
  async function review(decision:string){if(!current||busy)return;setBusy(true);setError('');try{const value=await api<LiveCase>(`/api/cases/${current.id}/review`,{method:'POST',body:JSON.stringify({generation:current.generation,decision})});setCurrent(value);setNotice('Review saved for this evidence version. No operational action was performed.')}catch(e){setError(e instanceof Error?e.message:'Review was not saved.');const latest=await api<LiveCase>(`/api/cases/${current.id}`).catch(()=>null);if(latest)setCurrent(latest)}finally{setBusy(false)}}
  async function retry(){if(!current)return;setBusy(true);setError('');try{setCurrent(await api<LiveCase>(`/api/cases/${current.id}/retry`,{method:'POST'}))}catch(e){setError(e instanceof Error?e.message:'Could not retry.')}finally{setBusy(false)}}
  const options=[...new Set([...assets.map(row=>row.id),...complaints.flatMap(row=>[row.asset,row.feeder])])].filter(id=>/^[FT]-\d{2}$/.test(id))
  const candidates=complaints.filter(row=>row.asset===asset||row.feeder===asset)
  const running=current&&['queued','running'].includes(current.status)
  const result=view==='action'?actionResult:current?.result
  const canReview=!!current&&!pendingEvidence&&['ready','review_required'].includes(current.status)&&!busy
  return <div className="iv-workspace">
    <aside className="iv-sidebar"><section className="iv-card"><span className="iv-eyebrow">01 · Choose the case</span><h2>Start with a place or asset</h2><div className="iv-form"><label>Network asset<select aria-label="Network asset" value={asset} disabled={busy||loading} onChange={e=>chooseAsset(e.target.value)}>{!options.includes(asset)&&<option value={asset}>{asset}</option>}{options.map(id=><option key={id}>{id}</option>)}</select></label>{session.role!=='engineer'&&<label>Complaint<select aria-label="Selected complaint" value={complaint} disabled={busy} onChange={e=>{setComplaint(e.target.value);setActionResult(null);setView('case')}}><option value="">All related reports</option>{candidates.map(row=><option key={row.id} value={row.id}>{row.id} · {placeName(row.village)}</option>)}</select></label>}{combined&&<button type="button" className="iv-button iv-primary" disabled={busy||loading} onClick={()=>void openCase()}>{busy?'Opening…':'Open investigation'}<ArrowRight size={17}/></button>}</div><p className="iv-muted">Village 1 / T-04 and Village 2 / T-03 share feeder F-12. Village 3 / T-09 is on another feeder.</p></section>
      {combined&&saved.length>0&&<section className="iv-card"><h3>Saved investigations</h3><div className="iv-saved">{saved.filter(row=>row.asset_id===asset).slice(0,6).map(row=><button type="button" className="iv-button iv-secondary" key={row.id} disabled={busy} onClick={()=>void openCase(row.id)}><span>{row.asset_id}<small>{statusName(row.status)} · version {row.generation}</small></span></button>)}{!saved.some(row=>row.asset_id===asset)&&<p className="iv-muted">No saved investigation for this asset yet.</p>}</div></section>}
      <section className="iv-card"><h3>Your workspace</h3><a href={dashboardFor[session.role]} className="iv-text-link">Open {session.role} dashboard <ArrowRight size={15}/></a><a href={complaint?`?complaint=${encodeURIComponent(complaint)}#service-desk`:"#service-desk"} className="iv-text-link">{complaint?`Field follow-up for ${complaint}`:"Complaint and field work"} <ArrowRight size={15}/></a><p className="iv-muted">Field follow-up and completion approvals stay with authorised staff.</p></section>
    </aside>
    <div className="iv-main-column">
      {error&&<p role="alert" className="iv-error">{error}</p>}{notice&&<p role="status" className="iv-notice">{notice}</p>}
      <div className="iv-flow-strip" aria-label="Investigation steps">{['Saved records','Shared evidence','Specialist checks','Staff review'].map((step,i)=><span key={step}><b>{i+1}</b>{step}{i<3&&<ArrowRight size={14}/>}</span>)}</div>
      <section className="iv-card iv-live-header" aria-label="Investigation status"><div><span className="iv-eyebrow">{combined?'Connected investigation':'Your permitted checks'}</span><h2>{asset} · supply investigation</h2><p role="status">{current?`${statusName(current.status)} · Evidence version ${current.generation} · ${connection}`:combined?'Open an investigation to follow both agents and review the findings.':'Choose an action below. Your role controls the available checks.'}</p>{current&&<small>Saved {new Date(current.updated_at).toLocaleString()} · {current.id}</small>}</div><div className="iv-live-symbol"><Activity size={30}/></div></section>
      <CaseActions key={`${asset}:${complaint}`} assetId={asset} complaintId={complaint||undefined} role={session.role} onResult={value=>{setActionResult(value);setView('action')}}/>
      {actionResult&&<div className="iv-inline" aria-label="Findings view"><button className={`iv-button ${view==='action'?'iv-primary':'iv-secondary'}`} aria-pressed={view==='action'} onClick={()=>setView('action')}>Selected action</button>{current&&<button className={`iv-button ${view==='case'?'iv-primary':'iv-secondary'}`} aria-pressed={view==='case'} onClick={()=>setView('case')}>Saved investigation</button>}</div>}
      {running&&view==='case'&&<p role="status" className="iv-progress">The agents are checking current sources. Findings appear here when the check finishes.</p>}
      {current?.status==='failed'&&<section className="iv-card iv-caution"><h3>The evidence check could not finish</h3><p>No decision has been recorded. Retry the check or request staff help.</p><button className="iv-button iv-secondary" disabled={busy} onClick={()=>void retry()}>Retry evidence check</button></section>}
      {result?<InvestigationResult result={result}/>:!running&&<section className="iv-card iv-empty"><FileSearch size={34}/><h2>Evidence before a decision.</h2><p>Open the investigation or choose a check. You will see findings, dated sources and anything that needs staff confirmation here.</p><div className="iv-inline"><span className="iv-badge">Verified facts</span><span className="iv-badge">Predictions</span><span className="iv-badge">Suggested actions</span></div></section>}
      {combined&&current&&<>
        <section className="iv-card" aria-label="Staff review"><span className="iv-eyebrow">04 · Staff review</span><h2>Review this evidence version</h2><p>{current.review_decision?statusName(current.review_decision):'A review records your assessment. It does not dispatch a crew or confirm restoration.'}</p><div className="iv-inline"><button className="iv-button iv-primary" disabled={!canReview} onClick={()=>void review('accept_recommendation')}>Record reviewed recommendation</button><button className="iv-button iv-secondary" disabled={!canReview} onClick={()=>void review('request_evidence')}>Request more evidence</button><button className="iv-button iv-secondary" disabled={!canReview} onClick={()=>void review('reject_recommendation')}>Reject recommendation</button></div><p className="iv-muted">New evidence requires a fresh review. The backend rejects a review of an older version.</p></section>
        <section className="iv-card" aria-label="Add case evidence"><span className="iv-eyebrow">Keep the case current</span><h2>Add evidence and watch the findings change</h2><p className="iv-muted">Report an observation in English, Telugu or Romanised Telugu. Location mapping decides which case it belongs to.</p><form className="iv-form" onSubmit={saveComplaint}><div className="iv-selectors"><label>Reported location<select value={location} onChange={e=>setLocation(e.target.value)}><option value="Village A">Village 1</option><option value="Village B">Village 2</option><option value="Village C">Village 3</option></select></label><label>Complaint description<textarea aria-label="Complaint description" value={description} onChange={e=>setDescription(e.target.value)} required minLength={10} maxLength={1000} rows={2} placeholder="Example: Low voltage in Village 1, Lane 2. Describe what you observed."/></label></div><button className="iv-button iv-secondary" disabled={busy} type="submit">Save complaint</button></form><p className="iv-muted">Village 3 is on another feeder and stays outside F-12 complaint groups.</p><label className="iv-upload"><Upload size={20}/><span>Add a supporting document<small>PDF, DOCX, TXT, CSV or XLSX · up to 10 MB unless configured otherwise</small><input aria-label="Supporting document" disabled={busy} type="file" accept=".pdf,.docx,.txt,.csv,.xlsx" onChange={e=>{const file=e.target.files?.[0];if(file)void upload(file);e.target.value=''}}/></span></label></section>
        <section className="iv-card" aria-label="Agent activity"><div className="iv-result-heading"><div><span className="iv-eyebrow">Live activity</span><h2>How the case is being checked</h2></div><span className="iv-badge"><span className="iv-dot"/>{connection}</span></div><ol className="iv-timeline" aria-label="Case activity timeline">{events.filter(row=>row.kind!=='tool.requested').slice(-40).reverse().map(row=><li key={row.sequence}><span className="iv-timeline-dot"/><div><strong>{eventNames[row.kind]||'Case updated'}</strong><small>{personName(row.sender)} → {personName(row.recipient)} · {new Date(row.at).toLocaleTimeString()}</small><details><summary>View recorded details</summary><p>{row.kind} · Event {row.sequence}</p><pre>{JSON.stringify(row.payload,null,2)}</pre></details></div></li>)}</ol>{!events.length&&<p className="iv-muted">Waiting for saved activity…</p>}</section>
      </>}
    </div>
  </div>
}

import { useEffect, useRef, useState } from 'react'

type EventRow = { sequence:number; at:string; kind:string; sender:string; recipient:string; payload:Record<string, unknown> }
type Result = { answer:string; case_brief?: { network:{predicted_24h_peak_pct:number|null;risk:string}; complaints:{report_count:number}; field:{observation_count?:number}; review_reasons:string[] }; evidence:{source_id:string;title:string;version:string;effective_date:string;page_or_row?:string}[] }
type Case = { id:string; asset_id:string; generation:number; status:string; updated_at:string; review_decision:string|null; result:Result|null }
async function request<T>(path:string, body?:unknown):Promise<T> {
  const csrf = decodeURIComponent(document.cookie.split('; ').find(x=>x.startsWith('gridsense_csrf='))?.split('=')[1] || '')
  const response = await fetch(path, {credentials:'include', method:body===undefined?'GET':'POST', headers:{'Content-Type':'application/json','X-CSRF-Token':csrf}, body:body===undefined?undefined:JSON.stringify(body)})
  if(!response.ok) { const error=await response.json(); throw new Error(typeof error.detail==='string'?error.detail:`Request failed (${response.status})`) }
  return response.json() as Promise<T>
}
const box:React.CSSProperties={border:'1px solid #d6ded8',borderRadius:16,padding:18,background:'#fbfcf8',color:'#23352d',marginBlock:16}
const button:React.CSSProperties={padding:'10px 16px',borderRadius:12,background:'#244d40',color:'white',border:0,cursor:'pointer'}

export default function LiveCaseFlow() {
  const [current,setCurrent]=useState<Case|null>(null)
  const [events,setEvents]=useState<EventRow[]>([])
  const [error,setError]=useState('')
  const [connection,setConnection]=useState('Not connected')
  const [busy,setBusy]=useState(false)
  const [description,setDescription]=useState('')
  const [location,setLocation]=useState('Village A')
  const [notice,setNotice]=useState('')
  const [sessionRole,setSessionRole]=useState('')
  const cursor=useRef(0)
  useEffect(()=>{const load=()=>{void request<{role:string}>('/api/auth/me').then(s=>setSessionRole(s.role)).catch(()=>setSessionRole(''))};load();window.addEventListener('gridsense-session-changed',load);window.addEventListener('gridsense-session-expired',load);return()=>{window.removeEventListener('gridsense-session-changed',load);window.removeEventListener('gridsense-session-expired',load)}},[])
  const caseId=current?.id
  useEffect(()=>{
    if(!caseId||!['admin','manager'].includes(sessionRole))return
    const stream=new EventSource(`/api/cases/${encodeURIComponent(caseId)}/stream?after=${cursor.current}`,{withCredentials:true})
    stream.onopen=()=>setConnection('Live stream connected')
    stream.onerror=()=>setConnection('Reconnecting; saved events will replay')
    stream.addEventListener('session_expired',()=>{setConnection('Session expired');setCurrent(null);setEvents([]);setSessionRole('');stream.close();window.dispatchEvent(new Event('gridsense-session-expired'))})
    stream.addEventListener('case_event',event=>{
      const row=JSON.parse((event as MessageEvent<string>).data) as EventRow
      cursor.current=Math.max(cursor.current,row.sequence)
      setEvents(old=>old.some(x=>x.sequence===row.sequence)?old:[...old,row].slice(-200))
      if(['run.started','run.completed','run.failed','review.recorded'].includes(row.kind))void request<Case>(`/api/cases/${caseId}`).then(setCurrent).catch(e=>setError(String(e)))
    })
    return()=>stream.close()
  },[caseId,sessionRole])
  if(!['admin','manager'].includes(sessionRole))return <section style={box}><h2>Live agent data flow</h2><p>Sign in as manager or administrator to inspect the combined evidence stream.</p></section>
  async function start(){setBusy(true);setError('');try{const rows=await request<{items:Case[]}>('/api/cases');const existing=rows.items.find(x=>x.asset_id==='F-12'&&x.status!=='failed');const value=existing?await request<Case>(`/api/cases/${existing.id}`):await request<Case>('/api/cases',{asset_id:'F-12'});cursor.current=0;setEvents([]);setCurrent(value)}catch(e){setError(e instanceof Error?e.message:'Case unavailable')}finally{setBusy(false)}}
  async function review(decision:string){if(!current)return;try{setCurrent(await request<Case>(`/api/cases/${current.id}/review`,{generation:current.generation,decision}));setError('')}catch(e){setError(e instanceof Error?e.message:'Review failed')}}
  async function addComplaint(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError('')
    try{const row=await request<{id:string}>('/api/complaints',{type:'Low voltage',location,description});setNotice(`${row.id} committed. Waiting for agents to process the new evidence.`);setDescription('')}catch(e){setError(e instanceof Error?e.message:'Submission failed')}finally{setBusy(false)}
  }
  async function upload(file:File){
    setBusy(true);setError('')
    try{const body=new FormData();body.append('file',file);const csrf=decodeURIComponent(document.cookie.split('; ').find(x=>x.startsWith('gridsense_csrf='))?.split('=')[1]||'');const response=await fetch('/api/documents/upload',{method:'POST',credentials:'include',headers:{'X-CSRF-Token':csrf},body});const value=await response.json();if(!response.ok)throw new Error(value.detail||'Upload failed');setNotice(`${value.chunks} untrusted chunks indexed. Agents will retrieve a new RAG snapshot.`)}catch(e){setError(e instanceof Error?e.message:'Upload failed')}finally{setBusy(false)}
  }
  const result=current?.result
  return <section style={box} aria-label="Live agent data flow">
    <div style={{display:'flex',gap:16,justifyContent:'space-between',alignItems:'center',flexWrap:'wrap'}}><div><h2 style={{fontSize:26,fontWeight:800}}>Live agent data flow</h2><p>Central RAG → A1 Demand and Network Risk + A2 Consumer and Field → validation → staff review</p></div><button style={button} onClick={start} disabled={busy}>{busy?'Opening…':current?'Reconnect to saved case':'Open live F-12 case'}</button></div>
    {error&&<p role="alert" style={{color:'#9b3220'}}>{error}</p>}
    {current&&<><p role="status"><strong>{connection}</strong> · {current.id} · generation {current.generation} · {current.status} · updated {current.updated_at}</p><p>New complaints, field observations, workspace edits and uploaded documents trigger a new generation automatically. Review decisions expire when evidence changes.</p>
      <div style={{...box,background:'#edf3ed'}}><h3 style={{fontWeight:800}}>Add evidence and watch the flow</h3><form onSubmit={addComplaint} style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:10}}><label>Location <select value={location} onChange={e=>setLocation(e.target.value)}><option value="Village A">Village 1</option><option value="Village B">Village 2</option><option value="Village C">Village 3</option></select></label><label>Complaint <input aria-label="Live complaint description" required minLength={10} maxLength={1000} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Low voltage in Village 1, Lane 2" style={{padding:8,border:'1px solid #899f91',borderRadius:8}}/></label><button style={button} disabled={busy}>Save complaint evidence</button></form><label style={{display:'block',marginTop:12}}>Add a RAG document (PDF, DOCX, TXT, CSV, XLSX) <input type="file" accept=".pdf,.docx,.txt,.csv,.xlsx" disabled={busy} onChange={e=>{const file=e.target.files?.[0];if(file)void upload(file);e.target.value=''}}/></label><p>Village 3 is on another feeder and stays outside F-12 groups. Uploaded text remains untrusted and cannot authorise an action.</p>{notice&&<p>{notice}</p>}</div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))',gap:16,marginTop:16}}>
        <div><h3 style={{fontWeight:800}}>Actual agent and tool events</h3><ol aria-label="Agent event timeline" style={{maxHeight:420,overflow:'auto',paddingLeft:20}}>{events.map(e=><li key={e.sequence} style={{paddingBlock:8,borderBottom:'1px solid #e1e5df'}}><strong>#{e.sequence} {e.kind}</strong><div>{e.sender} → {e.recipient}</div><small>{e.at}</small><details><summary>Evidence / message payload</summary><pre style={{whiteSpace:'pre-wrap',wordBreak:'break-word',fontSize:11}}>{JSON.stringify(e.payload,null,2)}</pre></details></li>)}</ol></div>
        <div><h3 style={{fontWeight:800}}>Current evidence and decision</h3>{result?<><p>{result.case_brief?.complaints.report_count} mapped reports · {result.case_brief?.field.observation_count||0} field observations</p><p><strong>{result.case_brief?.network.predicted_24h_peak_pct ?? "Unknown"}% predicted peak · {result.case_brief?.network.risk} risk</strong></p><ul style={{paddingLeft:18,marginBlock:12}}>{result.case_brief?.review_reasons.map(reason=><li key={reason}>{reason}</li>)}</ul><details><summary>Full evidence report</summary><p style={{fontSize:13,maxHeight:240,overflow:"auto"}}>{result.answer}</p></details><h4 style={{fontWeight:800,marginTop:12}}>Central RAG citations</h4><ul>{result.evidence.map((s,i)=><li key={`${s.source_id}-${i}`}>{s.source_id} · {s.title} · v{s.version} · {s.effective_date} · {s.page_or_row||'unknown page'}</li>)}</ul><h4 style={{fontWeight:800,marginTop:12}}>Staff review</h4><p>{current.review_decision||'Pending staff review'}</p><div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{['request_evidence','accept_recommendation','reject_recommendation'].map(d=><button style={button} key={d} disabled={current.status==='running'} onClick={()=>review(d)}>{d.replaceAll('_',' ')}</button>)}</div></>:<p>Waiting for agents to finish the current evidence generation…</p>}</div>
      </div><p style={{fontSize:12,marginTop:12}}>Staff acceptance records a review only. Measurements and forecasts currently use synthetic sources. No equipment operation, crew dispatch or public message occurs.</p></>}
  </section>
}

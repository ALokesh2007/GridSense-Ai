import { placeName } from './placeNames'
import { useEffect, useRef, useState } from 'react'
import { investigationApi as api, type Session } from './investigationApi'
import type { Complaint, InvestigationResult as Result } from './investigationTypes'
import InvestigationResult from './InvestigationResult'
import './investigation.css'

const actions=[
  {id:'full_review',label:'Check the whole case',detail:'Combine load risk, complaints and field evidence.',roles:['admin','manager']},
  {id:'risk',label:'Check load risk',detail:'Forecast demand and compare it with capacity.',roles:['admin','manager','engineer']},
  {id:'related_reports',label:'Find related complaints',detail:'Check reports against location and asset mapping.',roles:['admin','manager','support']},
  {id:'rules',label:'Check operating rules',detail:'Find dated procedures and flag conflicting versions.',roles:['admin','manager','engineer','support']},
  {id:'draft_update',label:'Prepare a consumer update',detail:'Draft English or Telugu text for the selected complaint.',roles:['admin','manager','support']},
]

export default function CaseActions({assetId,complaintId,role,onResult}:{assetId:string;complaintId?:string;role:string;onResult?:(value:Result)=>void}) {
  const [language,setLanguage]=useState('en')
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [result,setResult]=useState<Result|null>(null)
  const context=useRef('')
  context.current=`${assetId}:${complaintId||''}`
  const activeRequest=useRef<AbortController|null>(null)
  useEffect(()=>{setResult(null);setError('');setBusy('');return()=>activeRequest.current?.abort()},[assetId,complaintId])
  async function run(action:string) {
    if(busy)return
    const selected=context.current
    const controller=new AbortController();activeRequest.current=controller
    setBusy(action);setError('');setResult(null)
    try {
      const value=await api<Result>('/api/investigations/actions',{method:'POST',signal:controller.signal,body:JSON.stringify({action,asset_id:assetId,...(complaintId?{complaint_id:complaintId}:{}),language})})
      if(!controller.signal.aborted&&context.current===selected){setResult(value);onResult?.(value)}
    } catch(e) {if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Could not check this case.')}
    finally{if(!controller.signal.aborted&&context.current===selected)setBusy('')}
  }
  return <section aria-label="Case actions" className="iv-actions"><div className="iv-result-heading"><div><span className="iv-eyebrow">Choose a useful check</span><h2>Actions for {complaintId||assetId}</h2></div><label className="iv-language">Update language<select aria-label="Update language" value={language} onChange={e=>setLanguage(e.target.value)}><option value="en">English</option><option value="te">Telugu</option></select></label></div><div className="iv-action-grid">{actions.filter(item=>item.roles.includes(role)).map(item=><button type="button" key={item.id} disabled={!!busy||!assetId||(item.id==='draft_update'&&!complaintId)} onClick={()=>void run(item.id)}><strong>{item.label}</strong><span>{item.id==='draft_update'&&!complaintId?'Select a complaint first.':item.detail}</span></button>)}</div>{busy&&<p role="status" className="iv-progress">Checking records and sources… The first check can take a minute while local search warms up.</p>}{error&&<p role="alert" className="iv-error">{error}</p>}{!onResult&&result&&<InvestigationResult result={result}/>}</section>
}

export function CaseActionPicker() {
  const [session,setSession]=useState<Session|null>(null)
  const [assets,setAssets]=useState<{id:string}[]>([])
  const [complaints,setComplaints]=useState<Complaint[]>([])
  const [asset,setAsset]=useState('F-12')
  const [complaint,setComplaint]=useState('')
  const [error,setError]=useState('')
  useEffect(()=>{
    const controller=new AbortController()
    void (async()=>{
      try {
        const user=await api<Session>('/api/auth/me',{signal:controller.signal});setSession(user)
        if(['admin','manager','engineer'].includes(user.role)){const rows=await api<{items:{id:string}[]}>('/api/network/assets',{signal:controller.signal});setAssets(rows.items)}
        if(['admin','manager','support'].includes(user.role)){const rows=await api<{items:Complaint[]}>('/api/complaints',{signal:controller.signal});setComplaints(rows.items)}
      }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Sign in to continue.')}
    })()
    return()=>controller.abort()
  },[])
  const options=[...new Set([...assets.map(row=>row.id),...complaints.flatMap(row=>[row.asset,row.feeder])])].filter(id=>/^[FT]-\d{2}$/.test(id))
  return <div className="investigation-root"><p className="iv-muted">Choose a recorded asset or complaint. Every check uses backend permissions and cited evidence.</p>{error&&<p role="alert" className="iv-error">{error}</p>}<div className="iv-selectors"><label>Network asset<select aria-label="Network asset" value={asset} onChange={e=>{setAsset(e.target.value);setComplaint('')}}>{!options.includes(asset)&&<option value={asset}>{asset}</option>}{options.map(id=><option key={id}>{id}</option>)}</select></label>{complaints.length>0&&<label>Complaint<select aria-label="Complaint" value={complaint} onChange={e=>{setComplaint(e.target.value);const selected=complaints.find(row=>row.id===e.target.value);if(selected)setAsset(selected.feeder||selected.asset)}}><option value="">Asset-wide check</option>{complaints.filter(row=>asset===row.asset||asset===row.feeder).map(row=><option key={row.id} value={row.id}>{row.id} · {placeName(row.village)}</option>)}</select></label>}</div>{session&&<CaseActions assetId={asset} complaintId={complaint||undefined} role={session.role}/>}</div>
}

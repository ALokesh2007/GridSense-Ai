import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Entry } from './ManagementData'
import { action, button, Glyph, input, title } from './ManagerCentre'
import { checkStates, checks, draftFor, faultCategories, fieldDate, severityLevels, type Action, type Evidence } from './FieldData'

export const fieldNote='mt-1 text-sm text-muted'
const localTime=()=>`${fieldDate()}T${new Date().toLocaleTimeString('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'})}`
export function FieldDialog({heading,children,close,drawer=false}:{heading:string;children:ReactNode;close:()=>void;drawer?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return()=>dialog?.close()},[])
  return <dialog ref={ref} aria-label={heading} onCancel={event=>{event.preventDefault();close()}} className={`fixed overflow-y-auto border border-white bg-white p-4 text-sector-charcoal shadow-2xl backdrop:bg-sector-charcoal/50 ${drawer?'inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[min(320px,92vw)] rounded-r-[24px]':'inset-0 m-auto max-h-[calc(100dvh-24px)] w-[min(760px,calc(100%-24px))] rounded-[24px] sm:p-6'}`}>
    <div className="mb-3 flex items-center justify-between gap-2"><h2 className={title}>{heading}</h2><button type="button" autoFocus className={`${button} size-11 shrink-0 px-0`} aria-label="Close dialog" onClick={close}><Glyph name="close"/></button></div>{children}
  </dialog>
}

export function FieldPhoto({photo,label}:{photo:string;label:string}) {
  const [error,setError]=useState(false)
  return error?<p className={fieldNote}>Evidence preview unavailable.</p>:<img src={photo} alt={label} onError={()=>setError(true)} className="mt-2 max-h-52 max-w-full rounded-xl object-contain"/>
}
export default function FieldEvidence({row,fault,save,close}:{row:Entry;fault:boolean;save:(command:Action)=>string|undefined;close:()=>void}) {
  const [data,setData]=useState<Evidence>(()=>({...draftFor(row),site:draftFor(row).site||row.village||row.area,observed:draftFor(row).observed||localTime()}))
  const [error,setError]=useState('')
  const [uploading,setUploading]=useState(false)
  const set=<K extends keyof Evidence>(key:K,value:Evidence[K])=>{setData(current=>({...current,[key]:value}));setError('')}
  const submit=(type:'draft'|'submit'|'fault')=>{
    const failure=save({type,data})
    if(failure)setError(failure)
    else close()
  }
  return <FieldDialog heading={fault?'Report a field fault observation':'Inspection checklist & evidence'} close={close}><form onSubmit={event=>{event.preventDefault();submit(fault?'fault':'submit')}}>
    <p className={fieldNote}>{row.id} · {row.asset} · {row.source||'No linked complaint'}. Capture only synthetic information and observations authorized for the assignment. This form does not authorize electrical work or verify a fault.</p>
    {fault?<div className="mt-3 grid gap-2 sm:grid-cols-2">
      <label className="text-sm font-bold">Fault category<select required className={`${input} mt-1`} value={data.faultCategory} onChange={event=>set('faultCategory',event.target.value)}><option value="">Choose a category</option>{faultCategories.map(value=><option key={value}>{value}</option>)}</select></label>
      <label className="text-sm font-bold">Reported severity<select className={`${input} mt-1`} value={data.severity} onChange={event=>set('severity',event.target.value)}>{severityLevels.map(value=><option key={value}>{value}</option>)}</select></label>
      <label className="text-sm font-bold">Work-site reference<input required maxLength={100} className={`${input} mt-1`} value={data.site} onChange={event=>set('site',event.target.value)}/></label>
      <label className="text-sm font-bold">Observed date and time (IST)<input required type="datetime-local" className={`${input} mt-1`} value={data.observed} onChange={event=>set('observed',event.target.value)}/></label>
      <label className="flex min-h-11 items-center gap-2 text-sm font-bold sm:col-span-2"><input type="checkbox" checked={data.concern} onChange={event=>set('concern',event.target.checked)} className="size-4 accent-sector-charcoal"/> Immediate safety concern reported</label>
    </div>:<fieldset className="mt-3 grid gap-2 rounded-2xl bg-sector-ivory p-3 sm:grid-cols-2"><legend className="px-1 text-sm font-extrabold">Assigned inspection checklist</legend>{checks.map(label=><label className="min-w-0 text-sm font-bold" key={label}>{label}<select className={`${input} mt-1`} value={data.checklist[label]||''} onChange={event=>set('checklist',{...data.checklist,[label]:event.target.value})}><option value="">Select observation</option>{checkStates.map(value=><option key={value}>{value}</option>)}</select></label>)}</fieldset>}
    <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
      <label className="text-sm font-bold sm:col-span-2">{fault?'Fault description / technical observations':'Technical observations'}<textarea className={`${input} mt-1 py-2`} required rows={3} maxLength={1000} value={data.observations} onChange={event=>set('observations',event.target.value)}/></label>
      {([['voltage','Recorded voltage (V)'],['current','Recorded current (A)'],['load','Recorded load and unit'],['meter','Recorded meter reading (kWh)'],['condition','Equipment condition'],['site','Public work-site reference']] as const).filter(([key])=>!fault||key!=='site').map(([key,label])=><label className="min-w-0 text-sm font-bold" key={key}>{label}<input className={`${input} mt-1`} value={data[key]} maxLength={120} onChange={event=>set(key,event.target.value)}/></label>)}
      {!fault&&<>{([['meterCheck','Meter reference check'],['locationCheck','Connection location check']] as const).map(([key,label])=><label className="text-sm font-bold" key={key}>{label}<select className={`${input} mt-1`} value={data[key]} onChange={event=>set(key,event.target.value)}><option value="">Not checked</option><option>Matches assigned record</option><option>Does not match</option><option>Not applicable</option></select></label>)}</>}
      <label className="text-sm font-bold sm:col-span-2">Field notes<textarea className={`${input} mt-1 py-2`} rows={2} maxLength={800} value={data.notes} onChange={event=>set('notes',event.target.value)}/></label>
      <label className="text-sm font-bold sm:col-span-2">Requested follow-up for Engineer review<textarea className={`${input} mt-1 py-2`} rows={2} maxLength={500} value={data.next} onChange={event=>set('next',event.target.value)}/></label>
      <label className="min-w-0 text-sm font-bold sm:col-span-2">Attach photo · camera supported on mobile<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className={`${input} mt-1 py-2`} onChange={event=>{
        const file=event.target.files?.[0]
        if(!file)return
        if(file.size>3000000||!['image/jpeg','image/png','image/webp'].includes(file.type)){setError('Choose JPG, PNG or WebP under 3 MB.');event.target.value='';return}
        setUploading(true)
        const reader=new FileReader()
        reader.onload=()=>{set('photo',String(reader.result));setUploading(false)}
        reader.onerror=()=>{setError('The photo could not be read.');setUploading(false)}
        reader.readAsDataURL(file)
      }}/></label>
    </div>
    {data.photo&&<div><FieldPhoto key={data.photo} photo={data.photo} label="Synthetic field evidence preview"/><button type="button" className={`${button} mt-2`} onClick={()=>set('photo','')}>Remove photo</button></div>}
    <p className={fieldNote}>Photos are local previews only and are not uploaded to the backend. GPS capture is disabled; use a public work-site reference.</p>
    {error&&<p role="alert" className="mt-3 rounded-xl bg-sector-orange p-3 text-sm font-bold">{error}</p>}
    <div className="mt-3 flex flex-wrap gap-2"><button type="submit" className={action} disabled={uploading}>{fault?'Submit fault observation':'Submit inspection'}</button><button className={button} type="button" disabled={uploading} onClick={()=>submit('draft')}>Save draft</button></div>
  </form></FieldDialog>
}

export function FieldNoteDialog({row,mode,close,save}:{row:Entry;mode:'progress'|'assist';close:()=>void;save:(command:Action)=>string|undefined}) {
  const [text,setText]=useState('')
  const [error,setError]=useState('')
  return <FieldDialog heading={mode==='assist'?'Request Engineer / Support assistance':'Record field progress'} close={close}><form onSubmit={e=>{e.preventDefault();const result=save({type:mode,text});if(result)setError(result);else close()}}>
    <p className={fieldNote}>{row.id} · Internal session note only. No dispatch, text or email is sent.</p><label className="mt-3 block text-sm font-bold">{mode==='assist'?'Clarification or concern':'Progress update'}<textarea className={`${input} mt-1 py-2`} rows={4} required maxLength={650} value={text} onChange={e=>setText(e.target.value)}/></label>
    {error&&<p role="alert" className="mt-2 text-sm font-bold">{error}</p>}<button type="submit" className={`${action} mt-3`}>Save update</button>
  </form></FieldDialog>
}

import { useEffect, useRef, useState, type FormEvent, type CSSProperties } from 'react'

type Profile = { username:string; role:string }
const control:CSSProperties={minHeight:42,padding:'9px 14px',borderRadius:10,border:'1px solid #9aa99d',font:'inherit'}
const danger:CSSProperties={...control,background:'#a52d29',borderColor:'#a52d29',color:'white',fontWeight:700,cursor:'pointer'}

export default function AccountSettings() {
  const [profile,setProfile]=useState<Profile|null>(null)
  const [checking,setChecking]=useState(true)
  const [confirming,setConfirming]=useState(false)
  const [password,setPassword]=useState('')
  const [confirmation,setConfirmation]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  useEffect(()=>{const controller=new AbortController();void fetch('/api/auth/me',{credentials:'include',signal:controller.signal}).then(async response=>{if(response.ok)setProfile(await response.json())}).catch(()=>{}).finally(()=>{if(!controller.signal.aborted)setChecking(false)});return()=>controller.abort()},[])
  function cancel(){setConfirming(false);setPassword('');setConfirmation('');setError('')}
  async function remove(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(busy||confirmation!=='DELETE'||!password)return
    setBusy(true);setError('')
    try{
      const csrf=decodeURIComponent(document.cookie.split('; ').find(part=>part.startsWith('gridsense_csrf='))?.split('=')[1]||'')
      const response=await fetch('/api/auth/account',{method:'DELETE',credentials:'include',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({password,confirmation})})
      if(!response.ok){const body=await response.json().catch(()=>({}));throw new Error(typeof body.detail==='string'?body.detail:'Account deletion failed. Try again.')}
      setPassword('')
      window.dispatchEvent(new Event('gridsense-session-changed'))
      window.dispatchEvent(new Event('gridsense-session-expired'))
      window.location.replace(window.location.pathname+'?account=deleted')
    }catch(failure){setError(failure instanceof Error?failure.message:'Could not contact the backend. Your account was not deleted.');setPassword('')}
    finally{setBusy(false)}
  }
  return <section aria-label="Account settings" style={{color:'#263a31',lineHeight:1.6}}><h2 style={{fontSize:23,fontWeight:800}}>Account settings</h2>{checking?<p role="status">Checking your account…</p>:!profile?<p>Sign in to manage your account.</p>:<><p>Signed in as <strong>{profile.username}</strong> · {profile.role}</p><section style={{marginTop:20,padding:18,border:'1px solid #dba7a4',borderRadius:14,background:'#fff8f7'}}><h3 style={{fontSize:19,fontWeight:800,color:'#922b28'}}>Delete account</h3><p>Delete your sign-in account and sign out on all devices. You will no longer be able to sign in with this account.</p><p style={{fontSize:13}}>Complaint, field-work and audit records are retained. This does not delete those records or cancel an electricity service.</p>{!confirming?<button type="button" style={{...danger,marginTop:12}} onClick={()=>setConfirming(true)}>Delete my account</button>:<form onSubmit={remove} aria-label="Confirm account deletion" style={{display:'grid',gap:12,marginTop:14}}><p><strong>This cannot be undone from settings.</strong> Enter your current password and type DELETE to confirm.</p><label style={{display:'grid',gap:4}}>Current password<input autoFocus required type="password" autoComplete="current-password" minLength={8} maxLength={256} value={password} onChange={event=>setPassword(event.target.value)} disabled={busy} style={control}/></label><label style={{display:'grid',gap:4}}>Type DELETE to confirm<input required autoComplete="off" pattern="DELETE" value={confirmation} onChange={event=>setConfirmation(event.target.value)} disabled={busy} style={control}/></label>{error&&<p role="alert" style={{color:'#922b28'}}>{error}</p>}<div style={{display:'flex',gap:10,flexWrap:'wrap'}}><button type="submit" disabled={busy||confirmation!=='DELETE'||password.length<8} style={{...danger,opacity:busy||confirmation!=='DELETE'||password.length < 8 ? 0.5 : 1}}>{busy?'Deleting account…':'Permanently delete my account'}</button><button type="button" disabled={busy} style={control} onClick={cancel}>Cancel deletion</button></div></form>}</section></>}</section>
}

export function AccountSettingsButton(){
  const [open,setOpen]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{if(open)dialog.current?.showModal();else dialog.current?.close()},[open])
  return <><button type="button" style={{...control,cursor:'pointer',background:'white',color:'#263a31'}} onClick={()=>setOpen(true)}>Settings</button><dialog ref={dialog} aria-label="Settings" onCancel={()=>setOpen(false)} style={{margin:'auto',padding:24,border:'1px solid #c6d2c8',borderRadius:20,width:'min(560px,calc(100% - 24px))',maxHeight:'90dvh',overflow:'auto',background:'white'}}>{open&&<><div style={{display:'flex',justifyContent:'flex-end'}}><button type="button" style={control} onClick={()=>setOpen(false)}>Close settings</button></div><AccountSettings/></>}</dialog></>
}

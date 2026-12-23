import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, CheckCircle2, KeyRound, ShieldCheck } from 'lucide-react'
import EmailCodeForm, { type EmailChallenge } from './EmailCodeForm'
import { investigationApi as api, ApiError, type Session } from './investigationApi'
import './auth.css'

type Options={registration_enabled:boolean;email_verification:boolean;demo_password:string|null;demo_accounts:{username:string;role:string}[]}

export default function AuthGate({route,children}:{route:string;children:ReactNode}) {
  const [user,setUser]=useState<Session|null>(null)
  const [checking,setChecking]=useState(true)
  const [error,setError]=useState('')
  const [switching,setSwitching]=useState(false)
  const sequence=useRef(0)
  const refresh=useCallback(async()=>{
    const id=++sequence.current
    try{const session=await api<Session>('/api/auth/me');if(id===sequence.current){setUser(session);setError('')}}
    catch(e){if(id===sequence.current){setUser(null);if(!(e instanceof ApiError&&e.status===401))setError(e instanceof Error?e.message:'Could not reach the server.')}}
    finally{if(id===sequence.current)setChecking(false)}
  },[])
  useEffect(()=>{
    void refresh()
    const expire=()=>{sequence.current++;setUser(null);setChecking(false)}
    window.addEventListener('gridsense-session-changed',refresh)
    window.addEventListener('gridsense-session-expired',expire)
    return()=>{sequence.current++;window.removeEventListener('gridsense-session-changed',refresh);window.removeEventListener('gridsense-session-expired',expire)}
  },[refresh])
  function signedIn(session:Session){
    sequence.current++;setUser(session);setError('')
    if(!route||['#login','#register'].includes(route))window.location.hash=session.role==='consumer'?'#consumer':session.role==='technician'?'#field':'#overview'
    window.dispatchEvent(new Event('gridsense-session-changed'))
  }
  async function switchAccount(){setSwitching(true);try{await api('/api/auth/logout',{method:'POST'});sequence.current++;setUser(null);window.dispatchEvent(new Event('gridsense-session-changed'))}catch(e){setError(e instanceof Error?e.message:'Could not sign out.')}finally{setSwitching(false)}}
  if(checking)return <main className="auth-loading" role="status">Opening GridSense…</main>
  if(!user)return <AuthPage register={route==='#register'} signedIn={signedIn} serverError={error}/>
  if(['#login','#register'].includes(route))return <main className="auth-page"><section className="auth-card"><span className="auth-kicker">Account access</span><h1 className="mt-4 font-display text-3xl">You are signed in.</h1><p>{user.username||user.masked_name} · {user.role}</p><p>Sign out to use another account or register a new consumer account.</p>{error&&<p role="alert" className="auth-error">{error}</p>}<button className="auth-submit" type="button" disabled={switching} onClick={()=>void switchAccount()}>{switching?'Signing out…':'Sign out and continue'}</button><a href="#overview" className="mt-4 block text-sm font-bold underline">Return to dashboard</a></section></main>
  return <>{children}</>
}

function AuthPage({register,signedIn,serverError}:{register:boolean;signedIn:(value:Session)=>void;serverError:string}) {
  const [options,setOptions]=useState<Options|null>(null)
  const [username,setUsername]=useState('')
  const [password,setPassword]=useState('')
  const [name,setName]=useState('')
  const [email,setEmail]=useState('')
  const [confirmation,setConfirmation]=useState('')
  const [challenge,setChallenge]=useState<EmailChallenge|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  useEffect(()=>{const controller=new AbortController();void api<Options>('/api/auth/options',{signal:controller.signal}).then(setOptions).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Could not load sign-in options.')});return()=>controller.abort()},[])
  useEffect(()=>{setError('');setPassword('');setConfirmation('');setChallenge(null)},[register])
  async function finish(){signedIn(await api<Session>('/api/auth/me'))}
  async function submit(event:FormEvent){
    event.preventDefault();if(busy)return
    setError('');setNotice('')
    if(register&&password!==confirmation){setError('The passwords do not match.');return}
    setBusy(true)
    try {
      if(register){
        await api('/api/auth/register',{method:'POST',body:JSON.stringify({username,password,display_name:name,email})})
        setPassword('');setConfirmation('');setNotice('Account created. Sign in with your new username and password.');window.location.hash='#login'
      }else{
        const response=await api<Session|EmailChallenge>('/api/auth/login',{method:'POST',body:JSON.stringify({username,password})})
        if('verification_required'in response)setChallenge(response);else await finish()
      }
    }catch(e){setError(e instanceof Error?e.message:'Could not complete the request.')}
    finally{setBusy(false);setPassword('')}
  }
  async function verify(challengeId:string,code:string){await api('/api/auth/verify-email',{method:'POST',body:JSON.stringify({challenge_id:challengeId,code})});await finish()}
  function useDemo(account:string){window.location.hash='#login';setUsername(account);setPassword(options?.demo_password||'');setChallenge(null);setError('');setNotice('Demo account selected. Click Sign in to continue.')}
  return <main className="auth-page">
    <section className="auth-intro"><span className="auth-kicker"><ShieldCheck size={17}/> GridSense AI</span><h1>One workspace.<br/>A clearer picture<br/>of your network.</h1><p>Bring complaints, load forecasts and field evidence together. Keep decisions with authorised staff.</p><div className="auth-feature"><CheckCircle2 size={19}/>Your familiar dashboards and saved records</div><div className="auth-feature"><CheckCircle2 size={19}/>Two specialist agents and shared source search</div><div className="auth-feature"><CheckCircle2 size={19}/>Cited findings, draft updates and staff review</div><small>Synthetic demonstration data · no live equipment control</small></section>
    <div className="auth-right"><section className="auth-card" aria-label="Account access"><nav className="auth-tabs" aria-label="Account access"><a href="#login" aria-current={!register?'page':undefined}>Sign in</a><a href="#register" aria-current={register?'page':undefined}>Register</a></nav><span className="auth-kicker">{register?'Create your consumer account':'Welcome back'}</span><h2>{register?'Register with GridSense':'Sign in to GridSense'}</h2><p>{register?'Create an account to report and track your own complaints. Staff access is managed by the administrator.':'Choose a demo account below, or use your own username and password.'}</p>
      {(error||serverError)&&<p role="alert" className="auth-error">{error||serverError}</p>}{notice&&<p role="status" className="auth-notice">{notice}</p>}
      {challenge?<EmailCodeForm challenge={challenge} verify={verify} restart={()=>setChallenge(null)} className="auth-form" buttonClass="auth-submit"/>:register&&options&&!options.registration_enabled?<p className="auth-notice">Registration is unavailable on this server. Ask the administrator for an account.</p>:<form onSubmit={submit} className="auth-form" aria-label={register?'Create consumer account':'Sign in to GridSense'}>
        {register&&<><label>Your name<input autoComplete="name" required minLength={2} maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label><label>Email<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label></>}
        <label>Username<input autoComplete="username" required minLength={register?3:1} maxLength={register?40:120} pattern={register?'[A-Za-z0-9][A-Za-z0-9_.-]+':undefined} value={username} onChange={e=>setUsername(e.target.value)} placeholder={register?'Choose a username':'Enter your username'}/></label>
        <label>Password<input type="password" autoComplete={register?'new-password':'current-password'} required minLength={register?10:8} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} placeholder={register?'At least 10 characters':'Enter your password'}/></label>
        {register&&<label>Confirm password<input type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>}
        <button className="auth-submit" disabled={busy||register&&!options?.registration_enabled} type="submit">{busy?'Please wait…':register?'Create account':'Sign in'}<ArrowRight size={17}/></button>
      </form>}
      <p className="auth-small">{register?'A new account has no electricity service linked until staff verifies ownership.':'Your account role decides which records and actions are available.'}</p>
    </section>
    {!register&&!!options?.demo_accounts.length&&<section className="auth-card auth-demos" aria-label="Demo credentials"><span className="auth-kicker"><KeyRound size={16}/> Ready-to-use demo accounts</span><p>Click a role to fill in its credentials. These are public sample accounts for this local demo.</p><div className="auth-demo-grid">{options.demo_accounts.map(account=><button type="button" key={account.username} onClick={()=>useDemo(account.username)}><strong>{account.role}</strong><code>{account.username}</code></button>)}</div><p>Demo password: <code className="auth-password">{options.demo_password}</code></p></section>}
    </div>
  </main>
}

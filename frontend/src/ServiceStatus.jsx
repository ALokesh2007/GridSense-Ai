import { useEffect, useState } from 'react'
import { api } from './api.js'
import { Panel, ErrorText } from './ui.jsx'
export default function ServiceStatus() {
  const [health,setHealth]=useState(null)
  const [error,setError]=useState('')
  useEffect(()=>{ const abort=new AbortController(); api.request('/health',{signal:abort.signal}).then(setHealth).catch(e=>{if(!abort.signal.aborted)setError(e.message)}); return ()=>abort.abort() },[])
  return <Panel title="Backend service status" subtitle="Reported by the running service"><ErrorText error={error}/>{health?<dl className="details">{Object.entries(health).map(([k,v])=><div key={k}><dt>{k.replaceAll('_',' ')}</dt><dd>{Array.isArray(v)?v.join(', '):String(v)}</dd></div>)}</dl>:<p>Checking backend…</p>}</Panel>
}

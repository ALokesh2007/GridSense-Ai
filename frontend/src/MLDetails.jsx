import { useEffect, useState } from 'react'
import { api } from './api.js'
import { Panel, Notice, ErrorText, Badge } from './ui.jsx'
export default function MLDetails({ assetId, horizon }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [scenario, setScenario] = useState(null)
  const [pending, setPending] = useState(false)
  const [demand, setDemand] = useState(0)
  const [temperature, setTemperature] = useState(0)
  const [unavailable, setUnavailable] = useState('')
  useEffect(() => {
    const abort = new AbortController()
    setData(null); setError(''); setScenario(null)
    Promise.all(['risk/'+assetId+'?horizon='+horizon, 'anomalies/'+assetId, 'maintenance-priority'].map(p=>api.ml(p, abort.signal)))
      .then(([risk, anomalies, priority]) => { if (!abort.signal.aborted) setData({risk, anomalies, priority}) })
      .catch(e=>{if (!abort.signal.aborted) setError(e.message)})
    return ()=>abort.abort()
  }, [assetId, horizon])
  async function simulate(e) {
    e.preventDefault(); setPending(true); setError(''); setScenario(null)
    try { setScenario(await api.whatIf({asset_id: assetId, horizon, demand_pct: Number(demand), temperature_delta_c: Number(temperature), unavailable_assets: unavailable.split(',').map(x=>x.trim().toUpperCase()).filter(Boolean)})) }
    catch(e) {setError(e.message)} finally {setPending(false)}
  }
  return <div className="stack"><ErrorText error={error}/>
    <Panel title="Technical evidence" subtitle="Calculated by the shared ML service">
      {!data ? <p>Loading model evidence…</p> : <>
        <Badge>{data.risk.classification}</Badge>
        <p>First expected overload: {data.risk.first_expected_overload || 'None predicted in this horizon'}</p>
        <p>Overload probability: unavailable; rule-based classification.</p>
        <ul>{data.risk.contributing_factors.map(x=><li key={x}>{x}</li>)}</ul>
        <h3>Investigation signals</h3>
        {data.anomalies.signals.length ? data.anomalies.signals.map((s,i)=><p key={i}>{s.type} · {s.timestamp || 'Report aggregate'} · {JSON.stringify(s.evidence)}</p>) : <p>No signals returned.</p>}
        <h3>Inspection priorities</h3>
        {data.priority.priorities.filter(p=>p.asset_id===assetId || assetId==='F-12' && ['T-01','T-02','T-03','T-04'].includes(p.asset_id)).map(p=><p key={p.asset_id}>{p.asset_id} · {p.classification} · score {p.priority_score} · {p.recommended_action}</p>)}
        <p className="subtle">Sources: {data.risk.evidence.join(', ')}</p>
      </>}
    </Panel>
    <Panel title="Backend what-if analysis" subtitle="Synthetic capacity model; review required">
      <form className="form" onSubmit={simulate}>
        <label>Demand change (%)<input type="number" min="-50" max="100" value={demand} onChange={e=>setDemand(e.target.value)}/></label>
        <label>Temperature change (°C)<input type="number" min="-15" max="15" value={temperature} onChange={e=>setTemperature(e.target.value)}/></label>
        <label>Unavailable transformer IDs<input value={unavailable} onChange={e=>setUnavailable(e.target.value)} placeholder="T-04"/></label>
        <button className="btn primary" disabled={pending}>{pending?'Calculating…':'Calculate scenario'}</button>
      </form>
      {scenario && <Notice title={scenario.scenario.classification+' scenario risk'}>Peak {scenario.scenario.peak.predicted_kva} kVA; change {scenario.peak_change_kva} kVA. Capacity proxy {scenario.scenario.available_capacity_proxy_kva} kVA. No operational action performed.</Notice>}
    </Panel>
  </div>
}

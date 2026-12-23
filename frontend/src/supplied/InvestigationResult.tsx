import type { InvestigationResult as Result } from './investigationTypes'
import { placeName } from './placeNames'
import AiFlow from './AiFlow'

export const personName=(key:string)=>({central_rag:'Evidence search',demand_network:'Load and risk agent',consumer_field:'Complaint and field agent',workflow:'Case coordinator',controlled_backend:'Data service',staff_review:'Staff review',frontend:'Case screen',dashboard:'Case screen',all_agents:'Both agents'}[key]||key.replaceAll('_',' '))
export const statusName=(key:string)=>({review_required:'Needs staff review',ready:'Ready to review',running:'Checking evidence',queued:'Waiting to start',reviewed:'Review recorded',failed:'Check failed',request_evidence:'More evidence requested',accept_recommendation:'Recommendation reviewed',reject_recommendation:'Recommendation rejected',unverified:'Not verified',authorized_confirmed:'Staff confirmation recorded'}[key]||key.replaceAll('_',' '))
function simpleReason(reason:string) {
  if(/conflicting.*(?:rules?|versions?)|rules?.*conflicting/i.test(reason))return 'Two versions of the operating rules disagree.'
  if(/instruction-like|untrusted-retrieved/i.test(reason))return 'A source contains instructions. Uploaded text cannot authorise an action.'
  if(/different.*feeder|another feeder|disagree across feeders/i.test(reason))return 'The field note names an asset on another feeder.'
  if(/outdated|undated|stale.*rule/i.test(reason))return 'Some rules are old or have no date. Check the source versions below.'
  if(/peak exceeds|above.*capacity/i.test(reason))return 'Predicted demand is above the asset’s rated capacity.'
  if(/field.*unverified|unverified.*field/i.test(reason))return 'The field observation has not been verified.'
  if(/maintenance.*cover/i.test(reason))return 'The planned maintenance does not cover every reporting village.'
    return placeName(reason)
}

export default function InvestigationResult({result}:{result:Result}) {
  const brief=result.case_brief
  const forecast=result.agent_results?.find(a=>a.agent==='demand_network')?.handoff?.forecast_horizons
  const summary=result.agent_results?.find(a=>a.agent==='consumer_field')?.handoff?.summary
  const groups=brief?.complaints.groups||summary?.groups||[]
  return <div className="iv-results" aria-label="Investigation findings">
    <AiFlow result={result}/>
    {result.provider_explanation&&<section className="iv-card" aria-label="Language explanation"><span className="iv-badge">{result.provider_explanation.provider} · draft wording</span><p>{result.provider_explanation.text}</p><p className="iv-muted">Based on selected findings. Check the cited evidence before use.</p></section>}
    <div className="iv-result-heading"><div><span className="iv-eyebrow">Checked findings</span><h2>{brief?'What the evidence shows':'Action results'}</h2></div><span className="iv-badge iv-warning">{result.staff_review_required?'Staff review needed':'Check before acting'}</span></div>
    <p className="iv-muted">{result.route.map(personName).join(' + ')} · {result.context?new Date(result.context.checked_at).toLocaleString():'Saved case findings'}</p>
    {brief&&<p className="iv-muted">Typical peak: {brief.network.typical_peak_pct??'Unknown'}% of capacity. Forecast uncertainty: {brief.network.uncertainty_points==null?'Not supplied':`±${brief.network.uncertainty_points} percentage points`}. This is a prediction, not a verified supply state.</p>}
    {brief?.network.model_evaluation?.model_mae_kva!=null&&<p className="iv-muted">Historical test error: model {brief.network.model_evaluation.model_mae_kva} kVA; recent-average baseline {brief.network.model_evaluation.baseline_mae_kva??'not supplied'} kVA. Lower error is better on this synthetic test set.</p>}
    {brief&&<div className="iv-metrics"><article><span>Predicted peak · next 24 hours</span><strong>{brief.network.predicted_24h_peak_pct??'—'}%</strong><small>of capacity · {brief.network.risk} risk</small></article><article><span>Mapped complaints</span><strong>{brief.complaints.report_count}</strong><small>{brief.complaints.unverified_count??'—'} not verified</small></article><article><span>Field evidence</span><strong className="iv-word">{brief.field.asset_conflict?'Asset conflict':'Needs checking'}</strong><small>{brief.field.inspected_asset_id||'No checked asset'} · {statusName(brief.field.verification)}</small></article></div>}
    {forecast&&<section className="iv-card"><h3>Load outlook</h3><div className="iv-forecast-grid">{forecast.map(row=><div key={row.horizon}><strong>{row.horizon==='24h'?'Next 24 hours':row.horizon==='7d'?'Next 7 days':'Next 30 days'}</strong><p>{row.peak_load} {row.unit} · {row.utilization_pct}%</p><small>{row.risk} risk · {row.peak_at}</small></div>)}</div><p className="iv-muted">Predictions from synthetic history. The F-12 stress case is calibrated to the problem statement.</p></section>}
    {groups.length>0&&<section className="iv-card"><h3>Related reports · kept separate by place and asset</h3><div className="iv-groups">{groups.map(group=><div key={`${placeName(group.location)}-${group.asset_id}`}><strong>{placeName(group.location)}</strong><span>{group.asset_id}</span><b>{group.reports} reports</b></div>)}</div><p className="iv-muted">Similar wording is a search signal. It does not prove a shared fault.</p>{brief&&<p>Other-feeder reports kept separate: <strong>{brief.complaints.separate_other_feeder_refs.slice(0,8).join(', ')||'None in this case'}</strong></p>}</section>}
    {(result.conflicts.length>0||!!brief?.review_reasons.length)&&<section className="iv-card iv-caution"><h3>What needs checking</h3><ul>{[...new Set([...result.conflicts,...(brief?.review_reasons||[])].map(simpleReason))].map(reason=><li key={reason}>{reason}</li>)}</ul>{brief&&<p>Maintenance does not cover: <strong>{placeName(brief.maintenance.coverage_gaps.join(', '))||'No recorded coverage gap'}</strong>.</p>}</section>}
    {brief&&<section className="iv-card"><h3>Suggested next steps</h3><ol>{brief.recommended_actions.map(item=><li key={item.order}>{placeName(item.draft)}<small className="iv-source-line">Sources: {item.evidence_refs.join(', ')}</small></li>)}</ol></section>}
    {result.draft_update&&<section className="iv-card" aria-label="Consumer update draft"><span className="iv-badge">Draft · not sent</span><h3>{result.draft_update.language==='te'?'Telugu update':'English update'}</h3><p lang={result.draft_update.language}>{placeName(result.draft_update.draft)}</p><p className="iv-muted">Sources: {result.draft_update.evidence_refs.join(', ')} · Last verified: {result.draft_update.last_verified_at||'Not independently verified'}</p></section>}
    {!brief&&!result.draft_update&&!forecast?.length&&!groups.length&&<p className="iv-card">{placeName(result.answer)}</p>}
    <details className="iv-card" open><summary>Evidence and sources · {result.evidence.length}</summary><ul className="iv-sources">{result.evidence.map((source,index)=><li key={`${source.source_id}-${index}`}><strong>{placeName(source.title)}</strong><span>{source.source_id} · version {source.version} · {source.effective_date} · {source.page_or_row||'Page not supplied'}</span>{source.status&&source.status!=='current'&&<span className="iv-badge iv-warning">{source.status}</span>}</li>)}</ul></details>
    <details className="iv-card"><summary>How this was checked</summary><p>{result.retrieval_method||'Shared case evidence search'}{result.embedding?` · ${result.embedding.model}, ${result.embedding.dimensions} dimensions`:''}</p><p>{result.handoff_trace?.map(step=>`${personName(step.from)} → ${personName(step.to)}`).join(' · ')||'Evidence retrieved for this action.'}</p><p className="iv-muted">{result.mode==='local-deterministic'?'Local evidence mode; no cloud language model needed.':'Optional language explanation with backend evidence.'}</p></details>
  </div>
}

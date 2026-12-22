import LiveCaseFlow from './supplied/LiveCaseFlow'
import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Bot, ClipboardCheck, FileText, GitMerge, RefreshCcw, ShieldAlert, TrendingUp } from 'lucide-react'
import { api } from './api.js'
import { fmtTime } from './model.js'

const QUESTION = 'F-12 forecast, low voltage complaints, field note and maintenance'

function SourceList({ ids = [], lookup }) {
  return <span className="case-sources">{ids.length ? ids.map((id) => {
    const source = lookup.get(id)
    return <span className="case-source" key={id} title={source?.citation || id}>{id}{source?.page_or_row ? ` · ${source.page_or_row}` : ''}</span>
  }) : <span>Source unavailable</span>}</span>
}

function CaseLoading() {
  return <div className="case-loading" role="status"><RefreshCcw size={22} className="case-spin" /> Loading controlled forecast, complaint and policy evidence…</div>
}

export default function CaseCenter({ demo, previewAuth, role, onNavigate }) {
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [language, setLanguage] = useState('en')

  const load = useCallback(async (signal) => {
    setBusy(true)
    setError('')
    try {
      const response = await api.chat(QUESTION, role, signal)
      if (!response?.case_brief) throw new Error('The backend did not return a case brief.')
      setResult(response)
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message)
    } finally {
      if (!signal?.aborted) setBusy(false)
    }
  }, [role])

  useEffect(() => {
    if (demo || previewAuth) return
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [demo, previewAuth, load])

  if (demo || previewAuth) return <section className="case-screen case-intro">
    <span className="case-eyebrow">Connected evidence workspace</span>
    <h1>F-12 case center</h1>
    <p>Sign in as a manager or administrator to load the actual backend case response. This view needs server permissions and does not display fabricated operational findings.</p>
    <button className="case-action" onClick={() => onNavigate('assistant')}>Explore assistant preview <ArrowRight size={17} /></button>
  </section>

  const caseData = result?.case_brief
  const sources = new Map((result?.evidence || []).map((source) => [source.source_id, source]))
  const forecasts = (result?.agent_results || []).flatMap((agent) => agent.predictions || []).filter((item) => item?.horizon)
  const network = caseData?.network
  const reports = caseData?.complaints
  const field = caseData?.field
  const maintenance = caseData?.maintenance
  const draft = caseData?.communication_drafts?.[language]

  return <div className="case-screen"><LiveCaseFlow/>
    <header className="case-hero">
      <div>
        <span className="case-eyebrow">GridSense AI · controlled evidence</span>
        <h1>F-12 case center</h1>
        <p>One case, three restricted agents, one cited decision path. All measurements and predictions are synthetic.</p>
      </div>
      <div className="case-hero-actions">
        <span className="case-review"><ShieldAlert size={17} /> {caseData ? caseData.staff_review_required ? 'Staff review required' : 'Verify before action' : 'Checking review gates'}</span>
        <button className="case-action" onClick={() => load()} disabled={busy}><RefreshCcw size={16} /> Refresh evidence</button>
      </div>
    </header>

    {error && <div className="case-error" role="alert">{error}</div>}
    {busy && !caseData && <CaseLoading />}
    {caseData && <>
      <section className="case-metrics" aria-label="Case metrics">
        <div className="case-metric case-metric-dark"><span>Predicted 24h peak</span><strong>{network.predicted_24h_peak_pct ?? '—'}<small>% capacity</small></strong><p>Typical {network.typical_peak_pct ?? '—'}% · {network.risk} risk</p></div>
        <div className="case-metric"><span>Mapped F-12 reports</span><strong>{reports.report_count}</strong><p>{reports.unverified_count} unverified · {reports.groups.length} asset/location groups</p></div>
        <div className="case-metric case-metric-sky"><span>Consumers connected</span><strong>{network.connected_consumers?.toLocaleString() ?? '—'}</strong><p>Network asset record, synthetic</p></div>
        <div className="case-metric"><span>Confirmation</span><strong>{reports.confirmed_outage_count}</strong><p>Confirmed outage records · {reports.confirmed_restoration_count} restoration records</p></div>
      </section>

      <section className="case-flow" aria-label="Agent handoff path">
        <div><span className="case-kicker">Shared retrieval snapshot</span><strong>Central RAG</strong><small>{result.evidence?.length || 0} cited chunks</small></div>
        {(result.handoff_trace || []).map((step, index) => <div key={`${step.from}-${step.to}-${index}`}><span className="case-kicker">Handoff {index + 1}</span><strong>{step.from.replaceAll('_', ' ')} <ArrowRight size={14} /> {step.to.replaceAll('_', ' ')}</strong><small>{step.rag_source_ids?.length ? `${step.rag_source_ids.length} policy sources` : step.report_count != null ? `${step.report_count} mapped reports returned` : step.review_required ? 'Review gate returned' : 'Evidence exchanged'}</small></div>)}
      </section>

      <div className="case-grid">
        <section className="case-card case-network">
          <div className="case-card-head"><span className="case-icon"><TrendingUp size={21} /></span><div><span className="case-kicker">Demand & network risk agent</span><h2>Forecast against capacity</h2></div></div>
          <div className="case-forecast-bars">{forecasts.map((row) => <div className="case-forecast-row" key={row.horizon}><div><strong>{row.horizon}</strong><span>{row.load_pct}% ±{row.uncertainty_pct} pts</span></div><div className="case-track"><span style={{ width: `${Math.min(100, Math.max(0, row.load_pct || 0))}%` }} /></div></div>)}</div>
          <p className="case-note">24h expected peak: {network.peak_at || 'Unknown'}. Forecasts are predictions, not an outage confirmation.</p>
          {network.model_evaluation && <p className="case-note">Ridge holdout MAE {network.model_evaluation.model_mae_kva ?? '—'} kVA · recent-average baseline MAE {network.model_evaluation.baseline_mae_kva ?? '—'} kVA.</p>}
          <SourceList ids={[network.forecast_source].filter(Boolean)} lookup={sources} />
        </section>

        <section className="case-card case-reports">
          <div className="case-card-head"><span className="case-icon"><GitMerge size={21} /></span><div><span className="case-kicker">Consumer complaint & field agent</span><h2>Mapped report groups</h2></div></div>
          <div className="case-group-list">{reports.groups.map((group) => <div key={`${group.location}-${group.asset_id}`} className="case-group"><div><strong>{group.location}</strong><span>{group.asset_id} · F-12</span></div><strong>{group.reports} reports</strong></div>)}</div>
          <p className="case-separate">Similar wording on another feeder stays separate: {reports.separate_other_feeder_refs.join(', ') || 'none'}.</p>
          <p className="case-note">Similarity is a search signal. Location and asset mapping control grouping; no tickets were merged.</p>
          <SourceList ids={reports.source_refs.slice(0, 4)} lookup={sources} />
        </section>

        <section className="case-card case-evidence">
          <div className="case-card-head"><span className="case-icon"><ClipboardCheck size={21} /></span><div><span className="case-kicker">Cross-agent reconciliation</span><h2>Coverage and field evidence</h2></div></div>
          <div className="case-evidence-row"><span>Maintenance notice</span><strong>{maintenance.planned.map((row) => row.source).join(', ') || 'None'}</strong></div>
          <div className="case-evidence-row"><span>Actual coverage</span><strong>{maintenance.planned.flatMap((row) => row.actual_coverage || [row.village]).join(', ') || 'Unverified'}</strong></div>
          <div className="case-evidence-row"><span>Outside coverage</span><strong>{maintenance.coverage_gaps.join(', ') || 'None identified'}</strong></div>
          <div className="case-evidence-row"><span>Field observation</span><strong>{field.evidence_id || 'Missing'} · {field.inspected_asset_id || 'Unknown'}</strong></div>
          <p className="case-warning">{field.asset_conflict ? `${field.inspected_asset_id} maps to another feeder; ${field.suggested_asset_id} still needs verification.` : 'No cross-feeder contradiction found in the mapped field record.'} Status: {field.verification}. Observed: {fmtTime(field.observed_at)}.</p>
          <SourceList ids={[field.evidence_id, ...maintenance.planned.map((row) => row.source)].filter(Boolean)} lookup={sources} />
        </section>

        <section className="case-card case-wide">
          <div className="case-card-head"><span className="case-icon"><ShieldAlert size={21} /></span><div><span className="case-kicker">Coordinator agent</span><h2>Staff review gates and policy</h2></div></div>
          <div className="case-review-grid"><div><h3>Why staff must review</h3><ul>{caseData.review_reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></div><div><h3>Required rules in the shared RAG snapshot</h3><ul>{Object.entries(caseData.policy.source_refs_by_kind).map(([kind, ids]) => <li key={kind}><strong>{kind.replaceAll('-', ' ')}</strong>: <SourceList ids={ids} lookup={sources} /></li>)}</ul></div></div>
          <p className="case-note">Source chips show IDs and page/row when known. Open AI evidence assistant for full title, version, date and text.</p>
        </section>

        <section className="case-card case-wide">
          <div className="case-card-head"><span className="case-icon"><Bot size={21} /></span><div><span className="case-kicker">Drafts only · no automated action</span><h2>Inspection and communication plan</h2></div></div>
          <ol className="case-actions">{caseData.recommended_actions.map((action) => <li key={action.order}><span>{action.order}</span><div><strong>{action.draft}</strong><p>Staff approval required · <SourceList ids={action.evidence_refs} lookup={sources} /></p></div></li>)}</ol>
          <div className="case-draft-head"><h3>Consumer update draft</h3><label>Language <select value={language} onChange={(event) => setLanguage(event.target.value)}><option value="en">English</option><option value="te">Telugu</option></select></label></div>
          <blockquote>{draft?.draft || 'No sourced draft available.'}</blockquote>
          <p className="case-note">Last verified: {fmtTime(draft?.last_verified_at)} · {draft?.sent ? 'Sent' : 'Not sent'} · Requires staff review. No restoration is inferred from a maintenance notice.</p>
          <button className="case-action case-secondary" onClick={() => onNavigate('assistant')}><FileText size={16} /> Open citations and agent handoffs <ArrowRight size={16} /></button>
        </section>
      </div>
      <p className="case-footer">Equipment operated: {caseData.equipment_operated ? 'yes' : 'no'} · Crew dispatched: {caseData.crew_dispatched ? 'yes' : 'no'} · Public message sent: {caseData.public_message_sent ? 'yes' : 'no'} · Restoration confirmed: {caseData.restoration_confirmed ? 'yes' : 'no'}. This is local decision support on synthetic records.</p>
    </>}
  </div>
}

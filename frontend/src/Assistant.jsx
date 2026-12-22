import { useState } from 'react'
import { ArrowUpRight, Bot, FileText, Search, Send, Upload } from 'lucide-react'
import { api } from './api.js'
import { Badge, Empty, ErrorText, Head, Notice, Panel } from './ui.jsx'

function Citations({ evidence = [] }) {
  if (!evidence.length)
    return (
      <Empty
        title="No citations returned"
        description="Treat unsupported statements as unverified."
      />
    )
  return (
    <div className="citations">
      {evidence.map((e, i) => (
        <article className="citation" key={e.source_id + '-' + i}>
          <FileText size={19} />
          <div>
            <strong>{e.title || e.source_id || 'Unknown source'}</strong>
            <p>
              {e.citation ||
                [e.source_id, e.version, e.effective_date, e.page_or_row]
                  .filter(Boolean)
                  .join(' · ') ||
                'Citation unavailable'}
            </p>
            <p>{e.text}</p>
            <Badge tone={e.status === 'active' ? 'neutral' : 'warning'}>
              {e.status || 'Unverified'}
            </Badge>
          </div>
        </article>
      ))}
    </div>
  )
}
function Records({ value }) {
  if (value == null) return <span className="subtle">Not supplied</span>
  if (Array.isArray(value))
    return value.length ? (
      <div className="record-list">
        {value.map((v, i) => (
          <Records key={i} value={v} />
        ))}
      </div>
    ) : (
      <span className="subtle">No items</span>
    )
  if (typeof value === 'object')
    return (
      <dl className="api-record">
        {Object.entries(value).map(([key, val]) => (
          <div key={key}>
            <dt>{key.replaceAll('_', ' ')}</dt>
            <dd>
              {typeof val === 'object' ? (
                <Records value={val} />
              ) : (
                String(val ?? 'Unknown')
              )}
            </dd>
          </div>
        ))}
      </dl>
    )
  return <span>{String(value)}</span>
}
function Answer({ result }) {
  return (
    <div className="stack">
      <Panel title="Central RAG response" action={<Badge>{result.mode || 'Mode unknown'}</Badge>}>
        <p className="answer">{result.answer || 'No answer returned.'}</p>
        <Notice
          title={
            result.staff_review_required === false
              ? 'Verify before action'
              : 'Staff review required'
          }
        >
          {result.staff_review_required === false
            ? 'The service did not flag mandatory review; operational decisions still require authorised evidence.'
            : 'This result does not authorise an operational decision.'}
        </Notice>
        <p className="subtle">
          Agent route: {result.route?.join(' → ') || 'Not supplied'}
        </p>
        {result.conflicts?.length > 0 && (
          <Notice title="Conflicting evidence">
            {result.conflicts.join(' · ')}
          </Notice>
        )}
        {result.safety_reasons?.length > 0 && (
          <p className="subtle">
            Safety flags: {result.safety_reasons.join(', ')}
          </p>
        )}
        {result.provider_error && (
          <Notice>
            Optional provider unavailable; backend reported fallback/error.
          </Notice>
        )}
        {result.limitations?.map((l, i) => (
          <p className="subtle" key={i}>
            {l}
          </p>
        ))}
      </Panel>
      <Panel
        title="Retrieved evidence"
        subtitle="Source identity, version, date and page/row"
      >
        <Citations evidence={result.evidence} />
      </Panel>
      {result.case_brief && <Panel title={`${result.case_brief.asset_id} case decision path`} subtitle="Live synthetic records · calculations · policy gates · draft actions">
        <h3>Network forecast</h3>
        <p>Typical peak {result.case_brief.network.typical_peak_pct ?? 'Unknown'}% → predicted 24h peak {result.case_brief.network.predicted_24h_peak_pct ?? 'Unknown'}% · {result.case_brief.network.risk} risk · uncertainty ±{result.case_brief.network.uncertainty_points ?? 'Unknown'} points.</p>
        <p className="subtle">Peak: {result.case_brief.network.peak_at || 'Unknown'} · Forecast source: {result.case_brief.network.forecast_source || 'Unavailable'}</p>
        <h3>Mapped complaints</h3>
        <p>{result.case_brief.complaints.report_count} reports ({result.case_brief.complaints.unverified_count} unverified); confirmed outage records: {result.case_brief.complaints.confirmed_outage_count}; confirmed restoration records: {result.case_brief.complaints.confirmed_restoration_count}.</p>
        <ul className="evidence-list">{result.case_brief.complaints.groups.map(g=><li key={g.location+'-'+g.asset_id}>{g.location} / {g.asset_id}: {g.reports} reports</li>)}</ul>
        <p>Separate other-feeder reports: {result.case_brief.complaints.separate_other_feeder_refs.join(', ') || 'None'}</p>
        <h3>Coverage and field contradiction</h3>
        <p>Planned maintenance: {result.case_brief.maintenance.planned.map(m=>m.source+' covers '+(m.actual_coverage || [m.village]).join(', ')).join('; ') || 'No matching notice'}.</p>
        <p>Outside notice coverage: {result.case_brief.maintenance.coverage_gaps.join(', ') || 'None identified'}.</p>
        <p>Field note {result.case_brief.field.evidence_id || 'Unavailable'} inspected {result.case_brief.field.inspected_asset_id || 'Unknown'}; suggested asset {result.case_brief.field.suggested_asset_id || 'Unknown'}; {result.case_brief.field.verification}.</p>
        <h3>Staff review gates</h3>
        <ul className="evidence-list">{result.case_brief.review_reasons.map(r=><li key={r}>{r}</li>)}</ul>
        <h3>Draft inspection and communication</h3>
        <ol>{result.case_brief.recommended_actions.map(a=><li key={a.order}>{a.draft} <span className="subtle">Sources: {a.evidence_refs.join(', ') || 'None'}</span></li>)}</ol>
        {Object.entries(result.case_brief.communication_drafts).map(([language,d])=>d && <p key={language}><strong>{language === 'te' ? 'Telugu' : 'English'} draft:</strong> {d.draft} <span className="subtle">Sources: {d.evidence_refs?.join(', ') || 'None'} · Not sent</span></p>)}
      </Panel>}
      <Panel title="Agent handoffs and shared evidence" subtitle="Shared RAG evidence and findings from the two specialists">
        <h3>Handoff trace</h3>
        <Records value={result.handoff_trace} />
        <h3>Cross-agent findings</h3>
        <Records value={result.cross_agent_findings} />
        <h3>Evidence ledger</h3>
        <Records value={result.evidence_ledger} />
      </Panel>
      {(result.agent_results || []).map((agent, i) => (
        <Panel
          key={i}
          title={String(agent.agent || 'Specialist').replaceAll('_', ' ')}
          action={
            <Badge tone={agent.review_required ? 'warning' : 'neutral'}>
              {agent.review_required ? 'Review required' : 'Review evidence'}
            </Badge>
          }
        >
          <h3>Backend evidence (not independent confirmation)</h3>
          <Records value={agent.verified_data} />
          <h3>Calculations</h3>
          <Records value={agent.calculations} />
          <h3>Predictions</h3>
          <Records value={agent.predictions} />
          <h3>Recommendations — draft only</h3>
          <ul className="evidence-list">
            {agent.recommendations?.map((r, j) => (
              <li key={j}>{r}</li>
            ))}
          </ul>
          {agent.limitations?.map((l, j) => (
            <p className="subtle" key={j}>
              {l}
            </p>
          ))}
        </Panel>
      ))}
    </div>
  )
}
const STARTERS = [
  'Compare F-12 forecast, overload and T-04 evidence.',
  'Review similar low voltage complaints and the conflicting field note.',
  'Which maintenance and restoration rules require staff review?',
]
export default function Assistant({ demo, role }) {
  const [question, setQuestion] = useState('')
  const [result, setResult] = useState(null)
  const [retrieval, setRetrieval] = useState(null)
  const [upload, setUpload] = useState(null)
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('chat')
  async function run(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (tab === 'chat') {
        setResult(null)
        const data = await api.chat(question.trim(), role)
        if (typeof data?.answer !== 'string')
          throw new Error('Assistant returned an unexpected response.')
        setResult(data)
      } else {
        setRetrieval(null)
        const data = await api.retrieval(question.trim())
        if (!Array.isArray(data?.results))
          throw new Error('Retrieval response is missing citations.')
        setRetrieval(data)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  async function ingest(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setUpload(null)
    try {
      if (role === 'support')
        throw new Error(
          'Document ingestion is not permitted for customer support.',
        )
      if (!file) throw new Error('Select a document.')
      if (file.size > 5 * 1024 * 1024)
        throw new Error('File exceeds the 5 MB demo limit.')
      if (!/\.(pdf|docx|txt|csv|xlsx)$/i.test(file.name))
        throw new Error('Unsupported document type.')
      const data = await api.upload(file)
      if (typeof data?.chunks !== 'number')
        throw new Error('Unexpected upload response.')
      setUpload(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Head
        eyebrow="Decision support"
        title="AI evidence assistant"
        description="Ask grounded questions, inspect citations, and review conflicting or uncertain evidence."
      />
      <Notice tone="info" title="Integrated AI service required">
        {demo
          ? 'Requests go to the AI branch backend if running. Use synthetic information only; never enter consumer names or service numbers.'
          : 'Use only authorised, masked information. The AI backend requires integrated server-side authorisation before production use.'}{' '}
        No fabricated fallback answers.
      </Notice>
      <div className="assistant-layout">
        <Panel
          title="Evidence workspace"
          action={<Badge tone="warning">Review only</Badge>}
        >
          <div className="tabs wide">
            <button
              aria-pressed={tab === 'chat'}
              className={tab === 'chat' ? 'active' : ''}
              onClick={() => {
                setTab('chat')
                setError('')
              }}
            >
              <Bot size={17} /> Ask AI
            </button>
            <button
              aria-pressed={tab === 'retrieval'}
              className={tab === 'retrieval' ? 'active' : ''}
              onClick={() => {
                setTab('retrieval')
                setError('')
              }}
            >
              <Search size={17} /> Search sources
            </button>
            {role !== 'support' && (
              <button
                aria-pressed={tab === 'upload'}
                className={tab === 'upload' ? 'active' : ''}
                onClick={() => {
                  setTab('upload')
                  setError('')
                }}
              >
                <Upload size={17} /> Documents
              </button>
            )}
          </div>
          {tab === 'upload' ? (
            <form className="form" onSubmit={ingest}>
              <Notice>
                Upload synthetic or explicitly authorised source documents only.
                Uploaded content is untrusted, not operational approval.
              </Notice>
              <label>
                Source file (PDF, DOCX, TXT, CSV, XLSX; maximum 5 MB)
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.csv,.xlsx"
                  onChange={(e) => {
                    setFile(e.target.files[0])
                    setUpload(null)
                  }}
                  required
                />
              </label>
              <button className="btn primary" disabled={busy || !file}>
                <Upload size={17} />
                {busy ? 'Uploading…' : 'Upload for retrieval'}
              </button>
            </form>
          ) : (
            <form className="form" onSubmit={run}>
              <label>
                {tab === 'chat' ? 'Your question' : 'Search the source library'}
                <textarea
                  rows={4}
                  maxLength={tab === 'chat' ? 4000 : 2000}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  required
                  placeholder="Ask about forecast, feeder risks, complaints or maintenance evidence…"
                />
              </label>
              <button
                className="btn primary"
                disabled={busy || !question.trim()}
              >
                <Send size={16} />
                {busy
                  ? 'Contacting backend…'
                  : tab === 'chat'
                    ? 'Ask assistant'
                    : 'Search evidence'}
              </button>
            </form>
          )}
          <ErrorText error={error} />
        </Panel>
        <Panel
          title="Try the F-12 scenario"
          subtitle="Synthetic example prompts"
        >
          {STARTERS.map((q) => (
            <button
              className="prompt-button"
              key={q}
              disabled={busy}
              onClick={() => {
                setQuestion(q)
                setTab('chat')
                setError('')
              }}
            >
              {q}
              <ArrowUpRight size={16} />
            </button>
          ))}
        </Panel>
      </div>
      {tab === 'chat' &&
        (result ? (
          <Answer result={result} />
        ) : (
          !busy && (
            <Panel>
              <Empty
                icon={Bot}
                title="No assistant response yet"
                description="Submit a question to retrieve actual backend evidence."
              />
            </Panel>
          )
        ))}
      {tab === 'retrieval' && retrieval && (
        <Panel title="Source results">
          {(retrieval.review_required || retrieval.conflict) && (
            <Notice>
              Sources require review due to stale, conflicting or untrusted
              evidence.
            </Notice>
          )}
          <Citations evidence={retrieval.results} />
        </Panel>
      )}
      {tab === 'upload' && upload && (
        <Panel title="Ingestion response">
          <p>
            {upload.chunks} chunks returned by the server; trust status:{' '}
            {upload.trusted === true
              ? 'Trusted (verify with source owner)'
              : 'Untrusted'}
            .
          </p>
          <ul>
            {upload.citations?.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
          <Badge tone="warning">Not authorisation</Badge>
        </Panel>
      )}
    </>
  )
}

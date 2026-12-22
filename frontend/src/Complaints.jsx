import { useCallback, useState } from 'react'
import { Plus, Search as SearchIcon, ShieldAlert } from 'lucide-react'
import { api } from './api.js'
import { intakePayload } from './managementModel.js'
import { complaints, demoConsumer, draftMessage } from './fixtures.js'
import {
  COMPLAINT_TYPES,
  authorisedConfirmation,
  complaintStatus,
  complaintPayload,
  groupingDecision,
  searchRecords,
} from './model.js'
import {
  Badge,
  CollectionState,
  DataTable,
  Empty,
  ErrorText,
  EvidenceMeta,
  Head,
  Notice,
  Panel,
  Search,
  toneRisk,
  useCollection,
} from './ui.jsx'

const OWN_DEMO = complaints.filter((c) => c.id === 'C-101')
function ConsumerForm({ demo, onCreated }) {
  const [form, setForm] = useState({
    type: 'Low voltage',
    location: '',
    description: '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  function update(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }))
    setResult(null)
    setError('')
  }
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setResult(null)
    setError('')
    try {
      const payload = complaintPayload(form)
      if (demo) {
        setResult({ draft: true })
        return
      }
      const ticket = await api.submitComplaint(payload)
      setResult(ticket)
      onCreated()
      setForm({ type: 'Low voltage', location: '', description: '' })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Panel
      title="Register a complaint"
      subtitle={
        demo
          ? 'Practice the workflow on a synthetic account. No utility receives the draft.'
          : 'Report a service issue to the utility.'
      }
    >
      <form className="form" onSubmit={submit}>
        <label>
          Issue type
          <select
            value={form.type}
            onChange={(e) => update('type', e.target.value)}
          >
            {COMPLAINT_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Location
          <input
            required
            maxLength={200}
            placeholder="Village, street or landmark"
            value={form.location}
            onChange={(e) => update('location', e.target.value)}
          />
        </label>
        <label>
          Description
          <textarea
            required
            minLength={10}
            maxLength={1000}
            rows={4}
            value={form.description}
            onChange={(e) => update('description', e.target.value)}
            placeholder="Describe the issue and when you noticed it. Avoid including personal details."
          />
        </label>
        <div className="form-hint">
          For immediate electrical danger, use your utility's official emergency
          channel; do not touch damaged equipment.
        </div>
        <button className="btn primary" disabled={busy} type="submit">
          <Plus size={18} />
          {busy
            ? 'Submitting…'
            : demo
              ? 'Prepare demo draft'
              : 'Submit complaint'}
        </button>
        <ErrorText error={error} />
        {result && (
          <Notice
            tone="info"
            title={
              result.draft
                ? 'Draft prepared — not submitted'
                : 'Server returned a ticket'
            }
          >
            {result.draft ? (
              'This draft has no real ticket number. Sign in to an integrated service to submit.'
            ) : (
              <>
                Reference: <strong>{result.reference}</strong> · Status:{' '}
                {complaintStatus(result)}
              </>
            )}
          </Notice>
        )}
      </form>
    </Panel>
  )
}
function ConsumerComplaints({ demo, profile }) {
  const load = useCallback((signal) => api.complaints(true, signal), [])
  const state = useCollection({ demo, fixture: OWN_DEMO, load })
  const user = demo ? demoConsumer : profile
  return (
    <>
      <Head
        eyebrow="Consumer service"
        title="My complaints"
        description="Report an issue and track only your own service requests."
      />
      <div className="two-col consumer-grid">
        <ConsumerForm demo={demo} onCreated={state.refresh} />
        <div className="stack">
          <Panel title="Your service account">
            <dl className="details">
              <dt>Account</dt>
              <dd>{user?.display_name || 'Signed-in consumer'}</dd>
              <dt>Service number</dt>
              <dd>
                {user?.service_last4
                  ? '•••• ' + user.service_last4
                  : 'Not provided'}
              </dd>
              <dt>Service location</dt>
              <dd>{user?.village || 'Not provided'}</dd>
              <dt>Consumption</dt>
              <dd>
                {user?.consumption_kwh != null
                  ? user.consumption_kwh + ' kWh'
                  : 'Not available'}
              </dd>
            </dl>
            <Notice tone="info">
              Service status is unverified unless the authorised utility
              supplies confirmation.
            </Notice>
          </Panel>
          <Panel title="My complaint history">
            <CollectionState state={state}>
              {state.items.map((c) => (
                <article className="record" key={c.id || c.reference}>
                  <div className="split">
                    <strong>{c.reference || c.id}</strong>
                    <Badge>{complaintStatus(c)}</Badge>
                  </div>
                  <h3>{c.type}</h3>
                  <p>{c.location || c.village || 'Location not supplied'}</p>
                  <EvidenceMeta item={c} />
                </article>
              ))}
            </CollectionState>
          </Panel>
        </div>
      </div>
    </>
  )
}
function SupportDetail({ record, records, demo, role, refresh }) {
  const [draft, setDraft] = useState(demo ? draftMessage : '')
  const [draftLanguage, setDraftLanguage] = useState('en')
  const [draftEvidence, setDraftEvidence] = useState(null)
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState('')
  const [error, setError] = useState('')
  const [confirmationState, setConfirmationState] = useState('confirmed_outage')
  const [confirmationSource, setConfirmationSource] = useState('')
  const [confirmationEvidence, setConfirmationEvidence] = useState('')
  const [language, setLanguage] = useState('English')
  const localCandidates = records
    .filter((r) => r.id !== record.id)
    .map((other) => ({ other, ...groupingDecision(record, other) }))
  const candidates =
    !demo && Array.isArray(record.related)
      ? record.related.map((r) => ({
          other: {
            id: r.complaint_id,
            village: r.village,
            asset: r.transformer_id,
            feeder: r.feeder_id,
          },
          candidate: r.candidate_for_review === true && !r.conflicts?.length,
          reason: [
            r.possible_duplicate
              ? 'Possible duplicate — verify ownership/time'
              : null,
            r.similarity_score != null
              ? 'Language similarity ' +
                Math.round(r.similarity_score * 100) +
                '%'
              : null,
            r.similarity_method,
            r.conflicts?.join(', '),
            'No automatic merge',
          ]
            .filter(Boolean)
            .join(' · '),
        }))
      : localCandidates
  async function escalate() {
    if (!draft.trim()) {
      setError('Enter a review draft first.')
      return
    }
    setBusy(true)
    setError('')
    setOutcome('')
    try {
      if (demo) {
        setOutcome(
          'Draft prepared locally. No field request or communication sent.',
        )
        return
      }
      await api.escalate(record.id, draft)
      setOutcome(
        'Server accepted the review request. Check the review queue for confirmation.',
      )
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function prepareDraft() {
    setBusy(true); setError(''); setOutcome('')
    try {
      if (demo) { setDraft(draftMessage); return }
      const generated = await api.draftUpdate(record.id, draftLanguage)
      setDraft(generated.draft)
      setDraftEvidence(generated)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  async function confirm() {
    if (!confirmationSource.trim() || !confirmationEvidence.trim()) {
      setError('Provide an evidence reference and confirmation source.')
      return
    }
    setBusy(true)
    setError('')
    setOutcome('')
    try {
      if (demo) {
        setOutcome('Local draft only — no service state was confirmed.')
        return
      }
      await api.confirmComplaint(record.id, {
        state: confirmationState,
        confirmation_source: confirmationSource.trim(),
        evidence_refs: [confirmationEvidence.trim()],
        evidence_verified: true,
      })
      setOutcome('Authorized evidence recorded. No public message was sent.')
      setConfirmationSource('')
      setConfirmationEvidence('')
      refresh()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="stack">
      <Panel
        title={record.id + ' · ' + record.type}
        subtitle="Complaint details"
        action={
          <Badge tone={toneRisk(record.priority)}>
            {record.priority || 'Unknown'} priority
          </Badge>
        }
      >
        <div className="details-grid">
          <div>
            <span>Status</span>
            <strong>{complaintStatus(record)}</strong>
          </div>
          <div>
            <span>Consumer</span>
            <strong>{record.masked_name || 'Masked consumer'}</strong>
          </div>
          <div>
            <span>Service</span>
            <strong>
              {record.service_last4
                ? '•••• ' + record.service_last4
                : 'Not supplied'}
            </strong>
          </div>
          <div>
            <span>Location</span>
            <strong>
              {[record.village, record.street].filter(Boolean).join(' · ') ||
                record.location ||
                'Unknown'}
            </strong>
          </div>
          <div>
            <span>Landmark</span>
            <strong>{record.landmark || 'Not supplied'}</strong>
          </div>
          <div>
            <span>Mapped assets</span>
            <strong>
              {record.feeder || 'Unknown'} / {record.asset || 'Unknown'}
            </strong>
          </div>
        </div>
        <p className="description-quote">
          {record.description || 'Description unavailable'}
        </p>
        <EvidenceMeta item={record} />
        <Notice title="Service status requires verification">
          {authorisedConfirmation(record)
            ? 'Authorised evidence: ' + record.confirmation_source
            : 'No authorised outage or restoration confirmation supplied.'}
        </Notice>
      </Panel>
      {['admin', 'manager', 'engineer'].includes(role) && (
        <Panel title="Authorized service confirmation" subtitle="Requires verified evidence; never sends a public message">
          <div className="form">
            <label>
              Confirmation state
              <select value={confirmationState} onChange={(e) => setConfirmationState(e.target.value)}>
                <option value="confirmed_outage">Confirmed outage</option>
                <option value="confirmed_restoration">Confirmed restoration</option>
                <option value="authorized_confirmed">Authorized service state</option>
              </select>
            </label>
            <label>
              Evidence reference
              <input maxLength={160} value={confirmationEvidence} onChange={(e) => setConfirmationEvidence(e.target.value)} placeholder="FE-12 or an authorized evidence ID" />
            </label>
            <label>
              Confirmation source
              <input maxLength={300} value={confirmationSource} onChange={(e) => setConfirmationSource(e.target.value)} placeholder="Authorized field inspection or verified record" />
            </label>
            <button className="btn secondary" disabled={busy} onClick={confirm}>
              {demo ? 'Prepare confirmation draft' : 'Record authorized confirmation'}
            </button>
          </div>
        </Panel>
      )}
      <Panel
        title="Related complaint evidence"
        subtitle="Review candidates only — nothing is merged automatically"
      >
        {candidates.length ? (
          candidates.map((c) => (
            <article className="record" key={c.other.id}>
              <div className="split">
                <strong>
                  {c.other.id} · {c.other.village || 'Unknown village'}
                </strong>
                <Badge tone={c.candidate ? 'warning' : 'neutral'}>
                  {c.candidate ? 'Review candidate' : 'Keep separate'}
                </Badge>
              </div>
              <p>{c.reason}</p>
              <p className="subtle">
                {c.other.asset || 'Unknown asset'} ·{' '}
                {c.other.feeder || 'Unknown feeder'} ·{' '}
                {c.other.landmark || 'No landmark'}
              </p>
            </article>
          ))
        ) : (
          <Empty
            title="No related records available"
            description="Search for other complaints to compare asset and location evidence."
          />
        )}
      </Panel>
      {record.priority_detail && (
        <Panel title="Priority evidence">
          <dl className="details">
            <dt>Distinct reporting services</dt>
            <dd>
              {record.priority_detail.distinct_reported_services ?? 'Unknown'}
            </dd>
            <dt>Confirmed affected services</dt>
            <dd>
              {record.priority_detail.confirmed_affected_services ?? 'Unknown'}
            </dd>
            <dt>Evidenced duration (hours)</dt>
            <dd>
              {record.priority_detail.evidenced_duration_hours ?? 'Unknown'}
            </dd>
            <dt>Critical service impact report</dt>
            <dd>
              {record.priority_detail.reported_critical_service
                ? 'Yes'
                : 'Not reported'}
            </dd>
            <dt>Review score</dt>
            <dd>{record.priority_detail.score ?? 'Unknown'}</dd>
          </dl>
        </Panel>
      )}
      <Panel title="Field & maintenance evidence">
        {demo ? (
          <>
            <Notice title="Conflicting field note">
              FE-12 references T-09; F-12 / Village A reports map to T-04.
              Neither report establishes a confirmed outage.
            </Notice>
            <p>
              Planned maintenance covers Village A only. Village B remains
              outside that coverage.
            </p>
          </>
        ) : (
          <p>{record.field_evidence || 'Field evidence not supplied.'}</p>
        )}
      </Panel>
      <Panel
        title="Consumer update draft"
        subtitle="Review required · public sending is not supported"
      >
        <div className="form">
          <label>Draft language<select value={draftLanguage} onChange={(e) => setDraftLanguage(e.target.value)}><option value="en">English</option><option value="te">Simple Telugu</option></select></label>
          <button className="btn secondary" disabled={busy} onClick={prepareDraft}>Prepare cautious draft</button>
        </div>
        <label className="form">
          Draft language
          <select
            value={language}
            onChange={(e) => {
              setLanguage(e.target.value)
              setOutcome('')
              setDraft(
                e.target.value === 'Telugu'
                  ? 'మార్కెట్ దగ్గర తక్కువ వోల్టేజ్ ఫిర్యాదులను పరిశీలిస్తున్నాము. సరఫరా స్థితి ఇంకా నిర్ధారించబడలేదు. అధికారిక క్షేత్ర పరిశీలన అవసరం.'
                  : demo
                    ? draftMessage
                    : 'We are reviewing your report. The affected asset and supply status have not been verified. Authorised field confirmation is required.',
              )
            }}
          >
            <option>English</option>
            <option>Telugu</option>
          </select>
        </label>
        <label className="form">
          <span>Draft text</span>
          <textarea
            rows={5}
            maxLength={1500}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              setOutcome('')
            }}
            placeholder="Enter a cautious update based on cited evidence. Do not assert an unverified outage or restoration."
          />
        </label>
        <EvidenceMeta item={record} />
        {draftEvidence && <p className="subtle">Draft sources: {draftEvidence.evidence_refs.join(', ')} · Last verified: {draftEvidence.last_verified_at || 'Not verified'} · Staff review required</p>}
        <button className="btn primary" disabled={busy || !draft.trim()} onClick={escalate}>
          <ShieldAlert size={17} />
          {busy
            ? 'Requesting…'
            : demo
              ? 'Prepare escalation draft'
              : 'Request authorised review'}
        </button>
        <ErrorText error={error} />
        {outcome && <Notice tone="info">{outcome}</Notice>}
      </Panel>
    </div>
  )
}
export default function Complaints({ demo, role, profile }) {
  if (role === 'consumer') return <ConsumerComplaints demo={demo} profile={profile} />
  return <SupportComplaints demo={demo} role={role} />
}
function SupportComplaints({ demo, role }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [selected, setSelected] = useState('C-101')
  const load = useCallback(
    (signal) => api.complaints(false, signal, query.trim()),
    [query],
  )
  const state = useCollection({ demo, fixture: complaints, load })
  const filtered = (
    demo
      ? searchRecords(state.items, query, [
          'id',
          'service_last4',
          'name',
          'masked_name',
          'village',
          'street',
          'landmark',
          'type',
          'asset',
          'feeder',
        ])
      : state.items
  ).filter((c) => filter === 'All' || c.priority === filter)
  const record = filtered.find((c) => c.id === selected) || filtered[0]
  const cols = [
    {
      key: 'id',
      title: 'Ticket',
      render: (r) => (
        <button
          className="text-button"
          onClick={() => setSelected(r.id)}
          aria-pressed={record?.id === r.id}
        >
          {r.id}
        </button>
      ),
    },
    { key: 'type', title: 'Issue' },
    { key: 'village', title: 'Village' },
    {
      key: 'priority',
      title: 'Priority',
      render: (r) => (
        <Badge tone={toneRisk(r.priority)}>{r.priority || 'Unknown'}</Badge>
      ),
    },
    {
      key: 'status',
      title: 'Status',
      render: (r) => <Badge>{complaintStatus(r)}</Badge>,
    },
  ]
  return (
    <>
      <Head
        eyebrow="Consumer operations"
        title="Complaint intelligence"
        description="Search service requests, compare mapped asset evidence, and prepare cautious updates."
      />
      {demo && (
        <Notice tone="info">
          <strong>F-12 scenario:</strong> 26 reported low-voltage complaints
          across two villages. The illustrative sample tickets below are not the
          complete set; the number of actually affected consumers is unknown.
        </Notice>
      )}
      <StaffIntake demo={demo} refresh={state.refresh} />
      <Panel
        title="Complaint queue"
        subtitle={
          demo
            ? 'Synthetic sample · search by masked service suffix, village, street or landmark'
            : 'Server-authorised complaint search'
        }
        action={
          <Search
            value={query}
            onChange={setQuery}
            label="Search service number, masked name, village, street or landmark"
            placeholder="Search service, village, landmark…"
          />
        }
      >
        <div className="filter-row">
          <label>
            Priority{' '}
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option>All</option>
              <option>High</option>
              <option>Medium</option>
              <option>Low</option>
            </select>
          </label>
          <span className="subtle">{filtered.length} displayed</span>
        </div>
        <CollectionState state={state}>
          <DataTable columns={cols} rows={filtered} />
        </CollectionState>
      </Panel>
      {record ? (
        <SupportDetail key={record.id} record={record} records={state.items} demo={demo} role={role} refresh={state.refresh} />
      ) : (
        !state.loading &&
        !state.error && (
          <Empty icon={SearchIcon} title="Select a complaint to review" />
        )
      )}
    </>
  )
}

function StaffIntake({ demo, refresh }) {
  const [open, setOpen] = useState(false),
    [form, setForm] = useState({
      service: '',
      type: 'Low voltage',
      village: '',
      landmark: '',
      feeder: '',
      transformer: '',
      description: '',
      reported: '',
      urgent: false,
    })
  const [message, setMessage] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  function change(key, value) {
    setForm((f) => ({ ...f, [key]: value }))
    setError('')
    setMessage('')
  }
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const body = intakePayload(form)
      if (demo) {
        setMessage('Local complaint intake draft validated; no ticket issued.')
        return
      }
      const record = await api.staffComplaint(body)
      if (!record?.id)
        throw new Error('No reference returned; check queue before retrying.')
      setMessage(
        'Server registered ' +
          record.id +
          '; service status requires verification.',
      )
      refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Panel
      title="Incoming & urgent reports"
      action={
        <button className="btn secondary" onClick={() => setOpen((v) => !v)}>
          {open ? 'Close intake' : 'Record incoming complaint'}
        </button>
      }
    >
      {open && (
        <form className="form" onSubmit={submit}>
          <div className="two-col">
            <label>
              Service number
              <input
                required
                maxLength={80}
                value={form.service}
                onChange={(e) => change('service', e.target.value)}
              />
            </label>
            <label>
              Issue type
              <select
                value={form.type}
                onChange={(e) => change('type', e.target.value)}
              >
                {COMPLAINT_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Reported village
              <input
                required
                maxLength={160}
                value={form.village}
                onChange={(e) => change('village', e.target.value)}
              />
            </label>
            <label>
              Landmark
              <input
                maxLength={160}
                value={form.landmark}
                onChange={(e) => change('landmark', e.target.value)}
              />
            </label>
            <label>
              Reported feeder (optional)
              <input
                value={form.feeder}
                onChange={(e) => change('feeder', e.target.value)}
              />
            </label>
            <label>
              Reported transformer (optional)
              <input
                value={form.transformer}
                onChange={(e) => change('transformer', e.target.value)}
              />
            </label>
            <label>
              Time reported
              <input
                required
                type="datetime-local"
                value={form.reported}
                onChange={(e) => change('reported', e.target.value)}
              />
            </label>
            <label>
              Priority flag
              <select
                value={String(form.urgent)}
                onChange={(e) => change('urgent', e.target.value === 'true')}
              >
                <option value="false">Standard report</option>
                <option value="true">Urgent report</option>
              </select>
            </label>
          </div>
          <label>
            Complaint details
            <textarea
              required
              minLength={10}
              maxLength={3000}
              value={form.description}
              onChange={(e) => change('description', e.target.value)}
            />
          </label>
          <Notice>
            Reported asset/location claims are not verified. Use official
            emergency channels for immediate hazards; never recommend unsafe
            field actions.
          </Notice>
          <button className="btn primary" disabled={busy}>
            {demo ? 'Prepare intake draft' : 'Register reported complaint'}
          </button>
          <ErrorText error={error} />
          {message && <Notice tone="info">{message}</Notice>}
        </form>
      )}
    </Panel>
  )
}

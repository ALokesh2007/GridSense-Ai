import { useCallback, useState } from 'react'
import { api } from './api.js'
import ServiceStatus from './ServiceStatus.jsx'
import { demoRolePermissions } from './fixtures.js'
import { tasks, reviews } from './fixtures.js'
import {
  Badge,
  CollectionState,
  DataTable,
  ErrorText,
  EvidenceMeta,
  Head,
  Notice,
  Panel,
  Search,
  toneRisk,
  useCollection,
} from './ui.jsx'
import { fmtTime, searchRecords } from './model.js'
import { fileDraft } from './managementModel.js'
const NO_RECORDS = []
function TaskDetail({ task, demo, refresh, canWrite, canConfirm }) {
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('In progress')
  const [confirmationState, setConfirmationState] = useState('confirmed_outage')
  const [confirmationSource, setConfirmationSource] = useState('')
  const [confirmationEvidence, setConfirmationEvidence] = useState('')
  const [photo, setPhoto] = useState(null)
  async function send(kind) {
    setPending(true)
    setError('')
    setMessage('')
    try {
      if (demo) {
        setMessage(
          'Local draft only — no evidence was submitted or task status changed.',
        )
        return
      }
      if (kind === 'note') await api.note(task.id, note.trim())
      else if (kind === 'status') await api.taskStatus(task.id, status)
      else {
        if (!confirmationSource.trim() || !confirmationEvidence.trim()) {
          setError('Provide an evidence reference and confirmation source.')
          return
        }
        await api.confirmTask(task.id, {
          state: confirmationState,
          confirmation_source: confirmationSource.trim(),
          evidence_refs: [confirmationEvidence.trim()],
          evidence_verified: true,
        })
      }
      setMessage('Server accepted the request; refreshed task records are authoritative.')
      setNote('')
      setConfirmationSource('')
      setConfirmationEvidence('')
      refresh()
    } catch (e) {
      setError(e.message)
    } finally {
      setPending(false)
    }
  }
  return (
    <Panel
      title={task.title}
      subtitle={task.id + ' · ' + (task.asset || 'Unknown asset')}
      action={
        <Badge tone={toneRisk(task.urgency)}>
          {task.urgency || 'Unknown'} urgency
        </Badge>
      }
    >
      <dl className="details">
        <dt>Location</dt>
        <dd>{task.location || 'Unknown'}</dd>
        <dt>Required skills</dt>
        <dd>{task.skills || 'Not supplied'}</dd>
        <dt>Work status</dt>
        <dd>{task.status || 'Unknown'}</dd>
        <dt>Assigned technician</dt>
        <dd>{task.assignee_masked || 'Not assigned / unknown'}</dd>
      </dl>
      <h3>Supporting evidence</h3>
      <p>{task.evidence || 'No supporting evidence supplied.'}</p>
      <EvidenceMeta item={task} />
      <Notice>
        Field notes are observations, not authorised confirmation of a fault or
        restoration.
      </Notice>
      {canWrite && (
        <div className="form">
          <label>
            Field observation
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              maxLength={1500}
              placeholder="Record observations, including which transformer was inspected."
            />
          </label>
          <button
            className="btn primary"
            disabled={pending || !note.trim()}
            onClick={() => send('note')}
          >
            {demo ? 'Prepare field note draft' : 'Submit observation'}
          </button>
          <label>
            Inspection photograph (local draft)
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                setError('')
                setPhoto(null)
                if (e.target.files?.[0])
                  try {
                    setPhoto(fileDraft(e.target.files[0]))
                  } catch (err) {
                    setError(err.message)
                  }
              }}
            />
          </label>
          {photo && (
            <Notice tone="info">
              {photo.name} · {Math.ceil(photo.size / 1024)} KB. Photo metadata
              is in this local draft only. The inspected backend does not
              provide a photograph-upload endpoint; do not upload real consumer
              images.
            </Notice>
          )}
          <label>
            Requested work status
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option>In progress</option>
              <option>Inspection complete</option>
              <option>Blocked</option>
            </select>
          </label>
          <button
            className="btn secondary"
            disabled={pending}
            onClick={() => send('status')}
          >
            {demo ? 'Prepare status draft' : 'Request task status update'}
          </button>
        </div>
      )}
      {canConfirm && (
        <div className="form">
          <Notice title="Authorized confirmation only">
            This records verified evidence and does not dispatch a crew, switch equipment, or send a public message.
          </Notice>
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
          <button className="btn secondary" disabled={pending} onClick={() => send('confirm')}>
            {demo ? 'Prepare confirmation draft' : 'Record authorized confirmation'}
          </button>
        </div>
      )}
      <ErrorText error={error} />
      {message && <Notice tone="info">{message}</Notice>}
      <h3>Work history</h3>
      {task.history?.length ? (
        <ul className="evidence-list">
          {task.history.map((h, i) => (
            <li key={i}>
              {fmtTime(h.at)} · {h.status} · {h.note}
            </li>
          ))}
        </ul>
      ) : (
        <p className="subtle">No work history supplied.</p>
      )}
    </Panel>
  )
}
export function Field({ demo, role }) {
  const load = useCallback((signal) => api.tasks(role === 'technician', signal), [role])
  const loadPlan = useCallback((signal) => api.fieldPlan(signal), [])
  const state = useCollection({ demo, fixture: tasks, load })
  const plan = useCollection({ demo, fixture: NO_RECORDS, load: loadPlan })
  const [selected, setSelected] = useState('INS-F12')
  const [query, setQuery] = useState('')
  const rows = searchRecords(state.items, query, [
    'id',
    'title',
    'asset',
    'location',
    'status',
  ])
  const task = rows.find((t) => t.id === selected) || rows[0]
  return (
    <>
      <Head
        eyebrow="Field operations"
        title={
          role === 'technician'
            ? 'My inspection workspace'
            : 'Field work & inspections'
        }
        description={
          role === 'technician'
            ? 'Review assigned tasks and submit observations for authorised verification.'
            : 'Review proposed and assigned inspection work; dispatch requires authorisation.'
        }
      />
      {demo && (
        <Notice tone="info">
          Example proposed inspection, not an assignment. Crew availability and
          capacity are not supplied.
        </Notice>
      )}
      {!demo && role !== 'technician' && <Panel title="Inspection and crew review plan" subtitle="Synthetic availability snapshot · draft only · no assignment or dispatch">
        <CollectionState state={plan} empty="No ranked inspection work returned">
          {plan.items.map((item, index) => <article className="record" key={item.task_id}>
            <strong>{index + 1}. {item.task_id} · {item.asset_id} · {item.urgency}</strong>
            <p>{item.location} · Required skill: {item.required_skill}</p>
            <p>Suggested crew: {item.suggested_crew_id || 'None available'} · {item.crew_availability} · Base: {item.crew_base_village || 'Unknown'}</p>
            <p className="subtle">Sources: {item.evidence_refs.join(', ')} · Staff must verify availability and approve any assignment.</p>
          </article>)}
        </CollectionState>
      </Panel>}
      <Panel
        title="Inspection queue"
        action={
          <Search
            value={query}
            onChange={setQuery}
            placeholder="Search inspection or asset"
          />
        }
      >
        <CollectionState state={state}>
          <DataTable
            columns={[
              {
                key: 'id',
                title: 'Reference',
                render: (t) => (
                  <button
                    className="text-button"
                    onClick={() => setSelected(t.id)}
                  >
                    {t.id}
                  </button>
                ),
              },
              { key: 'asset', title: 'Asset' },
              { key: 'location', title: 'Location' },
              {
                key: 'urgency',
                title: 'Urgency',
                render: (t) => (
                  <Badge tone={toneRisk(t.urgency)}>
                    {t.urgency || 'Unknown'}
                  </Badge>
                ),
              },
              { key: 'status', title: 'Status' },
            ]}
            rows={rows}
          />
        </CollectionState>
      </Panel>
      {task && (
        <TaskDetail
          key={task.id}
          task={task}
          demo={demo}
          refresh={state.refresh}
          canWrite={role === 'technician'}
          canConfirm={!demo && ['admin', 'manager', 'engineer'].includes(role)}
        />
      )}
    </>
  )
}
export function Approvals({ demo }) {
  const load = useCallback((signal) => api.reviews(signal), [])
  const state = useCollection({ demo, fixture: reviews, load })
  const [busy, setBusy] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  async function decide(item, decision) {
    setBusy(item.id)
    setMessage('')
    setError('')
    try {
      if (demo) {
        setMessage(
          'Demonstration only. No approval or field dispatch was performed.',
        )
        return
      }
      await api.review(item.id, decision)
      setMessage(
        'Server accepted the review request. Recheck the queue for authoritative status.',
      )
      state.refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(null)
    }
  }
  return (
    <>
      <Head
        eyebrow="Management"
        title="Authorised review queue"
        description="Assess evidence and impact before making staff decisions. No automatic dispatch or messaging."
      />
      <ErrorText error={error} />
      {message && <Notice tone="info">{message}</Notice>}
      <Panel title="Pending recommendations">
        <CollectionState state={state}>
          {state.items.map((item) => (
            <article className="review-card" key={item.id}>
              <div className="split">
                <h3>{item.title}</h3>
                <Badge tone="warning">{item.status || 'Unknown'}</Badge>
              </div>
              <p>
                <strong>Impact:</strong> {item.impact || 'Unknown'}
              </p>
              <p>
                <strong>Evidence:</strong> {item.evidence || 'Not supplied'}
              </p>
              <EvidenceMeta item={item} />
              <div className="actions">
                <button
                  className="btn secondary"
                  disabled={busy !== null}
                  onClick={() => decide(item, 'request_evidence')}
                >
                  Request further evidence
                </button>
                <button
                  className="btn primary"
                  disabled={busy !== null}
                  onClick={() => decide(item, 'approve_review')}
                >
                  {demo ? 'Preview approval' : 'Approve recommendation'}
                </button>
              </div>
            </article>
          ))}
        </CollectionState>
      </Panel>
    </>
  )
}
export function Audit({ demo }) {
  const auditLoad = useCallback((signal) => api.audit(signal), [])
  const usersLoad = useCallback((signal) => api.users(signal), [])
  const audit = useCollection({ demo, fixture: NO_RECORDS, load: auditLoad })
  const users = useCollection({ demo, fixture: NO_RECORDS, load: usersLoad })
  const configLoad = useCallback(
    async (signal) => [await api.config(signal)],
    [],
  )
  const config = useCollection({ demo, fixture: NO_RECORDS, load: configLoad })
  return (
    <>
      <Head
        eyebrow="Administration"
        title="System & audit"
        description="Review server-authorised account roles, settings and operational event history."
      />
      <Notice tone="info">
        Role visibility is not an authorisation boundary. The backend must
        enforce each privileged action. No account changes are supported without
        an agreed contract.
      </Notice>
      <Panel title="Role and permission matrix" subtitle="Demonstration of intended server-enforced access">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Function</th><th>Admin</th><th>Manager</th><th>Engineer</th><th>Technician</th><th>Support</th><th>Consumer</th></tr></thead>
            <tbody>{demoRolePermissions.map((row) => <tr key={row.function}>
              <td><strong>{row.function}</strong></td>
              {['admin', 'manager', 'engineer', 'technician', 'support', 'consumer'].map((role) => <td key={role}>{row[role]}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
        <p className="subtle">The matrix is explanatory UI. The authenticated backend must reject a request even if a user reaches a hidden route.</p>
      </Panel>
      <div className="two-col">
        {demo ? <Panel title="Service status" subtitle="Illustrative demo readiness; not a live probe">
          <div className="status-list">
            <div><span className="status-dot success" /><strong>Frontend</strong><span>Available</span></div>
            <div><span className="status-dot success" /><strong>RAG and three agents</strong><span>Local fallback ready</span></div>
            <div><span className="status-dot success" /><strong>ML/data</strong><span>Synthetic fixture ready</span></div>
            <div><span className="status-dot warning" /><strong>Operations auth</strong><span>Host integration required</span></div>
          </div>
        </Panel> : <ServiceStatus/>}
        <Panel title="Data quality watchlist" subtitle="Items requiring human review">
          <ul className="evidence-list">
            <li>Stale operating-limit version is retained for conflict detection.</li>
            <li>F-12 synthetic stress scenario reaches 108%; see Network for the calculated uncertainty.</li>
            <li>FE-12 references T-09/F-08, not F-12/T-04.</li>
            <li>Complaint wording similarity does not prove a shared fault.</li>
          </ul>
        </Panel>
      </div>
      <Panel title="Users & roles">
        <CollectionState
          state={users}
          empty="No authorised user records supplied"
        >
          <DataTable
            columns={[
              { key: 'id', title: 'User ID' },
              { key: 'masked_name', title: 'Name' },
              { key: 'role', title: 'Role' },
              { key: 'status', title: 'Status' },
            ]}
            rows={users.items}
          />
        </CollectionState>
      </Panel>
      <Panel title="Audit history">
        <CollectionState state={audit} empty="Audit history unavailable">
          <DataTable
            columns={[
              { key: 'at', title: 'Timestamp', render: (e) => fmtTime(e.at) },
              { key: 'actor_id', title: 'Actor' },
              { key: 'action', title: 'Event' },
              { key: 'outcome', title: 'Outcome' },
            ]}
            rows={audit.items}
          />
        </CollectionState>
      </Panel>
      <Panel title="Integration settings">
        <CollectionState
          state={config}
          empty="No server configuration in local demo"
        >
          <dl className="details">
            {Object.entries(config.items[0] || {}).map(([key, val]) => (
              <div key={key} className="detail-entry">
                <dt>{key.replaceAll('_', ' ')}</dt>
                <dd>{String(val)}</dd>
              </div>
            ))}
          </dl>
        </CollectionState>
      </Panel>
    </>
  )
}

import { useCallback, useState } from 'react'
import { api } from './api.js'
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
function TaskDetail({ task, demo, refresh, canWrite }) {
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('In progress')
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
      else await api.taskStatus(task.id, status)
      setMessage(
        'Server accepted the request; refreshed task records are authoritative.',
      )
      setNote('')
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
  const load = useCallback(
    (signal) => api.tasks(role === 'technician', signal),
    [role],
  )
  const state = useCollection({ demo, fixture: tasks, load })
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

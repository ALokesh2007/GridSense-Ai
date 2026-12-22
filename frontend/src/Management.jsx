import { useCallback, useState } from 'react'
import { api } from './api.js'
import {
  Badge,
  CollectionState,
  DataTable,
  ErrorText,
  Head,
  Metric,
  Notice,
  Panel,
  Search,
  useCollection,
} from './ui.jsx'
import { ROLES, normalizeRole, fmtTime, searchRecords } from './model.js'
import {
  SERVER_ROLES,
  maintenancePayload,
  parseSample,
} from './managementModel.js'
import registry from './demoRegistry.json'
import { demoNetwork, complaints, demoConsumer } from './fixtures.js'

const STAFF = Object.entries(ROLES)
  .filter(([r]) => r !== 'consumer')
  .map(([r, label], i) => ({
    username: 'demo-' + r,
    role: SERVER_ROLES[r],
    active: true,
    department:
      i < 3
        ? 'Network operations'
        : i === 3
          ? 'Field services'
          : 'Consumer services',
    label,
  }))
const CREWS = [
  {
    id: 'CR-01',
    technician_username: 'demo-technician',
    location: 'Village A',
    skills: 'Transformer inspection; voltage observation',
    available_for_review: false,
    stale: true,
    current_assignments: [],
  },
  {
    id: 'CR-02',
    technician_username: 'demo-technician-2',
    location: 'Village B',
    skills: 'Meter inspection',
    available_for_review: false,
    stale: true,
    current_assignments: [],
  },
]
const PLANS = [
  {
    id: 'MNT-F12',
    asset_id: 'T-04',
    village: 'Village A',
    status: 'PLANNED',
    description:
      'Planned maintenance covers Village A only; not evidence of an outage.',
    verification: 'PLANNED_NOT_EXECUTED',
  },
]
const QUEUE = [
  {
    complaint_id: 'C-101',
    status: 'REVIEW_ONLY',
    priority: {
      distinct_reported_services: 2,
      confirmed_affected_services: 0,
      reported_critical_service: false,
      evidenced_duration_hours: null,
      crew_candidates: CREWS,
      conflicting_field_evidence: true,
    },
  },
]
const EMPTY = []
function useRecord(demo, fixture, load) {
  const adapt = useCallback(async (signal) => [await load(signal)], [load])
  const state = useCollection({ demo, fixture, load: adapt })
  return { ...state, value: state.items[0] }
}
function roleLabel(role) {
  return ROLES[normalizeRole(role)] || role
}
function field(label, value) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value ?? 'Not supplied'}</dd>
    </>
  )
}
function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('')
  async function run(fn) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      setMessage(await fn())
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, message, run }
}
function Feedback({ action }) {
  return (
    <>
      <ErrorText error={action.error} />
      {action.message && <Notice tone="info">{action.message}</Notice>}
    </>
  )
}

function StaffForm({ demo, refresh }) {
  const [form, setForm] = useState({
    username: '',
    password: '',
    role: 'ENGINEER',
    service_id: '',
  })
  const action = useAction()
  function update(key, value) {
    setForm((f) => ({ ...f, [key]: value }))
  }
  return (
    <Panel
      title="Provision a synthetic account"
      subtitle="Administrator only. Consumer accounts require an existing service record."
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          action.run(async () => {
            if (demo) {
              update('password', '')
              return 'Local registration draft validated. No account created.'
            }
            await api.createUser({
              username: form.username,
              password: form.password,
              role: form.role,
              service_id: form.role === 'CONSUMER' ? form.service_id : null,
            })
            setForm({
              username: '',
              password: '',
              role: 'ENGINEER',
              service_id: '',
            })
            refresh()
            return 'Server created the synthetic account.'
          })
        }}
      >
        <label>
          Username
          <input
            required
            pattern="[a-zA-Z0-9_.-]{1,64}"
            value={form.username}
            onChange={(e) => update('username', e.target.value)}
          />
        </label>
        <label>
          Temporary password
          <input
            required
            type="password"
            minLength={12}
            maxLength={256}
            autoComplete="new-password"
            value={form.password}
            onChange={(e) => update('password', e.target.value)}
          />
        </label>
        <label>
          Role
          <select
            value={form.role}
            onChange={(e) => update('role', e.target.value)}
          >
            {Object.entries(SERVER_ROLES).map(([r, v]) => (
              <option key={v} value={v}>
                {ROLES[r]}
              </option>
            ))}
          </select>
        </label>
        {form.role === 'CONSUMER' && (
          <label>
            Existing synthetic service number
            <input
              required
              value={form.service_id}
              onChange={(e) => update('service_id', e.target.value)}
            />
          </label>
        )}
        <button className="btn primary" disabled={action.busy}>
          {demo ? 'Validate account draft' : 'Create demo account'}
        </button>
        <Feedback action={action} />
      </form>
    </Panel>
  )
}
function StaffEditor({ user, demo, refresh, profile }) {
  const [role, setRole] = useState(user.role),
    [active, setActive] = useState(user.active)
  const action = useAction()
  if (user.username === profile?.id || user.role === 'CONSUMER') return null
  return (
    <Panel
      title={'Manage ' + user.username}
      subtitle="Only staff roles and active status can be changed."
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          action.run(async () => {
            if (demo) return 'Local staff-change draft only.'
            await api.updateStaff(user.username, { role, active })
            refresh()
            return 'Server updated staff permissions and revoked their old sessions.'
          })
        }}
      >
        <label>
          Staff role
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            {Object.entries(SERVER_ROLES)
              .filter(([r]) => r !== 'consumer')
              .map(([r, v]) => (
                <option key={v} value={v}>
                  {ROLES[r]}
                </option>
              ))}
          </select>
        </label>
        <label>
          Account status
          <select
            value={String(active)}
            onChange={(e) => setActive(e.target.value === 'true')}
          >
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </label>
        <button className="btn secondary" disabled={action.busy}>
          {demo ? 'Preview permission change' : 'Save staff change'}
        </button>
        <Feedback action={action} />
      </form>
    </Panel>
  )
}
function ServiceLookup({ demo }) {
  const [query, setQuery] = useState(''),
    [record, setRecord] = useState(null)
  const action = useAction()
  return (
    <Panel
      title="Consumer service lookup"
      subtitle="Shared views show only masked service information."
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          setRecord(null)
          action.run(async () => {
            if (demo) {
              const match = registry.services.find(
                (x) => x.service_id === query.trim(),
              )
              if (!match)
                throw new Error('Synthetic service not found. Try S-01-001.')
              setRecord({
                masked_name: 'Synthetic consumer',
                masked_service_id: '•••• ' + match.service_id.slice(-4),
                village: match.village,
                feeder_id: match.feeder_id,
                transformer_id: match.asset_id,
                service_type: match.category,
              })
            } else setRecord(await api.serviceDetail(query.trim()))
            return 'Record retrieved. No account details modified.'
          })
        }}
      >
        <label>
          Service number
          <input
            required
            maxLength={80}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="S-01-001"
          />
        </label>
        <button className="btn primary" disabled={action.busy}>
          Find service
        </button>
        <Feedback action={action} />
      </form>
      {record && (
        <dl className="details">
          {field('Consumer', record.masked_name)}
          {field('Service', record.masked_service_id)}
          {field('Village', record.village)}
          {field(
            'Feeder / transformer',
            [record.feeder_id, record.transformer_id]
              .filter(Boolean)
              .join(' / '),
          )}
          {field('Category', record.service_type)}
          {field(
            'Critical service',
            record.critical_service == null
              ? 'Unknown'
              : record.critical_service
                ? 'Yes'
                : 'No',
          )}
        </dl>
      )}
    </Panel>
  )
}
function CrewTable({ demo }) {
  const load = useCallback((s) => api.crews(s), []),
    state = useCollection({ demo, fixture: CREWS, load })
  return (
    <Panel
      title="Field crew roster"
      subtitle="Availability is only a candidate signal; verify stale records and competing jobs."
    >
      <CollectionState state={state}>
        <DataTable
          rows={state.items}
          columns={[
            { key: 'id', title: 'Crew' },
            { key: 'location', title: 'Location' },
            { key: 'skills', title: 'Skills' },
            {
              key: 'available_for_review',
              title: 'Availability',
              render: (r) => (
                <Badge tone={r.available_for_review ? 'success' : 'warning'}>
                  {r.available_for_review
                    ? 'Available for review'
                    : r.stale
                      ? 'Stale / verify'
                      : 'Unavailable / busy'}
                </Badge>
              ),
            },
            {
              key: 'current_assignments',
              title: 'Current jobs',
              render: (r) => r.current_assignments?.length ?? 'Unknown',
            },
          ]}
        />
      </CollectionState>
    </Panel>
  )
}
export function Directory({ demo, role, profile }) {
  const load = useCallback((s) => api.opsUsers(s), []),
    [query, setQuery] = useState(''),
    [selected, setSelected] = useState('')
  const state = useCollection({
    demo: demo || role !== 'admin',
    fixture: role === 'admin' ? STAFF : EMPTY,
    load,
  })
  const rows = searchRecords(state.items, query, [
    'username',
    'role',
    'department',
  ])
  const user = rows.find((u) => u.username === selected)
  return (
    <>
      <Head
        eyebrow="People & connections"
        title="People & service directory"
        description="Manage synthetic staff roles, inspect crew availability and find masked consumer service records."
      />
      {role === 'admin' && (
        <>
          <Panel
            title="Staff directory"
            action={
              <Search
                value={query}
                onChange={setQuery}
                placeholder="Search staff or department"
              />
            }
          >
            <CollectionState state={state}>
              <DataTable
                rows={rows}
                columns={[
                  {
                    key: 'username',
                    title: 'Account',
                    render: (r) => (
                      <button
                        className="text-button"
                        onClick={() => setSelected(r.username)}
                      >
                        {r.username}
                      </button>
                    ),
                  },
                  {
                    key: 'role',
                    title: 'Role',
                    render: (r) => roleLabel(r.role),
                  },
                  {
                    key: 'active',
                    title: 'Status',
                    render: (r) => (
                      <Badge tone={r.active ? 'success' : 'neutral'}>
                        {r.active ? 'Active' : 'Inactive'}
                      </Badge>
                    ),
                  },
                  { key: 'department', title: 'Department' },
                ]}
              />
            </CollectionState>
          </Panel>
          <div className="two-col">
            <StaffForm demo={demo} refresh={state.refresh} />
            {user ? (
              <StaffEditor
                key={user.username}
                user={user}
                demo={demo}
                refresh={state.refresh}
                profile={profile}
              />
            ) : (
              <Panel title="Staff permissions">
                <p>
                  Select a staff account to inspect or edit its role and status.
                </p>
              </Panel>
            )}
          </div>
        </>
      )}
      {['admin', 'manager'].includes(role) && <CrewTable demo={demo} />}
      <ServiceLookup demo={demo} />
      {role === 'manager' && (
        <Notice tone="info">
          Individual engineer personnel records require administrator access
          under the current backend contract. The crew roster is available to
          managers.
        </Notice>
      )}
    </>
  )
}
export function Service({ demo }) {
  const load = useCallback((s) => api.ownService(s), [])
  const state = useRecord(demo, SERVICE_FIXTURE, load)
  const svc = state.value
  const [readings, setReadings] = useState(null),
    action = useAction()
  return (
    <>
      <Head
        eyebrow="Consumer portal"
        title="My electricity connection"
        description="Review only your own synthetic service and recorded usage."
      />
      <Panel title="Connection information">
        <CollectionState state={state}>
          {svc && (
            <>
              <dl className="details">
                {field('Consumer', svc.name)}
                {field('Service number', svc.id)}
                {field('Village', svc.village)}
                {field('Feeder', svc.feeder_id)}
                {field('Transformer', svc.transformer_id)}
                {field('Service category', svc.service_type)}
                {field(
                  'Meter ID / tariff',
                  svc.meter_id ||
                    svc.tariff_category ||
                    'Not supplied by service register',
                )}
              </dl>
              <button
                className="btn secondary"
                disabled={action.busy}
                onClick={() =>
                  action.run(async () => {
                    if (demo) {
                      setReadings({ readings: [], usage_kwh: null })
                      return 'No measured usage supplied in this local fixture.'
                    }
                    setReadings(await api.meterReadings(svc.id))
                    return 'Meter observations retrieved.'
                  })
                }
              >
                View meter readings
              </button>
              <Feedback action={action} />
            </>
          )}
        </CollectionState>
      </Panel>
      {readings && (
        <Panel title="Recorded electricity usage">
          <Metric
            label="Usage in recorded period"
            value={
              readings.usage_kwh == null
                ? 'Unknown'
                : readings.usage_kwh + ' kWh'
            }
            detail="Synthetic observations; not a bill"
          />
          <DataTable
            rows={readings.readings || []}
            columns={[
              {
                key: 'observed_at',
                title: 'Observed time',
                render: (r) => fmtTime(r.observed_at),
              },
              { key: 'cumulative_kwh', title: 'Cumulative kWh' },
              { key: 'verification', title: 'Evidence' },
            ]}
          />
        </Panel>
      )}
      <Panel title="Service updates">
        <Notice>
          Supply status is not confirmed. Check your complaint history for an
          authorised field update; a maintenance plan or repair report is not
          proof of restoration.
        </Notice>
      </Panel>
    </>
  )
}
const SERVICE_FIXTURE = [
  {
    ...demoConsumer,
    id: 'S-DEMO-0101',
    name: demoConsumer.display_name,
    feeder_id: 'F-12',
    transformer_id: 'T-04',
    service_type: 'RESIDENTIAL',
  },
]
export function Maintenance({ demo, role }) {
  const load = useCallback((s) => api.maintenance(s), []),
    state = useCollection({ demo, fixture: PLANS, load })
  const [query, setQuery] = useState(''),
    [form, setForm] = useState({
      asset: 'T-04',
      village: 'Village A',
      starts: '',
      ends: '',
      description: '',
    })
  const action = useAction(),
    canPlan = ['admin', 'manager'].includes(role)
  function update(k, v) {
    setForm((f) => ({ ...f, [k]: v }))
  }
  return (
    <>
      <Head
        eyebrow="Distribution planning"
        title="Planned maintenance & shutdowns"
        description="Inspect exact asset and village coverage; plans never imply execution or restoration."
      />
      <Panel
        title="Maintenance register"
        action={
          <Search
            value={query}
            onChange={setQuery}
            placeholder="Search plan, village, asset"
          />
        }
      >
        <CollectionState state={state}>
          <DataTable
            rows={searchRecords(state.items, query, [
              'id',
              'asset_id',
              'village',
              'status',
            ])}
            columns={[
              { key: 'id', title: 'Notice' },
              { key: 'asset_id', title: 'Asset' },
              { key: 'village', title: 'Actual coverage' },
              {
                key: 'starts_at',
                title: 'Start',
                render: (r) => fmtTime(r.starts_at),
              },
              {
                key: 'ends_at',
                title: 'End',
                render: (r) => fmtTime(r.ends_at),
              },
              { key: 'status', title: 'Plan status' },
              { key: 'description', title: 'Scope' },
              ...(canPlan
                ? [
                    {
                      key: 'cancel',
                      title: 'Review action',
                      render: (r) =>
                        r.status === 'PLANNED' ? (
                          <button
                            className="btn secondary"
                            disabled={action.busy}
                            onClick={() =>
                              action.run(async () => {
                                if (demo)
                                  return 'Cancel request preview only; no plan modified.'
                                await api.cancelMaintenance(r.id)
                                state.refresh()
                                return 'Server cancelled the plan record; no equipment action.'
                              })
                            }
                          >
                            Cancel plan
                          </button>
                        ) : (
                          '—'
                        ),
                    },
                  ]
                : []),
            ]}
          />
        </CollectionState>
      </Panel>
      {canPlan && (
        <Panel title="Prepare maintenance plan">
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              action.run(async () => {
                const payload = maintenancePayload(form)
                if (demo)
                  return 'Validated local maintenance plan draft; not scheduled or executed.'
                await api.createMaintenance(payload)
                state.refresh()
                return 'Server saved a planned record only; no switching or public notice.'
              })
            }}
          >
            <div className="two-col">
              <label>
                Covered asset
                <input
                  required
                  value={form.asset}
                  onChange={(e) => update('asset', e.target.value)}
                />
              </label>
              <label>
                Covered village
                <input
                  required
                  value={form.village}
                  onChange={(e) => update('village', e.target.value)}
                />
              </label>
              <label>
                Start
                <input
                  type="datetime-local"
                  required
                  value={form.starts}
                  onChange={(e) => update('starts', e.target.value)}
                />
              </label>
              <label>
                End
                <input
                  type="datetime-local"
                  required
                  value={form.ends}
                  onChange={(e) => update('ends', e.target.value)}
                />
              </label>
            </div>
            <label>
              Reason and scope
              <textarea
                required
                maxLength={3000}
                value={form.description}
                onChange={(e) => update('description', e.target.value)}
              />
            </label>
            <button className="btn primary" disabled={action.busy}>
              {demo ? 'Validate plan draft' : 'Save authorised plan record'}
            </button>
          </form>
        </Panel>
      )}
      <Feedback action={action} />
      <Notice>
        F-12 scenario: Village A maintenance does not cover Village B. A T-09
        field note does not confirm T-04 inspection or restoration.
      </Notice>
    </>
  )
}
export function Workplan({ demo }) {
  const load = useCallback((s) => api.workQueue(s), []),
    state = useCollection({ demo, fixture: QUEUE, load })
  const action = useAction(),
    [selected, setSelected] = useState('')
  const row =
    state.items.find((r) => r.complaint_id === selected) || state.items[0]
  const p = row?.priority
  return (
    <>
      <Head
        eyebrow="Engineer workspace"
        title="Field inspection planning"
        description="Compare priorities, crew skills and evidence. A recommendation never dispatches a crew."
      />
      <Panel title="Prioritised complaint cases">
        <CollectionState state={state}>
          <DataTable
            rows={state.items}
            columns={[
              {
                key: 'complaint_id',
                title: 'Complaint',
                render: (r) => (
                  <button
                    className="text-button"
                    onClick={() => setSelected(r.complaint_id)}
                  >
                    {r.complaint_id}
                  </button>
                ),
              },
              { key: 'status', title: 'Evidence status' },
              {
                key: 'score',
                title: 'Review score',
                render: (r) => r.priority?.score ?? 'Not calculated',
              },
              {
                key: 'reported',
                title: 'Reported services',
                render: (r) =>
                  r.priority?.distinct_reported_services ?? 'Unknown',
              },
              {
                key: 'confirmed',
                title: 'Confirmed affected',
                render: (r) =>
                  r.priority?.confirmed_affected_services ?? 'Unknown',
              },
            ]}
          />
        </CollectionState>
      </Panel>
      {p && (
        <Panel title={'Case ' + row.complaint_id}>
          <dl className="details">
            {field(
              'Report count (distinct services)',
              p.distinct_reported_services,
            )}
            {field(
              'Critical service involved',
              p.reported_critical_service ? 'Yes' : 'No or unknown',
            )}
            {field('Evidenced duration (hours)', p.evidenced_duration_hours)}
            {field(
              'Conflicting evidence',
              p.conflicting_field_evidence
                ? 'Review needed'
                : 'No conflict reported',
            )}
          </dl>
          <h3>Candidate crews — verify before recommendation</h3>
          <DataTable
            rows={p.crew_candidates || []}
            columns={[
              {
                key: 'crew_id',
                title: 'Crew',
                render: (r) => r.crew_id || r.id,
              },
              { key: 'location', title: 'Location' },
              { key: 'skills', title: 'Skills' },
              {
                key: 'available',
                title: 'Availability',
                render: (r) =>
                  r.available ? 'Available for review' : 'Verify / unavailable',
              },
            ]}
          />
          <button
            className="btn primary"
            disabled={action.busy}
            onClick={() =>
              action.run(async () => {
                if (demo)
                  return 'Inspection recommendation draft: review T-04 asset mapping and confirm current crew availability; not assigned.'
                await api.inspectionDraft(row.complaint_id)
                return 'Inspection draft submitted to authorised review. No crew dispatched.'
              })
            }
          >
            Prepare inspection recommendation
          </button>
          <Feedback action={action} />
        </Panel>
      )}
      <CrewTable demo={demo} />
    </>
  )
}

const EVALUATION_GROUPS = [
  [
    'Demand',
    'Normal day; summer peak; sudden rise; holiday/event; missing history',
    'Forecast / baseline / uncertainty',
  ],
  [
    'Network risk',
    'Below, at and above capacity; repeated overload; transformer unavailable; shutdown; conflicting capacity',
    'Risk probability, timing and evidence',
  ],
  [
    'Complaints',
    'Telugu/English; Romanised Telugu; similar wording at different locations; wrong feeder; duplicates',
    'Candidate only with asset and location evidence',
  ],
  [
    'Fault evidence',
    'Confirmed outage; unverified low voltage; stale note; unverified repair; confirmed restoration',
    'Require current authorised verification',
  ],
  [
    'Prioritisation',
    'Large group; critical service; prolonged interruption; isolated complaint; competing jobs',
    'Explain review priority and crew feasibility',
  ],
  [
    'Policy and privacy',
    'Outdated rule; unclear escalation limit; masked details; unauthorised switching; AI restoration claim',
    'Citations, human confirmation, blocked action',
  ],
]
function exportReport(rows) {
  const content = [
    'Asset,Type,Feeder,Rated kVA,Connected consumers (not impacted),Synthetic',
    ...rows.map((r) =>
      [
        r.asset_id,
        r.kind,
        r.feeder_id,
        r.rated_kva,
        r.connected_consumers,
        true,
      ].join(','),
    ),
  ].join('\n')
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'synthetic-network-summary.csv'
  a.click()
  URL.revokeObjectURL(url)
}
export function Reports({ demo }) {
  const [query, setQuery] = useState(''),
    [sample, setSample] = useState(null),
    [error, setError] = useState('')
  const [assetType, setAssetType] = useState('all')
  const [page, setPage] = useState(0)
  const assets = registry.assets.filter(
    (r) =>
      (assetType === 'all' || r.kind === assetType) &&
      searchRecords([r], query, ['asset_id', 'feeder_id', 'village']).length,
  )
  const [chosen, setChosen] = useState('F-12')
  const effectivePage = Math.min(
    page,
    Math.max(0, Math.ceil(assets.length / 10) - 1),
  )
  const mlAsset = registry.assets.find((a) => a.asset_id === chosen)
  const mapped = registry.assets.filter(
    (a) => a.kind === 'transformer' && a.feeder_id === chosen,
  )
  const [evaluation, setEvaluation] = useState(null),
    action = useAction()
  async function importFile(e) {
    setError('')
    setSample(null)
    const f = e.target.files?.[0]
    if (!f) return
    if (f.size > 20 * 1024 * 1024) {
      setError('Choose a JSON sample below 20 MB.')
      return
    }
    try {
      setSample({ ...parseSample(await f.text()), name: f.name })
    } catch (err) {
      setError(err.message)
    }
  }
  return (
    <>
      <Head
        eyebrow="Analytics & acceptance"
        title="Reports and validation"
        description="Review reproducible synthetic dataset coverage, network topology and model evaluation evidence."
      />
      <Notice tone="info">
        This report is based on the ML team's synthetic registry snapshot, not
        live network records. Connected consumers are not confirmed affected
        consumers.{' '}
        {demo
          ? 'Demo mode.'
          : 'Authenticated workspace; fixture evidence remains explicitly synthetic.'}
      </Notice>
      <div className="metric-grid">
        <Metric
          label="Feeders"
          value={registry.assets.filter((a) => a.kind === 'feeder').length}
          detail="Target 8–12"
        />
        <Metric
          label="Transformers"
          value={registry.assets.filter((a) => a.kind === 'transformer').length}
          detail="Target 20–30"
        />
        <Metric
          label="Service records"
          value={registry.services.length}
          detail="Target 300–500"
        />
        <Metric
          label="Hourly load records"
          value={registry.history_count.toLocaleString()}
          detail="12 months · backend dataset"
        />
      </div>
      <Panel
        title="Distribution network schematic"
        subtitle="Synthetic geographic topology: select a feeder to view its mapped transformer assets. Not a physical switching diagram."
        action={
          <label>
            Feeder{' '}
            <select value={chosen} onChange={(e) => setChosen(e.target.value)}>
              {registry.assets
                .filter((a) => a.kind === 'feeder')
                .map((a) => (
                  <option key={a.asset_id}>{a.asset_id}</option>
                ))}
            </select>
          </label>
        }
      >
        <div className="network-schematic">
          <div className="schematic-root">
            <strong>{chosen}</strong>
            <small>{mlAsset?.rated_kva} kVA rated</small>
          </div>
          <div className="schematic-branches">
            {mapped.map((a) => (
              <div key={a.asset_id}>
                <strong>{a.asset_id}</strong>
                <small>{a.village}</small>
                <small>
                  {a.rated_kva} kVA · {a.connected_consumers} connected
                </small>
              </div>
            ))}
          </div>
        </div>
        <Notice>
          Mapping conflicts must be resolved against the operational register.
          This ML snapshot is not authority for field actions.
        </Notice>
      </Panel>
      {!demo && <OperationalRegister />}
      <Panel
        title="Synthetic asset register"
        action={
          <Search
            value={query}
            onChange={(v) => {
              setQuery(v)
              setPage(0)
            }}
            placeholder="Search feeder, transformer, village"
          />
        }
      >
        <div className="filter-row">
          <label>
            Asset type{' '}
            <select
              value={assetType}
              onChange={(e) => {
                setAssetType(e.target.value)
                setPage(0)
              }}
            >
              <option value="all">All</option>
              <option value="feeder">Feeder</option>
              <option value="transformer">Transformer</option>
            </select>
          </label>
          <button
            className="btn secondary"
            onClick={() => exportReport(assets)}
          >
            Export filtered CSV
          </button>
        </div>
        <DataTable
          rows={assets.slice(effectivePage * 10, effectivePage * 10 + 10)}
          columns={[
            { key: 'asset_id', title: 'Asset' },
            { key: 'kind', title: 'Type' },
            { key: 'feeder_id', title: 'Feeder' },
            { key: 'village', title: 'Village' },
            { key: 'rated_kva', title: 'Rated kVA' },
            { key: 'connected_consumers', title: 'Connected consumers' },
          ]}
        />
        <div className="filter-row">
          <span>
            {assets.length ? effectivePage * 10 + 1 : 0}–
            {Math.min(assets.length, effectivePage * 10 + 10)} of{' '}
            {assets.length}
          </span>
          <button
            className="btn secondary"
            disabled={effectivePage === 0}
            onClick={() => setPage(effectivePage - 1)}
          >
            Previous
          </button>
          <button
            className="btn secondary"
            disabled={(effectivePage + 1) * 10 >= assets.length}
            onClick={() => setPage(effectivePage + 1)}
          >
            Next
          </button>
        </div>
      </Panel>
      <Panel
        title="Model evaluation"
        subtitle="Retrieve holdout results from the actual ML API; results are never inferred from the UI."
      >
        <button
          className="btn primary"
          disabled={action.busy}
          onClick={() =>
            action.run(async () => {
              setEvaluation(null)
              const r = await api.mlEvaluation(chosen)
              setEvaluation(r.evaluation)
              return 'Synthetic holdout results retrieved for ' + chosen + '.'
            })
          }
        >
          Retrieve evaluation for {chosen}
        </button>
        <Feedback action={action} />
        {evaluation && (
          <dl className="details">
            {Object.entries(evaluation)
              .filter(([, v]) =>
                ['number', 'string', 'boolean'].includes(typeof v),
              )
              .map(([k, v]) => (
                <div className="detail-entry" key={k}>
                  <dt>{k.replaceAll('_', ' ')}</dt>
                  <dd>{String(v)}</dd>
                </div>
              ))}
          </dl>
        )}
      </Panel>
      <Panel
        title="Import synthetic sample preview"
        subtitle="Validate input and mapping locally before handing it to the backend data owner. No server import endpoint is available."
      >
        <label className="form">
          Synthetic JSON file
          <input
            type="file"
            accept=".json,application/json"
            onChange={importFile}
          />
        </label>
        <ErrorText error={error} />
        {sample && (
          <Notice tone="info">
            {sample.name}: {sample.feeders} feeders, {sample.transformers}{' '}
            transformers, {sample.services} services, {sample.history} load
            observations, {sample.events} events. Schema preview accepted; no
            backend records changed.
          </Notice>
        )}
      </Panel>
      <Panel
        title="PS03 evaluation checklist"
        subtitle="At least 20 end-to-end test cases; target 16 correct with evidence. Do not count unchecked cases as passed."
      >
        <DataTable
          rows={EVALUATION_GROUPS.map(([group, scenarios, evidence]) => ({
            id: group,
            group,
            scenarios,
            evidence,
            status: 'Requires combined service verification',
          }))}
          columns={[
            { key: 'group', title: 'Area' },
            { key: 'scenarios', title: 'Required scenarios' },
            { key: 'evidence', title: 'Evidence required' },
            { key: 'status', title: 'Actual status' },
          ]}
        />
        <p className="subtle">
          See the repository PS03 coverage and test report for executed frontend
          checks and remaining end-to-end cases.
        </p>
      </Panel>
      <Panel title="F-12 acceptance snapshot">
        <DataTable
          rows={[
            {
              check: 'Typical peak / next evening',
              result:
                demoNetwork[0].baseline_pct +
                '% / ' +
                demoNetwork[0].forecasts[0].peak_pct +
                '%',
            },
            {
              check: 'Related complaint illustration',
              result:
                complaints[0].id +
                ' / ' +
                complaints[1].id +
                ' candidate; ' +
                complaints[2].id +
                ' separate',
            },
            {
              check: 'Actual impacted consumers',
              result: 'Unknown until authorised evidence',
            },
            {
              check: 'Maintenance / field conflict',
              result: 'Village A only; T-09 note does not verify T-04',
            },
          ]}
          columns={[
            { key: 'check', title: 'Scenario evidence' },
            { key: 'result', title: 'Illustrative result' },
          ]}
        />
      </Panel>
    </>
  )
}

function OperationalRegister() {
  const load = useCallback((s) => api.operationalAssets(s), [])
  const state = useCollection({ demo: false, fixture: EMPTY, load })
  const [detail, setDetail] = useState(null),
    action = useAction()
  return (
    <Panel
      title="Authorised operational asset register"
      subtitle="Substation, feeders and transformers from the inspected operations service."
    >
      <CollectionState state={state}>
        <DataTable
          rows={state.items}
          columns={[
            {
              key: 'id',
              title: 'Asset',
              render: (r) => (
                <button
                  className="text-button"
                  onClick={() =>
                    action.run(async () => {
                      setDetail(await api.assetRecord(r.id))
                      return 'Record loaded from operations register.'
                    })
                  }
                >
                  {r.id}
                </button>
              ),
            },
            { key: 'kind', title: 'Type' },
            { key: 'parent_id', title: 'Parent' },
            { key: 'location', title: 'Location' },
            { key: 'rated_kva', title: 'Capacity kVA' },
          ]}
        />
      </CollectionState>
      <Feedback action={action} />
      {detail && (
        <>
          <h3>{detail.asset?.id} · operational evidence</h3>
          <dl className="details">
            {field('Verification', detail.load_verification)}
            {field('Latest load (kVA)', detail.current_load?.load_kva)}
            {field('Load timestamp', fmtTime(detail.current_load?.observed_at))}
            {field(
              'Recorded children',
              detail.children?.map((a) => a.id).join(', '),
            )}
          </dl>
          <DataTable
            rows={detail.events || []}
            columns={[
              { key: 'kind', title: 'Event' },
              { key: 'description', title: 'Evidence' },
              {
                key: 'observed_at',
                title: 'Time',
                render: (r) => fmtTime(r.observed_at),
              },
            ]}
          />
        </>
      )}
    </Panel>
  )
}

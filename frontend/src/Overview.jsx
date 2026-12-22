import { useEffect, useState } from 'react'
import { api, recordsFrom } from './api.js'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  ClipboardList,
  FileCheck,
  Gauge,
  Headphones,
  MapPin,
  ShieldCheck,
  Users,
  Wrench,
  Zap,
} from 'lucide-react'
import { Badge, Head, Metric, Panel } from './ui.jsx'
import { PAGE_NAMES, PAGES, ROLES } from './model.js'
const titles = {
  admin: 'System overview',
  manager: 'Operations overview',
  engineer: 'Network overview',
  technician: 'Inspection overview',
  support: 'Service desk overview',
  consumer: 'My electricity service',
}
const descriptions = {
  admin:
    'Monitor integration readiness, network evidence, complaints and authorised administration.',
  manager: 'Prioritise risks, pending reviews and evidence gaps across the distribution network.',
  engineer:
    'Investigate feeder demand, transformer loading and uncertainty before recommending action.',
  technician: 'Review inspection evidence and record field observations.',
  support: 'Investigate reported issues and prepare source-grounded consumer updates.',
  consumer: 'Report a service issue and track updates from your utility.',
}
const icons = {
  network: Activity,
  complaints: Headphones,
  field: Wrench,
  approvals: FileCheck,
  assistant: BarChart3,
  audit: ShieldCheck,
}
function Shortcut({ page, onNavigate }) {
  const Icon = icons[page] || ClipboardList
  return (
    <button className="shortcut" onClick={() => onNavigate(page)}>
      <span className="shortcut-icon">
        <Icon size={21} />
      </span>
      <strong>{PAGE_NAMES[page]}</strong>
      <ArrowRight size={17} />
    </button>
  )
}
function F12({ onNavigate, role }) {
  return (
    <Panel
      className="critical-panel"
      title="Priority review · F-12"
      subtitle="PS03 demonstration: next-evening overload forecast"
      action={
        <Badge tone="danger">
          <AlertTriangle size={14} /> High predicted risk
        </Badge>
      }
    >
      <div className="hero-content">
        <div>
          <span className="hero-label">Next-evening forecast</span>
          <div className="hero-value">
            108<span>%</span>
          </div>
          <p>8 percentage points above rated capacity</p>
          <div className="hero-tags">
            <Badge tone="neutral">Typical peak 82%</Badge>
            <Badge tone="warning">Prediction · not measured</Badge>
          </div>
        </div>
        <div className="hero-bars">
          <div>
            <span>Typical peak</span>
            <strong>82%</strong>
          </div>
          <div className="hero-track">
            <i style={{ width: '68.33%' }} />
          </div>
          <div>
            <span>Rated limit</span>
            <strong>100%</strong>
          </div>
          <div className="hero-track">
            <i className="limit" style={{ width: '83.33%' }} />
          </div>
          <div>
            <span>Forecast peak</span>
            <strong>108%</strong>
          </div>
          <div className="hero-track">
            <i className="prediction" style={{ width: '90%' }} />
          </div>
          <small>% of rated capacity · range 0–120%</small>
        </div>
      </div>
      <div className="hero-footer">
        <span>
          <MapPin size={17} /> 1,850 connected consumers · 4 transformers
        </span>
        {PAGES[role].includes('network') && (
          <button className="btn primary" onClick={() => onNavigate('network')}>
            Explore F-12 <ArrowRight size={17} />
          </button>
        )}
      </div>
    </Panel>
  )
}
function StaffDemo({ role, onNavigate }) {
  const network = ['admin', 'manager', 'engineer'].includes(role)
  return (
    <>
      {network && (
        <>
          <div className="metric-grid">
            <Metric
              label="Connected consumers"
              value="1,850"
              detail="F-12 · not affected count"
              icon={Users}
            />
            <Metric
              label="Forecast peak"
              value="108%"
              detail="Next evening · synthetic"
              icon={Gauge}
              tone="amber"
            />
            <Metric
              label="Reported complaints"
              value="26"
              detail="Low voltage · two villages"
              icon={Headphones}
            />
            <Metric
              label="Transformer evidence"
              value="T-04"
              detail="Repeated high-load alerts"
              icon={Zap}
              tone="amber"
            />
          </div>
          <F12 role={role} onNavigate={onNavigate} />
        </>
      )}
      {role === 'technician' && (
        <div className="metric-grid three">
          <Metric
            label="Example proposal"
            value="1"
            detail="No verified assignment"
            icon={Wrench}
          />
          <Metric label="Priority asset" value="T-04" detail="Proposed inspection" icon={Zap} />
          <Metric
            label="Field verification"
            value="Pending"
            detail="Conflicting T-09 field note"
            icon={AlertTriangle}
            tone="amber"
          />
        </div>
      )}
      {role === 'support' && (
        <div className="metric-grid three">
          <Metric
            label="Reported complaints"
            value="26"
            detail="Scenario aggregate"
            icon={Headphones}
          />
          <Metric
            label="Example records"
            value="3"
            detail="Illustrative masked tickets"
            icon={ClipboardList}
          />
          <Metric
            label="Service status"
            value="Unverified"
            detail="Authorised evidence missing"
            icon={ShieldCheck}
            tone="amber"
          />
        </div>
      )}
      <div className="two-col">
        <Panel
          title="Evidence gaps"
          subtitle="Resolve contradictions before confirming service status"
        >
          <div className="timeline">
            <div>
              <i className="dot danger" />
              <div>
                <strong>Repeated high-load alerts</strong>
                <p>T-04 needs an authorised inspection; overload is a prediction.</p>
              </div>
            </div>
            <div>
              <i className="dot amber" />
              <div>
                <strong>Shared market landmark</strong>
                <p>
                  Two villages report similar symptoms. Location and asset evidence must support
                  grouping.
                </p>
              </div>
            </div>
            <div>
              <i className="dot amber" />
              <div>
                <strong>Maintenance coverage mismatch</strong>
                <p>Planned work covers Village A, not Village B.</p>
              </div>
            </div>
            <div>
              <i className="dot danger" />
              <div>
                <strong>Conflicting field note</strong>
                <p>FE-12 references T-09 instead of T-04. Supply status remains unverified.</p>
              </div>
            </div>
          </div>
        </Panel>
        <Panel
          title={
            role === 'manager'
              ? 'Management action queue'
              : role === 'technician'
                ? 'Inspection proposal'
                : role === 'support'
                  ? 'Service update workflow'
                  : 'Next recommended review'
          }
          subtitle="Drafts · staff approval required"
        >
          <div className="callout">
            <Badge tone="warning">Unverified evidence</Badge>
            <h3>Review T-04 inspection priority</h3>
            <p>
              Validate feeder mapping, investigate conflicting field evidence and prepare a cautious
              consumer update.
            </p>
          </div>
          <div className="record">
            <strong>Missing inputs</strong>
            <p>
              Confirmed affected count, crew availability, measured current load, and authorised
              outage confirmation.
            </p>
          </div>
          {PAGES[role].includes('field') && (
            <button className="btn secondary" onClick={() => onNavigate('field')}>
              Review inspection <ArrowRight size={16} />
            </button>
          )}
          {PAGES[role].includes('complaints') && (
            <button className="btn secondary" onClick={() => onNavigate('complaints')}>
              Review complaint evidence <ArrowRight size={16} />
            </button>
          )}
        </Panel>
      </div>
    </>
  )
}

const LIVE_SUMMARIES = {
  network: { label: 'Network records', icon: Activity, load: (signal) => api.network(signal) },
  complaints: {
    label: 'Complaint records',
    icon: Headphones,
    load: (signal) => api.complaints(false, signal),
  },
  field: {
    label: 'Field records',
    icon: Wrench,
    load: (signal, role) => api.tasks(role === 'technician', signal),
  },
  approvals: { label: 'Review records', icon: FileCheck, load: (signal) => api.reviews(signal) },
  audit: { label: 'Audit records', icon: ShieldCheck, load: (signal) => api.audit(signal) },
}
function LiveOverview({ role, onNavigate }) {
  const [summary, setSummary] = useState({})
  const [revision, setRevision] = useState(0)
  const enabled = PAGES[role].filter((p) => LIVE_SUMMARIES[p])
  useEffect(() => {
    const controller = new AbortController()
    setSummary({})
    for (const page of PAGES[role].filter((p) => LIVE_SUMMARIES[p])) {
      LIVE_SUMMARIES[page]
        .load(controller.signal, role)
        .then(recordsFrom)
        .then((items) => {
          if (!controller.signal.aborted) setSummary((prev) => ({ ...prev, [page]: { items } }))
        })
        .catch((error) => {
          if (!controller.signal.aborted) setSummary((prev) => ({ ...prev, [page]: { error } }))
        })
    }
    return () => controller.abort()
  }, [role, revision])
  return (
    <Panel
      title="Service overview"
      subtitle="Counts from returned authorised records, not total network impact"
      action={
        <button className="btn secondary" onClick={() => setRevision((v) => v + 1)}>
          Refresh
        </button>
      }
    >
      <div className="metric-grid">
        {enabled.map((page) => {
          const state = summary[page]
          const spec = LIVE_SUMMARIES[page]
          return (
            <button key={page} className="summary-link" onClick={() => onNavigate(page)}>
              <Metric
                label={spec.label}
                value={state?.items ? state.items.length : '—'}
                icon={spec.icon}
                detail={
                  !state
                    ? 'Loading…'
                    : state.error
                      ? state.error.message
                      : 'Records returned · open module for evidence'
                }
              />
            </button>
          )
        })}
      </div>
      <p className="subtle">
        A missing record count does not indicate a healthy service or no incidents. No demo data is
        substituted.
      </p>
    </Panel>
  )
}

export default function Overview({ demo, role, profile, onNavigate }) {
  return (
    <>
      <Head
        eyebrow={ROLES[role]}
        title={titles[role]}
        description={descriptions[role]}
        action={
          <Badge tone={demo ? 'warning' : 'neutral'}>
            {demo ? 'Synthetic scenario' : 'Session connected'}
          </Badge>
        }
      />
      {demo && role !== 'consumer' && <StaffDemo role={role} onNavigate={onNavigate} />}
      {role === 'consumer' && (
        <>
          <div className="metric-grid three">
            <Metric
              label="Service account"
              value={
                demo
                  ? '•••• 0101'
                  : profile?.service_last4
                    ? '•••• ' + profile.service_last4
                    : 'Unknown'
              }
              detail="Masked service number"
              icon={Users}
            />
            <Metric
              label="Supply status"
              value="Unknown"
              detail="No authorised confirmation"
              icon={Zap}
              tone="amber"
            />
            <Metric
              label="Consumption"
              value={profile?.consumption_kwh != null ? profile.consumption_kwh + ' kWh' : '—'}
              detail="Not available in demo"
              icon={Gauge}
            />
          </div>
          <Panel
            title="Need help with your electricity service?"
            subtitle="Register power cuts, low voltage, meter faults or equipment damage."
          >
            <button className="btn primary" onClick={() => onNavigate('complaints')}>
              Report or track a complaint <ArrowRight size={18} />
            </button>
          </Panel>
        </>
      )}
      {!demo && role !== 'consumer' && <LiveOverview role={role} onNavigate={onNavigate} />}
      <Panel title="Workspace modules" subtitle="Available for this role">
        <div className="shortcuts">
          {PAGES[role]
            .filter((p) => p !== 'overview')
            .map((p) => (
              <Shortcut key={p} page={p} onNavigate={onNavigate} />
            ))}
        </div>
      </Panel>
      {demo && (
        <p className="source-note">
          Sources: written PS03 scenario and synthetic AI branch fixtures. No observation or
          verification timestamp supplied. No live grid connection.
        </p>
      )}
    </>
  )
}

import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CircleAlert,
  CloudOff,
  FileSearch,
  LoaderCircle,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react'
import { recordsFrom } from './api.js'
import { fmtTime, freshness } from './model.js'

export function Badge({ children, tone = 'neutral' }) {
  return <span className={'badge badge-' + tone}>{children}</span>
}
export function Panel({ title, subtitle, action, children, className = '' }) {
  return (
    <section className={'panel ' + className}>
      {(title || action) && (
        <div className="panel-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
export function Empty({
  title = 'No records',
  description = 'There are no records to display yet.',
  icon: Icon = FileSearch,
  action,
}) {
  return (
    <div className="empty">
      <Icon size={27} />
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  )
}
export function Notice({ children, tone = 'warning', title }) {
  const Icon = tone === 'error' ? CircleAlert : tone === 'info' ? ShieldAlert : AlertTriangle
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={'notice notice-' + tone}>
      <Icon size={20} />
      <div>
        {title && <strong>{title}</strong>}
        <div>{children}</div>
      </div>
    </div>
  )
}
export function EvidenceMeta({ item }) {
  const stamp = item?.verified_at
  return (
    <div className="evidence-meta">
      <span>Source: {item?.source || 'Not supplied'}</span>
      <span>Last verified: {fmtTime(stamp)}</span>
      <Badge tone={freshness(stamp) === 'Stale' ? 'warning' : 'neutral'}>{freshness(stamp)}</Badge>
      <Badge tone={item?.synthetic ? 'warning' : 'neutral'}>
        {item?.synthetic ? 'Synthetic' : item?.verification || 'Unverified'}
      </Badge>
    </div>
  )
}
export function Metric({ label, value, detail, icon: Icon, tone = 'green' }) {
  return (
    <div className="metric">
      <div className="metric-top">
        <span>{label}</span>
        {Icon && (
          <span className={'metric-icon ' + tone}>
            <Icon size={19} />
          </span>
        )}
      </div>
      <strong>{value}</strong>
      <p>{detail}</p>
    </div>
  )
}
export function Head({ eyebrow, title, description, action }) {
  return (
    <header className="page-head">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </header>
  )
}
export function useCollection({ demo, fixture, load }) {
  const [state, setState] = useState({ items: [], loading: !demo, error: null })
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (demo) {
      setState({ items: fixture, loading: false, error: null })
      return
    }
    const controller = new AbortController()
    setState({ items: [], loading: true, error: null })
    load(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted)
          setState({ items: recordsFrom(data), loading: false, error: null })
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ items: [], loading: false, error })
      })
    return () => controller.abort()
  }, [demo, fixture, load, revision])
  return { ...state, refresh: () => setRevision((v) => v + 1) }
}
export function CollectionState({ state, children, empty = 'No records available' }) {
  if (state.loading)
    return (
      <div role="status" className="empty">
        <LoaderCircle className="spin" size={28} />
        <p>Loading records…</p>
      </div>
    )
  if (state.error)
    return (
      <Empty
        icon={state.error.status === 403 || state.error.status === 401 ? ShieldAlert : CloudOff}
        title={
          state.error.status === 403
            ? 'Permission denied'
            : state.error.status === 401
              ? 'Session required'
              : 'Service unavailable'
        }
        description={state.error.message}
        action={
          <button className="btn secondary" onClick={state.refresh}>
            <RefreshCw size={15} /> Retry
          </button>
        }
      />
    )
  if (!state.items.length) return <Empty title={empty} />
  return children
}
export function Search({
  value,
  onChange,
  label = 'Search records',
  placeholder = 'Search by name or ID',
}) {
  return (
    <label className="search">
      <span className="sr-only">{label}</span>
      <FileSearch size={18} />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </label>
  )
}
export function Tabs({ options, value, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="tabs">
      {options.map((option) => (
        <button
          type="button"
          key={option}
          className={value === option ? 'active' : ''}
          aria-pressed={value === option}
          onClick={() => onChange(option)}
        >
          {option}
        </button>
      ))}
    </div>
  )
}
export function DataTable({ columns, rows, empty = 'No matching records' }) {
  if (!rows.length) return <Empty title={empty} description="Try a different search or filter." />
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th scope="col" key={c.key}>
                {c.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.id || i}>
              {columns.map((c) => (
                <td key={c.key}>{c.render ? c.render(row) : (row[c.key] ?? 'Unknown')}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export function toneRisk(risk = '') {
  return (
    { high: 'danger', medium: 'warning', low: 'success' }[String(risk ?? '').toLowerCase()] ||
    'neutral'
  )
}
export function ErrorText({ error }) {
  return error ? <Notice tone="error">{error}</Notice> : null
}

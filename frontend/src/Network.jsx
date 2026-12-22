import { useCallback, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Gauge,
  Search as SearchIcon,
  TrendingUp,
  Zap,
} from 'lucide-react'
import { api } from './api.js'
import MLDetails from './MLDetails.jsx'
import { demoNetwork } from './fixtures.js'
import { riskLevel, searchRecords, whatIf } from './model.js'
import {
  Badge,
  CollectionState,
  Empty,
  EvidenceMeta,
  Head,
  Metric,
  Notice,
  Panel,
  Search,
  Tabs,
  toneRisk,
  useCollection,
} from './ui.jsx'

function pct(value) {
  return Number.isFinite(value) ? value + '%' : '—'
}
function CapacityBars({ asset, forecast }) {
  const rows = [
    ['Typical peak', asset.baseline_pct, 'baseline'],
    ['Capacity limit', asset.capacity_pct, 'limit'],
    ['Predicted peak', forecast?.peak_pct, 'prediction'],
  ]
  const max = Math.max(120, ...rows.map((r) => (Number.isFinite(r[1]) ? r[1] : 0)))
  return (
    <div
      className="capacity-chart"
      aria-label="Comparison of baseline, capacity and forecast in percent of rated capacity"
    >
      <div className="chart-labels">
        <span>Load (% rated capacity)</span>
        <span>0–{max}%</span>
      </div>
      {rows.map(([label, val, kind]) => (
        <div className="bar-row" key={label}>
          <div>
            <span>{label}</span>
            <strong>{pct(val)}</strong>
          </div>
          <div className="bar-track">
            <div
              className={'bar ' + kind}
              style={{ width: (Number.isFinite(val) ? (val / max) * 100 : 0) + '%' }}
            />
          </div>
        </div>
      ))}
      {forecast && Number.isFinite(forecast.uncertainty_pct) && (
        <p className="subtle">
          Forecast uncertainty: ±{forecast.uncertainty_pct} percentage points ·{' '}
          {forecast.method || 'Method not supplied'}
        </p>
      )}
    </div>
  )
}
function History({ history = [] }) {
  const valid = history.filter((v) => Number.isFinite(v.load_pct))
  if (!valid.length)
    return (
      <Empty
        title="No load observations"
        description="Historical series and units are not available for this asset."
      />
    )
  const max = Math.max(100, ...valid.map((v) => v.load_pct))
  return (
    <div className="history-chart">
      <div className="chart-labels">
        <span>Observed load (% capacity)</span>
        <span>0–{max}%</span>
      </div>
      <div className="history-bars">
        {valid.map((v, i) => (
          <div className="history-column" key={i}>
            <strong>{v.load_pct}%</strong>
            <div className="hist-track">
              <div style={{ height: Math.max(0, (v.load_pct / max) * 100) + '%' }} />
            </div>
            <span>{v.label || v.observed_at || 'Sample ' + (i + 1)}</span>
          </div>
        ))}
      </div>
      <p className="subtle">
        Time range:{' '}
        {valid[0]?.observed_at && valid.at(-1)?.observed_at
          ? valid[0].observed_at + ' – ' + valid.at(-1).observed_at
          : 'Synthetic sample order; observation timestamps not supplied.'}
      </p>
    </div>
  )
}
function AssetDetails({ asset, demo }) {
  const [horizon, setHorizon] = useState('24h')
  const [change, setChange] = useState(0)
  const forecast = asset.forecasts?.find((f) => f.horizon === horizon)
  const predicted = forecast?.peak_pct
  const simulated = whatIf(predicted, change)
  const risk = asset.risk || riskLevel(predicted)
  return (
    <div className="stack">
      <div className="section-title">
        <div>
          <h2>
            {asset.id} · {asset.name}
          </h2>
          <p>
            {asset.type} {asset.feeder ? '· Feeder ' + asset.feeder : ''}
          </p>
        </div>
        <Badge tone={toneRisk(risk)}>{risk} risk</Badge>
      </div>
      <div className="metric-grid three">
        <Metric
          label="Typical peak"
          value={pct(asset.baseline_pct)}
          detail="Baseline, % rated capacity"
          icon={Activity}
        />
        <Metric
          label="Selected forecast"
          value={pct(predicted)}
          detail={horizon + ' prediction · not measured'}
          icon={TrendingUp}
          tone="amber"
        />
        <Metric
          label="Current load"
          value={pct(asset.current_pct)}
          detail="Measured value if supplied"
          icon={Gauge}
        />
      </div>
      <div className="two-col">
        <Panel
          title="Forecast vs capacity"
          subtitle="Forecast horizon · percentage of rated capacity"
          action={
            <Tabs
              options={['24h', '7d', '30d']}
              value={horizon}
              onChange={setHorizon}
              label="Forecast horizon"
            />
          }
        >
          {forecast ? (
            <CapacityBars asset={asset} forecast={forecast} />
          ) : (
            <Empty
              title="Forecast unavailable"
              description={'No ' + horizon + ' forecast was returned for this asset.'}
            />
          )}
          <EvidenceMeta item={asset} />
        </Panel>
        <Panel title="Risk assessment" subtitle="Factors requiring operational review">
          <Badge tone={toneRisk(risk)}>{risk.toUpperCase()}</Badge>
          <ul className="evidence-list">
            {(asset.factors || []).map((f, i) => (
              <li key={i}>
                <AlertTriangle size={16} />
                {f}
              </li>
            ))}
          </ul>
          {!asset.factors?.length && <p className="subtle">No supporting factors supplied.</p>}
          <Notice>
            Predictions do not confirm an outage or authorise switching, dispatch or a consumer
            message.
          </Notice>
        </Panel>
      </div>
      <div className="two-col">
        <Panel title="Historical load" subtitle="Historical samples, not live telemetry">
          <History history={asset.history} />
        </Panel>
        <Panel
          title="What-if analysis"
          subtitle="Illustrative demand sensitivity, not an ML simulation"
        >
          <label className="range-label" htmlFor="demand-change">
            Demand change{' '}
            <strong>
              {change > 0 ? '+' : ''}
              {change}%
            </strong>
          </label>
          <input
            id="demand-change"
            type="range"
            min="-30"
            max="30"
            step="5"
            value={change}
            onChange={(e) => setChange(+e.target.value)}
          />
          <div className="range-ticks">
            <span>−30%</span>
            <span>0%</span>
            <span>+30%</span>
          </div>
          <div className="scenario-result">
            <span>Estimated peak</span>
            <strong>{pct(simulated)}</strong>
            <Badge tone={toneRisk(riskLevel(simulated))}>
              {riskLevel(simulated)} indicative risk
            </Badge>
          </div>
          <p className="subtle">
            Selected forecast × (1 + change). No network constraints, physical validation or
            dispatch recommendation.
          </p>
        </Panel>
      </div>
      <div className="two-col">
        <Panel title="Faults & maintenance">
          <ul className="evidence-list">
            {(demo && asset.id === 'F-12') || (demo && asset.id === 'T-04') ? (
              <>
                <li>
                  <Zap size={16} /> T-04: repeat high-load alerts, not a confirmed fault.
                </li>
                <li>
                  <AlertTriangle size={16} /> Planned maintenance: Village A only. Village B is not
                  covered.
                </li>
                <li>
                  <AlertTriangle size={16} /> Field observation references T-09, a different
                  transformer.
                </li>
              </>
            ) : (
              (asset.faults || []).map((f, i) => <li key={i}>{f}</li>)
            )}
          </ul>
          {!demo && !asset.faults?.length && (
            <p className="subtle">Fault and maintenance records unavailable.</p>
          )}
        </Panel>
        <Panel title="Recommended next review">
          <p>
            {demo && ['F-12', 'T-04'].includes(asset.id)
              ? 'Prioritise authorised T-04 inspection and verify feeder/village mapping; resolve conflicting T-09 field evidence before confirming service status.'
              : asset.recommendation || 'No verified recommendation supplied.'}
          </p>
          <Badge tone="warning">Staff review only</Badge>
        </Panel>
      </div>
      {demo ? <div className="two-col">
        <Panel title="Investigation signals" subtitle="Signals are not proof of theft or outage">
          <ul className="evidence-list">
            <li><AlertTriangle size={16} /> T-04 has repeated high-load alerts in the synthetic event history.</li>
            <li><AlertTriangle size={16} /> Low-voltage wording repeats near a shared market landmark.</li>
            <li><AlertTriangle size={16} /> FE-12 points to a different transformer and remains unverified.</li>
          </ul>
          <Notice>Investigate with authorised field measurements; do not infer theft from an anomaly.</Notice>
        </Panel>
        <Panel title="Maintenance priority" subtitle="Draft inspection priority, not dispatch">
          <div className="record"><div className="split"><strong>T-04 · HIGH review priority</strong><Badge tone="danger">Draft</Badge></div><p>Repeated alerts, forecast stress and planned Village A work require engineer review.</p><EvidenceMeta item={asset} /></div>
          <div className="record"><div className="split"><strong>T-09 · mapping conflict</strong><Badge tone="warning">Verify</Badge></div><p>Keep the Village C/F-08 record separate until location and asset evidence are checked.</p></div>
        </Panel>
      </div> : <MLDetails assetId={asset.id} horizon={horizon}/>}
    </div>
  )
}
export default function Network({ demo }) {
  const load = useCallback((signal) => api.network(signal), [])
  const state = useCollection({ demo, fixture: demoNetwork, load })
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('F-12')
  const matches = searchRecords(state.items, query, ['id', 'name', 'type', 'feeder'])
  const asset = matches.find((a) => a.id === selected) || matches[0]
  return (
    <>
      <Head
        eyebrow="Network intelligence"
        title="Network & forecast"
        description="Search feeder and transformer records, compare demand to capacity, and investigate risks."
      />
      <Panel
        title="Asset explorer"
        action={
          <Search
            value={query}
            onChange={setQuery}
            placeholder="Search F-12, T-04, feeder…"
            label="Search network assets"
          />
        }
      >
        <CollectionState state={state}>
          <div className="asset-picker">
            {matches.map((item) => (
              <button
                key={item.id}
                className={'asset-choice ' + (asset?.id === item.id ? 'selected' : '')}
                aria-pressed={asset?.id === item.id}
                onClick={() => setSelected(item.id)}
              >
                <span className="asset-icon">
                  <Zap size={19} />
                </span>
                <span>
                  <strong>{item.id}</strong>
                  <small>{item.name}</small>
                </span>
                <ArrowUpRight size={16} />
              </button>
            ))}
          </div>
          {!matches.length && <Empty icon={SearchIcon} title="No matching assets" />}
        </CollectionState>
      </Panel>
      {asset && <AssetDetails key={asset.id} asset={asset} demo={demo} />}
    </>
  )
}

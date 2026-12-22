import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  Gauge,
  Search as SearchIcon,
  TrendingUp,
  Zap,
} from 'lucide-react'
import { api } from './api.js'
import MLDetails from './MLDetails.jsx'
import { demoNetwork } from './fixtures.js'
import { searchRecords, fmtTime } from './model.js'
import { registerConflicts } from './managementModel.js'
import {
  Badge,
  CollectionState,
  Empty,
  Head,
  Metric,
  Notice,
  Panel,
  Search,
  Tabs,
  toneRisk,
  useCollection,
} from './ui.jsx'

const LOCAL_FIXTURE = demoNetwork

function fmt(value, unit = 'kVA') {
  return Number.isFinite(value)
    ? `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 1 })} ${unit}`
    : '—'
}
function CapacityChart({ forecast }) {
  const rated = forecast?.rated_capacity_kva
  const typical = forecast?.observed?.typical_daily_peak_kva
  const peak = forecast?.peak?.predicted_kva
  if (![rated, typical, peak].every(Number.isFinite))
    return (
      <Empty
        title="Forecast unavailable"
        description="The API did not return capacity and forecast values."
      />
    )
  const max = Math.max(rated * 1.15, forecast.peak?.upper_kva || 0)
  const rows = [
    ['Typical daily peak', typical, 'baseline'],
    ['Rated capacity', rated, 'limit'],
    ['Forecast peak', peak, 'prediction'],
    ['Forecast upper interval', forecast.peak?.upper_kva, 'upper'],
  ]
  return (
    <div
      className="capacity-chart"
      aria-label={`Forecast in kVA; rated capacity ${rated} kVA`}
    >
      <div className="chart-labels">
        <span>Load (kVA)</span>
        <span>0–{fmt(max)}</span>
      </div>
      {rows.map(([label, value, kind]) => (
        <div className="bar-row" key={label}>
          <div>
            <span>{label}</span>
            <strong>{fmt(value)}</strong>
          </div>
          <div className="bar-track">
            <div
              className={'bar ' + kind}
              style={{
                width:
                  (Number.isFinite(value)
                    ? Math.max(0, Math.min(100, (value / max) * 100))
                    : 0) + '%',
              }}
            />
          </div>
        </div>
      ))}
      <p className="subtle">
        Forecast capacity ratio:{' '}
        {Number.isFinite(forecast.peak_capacity_pct)
          ? forecast.peak_capacity_pct + '%'
          : 'unknown'}{' '}
        · upper interval is approximate, not a probability.
      </p>
    </div>
  )
}
function History({ data }) {
  const rows = data?.observations || []
  if (!rows.length)
    return (
      <Empty
        title="No observations returned"
        description="Historical load is unavailable for this asset."
      />
    )
  const points = rows.slice(-48)
  const max = Math.max(
    data.rated_capacity_kva || 0,
    ...points.map((p) => p.load_kva || 0),
    1,
  )
  return (
    <div className="history-chart">
      <div className="chart-labels">
        <span>Observed load (kVA) · last {points.length} readings</span>
        <span>Rated {fmt(data.rated_capacity_kva)}</span>
      </div>
      <div className="history-bars">
        {points.map((v, i) => (
          <div
            className="history-column"
            key={v.timestamp || i}
            title={`${v.timestamp}: ${fmt(v.load_kva)}`}
          >
            <div className="hist-track">
              <div
                style={{ height: Math.max(1, (v.load_kva / max) * 100) + '%' }}
              />
            </div>
            <span>
              {new Date(v.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
              })}
            </span>
          </div>
        ))}
      </div>
      <p className="subtle">
        Observed through {data.as_of || rows.at(-1)?.timestamp || 'unknown'} ·{' '}
        {data.simulated ? 'synthetic fixture' : 'source status not supplied'}
      </p>
    </div>
  )
}
function AssetDetails({ asset, assets }) {
  const [horizon, setHorizon] = useState('24h')
  const [data, setData] = useState({ loading: true })
  const [demand, setDemand] = useState(0)
  const [temperature, setTemperature] = useState(0)
  const [unavailable, setUnavailable] = useState([])
  const [shutdown, setShutdown] = useState([])
  const [conflictingCapacity, setConflictingCapacity] = useState(false)
  const [scenario, setScenario] = useState(null)
  const [scenarioError, setScenarioError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setData({ loading: true })
    Promise.allSettled([
      api.mlForecast(asset.id, horizon, controller.signal),
      api.mlRisk(asset.id, horizon, controller.signal),
      api.mlHistory(asset.id, 168, controller.signal),
      api.mlEvaluation(asset.id, controller.signal),
      api.mlAnomalies(asset.id, controller.signal),
      api.mlMaintenance(controller.signal),
    ]).then((results) => {
      if (controller.signal.aborted) return
      const [forecast, risk, history, evaluation, anomalies, maintenance] =
        results
      const failures = [
        forecast,
        risk,
        history,
        evaluation,
        anomalies,
        maintenance,
      ].filter((r) => r.status === 'rejected')
      setData({
        loading: false,
        forecast: forecast.status === 'fulfilled' ? forecast.value : null,
        risk: risk.status === 'fulfilled' ? risk.value : null,
        history: history.status === 'fulfilled' ? history.value : null,
        evaluation: evaluation.status === 'fulfilled' ? evaluation.value : null,
        anomalies: anomalies.status === 'fulfilled' ? anomalies.value : null,
        maintenance:
          maintenance.status === 'fulfilled' ? maintenance.value : null,
        failures,
      })
    })
    return () => controller.abort()
  }, [asset.id, horizon])
  const runWhatIf = async () => {
    setBusy(true)
    setScenarioError('')
    setScenario(null)
    try {
      setScenario(
        await api.mlWhatIf({
          asset_id: asset.id,
          horizon,
          demand_pct: demand,
          temperature_delta_c: temperature,
          unavailable_assets: unavailable,
          planned_shutdown_assets: shutdown,
          conflicting_capacity: conflictingCapacity,
        }),
      )
    } catch (error) {
      setScenarioError(error.message)
    } finally {
      setBusy(false)
    }
  }
  const forecast = data.forecast
  const risk = data.risk
  const percent = risk?.peak_capacity_pct ?? forecast?.peak_capacity_pct
  const riskLabel = risk?.classification || 'Unknown'
  const maintained = data.maintenance?.priorities?.find(
    (item) => item.asset_id === asset.id,
  )
  if (data.loading)
    return (
      <Panel title={`${asset.id} · ${asset.name}`}>
        <div role="status" className="empty">
          Loading forecast, history, risk and evidence…
        </div>
      </Panel>
    )
  return (
    <div className="stack">
      <div className="section-title">
        <div>
          <h2>
            {asset.id} · {asset.name}
          </h2>
          <p>
            {asset.type} {asset.feeder ? '· Feeder ' + asset.feeder : ''} ·
            rated {fmt(asset.rated_kva)}
          </p>
        </div>
        <Badge tone={toneRisk(riskLabel)}>{riskLabel} risk</Badge>
      </div>
      {data.failures?.length > 0 && (
        <Notice tone="warning">
          Some ML endpoints are unavailable. Missing metrics are left blank.{' '}
          {data.failures.length} request(s) failed.
        </Notice>
      )}
      <div className="metric-grid three">
        <Metric
          label="Typical daily peak"
          value={fmt(forecast?.observed?.typical_daily_peak_kva)}
          detail="Historical observation · kVA"
          icon={Activity}
        />
        <Metric
          label="Forecast peak"
          value={fmt(forecast?.peak?.predicted_kva)}
          detail={`${horizon} · prediction, not measurement`}
          icon={TrendingUp}
          tone="amber"
        />
        <Metric
          label="Peak vs capacity"
          value={Number.isFinite(percent) ? `${percent}%` : '—'}
          detail={
            Number.isFinite(risk?.available_capacity_proxy_kva)
              ? `Capacity proxy ${fmt(risk.available_capacity_proxy_kva)}`
              : `Rated ${fmt(forecast?.rated_capacity_kva)}`
          }
          icon={Gauge}
        />
      </div>
      <div className="two-col">
        <Panel
          title="Forecast vs rated capacity"
          subtitle={`${horizon} · synthetic ML estimate`}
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
            <CapacityChart forecast={forecast} />
          ) : (
            <Empty title="Forecast endpoint unavailable" />
          )}
          <p className="subtle">
            Forecast origin: {forecast?.forecast_origin || 'Not supplied'} ·{' '}
            {forecast?.unit || 'kVA'}
          </p>
          {forecast?.warnings?.map((w, i) => (
            <Notice key={i}>{w}</Notice>
          ))}
          {forecast?.assumptions?.map((a, i) => (
            <p className="subtle" key={i}>
              {a}
            </p>
          ))}
          <p className="subtle">
            {forecast?.uncertainty || 'Uncertainty not supplied.'}
          </p>
          <Badge tone="warning">Synthetic ML data</Badge>
        </Panel>
        <Panel
          title="Risk and evidence"
          subtitle="Rule-based classification · no overload probability"
        >
          <Badge tone={toneRisk(riskLabel)}>{riskLabel}</Badge>
          <dl className="details">
            <dt>Predicted peak period</dt>
            <dd>{fmtTime(forecast?.peak?.timestamp)}</dd>
            <dt>First expected overload</dt>
            <dd>
              {risk?.first_expected_overload
                ? fmtTime(risk.first_expected_overload)
                : 'No breach returned / unknown'}
            </dd>
            <dt>Overload probability</dt>
            <dd>
              {risk?.probability == null
                ? 'Not estimated'
                : risk.probability + ' (model estimate)'}
            </dd>
            <dt>Latest observed load</dt>
            <dd>
              {fmt(forecast?.observed?.load_kva)} ·{' '}
              {fmtTime(forecast?.observed?.timestamp)}
            </dd>
          </dl>
          <ul className="evidence-list">
            {(risk?.contributing_factors || []).map((f, i) => (
              <li key={i}>
                <AlertTriangle size={16} />
                {f}
              </li>
            ))}
          </ul>
          {risk?.review_actions?.map((a, i) => (
            <p key={i}>{a}</p>
          ))}
          {risk?.estimated_connected_consumers_exposed != null && (
            <p>
              <strong>{risk.estimated_connected_consumers_exposed}</strong>{' '}
              connected consumers on assumed unavailable assets; not confirmed
              interruptions.
            </p>
          )}
          <Notice>
            Staff approval is required. These forecasts do not confirm an outage
            or authorise switching, dispatch or a consumer message.
          </Notice>
        </Panel>
      </div>
      <Panel
        title="Predicted demand over time"
        subtitle="Synthetic model values with recent-hour baseline and empirical uncertainty. For longer horizons, daily maximum values are shown."
      >
        <ForecastSeries forecast={forecast} horizon={horizon} />
      </Panel>
      <div className="two-col">
        <Panel
          title="Observed load history"
          subtitle="Source timestamps and units from ML service"
        >
          <History data={data.history} />
        </Panel>
        <Panel
          title="What-if analysis"
          subtitle="Read-only ML scenario. No operational action is performed."
        >
          <label className="range-label" htmlFor="demand-change">
            Demand change{' '}
            <strong>
              {demand > 0 ? '+' : ''}
              {demand}%
            </strong>
          </label>
          <input
            id="demand-change"
            type="range"
            min="-50"
            max="100"
            step="5"
            value={demand}
            onChange={(e) => setDemand(+e.target.value)}
          />
          <div className="range-ticks">
            <span>−50%</span>
            <span>0%</span>
            <span>+100%</span>
          </div>
          <label className="range-label" htmlFor="temperature-change">
            Temperature change{' '}
            <strong>
              {temperature > 0 ? '+' : ''}
              {temperature}°C
            </strong>
          </label>
          <input
            id="temperature-change"
            type="range"
            min="-15"
            max="15"
            step="1"
            value={temperature}
            onChange={(e) => setTemperature(+e.target.value)}
          />
          {asset.kind === 'feeder' && (
            <fieldset className="scenario-options">
              <legend>Read-only assumptions</legend>
              <label>
                <input
                  type="checkbox"
                  checked={conflictingCapacity}
                  onChange={(event) =>
                    setConflictingCapacity(event.target.checked)
                  }
                />{' '}
                Conflicting capacity records
              </label>
              <span className="subtle">
                Unavailable asset or planned shutdown reduces the capacity
                proxy. These are assumptions only.
              </span>
              {assets
                .filter(
                  (item) =>
                    item.kind === 'transformer' && item.feeder_id === asset.id,
                )
                .map((item) => (
                  <label key={item.id}>
                    <input
                      type="checkbox"
                      checked={unavailable.includes(item.id)}
                      onChange={(event) =>
                        setUnavailable((current) =>
                          event.target.checked
                            ? [...current, item.id]
                            : current.filter((id) => id !== item.id),
                        )
                      }
                    />{' '}
                    Assume {item.id} unavailable
                  </label>
                ))}
              {assets
                .filter(
                  (item) =>
                    item.kind === 'transformer' && item.feeder_id === asset.id,
                )
                .map((item) => (
                  <label key={'shutdown-' + item.id}>
                    <input
                      type="checkbox"
                      checked={shutdown.includes(item.id)}
                      onChange={(event) =>
                        setShutdown((current) =>
                          event.target.checked
                            ? [...current, item.id]
                            : current.filter((id) => id !== item.id),
                        )
                      }
                    />{' '}
                    Assume {item.id} planned shutdown
                  </label>
                ))}
            </fieldset>
          )}
          <button className="btn primary" disabled={busy} onClick={runWhatIf}>
            {busy ? 'Calculating…' : 'Run read-only scenario'}
          </button>
          {scenarioError && <Notice tone="error">{scenarioError}</Notice>}
          {scenario && (
            <div className="scenario-result">
              <div>
                <span>Baseline</span>
                <strong>
                  {scenario.baseline?.classification} ·{' '}
                  {fmt(scenario.baseline?.peak?.predicted_kva)}
                </strong>
              </div>
              <div>
                <span>Scenario</span>
                <strong>
                  {scenario.scenario?.classification} ·{' '}
                  {fmt(scenario.scenario?.peak?.predicted_kva)}
                </strong>
              </div>
              <p>
                Change: {fmt(scenario.peak_change_kva)} · approval required ·
                action performed:{' '}
                {String(scenario.operational_action_performed)}
              </p>
              <p>
                Connected consumers exposed under assumption:{' '}
                {scenario.scenario?.estimated_connected_consumers_exposed ??
                  'Unknown'}{' '}
                · no confirmed interruption.
              </p>
              {scenario.scenario?.review_actions?.map((a, i) => (
                <p key={i}>{a}</p>
              ))}
              {scenario.missing_data?.map((x, i) => (
                <p className="subtle" key={i}>
                  {x}
                </p>
              ))}
            </div>
          )}
        </Panel>
      </div>
      <div className="two-col">
        <Panel
          title="Model evaluation"
          subtitle="Synthetic holdout; not utility accuracy"
        >
          <p>
            Holdout: {data.evaluation?.evaluation?.holdout_start || '—'} to{' '}
            {data.evaluation?.evaluation?.holdout_end || '—'}
          </p>
          <div className="metric-grid three">
            <Metric
              label="Model MAE"
              value={fmt(data.evaluation?.evaluation?.model?.mae_kva)}
              detail="Holdout error"
            />
            <Metric
              label="Baseline MAE"
              value={fmt(data.evaluation?.evaluation?.baseline?.mae_kva)}
              detail="Same-hour baseline"
            />
            <Metric
              label="Interval coverage"
              value={
                Number.isFinite(
                  data.evaluation?.evaluation?.empirical_holdout_coverage,
                )
                  ? `${Math.round(data.evaluation.evaluation.empirical_holdout_coverage * 100)}%`
                  : '—'
              }
              detail="Empirical holdout"
            />
          </div>
          <Badge tone="warning">Synthetic holdout only</Badge>
        </Panel>
        <Panel
          title="Anomaly and maintenance signals"
          subtitle="Investigation signals, not proof of theft or fault"
        >
          <p>
            {data.anomalies?.interpretation ||
              'Anomaly interpretation unavailable.'}
          </p>
          {(data.anomalies?.signals || []).slice(0, 5).map((s, i) => (
            <div className="record" key={i}>
              <strong>
                {s.type?.replaceAll('_', ' ') || 'Signal'} ·{' '}
                {s.timestamp || 'time not supplied'}
              </strong>
              <p>
                {s.load_kva != null ? fmt(s.load_kva) : ''} {s.evidence || ''}
              </p>
            </div>
          ))}
          {!data.anomalies?.signals?.length && (
            <p className="subtle">No signals returned for this asset.</p>
          )}
          <div className="record">
            <strong>
              Maintenance priority {maintained?.classification || '—'}
            </strong>
            <p>
              {maintained?.recommended_action ||
                'No maintenance priority returned.'}
            </p>
          </div>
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

function F12Scenario() {
  const [state, setState] = useState({ loading: true })
  useEffect(() => {
    const controller = new AbortController()
    api
      .mlScenario(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setState({ value })
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ error })
      })
    return () => controller.abort()
  }, [])
  if (state.loading)
    return (
      <Panel title="F-12 complaint and field scenario">
        <div role="status">Loading scenario evidence…</div>
      </Panel>
    )
  if (state.error)
    return (
      <Panel title="F-12 complaint and field scenario">
        <Notice tone="warning">
          Scenario endpoint unavailable: {state.error.message}
        </Notice>
      </Panel>
    )
  const data = state.value
  return (
    <Panel
      title="F-12 complaint and field scenario"
      subtitle="Synthetic reports; complaint count does not establish outage or actual affected consumers"
    >
      <div className="metric-grid three">
        <Metric
          label="Connected consumers"
          value={data.connected_consumers ?? '—'}
          detail="Aggregate feeder inventory"
        />
        <Metric
          label="Low-voltage reports"
          value={data.complaint_report_count ?? '—'}
          detail="Reported cases · not affected count"
        />
        <Metric
          label="Sample services"
          value={data.sampled_services ?? '—'}
          detail="Illustrative sample only"
        />
      </div>
      <div className="details-grid">
        {(data.clusters || []).map((cluster) => (
          <div key={cluster.asset_id + cluster.village}>
            <span>
              {cluster.village} · {cluster.asset_id} / {cluster.feeder_id}
            </span>
            <strong>
              {cluster.reports} reports · {cluster.unique_report_estimate}{' '}
              estimated unique
            </strong>
            <small>
              Languages:{' '}
              {(cluster.languages || []).join(', ') || 'not supplied'}
            </small>
          </div>
        ))}
      </div>
      <Notice title="Similar report kept separate">
        {data.excluded_similar_report || 'No excluded report supplied'} is
        mapped to a different village, asset and feeder; wording similarity is
        not a reason to merge.
      </Notice>
      <div className="two-col">
        <div>
          <h3>Maintenance coverage</h3>
          <p>
            {data.maintenance?.event_id || 'Unknown'} ·{' '}
            {data.maintenance?.asset_id || 'Unknown'} · actual coverage:{' '}
            {(data.maintenance?.actual_coverage || []).join(', ') ||
              data.maintenance?.village ||
              'not supplied'}{' '}
            · status: {data.maintenance?.status || 'unknown'}.
          </p>
        </div>
        <div>
          <h3>Conflicting field note</h3>
          <p>
            {data.conflicting_field_note?.event_id || 'Unknown'} references{' '}
            {data.conflicting_field_note?.asset_id || 'unknown'};{' '}
            {data.conflicting_field_note?.related_asset_id || 'related asset'}{' '}
            remains unconfirmed. Note is unverified.
          </p>
        </div>
      </div>
      <Notice>
        Confirmed outage: {String(data.confirmed_outage)} · confirmed
        restoration: {String(data.confirmed_restoration)} · field confirmation
        requested: {String(data.request_field_confirmation)}. Inspection and
        communication remain drafts requiring staff approval.
      </Notice>
    </Panel>
  )
}

export default function Network({ demo }) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('F-12')
  const [source, setSource] = useState('ml')
  const load = useCallback((signal) => api.network(signal), [])
  const state = useCollection({
    demo: source === 'fixture',
    fixture: LOCAL_FIXTURE,
    load,
  })
  const matches = searchRecords(state.items, query, [
    'id',
    'name',
    'type',
    'feeder',
  ])
  const asset = matches.find((a) => a.id === selected) || matches[0]
  return (
    <>
      <Head
        eyebrow="Network intelligence"
        title="Network & forecast"
        description="Search feeder and transformer records, inspect synthetic ML forecasts, evidence and read-only scenarios."
      />
      <Panel
        title="Asset explorer"
        action={
          <div className="stack">
            <Search
              value={query}
              onChange={setQuery}
              placeholder="Search F-12, T-04, feeder…"
              label="Search network assets"
            />
            <Tabs
              options={demo ? ['ml', 'fixture'] : ['ml']}
              value={source}
              onChange={setSource}
              label="Network data source"
            />
          </div>
        }
      >
        <CollectionState state={state}>
          <div className="asset-picker">
            {matches.map((item) => (
              <button
                key={item.id}
                className={
                  'asset-choice ' + (asset?.id === item.id ? 'selected' : '')
                }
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
              </button>
            ))}
          </div>
          {!matches.length && (
            <Empty icon={SearchIcon} title="No matching assets" />
          )}
        </CollectionState>
      </Panel>
      {source === 'fixture' && (
        <Notice tone="info">
          Local demonstration fixture selected. Forecast values below come from
          labeled fixture records; switch to ML API to query the synthetic model
          service.
        </Notice>
      )}
      {asset &&
        (source === 'ml' ? (
          <>
            {demo ? (
              <AssetDetails key={asset.id} asset={asset} assets={state.items} />
            ) : (
              <CheckedAsset key={asset.id} asset={asset} assets={state.items} />
            )}
            {demo && asset.id === 'F-12' && <F12Scenario />}
          </>
        ) : (
          <Panel title="Fixture forecast evidence">
            <p>
              {asset.id} · {asset.name}
            </p>
            <div className="metric-grid">
              {asset.forecasts?.map((f) => (
                <Metric
                  key={f.horizon}
                  label={f.horizon + ' predicted peak'}
                  value={f.peak_pct + '%'}
                  detail={
                    'Illustrative uncertainty ±' + f.uncertainty_pct + ' pp'
                  }
                />
              ))}
            </div>
            <p>
              Typical peak: {asset.baseline_pct ?? 'Unknown'}
              {asset.baseline_pct != null ? '%' : ''} · Current load:{' '}
              {asset.current_pct ?? 'Unknown'} · Rated capacity:{' '}
              {asset.rated_kva ?? 'Unknown'}
            </p>
            <p>
              Connected consumers: {asset.consumers ?? 'Unknown'} (not confirmed
              affected).
            </p>
            <ul>
              {asset.factors?.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <Badge tone="warning">Synthetic local fixture</Badge>
            <button className="btn secondary" onClick={() => setSource('ml')}>
              Connect to ML API
            </button>
          </Panel>
        ))}
    </>
  )
}

function CheckedAsset({ asset, assets }) {
  const [state, setState] = useState({ loading: true })
  useEffect(() => {
    const c = new AbortController()
    api
      .assetRecord(asset.id, c.signal)
      .then((r) => {
        if (!c.signal.aborted)
          setState({
            record: r.asset,
            conflicts: registerConflicts(asset, r.asset),
          })
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setState(e.status === 404 ? { mlOnly: true } : { error: e.message })
      })
    return () => c.abort()
  }, [asset])
  if (state.loading)
    return (
      <Panel title="Checking operational mapping">
        <p role="status">
          Comparing capacity, consumer count and topology against authorised
          records…
        </p>
      </Panel>
    )
  if (state.error)
    return (
      <Notice tone="error">
        {state.error} · Combined prediction withheld until operational evidence
        is available.
      </Notice>
    )
  if (state.conflicts?.length)
    return (
      <Panel title={asset.id + ' · Conflicting asset records'}>
        <Notice tone="error">
          Forecast and operational recommendations withheld pending authorised
          reconciliation.
        </Notice>
        <ul>
          {state.conflicts.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </Panel>
    )
  return (
    <>
      {state.mlOnly && (
        <Notice>
          ML-only synthetic asset: no operational record. Forecast is not an
          assignment or verified mapping.
        </Notice>
      )}
      <AssetDetails asset={asset} assets={assets} />
      {asset.id === 'F-12' && <F12Scenario />}
    </>
  )
}
function ForecastSeries({ forecast, horizon }) {
  if (!forecast?.values?.length) return <Empty title="No forecast series" />
  const groups = new Map()
  for (const v of forecast.values) {
    const key = horizon === '24h' ? v.timestamp : v.timestamp.slice(0, 10)
    const existing = groups.get(key)
    if (!existing || v.predicted_kva > existing.predicted_kva)
      groups.set(key, v)
  }
  const points = [...groups.values()],
    max = Math.max(
      forecast.rated_capacity_kva,
      ...points.map((v) => v.upper_kva),
      1,
    )
  return (
    <>
      <div
        className="forecast-series"
        role="img"
        aria-label="Forecast predicted demand bars, baseline and uncertainty by period"
      >
        {points.map((v, i) => (
          <div
            key={v.timestamp}
            className="forecast-point"
            title={
              fmtTime(v.timestamp) +
              ': ' +
              v.predicted_kva +
              ' kVA; baseline ' +
              v.baseline_kva +
              '; interval ' +
              v.lower_kva +
              '–' +
              v.upper_kva
            }
          >
            <div className="forecast-track">
              <i
                className="forecast-interval"
                style={{
                  bottom: (100 * v.lower_kva) / max + '%',
                  height: (100 * (v.upper_kva - v.lower_kva)) / max + '%',
                }}
              />
              <i
                className="forecast-prediction"
                style={{ height: (100 * v.predicted_kva) / max + '%' }}
              />
              <i
                className="forecast-baseline"
                style={{ bottom: (100 * v.baseline_kva) / max + '%' }}
              />
              <i
                className="forecast-limit"
                style={{
                  bottom: (100 * forecast.rated_capacity_kva) / max + '%',
                }}
              />
            </div>
            <small>
              {i % Math.ceil(points.length / 7) === 0
                ? horizon === '24h'
                  ? v.timestamp.slice(11, 16)
                  : v.timestamp.slice(5, 10)
                : ' '}
            </small>
          </div>
        ))}
      </div>
      <p className="subtle">
        Green: predicted load · dark mark: recent-average baseline · pale band:
        uncertainty · red dashed line: rated capacity. Hover for exact kVA and
        timestamp. Peak: {fmt(forecast.peak?.predicted_kva)} at{' '}
        {fmtTime(forecast.peak?.timestamp)}.
      </p>
    </>
  )
}

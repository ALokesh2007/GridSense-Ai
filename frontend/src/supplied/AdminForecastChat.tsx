import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Bot, Send } from 'lucide-react'

const horizonLabels = { '24h': '24 hours', '7d': '7 days', '30d': '30 days' }
type Horizon = keyof typeof horizonLabels

type Forecast = {
  horizon: Horizon
  peak_load: number | null
  unit: 'kW' | 'kVA'
  utilization_pct: number | null
  peak_at: string | null
  risk: 'LOW' | 'MEDIUM' | 'HIGH' | 'UNVERIFIED_UNITS' | null
  first_expected_overload: string | null
  capacity: number | null
  factors?: string[]
  source: string
  risk_sources?: string[]
}

type Citation = { source_id: string; citation: string }
type ForecastSummary = {
  asset_id: string
  dataset_name: string | null
  forecast_origin: string | null
  forecast_horizons: Forecast[]
}

type ForecastReply = {
  answer: string
  route: string[]
  retrieval_method: string
  embedding?: { model: string; dimensions: number } | null
  provider_error?: string | null
  staff_review_required: boolean
  provider_explanation?: { provider: string; text: string } | null
  agent_results: { agent: string; handoff?: ForecastSummary }[]
  evidence: Citation[]
}

export type ForecastDataset = {
  active: boolean
  source?: string
  hourly_readings?: number
  history_end?: string
  items: { area: string; assets: { id: string; kind: string }[] }[]
}

type Turn = { id: number; question: string; reply?: ForecastReply; error?: string }
const assetPattern = /\b(?:workbook:)?([FT]-\d{2})\b/gi
const providerNames = { gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter' }
const amount = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })
const time = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
const riskStyle = {
  LOW: 'bg-[#e1efdf] text-[#245034]',
  MEDIUM: 'bg-[#fff1cc] text-[#624618]',
  HIGH: 'bg-[#fae5dc] text-[#853924]',
  UNVERIFIED_UNITS: 'bg-sector-ivory text-sector-charcoal',
}
const riskLabels = { LOW: 'Low risk', MEDIUM: 'Medium risk', HIGH: 'High risk', UNVERIFIED_UNITS: 'Capacity unverified' }

function formatPeriod(value: string) {
  const hasTime = value.includes('T')
  const parsed = new Date(value)
  if (Number.isNaN(parsed.valueOf())) return value
  return hasTime ? time.format(parsed) + ' IST' : date.format(parsed)
}

function forecastSummary(reply?: ForecastReply) {
  return reply?.agent_results.find(result => result.agent === 'demand_network')?.handoff
}

function ForecastResult({ reply }: { reply: ForecastReply }) {
  const summary = forecastSummary(reply)
  const rows = summary?.forecast_horizons ?? []
  if (!summary || !rows.length) return <p>{summary ? `Forecast data is unavailable for ${summary.asset_id}.` : reply.answer}</p>

  const generated = reply.provider_explanation
  const provider = generated && (providerNames[generated.provider as keyof typeof providerNames] || generated.provider)
  return <>
    <h3 className="font-display text-xl font-bold">{summary.asset_id} load and risk outlook</h3>
    <p className="mt-1 break-words text-xs text-muted">
      {summary.dataset_name}{summary.forecast_origin && ` · History through ${formatPeriod(summary.forecast_origin)}`}
    </p>
      <p className="mt-1 text-xs font-bold">Central RAG → {reply.route.map(agent => agent === 'demand_network' ? 'A1 Demand and Network Risk' : 'A2 Consumer and Field').join(' + ')}</p>
    <div className="mt-3 rounded-xl bg-white px-3 py-2.5">
      {generated ? <><p className="font-extrabold">{provider} response</p><p className="mt-1">{generated.text}</p></> :
        <><p className="font-extrabold">A1 local forecast</p>
          <p className="mt-1">{reply.provider_error || 'A cloud explanation is unavailable for this turn.'}</p></>}
    </div>
    <div className="mt-3 grid gap-2 lg:grid-cols-3">
      {(Object.keys(horizonLabels) as Horizon[]).map(horizon => {
        const row = rows.find(item => item.horizon === horizon)
        return <section key={horizon} aria-label={horizonLabels[horizon]} className="min-w-0 rounded-xl border border-sector-charcoal/10 bg-white p-3">
          <h4 className="mb-2 text-sm font-extrabold">{horizonLabels[horizon]}</h4>
          {!row ? <p className="text-sm text-muted">Forecast unavailable.</p> : <>
            <p className="font-display text-2xl font-bold">
              {row.peak_load != null ? `${amount.format(row.peak_load)} ${row.unit}` : row.utilization_pct != null ? `${amount.format(row.utilization_pct)}%` : 'Unavailable'}
            </p>
            {row.utilization_pct != null && <p className="text-xs text-muted">{amount.format(row.utilization_pct)}% of rated capacity</p>}
            <dl className="mt-3 space-y-2 text-sm">
              <div><dt className="font-bold">{row.peak_at?.includes('T') ? 'Expected peak hour' : 'Expected peak day'}</dt>
                <dd>{row.peak_at ? formatPeriod(row.peak_at) : 'Timing unavailable'}</dd></div>
              <div><dt className="font-bold">Overload alert</dt>
                <dd className="mt-1">
                  {row.risk && <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-extrabold ${riskStyle[row.risk]}`}>{riskLabels[row.risk]}</span>}
                  <p className="mt-1">
                    {row.first_expected_overload ? `First projected at or above limit ${formatPeriod(row.first_expected_overload)}`
                      : row.risk === 'UNVERIFIED_UNITS' ? 'Load and rating require a verified comparison.'
                      : row.risk && (row.capacity ?? 0) > 0 ? 'Forecast does not reach the limit in this window.'
                      : 'Threshold timing is unavailable.'}
                  </p>
                </dd>
              </div>
            </dl>
            {Boolean(row.factors?.length) && <details className="mt-2 text-xs">
              <summary className="cursor-pointer font-bold">Risk factors</summary>
              <ul className="mt-1 list-disc space-y-1 pl-4">{row.factors?.map(factor => <li key={factor}>{factor}</li>)}</ul>
            </details>}
          </>}
        </section>
      })}
    </div>
    <p className="mt-3 text-xs text-muted">Historical simulation. {reply.staff_review_required && 'Staff review required.'}</p>
    <details className="mt-2 text-xs">
      <summary className="cursor-pointer font-bold">Forecast sources and citations</summary>
      <p>{reply.retrieval_method}{reply.embedding && ` · ${reply.embedding.model} · ${reply.embedding.dimensions} dimensions`}</p>
      <ul className="mt-1 space-y-1 break-words">
        {[...new Set(rows.flatMap(row => [row.source, ...(row.risk_sources ?? [])]))].map(source => <li key={source}>{source}</li>)}
        {reply.evidence.map(source => <li key={source.citation || source.source_id}>{source.citation || source.source_id}</li>)}
      </ul>
    </details>
  </>
}

type Props = {
  ask: (question: string, signal: AbortSignal) => Promise<ForecastReply>
  loadDataset: (signal: AbortSignal) => Promise<ForecastDataset>
  importWorkbook: (file: File) => Promise<void>
}

export default function AdminForecastChat({ ask, loadDataset, importWorkbook }: Props) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [question, setQuestion] = useState('')
  const [dataset, setDataset] = useState<ForecastDataset | null>(null)
  const [source, setSource] = useState<'workbook' | 'sample'>('workbook')
  const [asset, setAsset] = useState('')
  const [sampleAsset, setSampleAsset] = useState('F-12')
  const [datasetError, setDatasetError] = useState('')
  const [inputError, setInputError] = useState('')
  const [importing, setImporting] = useState(false)
  const [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null)
  const turnId = useRef(0)
  const messages = useRef<HTMLDivElement>(null)

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    void loadDataset(controller.signal).then(data => {
      if (!controller.signal.aborted) selectDataset(data)
    }).catch(error => {
      if (!controller.signal.aborted) setDatasetError(error.message)
    })
    return () => controller.abort()
  }, [loadDataset])

  function selectDataset(data: ForecastDataset) {
    setDataset(data)
    const assets = data.items.flatMap(area => area.assets)
    setAsset(assets.find(item => item.kind === 'feeder')?.id ?? assets[0]?.id ?? '')
  }

  async function upload(file: File) {
    setImporting(true)
    setDatasetError('')
    setInputError('')
    try {
      await importWorkbook(file)
      selectDataset(await loadDataset(AbortSignal.timeout(15000)))
      setSource('workbook')
    } catch (error) {
      setDatasetError(error instanceof Error ? error.message : 'Workbook import failed.')
    } finally {
      setImporting(false)
    }
  }
  useEffect(() => {
    const container = messages.current
    const newest = container?.lastElementChild
    if (container && newest instanceof HTMLElement) container.scrollTop = newest.offsetTop
  }, [turns.length, busy])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = question.trim()
    if (!text || request.current || importing) return
    setInputError('')
    const references = [...text.matchAll(assetPattern)]
    const ids = new Set(references.map(match => match[1].toUpperCase()))
    const fromWorkbook = source === 'workbook' || references.some(match => match[0].toLowerCase().startsWith('workbook:'))
    const selected = ids.values().next().value ?? (fromWorkbook ? asset : sampleAsset)
    if (ids.size > 1) {
      setInputError('Choose one asset per message.')
      return
    }
    if (fromWorkbook && !dataset?.items.some(area => area.assets.some(item => item.id === selected))) {
      setInputError(dataset?.active ? `${selected} is missing from the imported workbook. Select an asset from the list.` : 'Import a workbook before running a forecast.')
      return
    }
    const id = ++turnId.current
    const controller = new AbortController()
    request.current = controller
    setTurns(previous => [...previous.slice(-5), { id, question: text }])
    setQuestion('')
    setBusy(true)
    const scope = fromWorkbook ? `workbook:${selected}` : selected
    const questionWithScope = `Forecast for ${scope}. ${text.replace(assetPattern, 'this asset')}`
    try {
      const reply = await ask(questionWithScope, controller.signal)
      if (controller.signal.aborted) return
      setTurns(previous => previous.map(turn => turn.id === id ? { ...turn, reply } : turn))
      const summary = forecastSummary(reply)
      if (summary?.forecast_horizons?.length) {
        if (fromWorkbook) setAsset(selected)
        else setSampleAsset(selected)
        setSource(fromWorkbook ? 'workbook' : 'sample')
      }
    } catch (error) {
      if (controller.signal.aborted) return
      setTurns(previous => previous.map(turn => turn.id === id ? {
        ...turn, error: error instanceof Error ? error.message : 'Forecast request failed. Try again.',
      } : turn))
      setQuestion(text)
    } finally {
      if (!controller.signal.aborted) {
        request.current = null
        setBusy(false)
      }
    }
  }

  return <section id="forecast-assistant" aria-label="AI load forecast" className="scroll-mt-4 rounded-[24px] border border-white bg-[#fbfbf8] p-4 text-sector-charcoal shadow-[0_5px_20px_#34382b12] sm:p-6">
    <header className="flex flex-wrap items-start justify-between gap-2">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sector-sky"><Bot size={22} aria-hidden="true"/></span>
        <div><h2 className="font-display text-2xl font-bold">AI load forecast</h2>
          <p className="text-sm text-muted">Ask A1 Demand and Network Risk about an asset’s peak load, timing, and overload alerts.</p>
        </div>
      </div>
    </header>
    <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl bg-sector-ivory p-3">
      <label className="grid gap-1 text-sm font-bold">Forecast dataset
        <select value={source} disabled={busy || importing} onChange={event => {
          setSource(event.target.value === 'sample' ? 'sample' : 'workbook')
          setInputError('')
        }} className="min-h-10 rounded-lg border border-sector-charcoal/20 bg-white px-2">
          <option value="workbook">Imported workbook</option>
          <option value="sample">PS03 scripted sample</option>
        </select>
      </label>
      {source === 'workbook' && dataset?.active && <label className="grid gap-1 text-sm font-bold">Workbook asset
        <select value={asset} disabled={busy || importing} onChange={event => { setAsset(event.target.value); setInputError('') }}
          className="min-h-10 max-w-full rounded-lg border border-sector-charcoal/20 bg-white px-2">
          {dataset.items.map(area => <optgroup key={area.area} label={area.area}>
            {area.assets.map(item => <option key={item.id} value={item.id}>{item.id} · {area.area}</option>)}
          </optgroup>)}
        </select>
      </label>}
      {source === 'workbook' && <label className="min-w-0 grid gap-1 text-sm font-bold">
        {importing ? 'Importing workbook…' : 'Import workbook (.xlsx)'}
        <input className="w-full max-w-64 text-xs" type="file" accept=".xlsx" disabled={busy || importing} onChange={event => {
          const file = event.target.files?.[0]
          if (file) void upload(file)
          event.target.value = ''
        }}/>
      </label>}
      <p className="w-full break-words text-xs text-muted">{source === 'sample' ? `Current asset ${sampleAsset} · PS03 scripted scenario` :
        dataset?.active ? `${dataset.source} · ${amount.format(dataset.hourly_readings ?? 0)} hourly readings · History through ${dataset.history_end}` :
        dataset ? 'Upload an electricity workbook to forecast from its load history.' : 'Checking for an imported workbook…'}</p>
    </div>
    {datasetError && <p role="alert" className="mt-2 text-sm text-[#853924]">{datasetError}</p>}
    <div ref={messages} role="log" aria-label="Forecast conversation" className={turns.length ? 'relative mt-4 max-h-[36rem] space-y-3 overflow-y-auto pr-1' : undefined}>
      {turns.map(turn => <article key={turn.id} className="space-y-2">
        <p className="ml-auto w-fit max-w-full break-words rounded-xl bg-sector-sky px-3 py-2 text-sm"><span className="sr-only">You asked </span>{turn.question}</p>
        <div className="rounded-xl bg-sector-ivory p-3 text-sm">
          {turn.reply ? <ForecastResult reply={turn.reply}/> : turn.error ? <p role="alert" className="text-[#853924]">{turn.error}</p> : <p role="status">Checking historical load and capacity…</p>}
        </div>
      </article>)}
    </div>
    <form onSubmit={submit} className="mt-4 space-y-2">
      <label className="block text-sm font-bold" htmlFor="forecast-question">Ask about load or risk</label>
      <div className="flex flex-wrap items-stretch gap-2">
        <input id="forecast-question" value={question} onChange={event => setQuestion(event.target.value)}
          maxLength={800} disabled={busy || importing} placeholder="When is the peak and is there overload risk?"
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-sector-charcoal/20 bg-white px-3 text-sm"/>
        <button type="submit" disabled={busy || importing || !question.trim()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-sector-charcoal px-4 text-sm font-bold text-white disabled:opacity-50">
          <Send size={15} aria-hidden="true"/> Send
        </button>
      </div>
      {inputError && <p role="alert" className="text-sm text-[#853924]">{inputError}</p>}
      {turns.length === 0 && (source === 'sample' || asset) && <button type="button"
        onClick={() => setQuestion('When will load peak over the next 24 hours, 7 days and 30 days?')}
        className="rounded-full bg-sector-ivory px-3 py-1.5 text-xs font-bold hover:bg-sector-sky">Ask for peak timing</button>}
    </form>
  </section>
}

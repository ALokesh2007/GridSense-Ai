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
  forecast_origin: string | null
  forecast_horizons: Forecast[]
}

type ForecastReply = {
  answer: string
  staff_review_required: boolean
  provider_explanation?: { provider: string; text: string } | null
  agent_results: { agent: string; handoff?: ForecastSummary }[]
  evidence: Citation[]
}

type Turn = { id: number; question: string; reply?: ForecastReply; error?: string }
const sampleQuestion = 'Forecast load and overload risk for F-12'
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

  return <>
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="font-display text-xl font-bold">{summary.asset_id} load and risk outlook</h3>
      {summary.forecast_origin && <p className="text-xs text-muted">Forecast origin {formatPeriod(summary.forecast_origin)}</p>}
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
    {reply.provider_explanation && <p className="mt-3 text-sm"><strong>{reply.provider_explanation.provider === 'gemini' ? 'Gemini' : reply.provider_explanation.provider === 'groq' ? 'Groq' : 'OpenRouter'} explanation · draft</strong> {reply.provider_explanation.text}</p>}
    <p className="mt-3 text-xs text-muted">Synthetic forecast from the recorded history. {reply.staff_review_required && 'Staff review required.'}</p>
    <details className="mt-2 text-xs">
      <summary className="cursor-pointer font-bold">Forecast sources and citations</summary>
      <ul className="mt-1 space-y-1 break-words">
        {[...new Set(rows.flatMap(row => [row.source, ...(row.risk_sources ?? [])]))].map(source => <li key={source}>{source}</li>)}
        {reply.evidence.map(source => <li key={source.citation || source.source_id}>{source.citation || source.source_id}</li>)}
      </ul>
    </details>
  </>
}

export default function AdminForecastChat({ ask }: { ask: (question: string, signal: AbortSignal) => Promise<ForecastReply> }) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [question, setQuestion] = useState('')
  const [asset, setAsset] = useState('F-12')
  const [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null)
  const turnId = useRef(0)
  const messages = useRef<HTMLDivElement>(null)

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    const container = messages.current
    const newest = container?.lastElementChild
    if (container && newest instanceof HTMLElement) container.scrollTop = newest.offsetTop
  }, [turns.length, busy])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = question.trim()
    if (!text || request.current) return
    const id = ++turnId.current
    const controller = new AbortController()
    request.current = controller
    setTurns(previous => [...previous.slice(-5), { id, question: text }])
    setQuestion('')
    setBusy(true)
    const hasAsset = /\b(?:workbook:)?[FT]-\d{2}\b/i.test(text)
    const scope = hasAsset ? '' : ` for ${asset}`
    try {
      const reply = await ask(`Network load forecast and risk outlook${scope}. Question: ${text}`, controller.signal)
      if (controller.signal.aborted) return
      setTurns(previous => previous.map(turn => turn.id === id ? { ...turn, reply } : turn))
      const summary = forecastSummary(reply)
      if (summary?.forecast_horizons?.length) setAsset(summary.asset_id)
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
      <span className="rounded-full bg-sector-ivory px-3 py-1 text-xs font-extrabold">Current asset {asset}</span>
    </header>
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
          maxLength={800} disabled={busy} placeholder="When will F-12 reach its peak?"
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-sector-charcoal/20 bg-white px-3 text-sm"/>
        <button type="submit" disabled={busy || !question.trim()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-sector-charcoal px-4 text-sm font-bold text-white disabled:opacity-50">
          <Send size={15} aria-hidden="true"/> Send
        </button>
      </div>
      {turns.length === 0 && <button type="button" onClick={() => setQuestion(sampleQuestion)} className="rounded-full bg-sector-ivory px-3 py-1.5 text-xs font-bold hover:bg-sector-sky">{sampleQuestion}</button>}
    </form>
  </section>
}

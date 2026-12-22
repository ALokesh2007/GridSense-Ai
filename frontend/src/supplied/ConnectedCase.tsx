import LiveCaseFlow from './LiveCaseFlow'
import EmailCodeForm, { type EmailChallenge } from './EmailCodeForm'
import WeatherForecast, { type WeatherPrediction } from './WeatherForecast'
import { useEffect, useState, type FormEvent } from 'react'

type Session = { id: string; role: string; display_name?: string }
type Citation = { source_id: string; title: string; version: string; effective_date: string; page_or_row?: string | null; kind: string }
type Group = { location: string; asset_id: string; reports: number }
type CaseBrief = {
  network: { predicted_24h_peak_pct: number | null; typical_peak_pct: number | null; risk: string }
  complaints: { report_count: number; groups: Group[]; separate_other_feeder_refs: string[] }
  field: { evidence_id: string | null; inspected_asset_id: string | null; asset_conflict: boolean; verification: string }
  maintenance: { planned: { source: string; actual_coverage?: string[]; village?: string }[]; coverage_gaps: string[] }
  review_reasons: string[]
  recommended_actions: { order: number; draft: string; evidence_refs: string[] }[]
  communication_drafts: Record<string, { draft: string; sent: boolean } | null>
  staff_review_required: boolean
}
type ChatResponse = {
  answer: string; case_brief?: CaseBrief | null; evidence: Citation[]; handoff_trace: { from: string; to: string }[]
  classification: string; route: string[]; retrieval_method: string; weather_forecast?: WeatherPrediction
  embedding?: { model: string; dimensions: number } | null
  gemini_explanation?: string | null
  provider_explanation?: {provider: 'gemini' | 'groq' | 'openrouter'; text: string} | null
  provider_error?: string | null
}

const question = 'F-12 forecast, low voltage complaints, field note and maintenance'
const providerNames = {gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter'}

function csrfToken() {
  const value = document.cookie.split('; ').find(part => part.startsWith('gridsense_csrf='))?.split('=')[1]
  return value ? decodeURIComponent(value) : ''
}

async function jsonRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = options.method || 'GET'
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')
  if (options.body) headers.set('Content-Type', 'application/json')
  if (method !== 'GET' && path !== '/api/auth/login') headers.set('X-CSRF-Token', csrfToken())
  const response = await fetch(path, { ...options, headers, credentials: 'include' })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(typeof body?.detail === 'string' ? body.detail : `Backend returned ${response.status}.`)
  }
  return response.json() as Promise<T>
}

export default function ConnectedCase() {
  const [session, setSession] = useState<Session | null>(null)
  const [checking, setChecking] = useState(true)
  const [username, setUsername] = useState('manager')
  const [password, setPassword] = useState('')
  const [emailChallenge, setEmailChallenge] = useState<EmailChallenge | null>(null)
  const [result, setResult] = useState<ChatResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [problem, setProblem] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    jsonRequest<Session>('/api/auth/me', { signal: controller.signal }).then(value => { if (!controller.signal.aborted) setSession(value) }).catch(() => {}).finally(() => { if (!controller.signal.aborted) setChecking(false) })
    const refresh = () => {
      setResult(null)
      void jsonRequest<Session>('/api/auth/me').then(setSession).catch(() => setSession(null))
    }
    window.addEventListener('gridsense-session-changed', refresh)
    return () => { controller.abort(); window.removeEventListener('gridsense-session-changed', refresh) }
  }, [])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await jsonRequest<Session | EmailChallenge>('/api/auth/login', {
        method: 'POST', body: JSON.stringify({ username, password }),
      })
      if ('verification_required' in result) setEmailChallenge(result)
      else await finishSignIn()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Sign-in failed.')
    } finally {
      setPassword('')
      setBusy(false)
    }
  }

  async function finishSignIn() {
    setSession(await jsonRequest<Session>('/api/auth/me'))
    setEmailChallenge(null)
    window.dispatchEvent(new Event('gridsense-session-changed'))
  }

  async function verifyEmail(challengeId: string, code: string) {
    await jsonRequest('/api/auth/verify-email', {
      method: 'POST', body: JSON.stringify({ challenge_id: challengeId, code }),
    })
    await finishSignIn()
  }

  async function loadCase(request = question) {
    setBusy(true)
    setError('')
    try {
      const response = await jsonRequest<ChatResponse>('/api/chat', { method: 'POST', body: JSON.stringify({ question: request }) })
      setResult(response)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The case could not be loaded.')
    } finally {
      setBusy(false)
    }
  }

  const combinedAccess = session && ['admin', 'manager'].includes(session.role)
  const current = result?.case_brief
  const explanation = result?.provider_explanation ?? (result?.gemini_explanation
    ? {provider: 'gemini' as const, text: result.gemini_explanation} : null)
  return <><LiveCaseFlow/><section id="live-case" aria-label="Connected F-12 case" className="scroll-mt-5 rounded-[28px] border border-white bg-[#fbfbf8] p-5 shadow-[0_5px_20px_#34382b12] sm:p-8">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><span className="rounded-full bg-[#dcebed] px-3 py-1 text-xs font-extrabold uppercase tracking-widest text-[#315665]">Authenticated case workflow</span>
        <h2 className="mt-4 font-display text-[clamp(2rem,4vw,3.4rem)] leading-none tracking-[-.055em]">F-12 evidence desk</h2>
        <p className="mt-3 max-w-[700px] text-sm text-muted">Central RAG routes each request to A1 Demand and Network Risk, A2 Consumer and Field, or both when the problem spans both domains.</p>
      </div>
      <a href="#service-desk" className="inline-flex min-h-11 items-center rounded-full bg-sector-charcoal px-5 text-sm font-extrabold text-white">Open the service desk</a>
    </div>
    {checking ? <p role="status" className="mt-6 text-sm text-muted">Checking server session…</p> : !session ? emailChallenge ? <EmailCodeForm challenge={emailChallenge} verify={verifyEmail}
      restart={() => setEmailChallenge(null)} className="mt-6 grid max-w-md gap-3 rounded-2xl bg-sector-ivory p-4"
      buttonClass="min-h-11 rounded-full bg-sector-charcoal px-5 text-sm font-extrabold text-white disabled:opacity-50"/> :
      <form onSubmit={login} className="mt-6 flex flex-wrap items-end gap-3 rounded-2xl bg-sector-ivory p-4">
      <label className="grid gap-1 text-sm font-bold">Demo username<input className="min-h-11 rounded-xl border border-sector-charcoal/20 bg-white px-3" value={username} onChange={event => setUsername(event.target.value)} autoComplete="username" required /></label>
      <label className="grid gap-1 text-sm font-bold">Password<input className="min-h-11 rounded-xl border border-sector-charcoal/20 bg-white px-3" type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" required /></label>
      <button type="submit" disabled={busy} className="min-h-11 rounded-full bg-sector-charcoal px-5 text-sm font-extrabold text-white disabled:opacity-50">{busy ? 'Signing in…' : 'Sign in to load case'}</button>
      <p className="w-full text-xs text-muted">Use an existing local demo account. Only the backend decides permissions; this visual prototype cannot grant access.</p>
    </form> : <div className="mt-6 flex flex-wrap items-center gap-3"><span className="rounded-full bg-[#e4efe5] px-3 py-2 text-xs font-extrabold">Session: {session.role}</span>{combinedAccess && <button type="button" disabled={busy} onClick={() => void loadCase()} className="min-h-11 rounded-full bg-sector-charcoal px-5 text-sm font-extrabold text-white disabled:opacity-50">{busy ? 'Loading evidence…' : 'Run combined F-12 case'}</button>}</div>}
    {session && ['admin','manager','engineer','support'].includes(session.role) && <form className="mt-4 grid gap-2 rounded-xl bg-sector-ivory p-4" onSubmit={event => {event.preventDefault(); if (problem.trim()) void loadCase(problem.trim())}}>
      <label className="grid gap-1 font-bold">Electricity problem<textarea value={problem} onChange={event => setProblem(event.target.value)} required maxLength={2000} rows={2} className="rounded-lg border border-sector-charcoal/20 bg-white p-3 text-sm" placeholder="Predict F-12 demand and weather for the next 24 hours"/></label>
      <button className="w-fit rounded-full bg-sector-charcoal px-4 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={busy || !problem.trim()}>Investigate</button>
    </form>}
    {error && <p role="alert" className="mt-4 rounded-xl bg-[#fff0df] p-3 text-sm font-bold text-[#70440f]">{error}</p>}
    {result && <div role="status" className="mt-4 space-y-2 rounded-xl bg-sector-ivory p-4 text-sm">
      <p className="font-extrabold">{result.classification.replaceAll('_',' ')} · {result.route.map(agent => agent === 'demand_network' ? 'A1 Demand and Network Risk' : agent === 'consumer_field' ? 'A2 Consumer and Field' : 'Knowledge base').join(' + ')}</p>
      {result.embedding && <p>RAG embeddings <strong>{result.embedding.model}</strong> · {result.embedding.dimensions} dimensions</p>}
      {!current && <p>{result.answer}</p>}
      {explanation && <div className="rounded-lg bg-white p-3">
        <strong>{providerNames[explanation.provider]} explanation · draft</strong>
        <p className="mt-1">{explanation.text}</p>
      </div>}
      {result.provider_error && <p className="text-muted">Using local findings. {result.provider_error}</p>}
      <details><summary className="cursor-pointer font-bold">Retrieved sources · {result.retrieval_method}</summary><ul className="mt-2 space-y-1">
        {result.evidence.map((source, i) => <li key={`${source.source_id}-${i}`}>{source.title} · {source.source_id} · {source.page_or_row ?? source.effective_date}</li>)}
      </ul></details>
    </div>}
    <WeatherForecast prediction={result?.weather_forecast}/>
    {current && <div className="mt-6 grid gap-3 lg:grid-cols-3">
      <article className="rounded-2xl bg-[#27313b] p-5 text-white"><span className="text-xs font-extrabold uppercase tracking-widest text-[#b9dceb]">Demand & network</span><p className="mt-3 font-display text-5xl text-white">{current.network.predicted_24h_peak_pct ?? '—'}%</p><p className="mt-1 text-sm text-white/80">24h predicted peak · typical {current.network.typical_peak_pct ?? '—'}% · {current.network.risk} risk</p></article>
      <article className="rounded-2xl bg-[#e1eef0] p-5">
        <span className="text-xs font-extrabold uppercase tracking-widest">Consumer & field</span>
        <p className="mt-3 font-display text-5xl">{current.complaints.report_count}</p>
        <p className="mt-1 text-sm">Mapped reports · {current.complaints.groups.map(group => `${group.location}/${group.asset_id}: ${group.reports}`).join(' · ')}</p>
        <p className="mt-2 text-xs font-bold">Other feeder kept separate: {current.complaints.separate_other_feeder_refs.slice(0, 5).join(', ') || 'none'}</p>
        {current.complaints.separate_other_feeder_refs.length > 5 && <details className="mt-2 text-xs">
          <summary className="cursor-pointer font-bold">View all {current.complaints.separate_other_feeder_refs.length} separate reports</summary>
          <p className="mt-1 max-h-32 overflow-auto break-words">{current.complaints.separate_other_feeder_refs.join(', ')}</p>
        </details>}
      </article>
      <article className="rounded-2xl bg-[#fff0c7] p-5"><span className="text-xs font-extrabold uppercase tracking-widest">Result validation</span><p className="mt-3 font-display text-3xl">{current.staff_review_required ? 'Staff review' : 'Verify evidence'}</p><p className="mt-2 text-sm">{current.field.evidence_id} inspected {current.field.inspected_asset_id}; {current.field.asset_conflict ? 'asset mapping conflicts' : 'mapping needs review'}. Maintenance gaps: {current.maintenance.coverage_gaps.join(', ') || 'none identified'}.</p></article>
      <div className="rounded-2xl bg-sector-ivory p-5 lg:col-span-2"><h3 className="font-display text-xl">Evidence and handoffs</h3><p className="mt-2 text-sm">{result?.handoff_trace.map(step => `${step.from.replaceAll('_', ' ')} → ${step.to.replaceAll('_', ' ')}`).join(' · ')}</p><ul className="mt-3 grid gap-1 text-xs sm:grid-cols-2">{result?.evidence.filter(source => ['mapping','operating-limit','escalation','outage-procedure','communication'].includes(source.kind)).map(source => <li key={source.source_id} className="rounded-lg bg-white p-2">{source.source_id} · v{source.version} · {source.effective_date} · {source.page_or_row || 'page unknown'}</li>)}</ul></div>
      <div className="rounded-2xl bg-sector-ivory p-5"><h3 className="font-display text-xl">Draft next step</h3><p className="mt-2 text-sm">{current.recommended_actions[0]?.draft || 'Staff review required.'}</p><p className="mt-3 text-xs font-bold">No equipment operation, crew dispatch or public message. Consumer text remains a draft.</p></div>
    </div>}
  </section></>
}

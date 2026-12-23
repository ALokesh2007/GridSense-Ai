import { DatabaseExplorerButton } from './DatabaseExplorer'
import InvestigationHome from './InvestigationHome'
import ConnectedCase from './ConnectedCase'
import AuthGate from './AuthGate'
import AccountSettings, { AccountSettingsButton } from './AccountSettings'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import PowerSector from './PowerSector'
import PowerNetwork from './PowerNetwork'
import PowerAnalytics from './PowerAnalytics'
import EnergyFlows from './EnergyFlows'
import AdminForecastChat, { type ForecastDataset } from './AdminForecastChat'
import EmailCodeForm, { type EmailChallenge } from './EmailCodeForm'
import ServiceDesk from './ServiceDesk'
import Management, { directories } from './Management'
import type { Entry, Log } from './ManagementData'

const ManagerCentre = lazy(() => import('./ManagerCentre'))
const EngineerCentre = lazy(() => import('./EngineerCentre'))
const CustomerSupport = lazy(() => import('./CustomerSupport'))
const FieldCentre = lazy(() => import('./FieldCentre'))
const ConsumerPortal = lazy(() => import('./ConsumerPortal'))
const adminHash = '#admin'
const forecastHash = '#forecast-assistant'
const managerHash = '#manager'
const engineerHash = '#engineer'
const supportHash = '#support'
const fieldHash = '#field'
const consumerHash = '#consumer'
const serviceDeskHash = '#service-desk'
const dashboardPaths: Record<string, string> = {
  admin: adminHash, manager: managerHash, engineer: engineerHash,
  support: supportHash, technician: fieldHash, consumer: consumerHash,
}
type Session = { id: string; role: string; masked_name: string }
type WorkspaceSnapshot = { modules: Entry[][]; versions: Record<string, number>; updated_at: string | null; source: string }
const emptyWorkspace = () => Array.from({ length: 14 }, () => [] as Entry[])
const csrfToken = () => decodeURIComponent(document.cookie.split('; ').find(part => part.startsWith('gridsense_csrf='))?.split('=')[1] ?? '')
async function apiJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  if (options.method && options.method !== 'GET' && path !== '/api/auth/login') headers.set('X-CSRF-Token', csrfToken())
  const response = await fetch(path, { ...options, headers, credentials: 'include' })
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { detail?: string }
    throw new Error(body.detail || `Backend returned ${response.status}`)
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>
}

const loadForecastDataset = (signal: AbortSignal) => apiJson<ForecastDataset>('/api/datasets/workbook/areas', { signal })
async function importForecastWorkbook(file: File) {
  const body = new FormData()
  body.append('file', file)
  await apiJson('/api/datasets/workbook', { method: 'POST', body })
}

const paths = {
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/></>,
  support: <path d="M4 4h16v12h-7l-5 4v-4H4zM8 8h8m-8 4h5"/>,
  chevron: <path d="m6 9 6 6 6-6"/>,
  previous: <path d="m15 6-6 6 6 6"/>,
  next: <path d="m9 6 6 6-6 6"/>,
  arrow: <path d="M6 18 18 6M8 6h10v10"/>,
  bolt: <path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"/>,
  layers: <path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>,
  plus: <path d="M5 12h14m-7-7v14"/>,
  minus: <path d="M5 12h14"/>,
  pin: <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>,
  partly: <><path d="M8 4V2M3 7 1 6m13 0 1-2M4 13a5 5 0 1 1 9-4" stroke="#a76011"/><path d="M8 19a3.5 3.5 0 1 1 0-7h1a5 5 0 0 1 9.5 1.5A2.8 2.8 0 1 1 19 19Z"/></>,
  cloud: <path d="M6 18a4 4 0 0 1-.5-8A6 6 0 0 1 17 9a4.5 4.5 0 1 1 .5 9H6Z"/>,
  rain: <path d="M5 15a3.5 3.5 0 1 1 .7-7A5.5 5.5 0 0 1 16 7a4 4 0 1 1 2 8H5Zm3 3-1 3m5-3-1 3m5-3-1 3"/>,
  wind: <path d="M3 8h12a2.5 2.5 0 1 0-2.5-2.5M2 12h17a2 2 0 1 1-2 2m-13 2h8a2.5 2.5 0 1 1-2.5 2.5"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  check: <path d="m5 12 4 4L19 6"/>,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>,
}

function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

const card = 'min-w-0 rounded-[24px] border border-white/90 bg-[#fbfbf8] shadow-[0_5px_16px_#34382b0b]'
const iconButton = 'grid size-11 shrink-0 cursor-pointer place-items-center rounded-full transition hover:bg-black/8'
const kpis = [{ label: 'Total Generation', value: '124.8', unit: 'MW', change: '+8.2% vs. yesterday', dark: true }, { label: 'Plant Efficiency', value: '94.1', unit: '%', change: 'Within target range', dark: false }]
const performance = [{ label: 'Generated', value: '1240', unit: 'MW' }, { label: 'Daily Target', value: '1500', unit: 'MW' }, { label: 'Uptime', value: '99.1', unit: '%' }]
const asset = [{ label: 'Status', value: 'Online' }, { label: 'Current output', value: '81 MW' }, { label: 'Efficiency', value: '94.1%' }, { label: 'Panel temperature', value: '42°C' }, { label: 'Performance', value: '97%' }, { label: 'Irradiance', value: '820 W/m²' }]
const systems = [
  { name: 'Capture Unit', value: 100, fill: 'from-[#9ccde2] to-[#cee9f0]', note: 'Operating normally.' },
  { name: 'Compression', value: 56, fill: 'from-[#edc530] to-[#f8e69a]', note: 'Pressure is below the operating target.' },
  { name: 'Solar Array', value: 32, fill: 'from-[#ec904d] to-[#f8cfb3]', note: 'Inspect the array’s secondary inverter.' },
]
const points = [[13,67,7,2],[24,91,6,1],[38,49,11,0],[48,85,14,0],[60,51,5,2],[73,113,7,0],[80,57,6,1],[99,69,9,0],[111,60,8,1],[119,75,7,0],[127,45,18,1],[128,102,13,0],[146,90,7,0],[155,117,9,0],[167,93,16,1],[183,103,8,0],[192,76,6,2],[198,43,5,1],[210,92,7,1],[220,32,5,2],[228,94,5,0],[238,62,8,2],[246,44,5,1],[255,84,7,0],[264,57,5,2]]
const forecast = [
  ['sun','Sunny',28,7.8], ['partly','Partly cloudy',27,8.6], ['cloud','Cloudy',24,10.2], ['rain','Light rain',22,9.1],
  ['partly','Partly cloudy',25,7.3], ['sun','Sunny',29,6.4], ['sun','Sunny',30,6.8], ['cloud','Cloudy',26,8.3],
  ['partly','Partly cloudy',27,7.2], ['rain','Light rain',23,9.4], ['sun','Sunny',29,6.3], ['sun','Sunny',31,6.1],
  ['partly','Partly cloudy',29,7.4], ['cloud','Cloudy',26,8.2],
] as const
type Panel = 'Assets' | 'Operations' | 'Analytics' | 'Reports' | 'Solar Array A' | 'Capture Performance' | 'Capture Rate' | 'System Health' | 'Notifications' | 'Profile'

function CardHeading({ title, onClick, icon }: { title: string; onClick?: () => void; icon?: keyof typeof paths }) {
  return <div className="flex min-h-11 items-center justify-between gap-1">
    <h2 className="flex items-center gap-2 text-[15px] leading-tight font-extrabold tracking-[-.025em]">{icon && <Icon name={icon} size={16}/>} {title}</h2>
    {onClick && <button type="button" className={`${iconButton} -mr-2`} aria-label={`Open ${title} details`} onClick={onClick}><Icon name="arrow" size={16}/></button>}
  </div>
}

function Avatar() {
  return <svg aria-hidden="true" viewBox="0 0 42 42" className="size-9 shrink-0 rounded-full">
    <defs><linearGradient id="avatar-bg"><stop stopColor="#e4c8a6"/><stop offset="1" stopColor="#a6b9ab"/></linearGradient></defs>
    <path fill="url(#avatar-bg)" d="M0 0h42v42H0z"/><path fill="#3b2d24" d="M11 34c-2-8-3-21 3-26C22 1 33 8 32 18l2 16z"/><path fill="#29443e" d="M3 42c2-9 10-13 18-13s16 4 18 13z"/><path fill="#b67f5c" d="M17 26h8v7l-4 4-4-4z"/><path fill="#d7a681" d="M14 16c3-1 7-4 8-6 2 3 5 5 7 6v6c0 5-4 8-8 8s-7-4-7-8z"/><path d="M17 20h1m6 0h1m-6 5q2 2 4 0" fill="none" stroke="#65483b" strokeLinecap="round"/>
  </svg>
}

function Gauge({ open }: { open: () => void }) {
  const heights = [10,17,13,22,26,17,32,21,38,33,23,45,30,24,29,24,39,32,20,36,25,34,43,34,25,37,27,33,40,26,39,31,46,34,38,26,43,36,49,35,48,41]
  return <section className={`${card} relative isolate flex flex-col overflow-hidden bg-[#d5e7e8] px-4 pb-3 sm:px-4 xl:px-[17px] min-[1100px]:col-start-3 min-[1100px]:row-span-2 min-[1100px]:row-start-1`} aria-label="Capture performance">
    <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_67%_68%,#ed8542_4%,transparent_65%),radial-gradient(ellipse_at_38%_47%,#fbdc63_15%,#f3d679_36%,transparent_69%),linear-gradient(154deg,#9bc8d6,#c8dfe5_79%,#c0d9e3)]"/>
    <div className="pt-2"><CardHeading title="Capture Performance" onClick={open}/></div>
    <div className="relative min-h-[206px] flex-1">
      <svg aria-hidden="true" className="absolute inset-x-0 top-0 mx-auto h-full w-full" viewBox="0 0 300 225">
        <defs><linearGradient id="gauge-ticks"><stop stopColor="#fff2bd"/><stop offset=".55" stopColor="#fff8e2"/><stop offset="1" stopColor="#fff2df"/></linearGradient><linearGradient id="histogram" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="#fffaf0"/><stop offset="1" stopColor="#fff5df" stopOpacity=".31"/></linearGradient></defs>
        {Array.from({length: 68}, (_, i) => {
          const a = (168 + i * 204 / 67) * Math.PI / 180
          const inner = i % 6 === 0 ? 111 : 115
          return <line key={i} x1={150 + inner * Math.cos(a)} y1={146 + inner * Math.sin(a)} x2={150 + 126 * Math.cos(a)} y2={146 + 126 * Math.sin(a)} stroke="url(#gauge-ticks)" strokeOpacity={i < 61 ? .95 : .35} strokeWidth={i % 6 === 0 ? 2.5 : 1.65} strokeLinecap="round"/>
        })}
        <path d="M22 206H279" stroke="#fff6df" strokeOpacity=".48"/>
        {heights.map((height, i) => <rect key={i} x={23 + i * 6.13} y={205 - height} width="2.6" height={height} rx="1.3" fill="url(#histogram)"/>)}
      </svg>
      <div className="absolute inset-x-0 top-[32%] text-center text-[#382519]">
        <div className="font-display text-[62px] leading-none tracking-[-.075em]">90<span className="ml-1.5 text-[25px] tracking-normal">%</span></div>
        <div className="mt-2 text-sm font-extrabold">Energy Efficiency</div>
      </div>
    </div>
    <div className="grid grid-cols-3 gap-1.5">
      {performance.map(item => <div key={item.label} className="min-w-0 rounded-[15px] bg-[#fffdf3]/90 px-2 py-2.5 xl:px-3">
        <div className="text-sm leading-tight text-[#4c4639]">{item.label}</div>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-1 font-display text-xl leading-none tracking-tight">{item.value}<span className="font-sans text-xs font-extrabold tracking-normal">{item.unit}</span></div>
      </div>)}
    </div>
  </section>
}

function CaptureChart({ open }: { open: () => void }) {
  const [visible, setVisible] = useState([true, true, true])
  const labels = ['Solar', 'Wind', 'Storage']
  const colors = ['#f3cf4c', '#ed9b55', '#f2be9e']
  return <section className={`${card} flex flex-col px-4 pt-1 min-[1100px]:col-start-2 min-[1100px]:row-start-2`}>
    <CardHeading title="Capture Rate" onClick={open}/>
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <div className="font-display text-[37px] leading-none tracking-[-.06em]">52.4 <span className="font-sans text-sm font-bold tracking-normal">MW</span></div>
      <span className="flex items-center gap-0.5 rounded-full bg-[#e7f1df] px-2 py-1 text-xs font-extrabold text-[#355c32]"><Icon name="arrow" size={12}/> 14.2%</span>
    </div>
    <svg role="img" aria-label={`Energy capture from 06:00 to 18:00; displayed: ${labels.filter((_, i) => visible[i]).join(', ') || 'none'}`} viewBox="0 13 280 115" preserveAspectRatio="none" className="mt-2 min-h-[98px] w-full flex-1">
      {[33, 61, 89, 117].map(y => <path key={y} d={`M3 ${y}H277`} stroke="#e8e7dd" strokeDasharray="3 4"/>)}
      {points.map(([x, y, radius, category], i) => visible[category] && <circle key={i} cx={x} cy={y} r={radius} fill={colors[category]} fillOpacity=".87" stroke="#fbfbf8" strokeWidth="1.2"><title>{labels[category]} · {Math.round(17 + (123 - y) / 2.4)} MW</title></circle>)}
    </svg>
    <div className="flex justify-between text-xs font-semibold text-muted">{['06:00','09:00','12:00','15:00','18:00'].map(time => <span key={time}>{time}</span>)}</div>
    <div className="flex justify-between gap-1">
      {labels.map((label, i) => <button key={label} type="button" aria-pressed={visible[i]} onClick={() => setVisible(visible.map((value, j) => i === j ? !value : value))} className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-0.5 text-xs font-bold text-muted hover:bg-black/5">
        <span className="size-2 rounded-full" style={{ backgroundColor: visible[i] ? colors[i] : '#aaaba4' }}/><span className={visible[i] ? '' : 'line-through'}>{label}</span>
      </button>)}
    </div>
  </section>
}

function AssetRows() {
  return <dl className="space-y-2.5">
    {asset.map(({label, value}) => <div key={label} className="flex items-center justify-between gap-2 text-sm leading-tight">
      <dt className="text-muted">{label}</dt>
      <dd className={label === 'Status' ? 'flex items-center gap-1 rounded-full bg-[#e5f0dd] px-2 py-1 text-xs font-extrabold text-[#345d35]' : 'shrink-0 font-extrabold'}>{label === 'Status' && <span className="size-1.5 rounded-full bg-[#4f8752]"/>}{value}</dd>
    </div>)}
  </dl>
}

function SolarImage() {
  const [failed, setFailed] = useState(false)
  return failed ? <div className="grid h-[93px] place-items-center rounded-xl bg-[#e4ebee] text-sm text-muted">Solar panel image unavailable</div> : <img src={`${import.meta.env.BASE_URL}kinetiq-solar.webp`} onError={() => setFailed(true)} alt="Blue photovoltaic solar panel array" className="h-[93px] w-full rounded-xl object-cover mix-blend-multiply"/>
}

function SystemHealth({ open }: { open: () => void }) {
  const count = systems.filter(system => system.value < 80).length
  return <section className={`${card} flex min-h-[308px] flex-col px-4 pt-1 pb-3 min-[1100px]:col-start-2 min-[1100px]:row-start-3`}>
    <CardHeading title="System Health" onClick={open}/>
    <p className="mb-4 flex items-baseline gap-2 text-sm font-semibold"><strong className="font-display text-[35px] leading-none font-normal">{count}</strong> systems require attention</p>
    <div className="grid min-h-[155px] flex-1 grid-cols-3 gap-2">
      {systems.map(system => <div key={system.name} className="flex min-w-0 flex-col gap-2">
        <div className="relative isolate flex min-h-[120px] flex-1 justify-center overflow-hidden rounded-[14px] bg-[#eeeee8] p-2" style={{ backgroundImage:'repeating-linear-gradient(135deg, transparent 0 3px, #d0d2c94d 3px 4px)' }}>
          <div className={`absolute inset-x-0 bottom-0 -z-10 rounded-[13px] bg-gradient-to-b ${system.fill}`} style={{height:`${system.value}%`}}/>
          <span className="grid size-9 place-items-center rounded-full bg-[#fffff9] text-xs font-extrabold shadow-sm">{system.value}%</span>
        </div>
        <p className="flex min-h-9 items-start justify-center text-center text-sm leading-tight font-bold">{system.name}</p>
      </div>)}
    </div>
  </section>
}

function Weather() {
  const [range, setRange] = useState(7)
  const dates = forecast.map((_, i) => { const day = new Date(); day.setDate(day.getDate() + i); return day })
  const conditions = { sun: '#9b5b17', partly: '#4d6877', cloud: '#4d6877', rain: '#426b80' }
  return <section className={`${card} flex min-h-[308px] flex-col px-4 pt-1 pb-2 min-[1100px]:col-start-3 min-[1100px]:row-start-3`}>
    <CardHeading title="Weather Forecast"/>
    <div role="group" aria-label="Forecast range" className="grid grid-cols-3 rounded-full bg-[#edeee8] p-0.5">
      {[3, 7, 14].map(days => <button key={days} type="button" aria-pressed={range === days} onClick={() => setRange(days)} className={`min-h-11 cursor-pointer rounded-full text-sm font-bold transition ${range === days ? 'bg-[#252821] text-white shadow-sm' : 'text-muted hover:bg-white'}`}>{days} Days</button>)}
    </div>
    <div className="mt-2 grid grid-cols-[minmax(0,1fr)_3.6rem_4.75rem] gap-1 px-1 text-xs font-extrabold text-muted"><span>Conditions</span><span className="text-right">Temp.</span><span className="text-right">Wind</span></div>
    <div tabIndex={0} aria-label={`${range}-day weather forecast`} className="mt-1 max-h-[220px] overflow-y-auto rounded-md pr-1 [scrollbar-color:#c5c9bd_transparent] [scrollbar-width:thin]" key={range}>
      {forecast.slice(0,range).map(([icon, condition, degrees, wind], i) => <div key={i} className="grid min-h-[29px] grid-cols-[minmax(0,1fr)_3.6rem_4.75rem] items-center gap-1 border-b border-[#eaeae2] px-1 py-1 text-sm last:border-0">
        <div className="flex min-w-0 items-center gap-1.5" title={condition}><span className="shrink-0" style={{color:conditions[icon]}}><Icon name={icon} size={16}/></span><span className="font-extrabold">{i === 0 ? 'Today' : dates[i].toLocaleDateString('en-US',{weekday:'short'})}{i > 6 && <span className="ml-1 text-xs font-semibold text-muted">{dates[i].getDate()}</span>}<span className="sr-only">, {condition}</span></span></div>
        <span className="text-right font-extrabold tabular-nums">{degrees}°C</span>
        <span className="text-right font-semibold whitespace-nowrap text-muted tabular-nums">{wind.toFixed(1)} m/s</span>
      </div>)}
    </div>
  </section>
}

function DataRows({ rows }: { rows: { label: string; value: string }[] }) {
  return <dl className="divide-y divide-[#e4e6dc] rounded-2xl bg-[#f2f3ec] px-4">
    {rows.map(row => <div key={row.label} className="flex justify-between gap-4 py-3 text-sm"><dt className="text-muted">{row.label}</dt><dd className="text-right font-extrabold">{row.value}</dd></div>)}
  </dl>
}

function DetailDialog({ panel, close, open, readAlerts, session }: { panel: Panel; close: () => void; open: (p: Panel) => void; readAlerts: () => void; session: Session | null }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => { element?.close() } }, [])
  const link = (label: string, target: Panel) => <button type="button" onClick={() => open(target)} className="flex min-h-11 w-full cursor-pointer items-center justify-between rounded-xl bg-[#edf0e5] px-4 text-left text-sm font-extrabold hover:bg-[#e4e9d9]">{label}<Icon name="arrow" size={16}/></button>
  const download = () => {
    const csv = ['Metric,Value,Unit', ...kpis.map(kpi => `${kpi.label},${kpi.value},${kpi.unit}`), 'Capture Rate,52.4,MW', ...performance.map(item => `${item.label},${item.value},${item.unit}`)].join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'kinetiq-plant-summary.csv'; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  let content: ReactNode
  switch (panel) {
    case 'Assets': content = <>{link('Solar Array A · 81 MW · Online', 'Solar Array A')}<DataRows rows={[{ label:'Wind turbines', value:'3 online' }, { label:'Capture unit', value:'Online' }]}/></>; break
    case 'Solar Array A': content = <><SolarImage/><AssetRows/><DataRows rows={[{ label:'Asset ID', value:'SOL-A-01' }, { label:'Location', value:'West field' }]}/></>; break
    case 'Operations':
    case 'System Health': content = <>{systems.map(system => <div key={system.name} className="rounded-xl bg-[#f0f1e9] p-4 text-sm"><div className="flex justify-between gap-2 font-extrabold"><span>{system.name}</span><span>{system.value}%</span></div><p className="mt-1 text-muted">{system.note}</p></div>)}</>; break
    case 'Analytics': content = <>{link('Explore capture rate', 'Capture Rate')}{link('Explore capture performance', 'Capture Performance')}</>; break
    case 'Capture Rate': content = <DataRows rows={[{label:'Current capture',value:'52.4 MW'},{label:'Previous period',value:'45.9 MW'},{label:'Change',value:'+14.2%'},{label:'Chart window',value:'06:00–18:00 local time'}]}/>; break
    case 'Capture Performance': content = <DataRows rows={[{label:'Energy efficiency',value:'90%'},...performance.map(item => ({label:item.label,value:`${item.value}${item.unit === '%' ? '' : ' '}${item.unit}`}))]}/>; break
    case 'Reports': content = <><p className="text-sm text-muted">Download a CSV snapshot of the generation, efficiency, and capture metrics shown on this dashboard.</p><button onClick={download} type="button" className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-ink px-4 text-sm font-extrabold text-white"><Icon name="download" size={16}/> Download plant summary</button></>; break
    case 'Notifications': content = <>{systems.filter(system => system.value < 80).map(system => <div key={system.name} className="rounded-xl bg-[#fff0d9] p-4 text-sm"><strong>{system.name}</strong><p className="mt-1">{system.note}</p></div>)}<button type="button" onClick={() => { readAlerts(); close() }} className="flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-xl bg-ink px-4 text-sm font-bold text-white"><Icon name="check" size={16}/> Mark all as read</button></>; break
    case 'Profile': content = <><AccountSettings/><DataRows rows={[{label:'Account',value:session?.masked_name || 'Guest'},{label:'Role',value:session?.role || 'Not signed in'},{label:'Data',value:'Local synthetic GridSense demo'}]}/></>; break
  }
  return <dialog ref={dialog} onCancel={close} onClick={event => { if (event.target === event.currentTarget) close() }} aria-labelledby="panel-title" className="fixed inset-0 m-auto max-h-[calc(100dvh-32px)] w-[min(480px,calc(100%-32px))] overflow-y-auto rounded-[24px] border border-white bg-[#fbfbf7] p-0 text-ink shadow-2xl backdrop:bg-[#252a24]/45">
    <div className="p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-4"><h2 id="panel-title" className="font-display text-[30px] leading-tight tracking-tight">{panel}</h2><button autoFocus type="button" onClick={close} aria-label="Close details" className={`${iconButton} bg-[#eeefe8]`}><Icon name="close"/></button></div>
      <div className="flex flex-col gap-3">{content}</div>
    </div>
  </dialog>
}

export default function App() {
  const [route,setRoute]=useState(window.location.hash)
  useEffect(()=>{const sync=()=>setRoute(window.location.hash);window.addEventListener('hashchange',sync);return()=>window.removeEventListener('hashchange',sync)},[])
  return <AuthGate route={route}>{route==='#investigate'?<InvestigationHome/>:<WorkspaceApp/>}</AuthGate>
}

function WorkspaceApp() {
  const [adminDashboard, setAdminDashboard] = useState(() => [adminHash, forecastHash].includes(window.location.hash))
  const [manager, setManager] = useState(() => window.location.hash === managerHash)
  const [engineer, setEngineer] = useState(() => window.location.hash === engineerHash)
  const [support, setSupport] = useState(() => window.location.hash === supportHash)
  const [field, setField] = useState(() => window.location.hash === fieldHash)
  const [consumer, setConsumer] = useState(() => window.location.hash === consumerHash)
  const [deskOnly, setDeskOnly] = useState(() => window.location.hash === serviceDeskHash)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [navPage, setNavPage] = useState(0)
  const [directory, setDirectory] = useState<number | null>(null)
  const [workspace, setWorkspace] = useState<Entry[][]>(emptyWorkspace)
  const [session, setSession] = useState<Session | null>(null)
  const [workspaceLoading, setWorkspaceLoading] = useState(true)
  const [workspaceError, setWorkspaceError] = useState('')
  const [loginName, setLoginName] = useState(() => adminDashboard ? 'admin' : 'manager')
  const [loginPassword, setLoginPassword] = useState('')
  const [emailChallenge, setEmailChallenge] = useState<EmailChallenge | null>(null)
  const [signingIn, setSigningIn] = useState(false)
  const versions = useRef<Record<string, number>>({})
  const [activity, setActivity] = useState<Log[]>([])
  const [recordId, setRecordId] = useState<string | null>(null)
  const home = useRef<HTMLButtonElement>(null)
  const [unread, setUnread] = useState(true)
  const [zoom, setZoom] = useState(0)
  const [markers, setMarkers] = useState(true)
  const [imageFailed, setImageFailed] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const profile = useRef<HTMLDivElement>(null)
  const profileButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash
      setAdminDashboard([adminHash, forecastHash].includes(hash))
      setManager(hash === managerHash)
      setEngineer(hash === engineerHash)
      setSupport(hash === supportHash)
      setField(hash === fieldHash)
      setConsumer(hash === consumerHash)
      setDeskOnly(hash === serviceDeskHash)
    }
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  const refreshWorkspace = async () => {
    setWorkspaceLoading(true)
    try {
      const user = await apiJson<Session>('/api/auth/me')
      const snapshot = await apiJson<WorkspaceSnapshot>('/api/workspace')
      setSession(user)
      setWorkspace(snapshot.modules)
      versions.current = snapshot.versions
      setWorkspaceError('')
    } catch (error) {
      setSession(null)
      setWorkspace(emptyWorkspace())
      versions.current = {}
      if (error instanceof Error && !/401|Authenticated server session/.test(error.message)) setWorkspaceError(error.message)
    } finally { setWorkspaceLoading(false) }
  }
  useEffect(() => {
    void refreshWorkspace()
    window.addEventListener('gridsense-session-changed', refreshWorkspace)
    window.addEventListener('gridsense-session-expired', refreshWorkspace)
    return () => {window.removeEventListener('gridsense-session-changed', refreshWorkspace);window.removeEventListener('gridsense-session-expired', refreshWorkspace)}
  }, [])
  const enterManager = () => { setProfileOpen(false); setPanel(null); setManager(true); window.location.hash = managerHash }
  const enterEngineer = () => { setProfileOpen(false); setPanel(null); setEngineer(true); window.location.hash = engineerHash }
  const enterSupport = () => { setProfileOpen(false); setPanel(null); setSupport(true); window.location.hash = supportHash }
  const enterField = () => { setProfileOpen(false); setPanel(null); setField(true); window.location.hash = fieldHash }
  const leaveManager = () => {
    window.location.hash = '#overview'
    setAdminDashboard(false)
    setManager(false)
    setEngineer(false)
    setSupport(false)
    setField(false)
    setConsumer(false)
    setDeskOnly(false)
    requestAnimationFrame(() => profileButton.current?.focus())
  }
  useEffect(() => {
    if (!profileOpen) return
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !profile.current?.contains(event.target)) setProfileOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setProfileOpen(false); profileButton.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [profileOpen])
  const navPages = Math.ceil(directories.length / 5)
  const closeDirectory = () => {
    if (directory !== null) setNavPage(Math.floor(directory / 5))
    setDirectory(null)
  }
  const goDirectory = (index: number, id?: string) => {
    if (session?.role !== 'admin') { setWorkspaceError('Sign in as an administrator to open management modules.'); return }
    setPanel(null); setNavPage(Math.floor(index / 5)); setRecordId(id ?? null); setDirectory(index)
  }
  const updateRecord = async (index:number, record:Entry, message:string): Promise<Entry | undefined> => {
    const key = `${index}:${record.id}`
    const prior = versions.current[key]
    try {
      if (index === 3 && !prior && !record.id.startsWith('C-')) {
        if (record.photo || record.consumerFollowupPhoto) throw new Error('Photo evidence is not connected to the complaint API. Submit the text without an attachment.')
        const created = await apiJson<{id:string}>('/api/complaints', { method: 'POST', body: JSON.stringify({ type: record.category || record.name, location: `${record.village} · ${record.street}`, description: record.description || record.info, service_number: record.connectionId || null }) })
        await refreshWorkspace()
        return { ...record, id: created.id, source: 'canonical-complaint' }
      }
      if (session?.role === 'consumer' && index === 3 && record.id.startsWith('C-')) {
        if (record.photo || record.consumerFollowupPhoto) throw new Error('Photo evidence is not connected to the complaint API. Submit the text without an attachment.')
        const follow = message.includes('Additional information') ? 'Additional information' : message.includes('Service feedback') ? 'Service feedback' : message.includes('Request reopening') ? 'Request reopening' : 'Request an update'
        await apiJson(`/api/complaints/${encodeURIComponent(record.id)}/followups`, { method: 'POST', body: JSON.stringify({ kind: follow, note: (record.consumerFollowup || '').split('\n').at(-1)?.slice(0, 600) || '' }) })
        await refreshWorkspace()
        return record
      }
      const saved = await apiJson<{record:Entry;version:number}>(`/api/workspace/records/${index}/${encodeURIComponent(record.id)}`, {
        method: 'PUT', headers: prior ? { 'If-Match': String(prior) } : { 'If-None-Match': '*' },
        body: JSON.stringify({ record }),
      })
      versions.current[key] = saved.version
      setWorkspace(current=>current.map((rows,i)=>i!==index?rows:rows.some(row=>row.id===record.id)?rows.map(row=>row.id===record.id?saved.record:row):[saved.record,...rows]))
      setActivity(current=>[{id:record.id,index,message,time:Date.now()},...current])
      setWorkspaceError('')
      return saved.record
    } catch (error) {
      await refreshWorkspace()
      setWorkspaceError(error instanceof Error ? error.message : 'Save failed')
      return undefined
    }
  }
  const requestedRole = manager ? 'manager' : engineer ? 'engineer' : support ? 'support' : field ? 'technician' : consumer ? 'consumer' : adminDashboard ? 'admin' : null
  const roleAllowed = !requestedRole || session?.role === 'admin' || session?.role === requestedRole || (session?.role === 'manager' && requestedRole === 'engineer')
  const roleReady = requestedRole && session && roleAllowed && !workspaceLoading
  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (signingIn) return
    setSigningIn(true)
    setWorkspaceError('')
    try {
      const result = await apiJson<Session | EmailChallenge>('/api/auth/login', {
        method: 'POST', body: JSON.stringify({ username: loginName, password: loginPassword }),
      })
      if ('verification_required' in result) setEmailChallenge(result)
      else await finishSignIn()
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : 'Sign-in failed')
    } finally {
      setLoginPassword('')
      setSigningIn(false)
    }
  }
  async function finishSignIn() {
    setEmailChallenge(null)
    await refreshWorkspace()
    window.dispatchEvent(new Event('gridsense-session-changed'))
  }
  async function verifyEmail(challengeId: string, code: string) {
    await apiJson('/api/auth/verify-email', {
      method: 'POST', body: JSON.stringify({ challenge_id: challengeId, code }),
    })
    await finishSignIn()
  }
  const signOut = async () => {
    try {
      await apiJson('/api/auth/logout', { method: 'POST' })
      await refreshWorkspace()
      window.dispatchEvent(new Event('gridsense-session-changed'))
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : 'Sign-out failed')
    }
  }
  useEffect(() => {
    if (directory === null) return
    if (!recordId) document.getElementById('management-heading')?.focus()
  }, [directory])
  const showAdminTools = session?.role === 'admin' && (!requestedRole || adminDashboard)
  const showSignIn = (deskOnly || requestedRole) && !workspaceLoading && (!session || !roleAllowed)
  return <>
    {session && !deskOnly && <div className="mx-auto flex max-w-[1600px] items-center justify-end gap-3 px-4 pt-3 text-sm"><span>{session.role} account</span>{session.role==='admin'&&<DatabaseExplorerButton/>}<AccountSettingsButton/></div>}
    {workspaceError && <div role="alert" className="fixed left-4 right-4 top-3 z-[100] mx-auto max-w-xl rounded-xl bg-[#fff0df] p-4 text-sm font-bold text-[#70440f] shadow-xl">
      {workspaceError}<button type="button" className="ml-3 underline" onClick={()=>setWorkspaceError('')}>Dismiss</button>
    </div>}
    {showSignIn && <section className="mx-auto mt-12 max-w-md rounded-2xl bg-white p-6 shadow-lg">
      <h1 className="font-display text-3xl">Server sign-in required</h1>
      <p className="mt-2 text-sm">Sign in to {deskOnly ? 'the service desk' : 'the ' + requestedRole + ' dashboard'}.</p>
      {!session ? emailChallenge ? <EmailCodeForm challenge={emailChallenge} verify={verifyEmail}
        restart={() => setEmailChallenge(null)} className="mt-4 grid gap-3"
        buttonClass="rounded-lg bg-sector-charcoal p-3 font-bold text-white disabled:opacity-50"/> :
        <form onSubmit={signIn} className="mt-4 grid gap-3">
        <label className="grid gap-1 text-sm font-bold">Username<input autoComplete="username" className="rounded-lg border p-3" value={loginName} onChange={event=>setLoginName(event.target.value)} required /></label>
        <label className="grid gap-1 text-sm font-bold">Password<input type="password" autoComplete="current-password" className="rounded-lg border p-3" value={loginPassword} onChange={event=>setLoginPassword(event.target.value)} required /></label>
        <button disabled={signingIn} className="rounded-lg bg-sector-charcoal p-3 font-bold text-white disabled:opacity-50">{signingIn ? 'Signing in…' : 'Sign in'}</button>
      </form> : <>
        <p className="mt-4 text-sm font-bold">Signed in as {session.role}. This page requires {requestedRole} access.</p>
        <button type="button" className="mt-4 mr-4 text-sm font-bold underline" onClick={() => void signOut()}>Sign out</button>
      </>}
      <button type="button" className="mt-4 text-sm font-bold underline" onClick={leaveManager}>Return to overview</button>
    </section>}
    {deskOnly && workspaceLoading && !session && <p role="status" className="p-6 text-sm">Checking your session…</p>}
    {deskOnly && session && <div id="service-desk">
      <div className="mx-auto flex max-w-[1540px] flex-wrap items-center justify-end gap-4 px-4 pt-4 text-sm font-bold">
        <span>Signed in as {session.role}</span>
        {dashboardPaths[session.role] && <a href={dashboardPaths[session.role]} className="underline">Open role dashboard</a>}
        <button type="button" className="underline" onClick={() => void signOut()}>Sign out</button>
      </div>
      <ServiceDesk key={session.id} role={session.role}/>
    </div>}
    {!deskOnly && <main hidden={Boolean(requestedRole && (!adminDashboard || !roleReady))} className="mx-auto max-w-[1600px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-7">
    <div className="overflow-hidden rounded-[28px] border border-white bg-[#f5f5ef] shadow-[0_18px_65px_#32362923]">
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-[#f6f6f1] px-3 py-2 sm:px-5 min-[1100px]:min-h-[68px]">
        <button ref={home} type="button" onClick={() => { setPanel(null); setDirectory(null); setNavPage(0) }} aria-label="Kinetiq overview" className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-0.5">
          <span className="grid size-8 place-items-center rounded-full bg-[linear-gradient(145deg,#ffdd74,#e7983a)] text-[#3e2c16]"><Icon name="sun" size={20}/></span>
          <span className="font-display text-[24px] font-medium tracking-[-.05em]">Kinetiq<span className="text-[#9c5c1c]">.</span></span>
        </button>
        <div className="order-1 flex w-full shrink-0 flex-wrap gap-1.5 lg:w-auto min-[1460px]:order-none">
        <button type="button" onClick={enterEngineer} className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-sector-sky px-3 text-sm font-extrabold text-sector-charcoal hover:bg-sector-blue sm:flex-none">
          <Icon name="bolt" size={16}/> Engineer Control Centre <Icon name="arrow" size={14}/>
        </button>
        <button type="button" onClick={enterSupport} className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-sector-sky px-3 text-sm font-extrabold text-sector-charcoal hover:bg-sector-blue sm:flex-none">
          <Icon name="support" size={16}/> Customer Support Centre <Icon name="arrow" size={14}/>
        </button>
        <button type="button" onClick={enterField} className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-sector-sky px-3 text-sm font-extrabold text-sector-charcoal hover:bg-sector-blue sm:flex-none">
          <Icon name="pin" size={16}/> Field Operations Centre <Icon name="arrow" size={14}/>
        </button>
        <a href={consumerHash} onClick={()=>{setPanel(null);setProfileOpen(false);setConsumer(true)}} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-sector-sky px-3 text-sm font-extrabold text-sector-charcoal hover:bg-sector-blue sm:flex-none">
          <Icon name="bolt" size={16}/> Consumer Portal <Icon name="arrow" size={14}/>
        </a>
        </div>
        <nav aria-label="Management modules" className="order-last flex w-full min-w-0 items-center gap-1 rounded-[25px] bg-white p-1 min-[1460px]:order-none min-[1460px]:w-auto min-[1460px]:flex-1">
          <button type="button" aria-label="Previous management modules" disabled={navPage === 0} onClick={() => setNavPage(page => page - 1)} className={`${iconButton} bg-[#f0f1eb] disabled:cursor-default disabled:text-[#6b7468]`}><Icon name="previous" size={16}/></button>
          <div key={navPage} className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-1 py-0.5 [scrollbar-width:thin] min-[1250px]:justify-center">
            {directories.slice(navPage * 5, navPage * 5 + 5).map((item, index) => {
              const key = navPage * 5 + index
              return <button key={item.label} type="button" aria-pressed={directory === key} aria-controls={directory === key ? 'management-directory' : undefined} onClick={() => goDirectory(key)} className={`min-h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-full px-2.5 text-sm font-bold transition lg:px-3 ${directory === key ? 'bg-[#262922] text-white' : 'text-muted hover:bg-[#efefe9]'}`}>{item.label}</button>
            })}
          </div>
          <span aria-live="polite" aria-atomic="true" className="shrink-0 px-1 text-xs font-extrabold text-muted"><span className="sr-only">Module group </span>{navPage + 1}/{navPages}</span>
          <button type="button" aria-label="Next management modules" disabled={navPage === navPages - 1} onClick={() => setNavPage(page => page + 1)} className={`${iconButton} bg-sector-sky disabled:cursor-default disabled:bg-[#f0f1eb] disabled:text-[#6b7468]`}><Icon name="next" size={16}/></button>
        </nav>
        <div className="flex items-center gap-1.5 sm:gap-2">
          {showAdminTools && <a href={forecastHash} className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full bg-sector-sky px-3 text-sm font-extrabold hover:bg-sector-blue"><Icon name="bolt" size={16}/> AI load forecast</a>}
          <button type="button" aria-label={unread ? 'Notifications, 2 unread' : 'Notifications'} aria-haspopup="dialog" onClick={() => setPanel('Notifications')} className={`${iconButton} relative bg-white`}><Icon name="bell" size={19}/>{unread && <span className="absolute top-[9px] right-[10px] size-2 rounded-full border border-white bg-[#c97432]"/>}</button>
          <div ref={profile} className="relative" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setProfileOpen(false) }}>
            <button ref={profileButton} type="button" aria-label={`${session?.masked_name || 'Guest'} profile`} aria-expanded={profileOpen} aria-controls="profile-dropdown" onClick={() => setProfileOpen(!profileOpen)} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-white p-1 pr-2 text-left hover:bg-[#e9ece3] sm:pr-3">
              <Avatar/><span className="hidden leading-tight sm:block"><strong className="block text-sm font-extrabold">{session?.masked_name || 'Guest'}</strong><span className="block text-sm text-muted">{session?.role || 'Sign in required'}</span></span><Icon name="chevron" size={14}/>
            </button>
            <div id="profile-dropdown" hidden={!profileOpen} className="absolute top-full right-0 mt-2 w-60 rounded-2xl border border-white bg-[#fafaf5] p-3 shadow-xl">
              <div className="px-2 pt-1 pb-2 text-sm"><strong className="block">{session?.masked_name || 'Guest'}</strong><span className="text-muted">{session?.role || 'Sign in required'}</span></div>
              <button type="button" onClick={() => { setProfileOpen(false); profileButton.current?.focus(); setPanel('Profile') }} className="flex min-h-11 w-full cursor-pointer items-center justify-between rounded-xl bg-[#edf0e5] px-3 text-left text-sm font-extrabold hover:bg-[#e4e9d9]">Profile & settings <Icon name="arrow" size={15}/></button>
              <a href={adminHash} onClick={() => { setProfileOpen(false); setLoginName('admin') }} className="mt-1 flex min-h-11 items-center justify-between rounded-xl px-3 text-sm font-extrabold hover:bg-[#e4e9d9]">Admin dashboard <Icon name="arrow" size={15}/></a>
              {session && <button type="button" onClick={() => {setProfileOpen(false); void signOut()}} className="mt-1 flex min-h-11 w-full items-center rounded-xl px-3 text-sm font-extrabold hover:bg-[#e4e9d9]">Sign out</button>}
              <button type="button" onClick={enterManager} className="mt-1 flex min-h-11 w-full cursor-pointer items-center justify-between rounded-xl px-3 text-left text-sm font-extrabold hover:bg-[#e4e9d9]">Manager Control Centre <Icon name="arrow" size={15}/></button>
              <button type="button" onClick={enterEngineer} className="mt-1 flex min-h-11 w-full cursor-pointer items-center justify-between rounded-xl px-3 text-left text-sm font-extrabold hover:bg-[#e4e9d9]">Engineer Control Centre <Icon name="arrow" size={15}/></button>
              <button type="button" onClick={enterSupport} className="mt-1 flex min-h-11 w-full cursor-pointer items-center justify-between rounded-xl px-3 text-left text-sm font-extrabold hover:bg-[#e4e9d9]">Customer Support Centre <Icon name="arrow" size={15}/></button>
              <button type="button" onClick={enterField} className="mt-1 flex min-h-11 w-full cursor-pointer items-center justify-between rounded-xl px-3 text-left text-sm font-extrabold hover:bg-[#e4e9d9]">Field Operations Centre <Icon name="arrow" size={15}/></button>
            </div>
          </div>
        </div>
      </header>
      {showAdminTools && <div className="p-3 sm:p-4">
        <AdminForecastChat key={session.id} loadDataset={loadForecastDataset} importWorkbook={importForecastWorkbook} ask={(question, signal) => apiJson('/api/chat', {
          method: 'POST', body: JSON.stringify({ question }), signal,
        })}/>
      </div>}
      {directory !== null && <Management key={directory} index={directory} recordId={recordId} workspace={workspace} logs={activity} go={goDirectory} update={updateRecord} close={() => { closeDirectory(); home.current?.focus() }}/>}
      <div hidden={directory !== null} className={`${directory === null ? 'grid' : 'hidden'} relative isolate gap-3 p-3 sm:grid-cols-2 sm:p-4 min-[1100px]:grid-cols-[minmax(0,1.9fr)_minmax(0,.9fr)_minmax(0,1fr)] min-[1100px]:grid-rows-[120px_238px_318px]`}>
        <div aria-hidden="true" className="absolute inset-0 -z-20 bg-[linear-gradient(115deg,#cfe4e9_25%,#eeeee7_70%,#e7ebE8)]"/>
        <section aria-label="North Ridge Energy Park site view" className="supplied-site-view relative isolate min-h-[600px] overflow-hidden rounded-[24px] bg-[#cce1e8] sm:col-span-2 min-[1100px]:col-span-1 min-[1100px]:row-span-3 min-[1100px]:-mt-4 min-[1100px]:-mb-4 min-[1100px]:-ml-4 min-[1100px]:min-h-0 min-[1100px]:rounded-none">
          {!imageFailed && <img className="absolute inset-0 z-0 h-full w-full object-cover object-[56%_center] transition-transform duration-500" style={{transform:`scale(${1 + zoom * .18})`}} src={`${import.meta.env.BASE_URL}kinetiq-site.webp`} alt="Wind turbines and solar panels surrounding the North Ridge energy facility" onError={() => setImageFailed(true)}/>}
          <div aria-hidden="true" className="absolute inset-0 z-0 bg-[linear-gradient(180deg,#e8eff0df_0%,#deeaed48_27%,transparent_49%,transparent_78%,#30392a35)]"/>
          <div className="pointer-events-none absolute inset-x-0 top-0 px-4 pt-6 sm:px-6 sm:pt-7">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white bg-[#f7f9f4]/85 px-2.5 py-1.5 text-xs font-extrabold tracking-[.045em] text-[#374b40]"><Icon name="pin" size={13}/> NORTH RIDGE ENERGY PARK</span>
            <h1 className="mt-3 font-display text-[clamp(2.65rem,4.35vw,4.3rem)] leading-[.93] tracking-[-.06em]">Plant Operations<br/>Overview</h1>
            {imageFailed && <p className="mt-3 w-fit rounded-lg bg-white px-3 py-2 text-sm">Site image unavailable</p>}
          </div>
          <div className="absolute top-[39%] left-4 flex flex-col gap-1.5 sm:left-6">
            <button type="button" aria-label="Show asset marker" aria-pressed={markers} onClick={() => setMarkers(!markers)} className={`${iconButton} border border-white bg-[#fbfcf6]/95 shadow-md hover:bg-white ${markers ? 'text-[#42594e]' : 'text-muted'}`}><Icon name="layers" size={17}/></button>
            <button type="button" aria-label="Zoom in" disabled={zoom === 2} onClick={() => setZoom(zoom + 1)} className={`${iconButton} border border-white bg-[#fbfcf6]/95 shadow-md hover:bg-white disabled:cursor-default disabled:opacity-55`}><Icon name="plus" size={17}/></button>
            <button type="button" aria-label="Zoom out" disabled={zoom === 0} onClick={() => setZoom(zoom - 1)} className={`${iconButton} border border-white bg-[#fbfcf6]/95 shadow-md hover:bg-white disabled:cursor-default disabled:opacity-55`}><Icon name="minus" size={17}/></button>
          </div>
          {markers && <button type="button" aria-label="Inspect Solar Array A on map" onClick={() => setPanel('Solar Array A')} className="absolute top-[55%] right-4 grid size-11 cursor-pointer place-items-center rounded-full bg-[#f9f7e5]/45 shadow-[0_0_0_5px_#faf5dc35] transition hover:bg-white/80 sm:top-[59%] sm:right-auto sm:left-[min(62%,345px)]"><span className="size-5 rounded-full border-[3px] border-white bg-[#ed9c55] shadow"/></button>}
          <section className={`${card} absolute bottom-4 left-4 w-[min(244px,calc(100%-32px))] bg-[#fafaf5] px-4 pb-4 shadow-[0_12px_35px_#20241e24] sm:left-6 min-[1100px]:bottom-5`}>
            <CardHeading title="Solar Array A" icon="bolt" onClick={() => setPanel('Solar Array A')}/>
            <div className="mb-3"><SolarImage/></div>
            <AssetRows/>
          </section>
          <span className="absolute right-3 bottom-4 hidden items-center gap-1.5 rounded-full border border-white/70 bg-[#f7f8f0]/90 px-2.5 py-1.5 text-xs font-extrabold text-[#3d5143] sm:flex"><span className="size-1.5 rounded-full bg-[#598159]"/> Site overview</span>
        </section>
        <section aria-label="Key performance indicators" className={`${card} grid min-h-[120px] grid-cols-2 overflow-hidden min-[1100px]:col-start-2 min-[1100px]:row-start-1`}>
          {kpis.map(kpi => <div key={kpi.label} className={`flex min-w-0 flex-col justify-center gap-2 px-2.5 py-3 xl:px-4 ${kpi.dark ? 'bg-[radial-gradient(ellipse_at_96%_0%,#52544a,#272a23_73%)] text-white' : ''}`}>
            <p className={`text-sm leading-tight font-bold ${kpi.dark ? 'text-[#e1e3d9]' : 'text-muted'}`}>{kpi.label}</p>
            <p className="flex flex-wrap items-baseline gap-x-1.5 font-display text-[clamp(1.85rem,2.7vw,2.8rem)] leading-none tracking-[-.065em]">{kpi.value}<span className="font-sans text-xs font-extrabold tracking-normal">{kpi.unit}</span></p>
            <p className={`text-xs leading-tight font-bold ${kpi.dark ? 'text-[#c0d9ab]' : 'text-[#3d673a]'}`}>{kpi.change}</p>
          </div>)}
        </section>
        <CaptureChart open={() => setPanel('Capture Rate')}/>
        <Gauge open={() => setPanel('Capture Performance')}/>
        <SystemHealth open={() => setPanel('System Health')}/>
        <Weather/>
      </div>
    </div>
    <div className={directory === null ? 'contents' : 'hidden'} hidden={directory !== null}>
    <div className="flex flex-wrap items-center justify-between gap-x-3 px-1 py-1 sm:px-2">
      <span className="py-2 text-xs font-bold text-muted">North Ridge Energy Park <span aria-hidden="true">·</span> Sample plant telemetry</span>
      <a href="#power-sector" className="inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-sm font-extrabold text-[#36483f] hover:bg-[#e1e7db]">Explore the power sector <Icon name="chevron" size={15}/></a>
    </div>
    <ConnectedCase/>
    <PowerSector/>
    <PowerNetwork/>
    <PowerAnalytics/>
    <EnergyFlows/>
    </div>
    <footer className="flex flex-wrap items-center justify-between gap-2 px-1 pt-3 text-xs font-bold text-muted"><span>Kinetiq <span aria-hidden="true">·</span> Operations workspace</span><span>Demonstration data <span aria-hidden="true">·</span> Local forecast dates</span></footer>
    {panel && <DetailDialog panel={panel} close={() => setPanel(null)} open={setPanel} readAlerts={() => setUnread(false)} session={session}/>}
  </main>}{roleReady&&manager&&<Suspense fallback={<p role="status" className="p-6 text-sm font-bold">Opening Manager Control Centre…</p>}><ManagerCentre workspace={workspace} logs={activity} update={updateRecord} exit={leaveManager}/></Suspense>}{roleReady&&engineer&&<Suspense fallback={<p role="status" className="p-6 text-sm font-bold">Opening Engineer Control Centre…</p>}><EngineerCentre workspace={workspace} logs={activity} update={updateRecord} exit={leaveManager}/></Suspense>}{roleReady&&support&&<Suspense fallback={<p role="status" className="p-6 text-sm font-bold">Opening Customer Support Centre…</p>}><CustomerSupport workspace={workspace} logs={activity} update={updateRecord} exit={leaveManager}/></Suspense>}{roleReady&&field&&<Suspense fallback={<p role="status" className="p-6 text-sm font-bold">Opening Field Operations Centre…</p>}><FieldCentre workspace={workspace} logs={activity} update={updateRecord} exit={leaveManager}/></Suspense>}{roleReady&&consumer&&<Suspense fallback={<p role="status" className="p-6 text-sm font-bold">Opening Consumer Portal…</p>}><ConsumerPortal workspace={workspace} update={updateRecord} exit={leaveManager}/></Suspense>}</>
}

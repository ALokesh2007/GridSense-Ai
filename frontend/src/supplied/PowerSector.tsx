import { useEffect, useRef, useState } from 'react'

type Topic = 'transmission' | 'generation' | 'capacity'

const palette = { sky: '#B9DCEB', blue: '#77B6CF', yellow: '#F5D36B', orange: '#F2A65A', green: '#91B9A0', charcoal: '#27313B' }
const sources = [
  { name: 'Thermal', amount: 280, color: palette.charcoal },
  { name: 'Hydro', amount: 48, color: palette.blue },
  { name: 'Solar', amount: 105, color: palette.yellow },
  { name: 'Wind', amount: 52, color: palette.green },
  { name: 'Nuclear', amount: 8, color: palette.orange },
]
const total = sources.reduce((acc, source) => acc + source.amount, 0)
const renewable = sources.slice(1, 4).reduce((acc, source) => acc + source.amount, 0)
const conventional = total - renewable
const annual = [{ label: 'Prior year', renewable: 176, conventional: 283 }, { label: 'Current sample', renewable, conventional }]
const distribution = [{ label: 'North', value: 41, color: palette.blue }, { label: 'West', value: 32, color: palette.green }, { label: 'South', value: 27, color: palette.yellow }]
const grid = { lines: 2530, length: 492000, stations: 815, transfer: 119, loss: 2.7 }
const topicData = {
  transmission: { title: 'Transmission Overview', label: ['Transmission'], number: '01', angle: [-135, -45], x: 240, y: 76, start: palette.sky, end: palette.blue, position: 'min-[900px]:top-10 min-[900px]:left-[40%]' },
  generation: { title: 'Power Generation Overview', label: ['Generation'], number: '02', angle: [-41, 48], x: 406, y: 244, start: palette.yellow, end: palette.orange, position: 'min-[900px]:top-[31%] min-[900px]:left-[45%]' },
  capacity: { title: 'Installed Capacity Overview', label: ['Installed', 'Capacity'], number: '03', angle: [132, 221], x: 74, y: 244, start: '#deedf1', end: '#95c7da', position: 'min-[900px]:bottom-6 min-[900px]:left-5' },
}
const topics = Object.keys(topicData) as Topic[]

function Icon({ name }: { name: Topic | 'chevron' | 'close' | 'arrow' }) {
  const shape = {
    transmission: <path d="m8 3 8 0 3 3H5l3-3Zm2 3L6 23l6-4 6 4-4-17M3 12V9l9-2 9 2v3M8 13l8 3m-8 0 8-3M8 10l7 3m-6 0 6-3"/>,
    generation: <path d="M3 21V10l6-3v5l6-4v4h1l2-9h3l1 18H3Zm4-5v2m5-2v2m5-2v2"/>,
    capacity: <path d="m14 2-9 12h6l-1 8 9-12h-6l1-8Z"/>,
    chevron: <path d="m5 9 7 7 7-7"/>,
    close: <path d="m6 6 12 12M18 6 6 18"/>,
    arrow: <path d="M6 18 18 6M8 6h10v10"/>,
  }[name]
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-full w-full">{shape}</svg>
}

function point(radius: number, degrees: number) {
  const theta = degrees * Math.PI / 180
  return `${240 + radius * Math.cos(theta)},${239 + radius * Math.sin(theta)}`
}

function segment(start: number, end: number) {
  return `M${point(218, start)} A218,218 0 0,1 ${point(218, end)} L${point(113, end)} A113,113 0 0,0 ${point(113, start)} Z`
}

function Bulb() {
  return <svg aria-hidden="true" viewBox="0 0 480 456" className="pointer-events-none absolute inset-0 size-full">
    <defs>
      <radialGradient id="sector-halo"><stop stopColor="#f5d36b" stopOpacity=".38"/><stop offset="1" stopColor="#f2a65a" stopOpacity="0"/></radialGradient>
      <radialGradient id="sector-glass" cx=".37" cy=".29" r=".77"><stop stopColor="#fff5c3"/><stop offset=".31" stopColor="#ffe292"/><stop offset=".71" stopColor="#f5c361"/><stop offset="1" stopColor="#d98939"/></radialGradient>
      <linearGradient id="sector-metal" x1="0" x2="1" y1="0" y2="0" gradientUnits="objectBoundingBox"><stop stopColor="#524539"/><stop offset=".25" stopColor="#c0a482"/><stop offset=".47" stopColor="#f1d6a2"/><stop offset=".75" stopColor="#746253"/><stop offset="1" stopColor="#393633"/></linearGradient>
    </defs>
    <path d={`M${point(228, 130)} A228,228 0 1,1 ${point(228, 50)}`} fill="none" stroke="#f7f5ef" strokeOpacity=".29" strokeDasharray="1 6"/>
    <circle cx="240" cy="239" r="104" fill="#27313b" fillOpacity=".56" stroke="#f5d36b" strokeOpacity=".33"/>
    <circle cx="240" cy="239" r="112" fill="url(#sector-halo)"/>
    <circle cx="240" cy="239" r="92" fill="none" stroke="#f7f5ef" strokeOpacity=".2" strokeDasharray="2 5"/>
    <path d="M240 126v30M127 239h39m148 0h39" fill="none" stroke="#f5d36b" strokeOpacity=".76" strokeWidth="1.5"/>
    {[[240,150],[151,239],[329,239]].map(([x,y]) => <circle key={x} cx={x} cy={y} r="3.3" fill="#f5d36b"/>)}
    <ellipse cx="240" cy="226" rx="68" ry="82" fill="url(#sector-halo)"/>
    <path d="M240 168c-33 0-58 25-58 56 0 22 10 34 22 48 8 9 11 17 12 28h48c1-11 4-19 12-28 12-14 22-26 22-48 0-31-25-56-58-56Z" fill="url(#sector-glass)" stroke="#ffe4a4" strokeWidth="1.8"/>
    <path d="M197 224c1-19 12-34 29-41m-28 50 2 6" fill="none" stroke="#fff8db" strokeOpacity=".84" strokeWidth="4" strokeLinecap="round"/>
    <path d="m226 297-7-56 11 4 10-13 10 13 11-4-7 56" fill="none" stroke="#a45e27" strokeWidth="2.4" strokeLinejoin="round"/>
    <path d="m219 241 11 4 10-13 10 13 11-4" fill="none" stroke="#fff8d1" strokeWidth="3.1" strokeLinecap="round"/>
    <path d="M216 296h48v24c0 8-6 14-14 14h-20c-8 0-14-6-14-14z" fill="url(#sector-metal)" stroke="#433a32" strokeWidth="1.6"/>
    {[303, 310, 317, 324].map(y => <path key={y} d={`M216 ${y}h48`} stroke="#4b4037" strokeOpacity=".75" strokeWidth="2.5"/>)}
    <path d="M229 334h22l-4 6h-14z" fill="#c0a482"/>
    <path d="M240 349v18m-18-10-8 8m44-8 8 8" fill="none" stroke="#f5d36b" strokeOpacity=".8" strokeWidth="2" strokeLinecap="round"/>
  </svg>
}

function Rows({ rows }: { rows: [string, string][] }) {
  return <dl className="divide-y divide-[#e4e3da]">
    {rows.map(([label, value]) => <div key={label} className="flex items-center justify-between gap-3 py-[5px] text-sm leading-snug"><dt className="text-[#505950]">{label}</dt><dd className="shrink-0 text-right font-extrabold tabular-nums">{value}</dd></div>)}
  </dl>
}

function Transmission() {
  return <>
    <div className="grid grid-cols-[.85fr_1.15fr] gap-3 rounded-2xl bg-[#eaf0ec] p-3">
      <div className="min-w-0">
        <p className="text-sm font-extrabold">Grid network</p>
        <svg role="img" aria-label="Illustrative network of six connected operational nodes" viewBox="0 0 118 57" className="mt-1 h-[50px] w-full">
          <path d="M9 34 36 12l22 27 25-22 25 18M9 34l49 5 50-4M36 12l47 5M58 39l26 13 24-17" fill="none" stroke="#568499" strokeWidth="1.4" strokeLinejoin="round"/>
          {[[9,34],[36,12],[58,39],[83,17],[108,35],[84,52]].map(([x,y]) => <circle key={x} cx={x} cy={y} r="3.9" fill={palette.green} stroke="#426c57" strokeWidth="1.2"/>)}
        </svg>
      </div>
      <div><p className="text-sm font-extrabold">Corridor share</p>
        {distribution.map(item => <div key={item.label} className="mt-1 flex items-center gap-1.5 text-xs font-bold"><span className="w-10 shrink-0">{item.label}</span><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white"><span className="block h-full rounded-full" style={{ width: `${item.value * 2}%`, background: item.color }}/></span><span>{item.value}%</span></div>)}
      </div>
    </div>
    <Rows rows={[
      ['Total transmission lines', grid.lines.toLocaleString('en-IN')], ['Total network length', `${grid.length.toLocaleString('en-IN')} km`],
      ['Number of substations', `${grid.stations}`], ['Inter-state capacity', `${grid.transfer} GW`], ['Transmission losses', `${grid.loss}%`],
    ]}/>
    <div className="flex items-center justify-between gap-2 text-sm"><span className="font-bold">Grid connectivity</span><span className="inline-flex items-center gap-1.5 rounded-full bg-[#e2ece1] px-2.5 py-1 text-xs font-extrabold text-[#315444]"><span className="size-2 rounded-full bg-[#56866a]"/> Operational</span></div>
  </>
}

function Generation() {
  const trend = [814, 839, 824, 878, 894, 921]
  const points = trend.map((value, i) => `${4 + i * 20},${48 - (value - 800) * .32}`).join(' ')
  let offset = 0
  const segments = sources.map(source => {
    const start = -offset
    const share = source.amount / total * 100
    offset += share
    return { ...source, start, share }
  })
  return <>
    <div className="grid grid-cols-[.9fr_1.1fr] gap-3 rounded-2xl bg-[#f0eee4] p-3">
      <div>
        <p className="text-sm font-extrabold">Source mix</p>
        <svg role="img" aria-label={`Installed generation mix: ${sources.map(source => `${source.name} ${source.amount} GW`).join(', ')}`} viewBox="0 0 64 56" className="mx-auto mt-1 h-[52px] w-full">
          {segments.map(source => <circle key={source.name} cx="32" cy="28" r="21" fill="none" stroke={source.color} strokeWidth="8" pathLength="100" strokeDasharray={`${source.share} 100`} strokeDashoffset={source.start} transform="rotate(-90 32 28)"/>)}
          <text x="32" y="31" textAnchor="middle" fontSize="9" fontWeight="800" fill={palette.charcoal}>{total}</text>
        </svg>
      </div>
      <div>
        <p className="text-sm font-extrabold">Output trend</p>
        <svg role="img" aria-label={`Six sample months: ${trend.join(', ')} GWh`} viewBox="0 0 108 51" className="mt-1 h-[52px] w-full">
          <path d="M4 13h100M4 30h100M4 47h100" stroke="#d6d7ca" strokeDasharray="3 3"/>
          <polygon points={`4,48 ${points} 104,48`} fill={palette.yellow} opacity=".4"/>
          <polyline points={points} fill="none" stroke="#94602f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
        <p className="text-right text-xs font-semibold text-muted">6 sample months · GWh</p>
      </div>
    </div>
    <Rows rows={[
      ['Total installed generation', `${total} GW`], ...sources.map((source): [string, string] => [`${source.name} generation capacity`, `${source.amount} GW`]),
      ['Renewable contribution (capacity)', `${(renewable / total * 100).toFixed(1)}%`],
    ]}/>
  </>
}

function Capacity() {
  return <>
    <div className="space-y-2 rounded-2xl bg-[#eaf0ec] p-3">
      <p className="text-sm font-extrabold">Capacity distribution</p>
      <div role="img" aria-label={annual.map(year => `${year.label}: renewable ${year.renewable} GW, conventional ${year.conventional} GW`).join('; ')} className="space-y-2">
        {annual.map(year => <div key={year.label} className="grid grid-cols-[6.1rem_1fr] items-center gap-1.5 text-xs font-extrabold"><span>{year.label}</span><div className="flex h-3 w-full overflow-hidden rounded-full bg-white"><span className="bg-sector-green" style={{ width: `${year.renewable / total * 100}%` }}/><span className="bg-sector-blue" style={{ width: `${year.conventional / total * 100}%` }}/></div></div>)}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-bold"><span className="flex items-center gap-1"><span className="size-2 rounded-full bg-sector-green"/> Renewable</span><span className="flex items-center gap-1"><span className="size-2 rounded-full bg-sector-blue"/> Conventional</span></div>
    </div>
    <Rows rows={[
      ['Total installed capacity', `${total} GW`], ['Renewable installed capacity', `${renewable} GW`], ['Conventional installed capacity', `${conventional} GW`],
      ...[sources[2], sources[3], sources[1]].map((source): [string, string] => [`${source.name} capacity`, `${source.amount} GW`]),
      ['Year-on-year capacity growth', `+${((total / (annual[0].renewable + annual[0].conventional) - 1) * 100).toFixed(1)}%`],
    ]}/>
  </>
}

export default function PowerSector() {
  const [active, setActive] = useState<Topic | null>(null)
  const [imageFailed, setImageFailed] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const buttons = useRef<Partial<Record<Topic, HTMLButtonElement | null>>>({})
  const closeButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!active) return
    const trigger = buttons.current[active]
    closeButton.current?.focus({ preventScroll: true })
    if (window.matchMedia('(max-width: 899px)').matches) panel.current?.scrollIntoView({ block: 'nearest' })
    const outside = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && !panel.current?.contains(target) && !topics.some(topic => buttons.current[topic]?.contains(target))) setActive(null)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        setActive(null)
        trigger?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [active])

  return <section id="power-sector" aria-labelledby="power-sector-heading" className="relative isolate w-full scroll-mt-4 rounded-[28px] border border-white bg-sector-charcoal text-sector-ivory shadow-[0_18px_65px_#32362923]">
    <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden rounded-[27px]">
      {!imageFailed && <img src={`${import.meta.env.BASE_URL}kinetiq-sector.webp`} onError={() => setImageFailed(true)} alt="" loading="lazy" className="h-full w-full object-cover object-[53%_57%]"/>}
      <div className="absolute inset-0 bg-[linear-gradient(90deg,#233747b8,#2333429e_46%,#192a37cc),linear-gradient(0deg,#23313ce3,transparent_62%)]"/>
    </div>
    <div className="grid items-center gap-x-[5%] gap-y-5 px-4 pt-7 pb-5 sm:px-9 sm:pt-9 min-[900px]:min-h-[595px] min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] min-[900px]:px-[5.2%] min-[1250px]:min-h-[675px]">
      <div className="mx-auto w-full max-w-[525px]">
        <div className="relative isolate aspect-[480/456]">
          <Bulb/>
          {topics.map(topic => {
            const item = topicData[topic]
            return <button key={topic} ref={element => { buttons.current[topic] = element }} type="button" aria-label={item.label.join(' ')} aria-expanded={active === topic} aria-controls={active === topic ? `sector-${topic}` : undefined} onClick={() => setActive(active === topic ? null : topic)} className="group pointer-events-none absolute inset-0 text-sector-charcoal focus-visible:outline-none">
              <svg aria-hidden="true" viewBox="0 0 480 456" className="size-full">
                <defs><linearGradient id={`sector-fill-${topic}`} x1="0%" y1="0%" x2="75%" y2="100%"><stop stopColor={item.start}/><stop offset="1" stopColor={item.end}/></linearGradient></defs>
                <path d={segment(...item.angle as [number, number])} fill={`url(#sector-fill-${topic})`} strokeLinejoin="round" className={`pointer-events-auto cursor-pointer transition-[filter,stroke] group-hover:brightness-110 group-focus-visible:stroke-white group-focus-visible:stroke-[5px] ${active === topic ? 'stroke-white stroke-[3px] brightness-110' : 'stroke-white/40 stroke-[1.2px]'}`}/>
                <path d={`M${point(208, item.angle[0] + 4)} A208,208 0 0,1 ${point(208, item.angle[1] - 4)}`} fill="none" stroke="white" strokeOpacity=".37" strokeLinecap="round"/>
              </svg>
              <span className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5 text-center text-[14px] leading-none font-extrabold tracking-[-.045em] uppercase sm:gap-2 sm:text-[15px]" style={{ left: `${item.x / 480 * 100}%`, top: `${item.y / 456 * 100}%` }}>
                <span className="size-6 sm:size-9"><Icon name={topic}/></span>
                {item.label.map(label => <span key={label}>{label}</span>)}
              </span>
            </button>
          })}
          <span aria-hidden="true" className="absolute inset-x-0 bottom-[3%] text-center text-xs font-extrabold tracking-[.23em] text-sector-ivory">POWER SECTOR AT A GLANCE</span>
        </div>
      </div>
      {active && <div key={active} ref={panel} id={`sector-${active}`} role="region" aria-labelledby="sector-panel-heading" className={`relative z-20 mx-auto w-full max-w-[360px] scroll-m-3 animate-[sector-reveal_.2s_ease-out_both] overflow-y-auto rounded-[24px] border border-white/90 bg-sector-ivory px-4 pt-2 pb-4 text-sector-charcoal shadow-[0_14px_35px_#121b2770] min-[900px]:absolute min-[900px]:max-h-[min(465px,72vh)] ${topicData[active].position}`}>
        <div className="flex items-center justify-between gap-2">
          <h3 id="sector-panel-heading" className="font-display text-[22px] leading-tight tracking-tight">{topicData[active].title}</h3>
          <button ref={closeButton} type="button" aria-label="Close overview" onClick={() => { setActive(null); buttons.current[active]?.focus() }} className="-mr-1 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-[#e7e7dd]"><span className="size-4"><Icon name="close"/></span></button>
        </div>
        <p className="mb-3 text-xs leading-snug font-extrabold text-[#4b5a51]">DEMONSTRATION DATA · NOT OFFICIAL FIGURES</p>
        <div className="space-y-2">{active === 'transmission' ? <Transmission/> : active === 'generation' ? <Generation/> : <Capacity/>}</div>
      </div>}
      <div className="order-first min-w-0 min-[900px]:order-none min-[900px]:pb-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-sector-ivory/40 bg-[#27313bd9] px-3 py-1.5 text-xs font-extrabold tracking-[.13em] uppercase"><span className="size-2 rounded-full bg-sector-green"/> Indian Power Sector</div>
        <h2 id="power-sector-heading" className="mt-4 max-w-[19ch] font-display text-[clamp(2.125rem,4.25vw,4.15rem)] leading-[1.01] font-medium tracking-[-.053em] drop-shadow-[0_2px_10px_#111d28ac] sm:mt-5">A <span className="bg-linear-to-r from-sector-yellow to-sector-orange bg-clip-text text-transparent">Centralized Platform</span> for Collation and <span className="bg-linear-to-r from-sector-yellow to-sector-orange bg-clip-text text-transparent">Dissemination</span> of Information Related to the Indian Power Sector</h2>
        <div className="mt-4 flex items-center gap-3 text-sm font-bold sm:mt-5"><span className="h-px w-8 shrink-0 bg-sector-yellow"/> Select a segment to explore its metrics.</div>
        {imageFailed && <p className="mt-2 text-sm">Infrastructure image unavailable.</p>}
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-b-[27px] border-t border-sector-ivory/25 bg-[#202d37bc] px-4 py-3 text-xs font-bold sm:px-9 min-[900px]:px-[5.2%]"><span>Kinetiq <span aria-hidden="true">/</span> Power sector overview</span><span className="flex items-center gap-2"><span className="size-1.5 rounded-full bg-sector-yellow"/> Demonstration data · Not a live feed</span></div>
  </section>
}

import { useEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'

const colors = { charcoal:'#27313B', sky:'#B9DCEB', blue:'#77B6CF', yellow:'#F5D36B', orange:'#F2A65A', green:'#91B9A0' }

const artwork = {
  plant:<path d="M3 21V11l6-3v5l6-4v4h2l1-10h3l1 18H3Zm4-5v2m5-2v2m5-2v2"/>,
  solar:<path d="M5 4h14l3 12H2L5 4Zm3 0-1 12m9-12 1 12M4 10h16M12 16v5m-5 0h10"/>,
  wind:<><circle cx="12" cy="9" r="1.8"/><path d="M12 7 10 2m3.5 7L20 11m-9.5-.7L5 14m7-3v10m-4 0h8"/></>,
  hydro:<path d="M3 14q3-3 6 0t6 0 6 0M3 19q3-3 6 0t6 0 6 0M5 10l4-6h6l4 6"/>,
  thermal:<path d="M4 21c3-4 4-8 4-13h8c0 5 1 9 4 13H4ZM9 5c-1-2 1-2 1-3m4 3c-1-2 1-2 1-3"/>,
  nuclear:<><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-60 12 12)"/><circle cx="12" cy="12" r="1"/></>,
  tower:<path d="M10 3h4l4 19-6-4-6 4 4-19ZM4 8l8-3 8 3m-17 6 9-3 9 3M8 12l8 5m-8 0 8-5"/>,
  line:<path d="M5 4v16m14-16v16M2 7h6m8 0h6M2 11h6m8 0h6M5 7q7 4 14 0m-14 4q7 4 14 0"/>,
  substation:<path d="M3 20h18M5 20V8h14v12M3 8h18M8 4v4m4-4v4m4-4v4m-3 2-3 4h3l-2 4"/>,
  transformer:<path d="M6 5h12v14H6zM3 8h3m-3 4h3m-3 4h3m12-8h3m-3 4h3m-3 4h3m-8-8-3 5h3l-2 3"/>,
  feeder:<path d="M12 5v7m-7 6v-6h14v6M10 2h4v4h-4zM3 18h4v4H3zm14 0h4v4h-4z"/>,
  meter:<path d="M6 3h12v18H6zM9 6h6v5H9zm1 10h4m-2-1v2"/>,
  home:<path d="m2 11 10-8 10 8M5 10v11h14V10m-9 11v-6h4v6"/>,
  commercial:<path d="M4 21h16M6 21V4h12v17M9 7v1m6-1v1m-6 3v1m6-1v1m-6 3v1m6-1v1m-3 5v-3"/>,
  agriculture:<path d="M12 21v-8c0-6 3-9 9-10-1 6-4 9-9 9M3 6c0 5 4 8 9 8-1-5-4-8-9-8m-1 15h20"/>,
  arrow:<path d="M6 18 18 6M8 6h10v10"/>,
  close:<path d="m6 6 12 12M18 6 6 18"/>,
}
type Icon = keyof typeof artwork
function Glyph({ icon }: { icon: Icon }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="size-full" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">{artwork[icon]}</svg>
}

type Category = {
  id: 'generation' | 'transmission' | 'distribution' | 'consumption'
  label: string
  icon: Icon
  color: string
  tint: string
  kpi: [value: string, unit: string, label: string]
  nodes: [name: string, icon: Icon][]
}
const categories: Category[] = [
  { id:'generation', label:'Generation', icon:'plant', color:colors.yellow, tint:'#faf0c9', kpi:['563.1','GW','Total Installed Capacity'], nodes:[['Solar','solar'],['Wind','wind'],['Hydro','hydro'],['Thermal','thermal'],['Nuclear','nuclear']] },
  { id:'transmission', label:'Transmission', icon:'tower', color:colors.sky, tint:'#e5f1f6', kpi:['5,13,689','km','Length of Transmission Lines'], nodes:[['HV tower','tower'],['HV lines','line'],['Substation','substation'],['Intertie','line']] },
  { id:'distribution', label:'Distribution', icon:'transformer', color:colors.blue, tint:'#e4eeea', kpi:['1,707','BU','Total Electricity Requirement'], nodes:[['Utility','substation'],['Feeder','feeder'],['Transformer','transformer'],['Meter','meter']] },
  { id:'consumption', label:'Consumption', icon:'home', color:colors.orange, tint:'#f9ecde', kpi:['1,623','BU','Total Electricity Consumption'], nodes:[['Residential','home'],['Industrial','plant'],['Commercial','commercial'],['Agriculture','agriculture']] },
]
type Datum = [name: string, value: number, color: string]
const generation: Datum[] = [['Thermal',1268,colors.charcoal],['Hydro',164,colors.blue],['Solar',147,colors.yellow],['Wind',89,colors.green],['Other renewables',32,colors.sky],['Nuclear',40,colors.orange]]
const usage: Datum[] = [['Industrial',681,colors.charcoal],['Domestic',419,colors.blue],['Commercial',184,colors.orange],['Agricultural',267,colors.green],['Other',72,colors.yellow]]
const generationTrend = [126,134,139,148,153,149,140,143,145,158,147,158]
const consumptionTrend = [119,122,127,126,133,140,149,144,137,142,142,142]
const supply = [92,95,94,96,97,98]
const format = (value: number) => value.toLocaleString('en-IN')

function Branch({ nodes, category, bottom = false, select }: {
  nodes: Category['nodes']; category: Category; bottom?: boolean
  select: (event: MouseEvent<HTMLButtonElement>, id: Category['id']) => void
}) {
  return <div className="relative h-[89px]">
    <svg aria-hidden="true" viewBox="0 0 300 90" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full" style={bottom ? { transform:'scaleY(-1)' } : undefined}>
      <path d="M150 69v21" stroke="#d2d7d1" strokeWidth="1.3" vectorEffect="non-scaling-stroke"/>
      {nodes.map(([name], i) => {
        const x = (i + .5) * (300 / nodes.length)
        const curve = `M${x} 47V52Q${x} 69 ${x + (x < 150 ? 16 : x === 150 ? 0 : -16)} 69H150`
        return <path key={name} d={curve} fill="none" stroke="#d2d7d1" strokeWidth="1.3" vectorEffect="non-scaling-stroke"/>
      })}
      <circle cx="150" cy="69" r="3" fill={category.color}/>
    </svg>
    <div className={`absolute inset-x-0 grid items-start ${bottom ? 'bottom-0' : 'top-0'}`} style={{gridTemplateColumns:`repeat(${nodes.length},minmax(0,1fr))`}}>
      {nodes.map(([name,icon]) => <button key={name} type="button" data-network-trigger aria-label={`${category.label}: ${name}`} onClick={event => select(event, category.id)} className="group mx-auto flex min-h-11 min-w-11 cursor-pointer flex-col items-center gap-1 rounded-xl px-0.5">
        <span className="grid size-10 place-items-center rounded-[13px] border border-white bg-white shadow-[0_3px_9px_#34382b12] transition group-hover:-translate-y-0.5 group-hover:bg-[var(--node-tint)]"><span className="size-[21px]"><Glyph icon={icon}/></span></span>
        <span className="text-center text-[12px] leading-tight font-bold text-muted">{name}</span>
      </button>)}
    </div>
  </div>
}

function DiagramStation({ category, index, selected, select }: { category: Category; index: number; selected: boolean; select: (event: MouseEvent<HTMLButtonElement>, id: Category['id']) => void }) {
  const upperCount = Math.ceil(category.nodes.length / 2)
  return <div className="relative min-w-0" style={{ '--node-tint':category.tint } as React.CSSProperties}>
    {index !== 0 && <svg aria-hidden="true" viewBox="0 0 100 14" preserveAspectRatio="none" className={`pointer-events-none absolute top-[109px] right-1/2 hidden h-3.5 w-full -translate-y-1/2 ${index === 2 ? 'min-[970px]:block' : 'min-[630px]:block'}`}>
      <path d="M0 7h100" stroke="#cdd5cf" strokeWidth="1.25" vectorEffect="non-scaling-stroke"/>
      <path d="M0 7h100" stroke={category.color} strokeWidth="3" strokeDasharray="5 27" strokeLinecap="round" vectorEffect="non-scaling-stroke" className="animate-[network-flow_3.6s_linear_3]"/>
      <path d="m48 4 4 3-4 3" stroke="#74827b" fill="none" strokeWidth="1.2" vectorEffect="non-scaling-stroke"/>
    </svg>}
    <Branch category={category} nodes={category.nodes.slice(0,upperCount)} select={select}/>
    <div className="relative z-10 flex justify-center">
      <button type="button" data-network-trigger aria-expanded={selected} aria-controls={selected ? 'power-network-details' : undefined} onClick={event => select(event, category.id)}
        className={`group relative flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-2.5 py-1.5 text-left shadow-[0_4px_13px_#34382b12] transition hover:-translate-y-0.5 sm:px-2.5 ${selected ? 'border-sector-charcoal bg-[var(--node-tint)]' : 'border-white bg-[#fbfbf8] hover:bg-[var(--node-tint)]'}`}>
        <span className="grid size-8 shrink-0 place-items-center rounded-full" style={{background:`linear-gradient(140deg,${category.tint},${category.color})`}}><span className="size-[19px]"><Glyph icon={category.icon}/></span></span>
        <span className="text-sm font-extrabold tracking-[-.025em]">{category.label}</span>
        <span className="hidden size-3.5 shrink-0 min-[630px]:block"><Glyph icon="arrow"/></span>
      </button>
    </div>
    <Branch category={category} nodes={category.nodes.slice(upperCount)} select={select} bottom/>
  </div>
}

function Rows({ rows }: { rows: [string,string][] }) {
  return <dl className="divide-y divide-[#e6e6dd]">
    {rows.map(([label,value]) => <div key={label} className="flex items-baseline justify-between gap-2 py-1.5 text-sm leading-snug"><dt className="text-muted">{label}</dt><dd className="shrink-0 text-right font-extrabold tabular-nums">{value}</dd></div>)}
  </dl>
}

function Trend({ title, series, unit, color }: { title: string; series: number[]; unit: string; color: string }) {
  const min = Math.min(...series)
  const max = Math.max(...series)
  const points = series.map((value,i) => `${4+i/(series.length-1)*112},${39-(value-min)/(max-min)*31}`).join(' ')
  return <div className="min-w-0 rounded-xl bg-[#efefe8] p-2.5">
    <p className="text-sm font-extrabold">{title}</p>
    <svg role="img" aria-label={`${title}: ${series.join(', ')} ${unit}`} viewBox="0 0 120 49" className="mt-1.5 h-12 w-full">
      <path d="M4 10h112M4 27h112M4 44h112" stroke="#cccfca" strokeDasharray="2 3"/>
      <polygon points={`4,44 ${points} 116,44`} fill={color} opacity=".42"/>
      <polyline points={points} fill="none" stroke={colors.charcoal} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
    <p className="text-xs font-bold text-muted">{series.length} sample months · {unit}</p>
  </div>
}

function Mix({ title, values }: { title: string; values: Datum[] }) {
  const total = values.reduce((acc,[,value]) => acc+value,0)
  let offset = 0
  const arcs = values.map(([label,value,color]) => {
    const length = value / total * 100
    const arc = {label,length,offset,color}
    offset -= length
    return arc
  })
  return <div className="min-w-0 rounded-xl bg-[#efefe8] p-2.5">
    <p className="text-sm font-extrabold">{title}</p>
    <svg role="img" aria-label={`${title}: ${values.map(([label,value]) => `${label} ${value} BU`).join(', ')}`} viewBox="0 0 72 54" className="mt-1.5 h-[45px] w-full">
      {arcs.map(arc => <circle key={arc.label} cx="36" cy="27" r="20" fill="none" stroke={arc.color} strokeWidth="9" pathLength="100" strokeDasharray={`${arc.length} 100`} strokeDashoffset={arc.offset} transform="rotate(-90 36 27)"/>)}
      <text x="36" y="30" fill={colors.charcoal} fontSize="10" fontWeight="800" textAnchor="middle">{format(total)}</text>
    </svg>
    <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1">{values.map(([label,,color]) => <span key={label} className="inline-flex items-center gap-1 text-xs font-bold leading-tight"><span className="size-1.5 rounded-full" style={{background:color}}/>{label}</span>)}</div>
  </div>
}

function Bars({ title, values, max, unit }: { title: string; values: Datum[]; max: number; unit: string }) {
  return <div className="space-y-1.5 rounded-xl bg-[#efefe8] p-2.5">
    <p className="text-sm font-extrabold">{title}</p>
    {values.map(([label,value,color]) => <div key={label} className="grid grid-cols-[minmax(2.5rem,auto)_1fr_auto] items-center gap-1.5 text-xs font-bold"><span>{label}</span><span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-white"><span className="block h-full rounded-full" style={{width:`${value/max*100}%`,background:color}}/></span><span>{value}{unit === '%' ? '%' : ` ${unit}`}</span></div>)}
  </div>
}

function NetworkMini() {
  return <div className="rounded-xl bg-[#e8eee9] p-2.5">
    <p className="text-sm font-extrabold">Grid topology</p>
    <svg role="img" aria-label="Illustrative network of six connected substations" viewBox="0 0 126 63" className="mt-1 h-14 w-full">
      <path d="M8 35 36 12l25 26 25-20 30 14M8 35l53 3 55-6M36 12l50 6M61 38l27 15 28-21" fill="none" stroke="#6d8b96" strokeWidth="1.4"/>
      {[[8,35],[36,12],[61,38],[86,18],[116,32],[88,53]].map(([x,y]) => <circle key={x} cx={x} cy={y} r="4" fill={colors.green} stroke="#516b5d" strokeWidth="1.2"/>)}
    </svg>
  </div>
}

function CategoryDetails({ category }: { category: Category }) {
  let charts: ReactNode
  let rows: [string,string][]
  const kpi = `${category.kpi[0]} ${category.kpi[1]}`
  switch(category.id) {
    case 'generation':
      charts = <><Trend title="Monthly output" series={generationTrend} unit="BU" color={colors.yellow}/><Mix title="Energy produced" values={generation}/></>
      rows = [['Total installed generation capacity',kpi],['Total electricity generated',`${format(generation.reduce((sum,[,value]) => sum+value,0))} BU`],['Renewable generation',`${generation.slice(1,5).reduce((sum,[,value]) => sum+value,0)} BU`],['Thermal generation',`${format(generation[0][1])} BU`],['Solar generation',`${generation[2][1]} BU`],['Wind generation',`${generation[3][1]} BU`],['Hydro generation',`${generation[1][1]} BU`]]
      break
    case 'transmission':
      charts = <><NetworkMini/><Bars title="Corridor share" values={[[ 'North',42,colors.blue],['West',33,colors.green],['South',25,colors.yellow]]} max={50} unit="%"/></>
      rows = [['Total transmission lines','2,570'],['Total transmission network length',kpi],['Inter-state transmission capacity','122 GW'],['Number of substations','826'],['Transmission losses','2.8%'],['Grid connectivity','Operational']]
      break
    case 'distribution':
      charts = <><Trend title="Supply fulfillment" series={supply} unit="%" color={colors.blue}/><Bars title="Regional reliability" values={[[ 'North',98,colors.blue],['West',99,colors.green],['South',97,colors.yellow]]} max={100} unit="%"/></>
      rows = [['Total distribution utilities','78'],['Total electricity requirement',kpi],['Electricity supplied','1,651 BU'],['Distribution network coverage','98.7%'],['AT&C losses','15.2%'],['Distribution transformer count','1.63 million'],['Electricity supply reliability','98.1%']]
      break
    case 'consumption':
      charts = <><Trend title="Consumption trend" series={consumptionTrend} unit="BU" color={colors.orange}/><Mix title="Sector mix" values={usage}/></>
      rows = [['Total electricity consumption',kpi],...usage.slice(0,4).map(([label,value]): [string,string] => [`${label} consumption`,`${value} BU`])]
      break
  }
  return <>
    <div className="grid grid-cols-2 gap-2">{charts}</div>
    <Rows rows={rows}/>
    {category.id === 'consumption' && <Bars title="State-wise consumption · selected states" values={[[ 'Maharashtra',195,colors.orange],['Gujarat',164,colors.yellow],['Tamil Nadu',151,colors.blue]]} max={200} unit="BU"/>}
  </>
}

export default function PowerNetwork() {
  const [active, setActive] = useState<Category['id'] | null>(null)
  const popup = useRef<HTMLDivElement>(null)
  const origin = useRef<HTMLButtonElement>(null)
  const closeControl = useRef<HTMLButtonElement>(null)
  const selected = categories.find(category => category.id === active)
  const select = (event: MouseEvent<HTMLButtonElement>, id: Category['id']) => {
    if (active === id) {
      setActive(null)
      event.currentTarget.focus()
    } else {
      origin.current = event.currentTarget
      setActive(id)
    }
  }
  const close = () => { setActive(null); origin.current?.focus() }

  useEffect(() => {
    if (!active) return
    closeControl.current?.focus({preventScroll:true})
    if (window.matchMedia('(max-width: 969px)').matches) popup.current?.scrollIntoView({block:'nearest'})
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Element && !popup.current?.contains(event.target) && !event.target.closest('[data-network-trigger]')) setActive(null)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) { setActive(null); origin.current?.focus() }
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('keydown',escape)
    return () => { document.removeEventListener('pointerdown',outside); document.removeEventListener('keydown',escape) }
  },[active])

  const positions = { generation:'min-[970px]:left-[22%]', transmission:'min-[970px]:left-[41%]', distribution:'min-[970px]:right-[41%]', consumption:'min-[970px]:right-[22%]' }
  return <section id="power-sector-overview" aria-labelledby="power-network-heading" className="mt-5 scroll-mt-4 rounded-[28px] border border-white bg-[#f6f6f1] px-3 pt-9 pb-5 text-sector-charcoal shadow-[0_18px_65px_#32362923] sm:px-5 sm:pt-12 sm:pb-6">
    <header className="mx-auto max-w-2xl px-1 text-center">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-white bg-[#edf1e9] px-3 py-1.5 text-xs font-extrabold tracking-[.12em] text-[#40584b] uppercase"><span className="size-2 rounded-full bg-sector-green"/> Integrated electricity network</span>
      <h2 id="power-network-heading" className="mt-3 font-display text-[clamp(2.65rem,4.1vw,4rem)] leading-[.98] font-normal tracking-[-.06em]">Power Sector Overview</h2>
      <p className="mt-3 text-sm font-semibold text-muted sm:text-base">Explore India's electricity ecosystem through generation, transmission, distribution and consumption.</p>
    </header>
    <div className="mx-auto mt-6 w-full min-[970px]:w-[92%]">
      <div className={`relative isolate rounded-[24px] border border-white bg-[radial-gradient(ellipse_at_48%_50%,#fdfdf8,#f1f2eb)] px-2 pt-3 pb-4 shadow-[0_5px_16px_#34382b0b] sm:px-4 ${selected ? 'z-30' : ''}`}>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 rounded-[24px] bg-[radial-gradient(circle,#a8b5aa46_1px,transparent_1px)] bg-size-[17px_17px] [mask-image:linear-gradient(0deg,transparent,#000_23%,#000_76%,transparent)]"/>
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-3 sm:px-2">
          <p className="text-sm font-extrabold">Electricity flow</p>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white bg-[#f9f8ed] px-2.5 py-1.5 text-xs font-extrabold text-[#525a4c]"><span className="size-2 rounded-full bg-sector-yellow"/> Demonstration data</span>
        </div>
        <div className="grid gap-y-4 px-0 min-[380px]:grid-cols-2 sm:px-3 min-[970px]:grid-cols-4">
          {categories.map((category,index) => <DiagramStation key={category.id} category={category} index={index} selected={active === category.id} select={select}/>)}
        </div>
        <p className="mt-3 text-center text-sm font-semibold text-muted">Select a category or infrastructure node to view its metrics.</p>
        {selected && <div key={selected.id} ref={popup} id="power-network-details" role="region" aria-labelledby="power-network-panel-title" className={`relative z-20 mx-auto mt-4 w-full max-w-[350px] scroll-m-3 animate-[sector-reveal_.2s_ease-out_both] overflow-y-auto rounded-[24px] border border-white/90 bg-[#fbfbf8] px-4 pt-1.5 pb-3.5 shadow-[0_12px_35px_#20241e24] min-[970px]:absolute min-[970px]:top-6 min-[970px]:mt-0 min-[970px]:max-h-[min(480px,70vh)] ${positions[selected.id]}`}>
          <div className="flex items-center justify-between gap-2">
            <h3 id="power-network-panel-title" className="flex items-center gap-2 font-display text-[23px] leading-tight tracking-tight"><span className="grid size-8 shrink-0 place-items-center rounded-full" style={{background:selected.tint}}><span className="size-[17px]"><Glyph icon={selected.icon}/></span></span>{selected.label} Overview</h3>
            <button ref={closeControl} type="button" aria-label="Close category details" onClick={close} className="-mr-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-black/5"><span className="size-4"><Glyph icon="close"/></span></button>
          </div>
          <p className="mb-2 text-xs font-extrabold tracking-[.025em] text-muted">DEMONSTRATION DATA · {selected.id === 'generation' ? 'ANNUAL OUTPUT SCENARIO' : 'NETWORK OPERATIONS SCENARIO'}</p>
          <div className="space-y-2"><CategoryDetails category={selected}/></div>
        </div>}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:gap-3 min-[970px]:grid-cols-4">
        {categories.map(category => <button key={category.id} type="button" data-network-trigger aria-expanded={active === category.id} aria-controls={active === category.id ? 'power-network-details' : undefined} onClick={event => select(event,category.id)} className={`group relative min-w-0 cursor-pointer rounded-[24px] border p-2.5 text-left shadow-[0_5px_16px_#34382b0b] transition hover:-translate-y-0.5 sm:p-4 ${active === category.id ? 'border-sector-charcoal' : 'border-white'}`} style={{background:`radial-gradient(ellipse at 95% 0%,${category.tint},#fbfbf8 76%)`}}>
          <span className="flex items-center justify-between gap-1.5">
            <span className="flex items-center gap-1.5 text-sm leading-tight font-extrabold"><span className="grid size-6 shrink-0 place-items-center rounded-lg" style={{background:category.tint}}><span className="size-[15px]"><Glyph icon={category.icon}/></span></span>{category.label}</span>
            <span className="hidden size-4 shrink-0 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 min-[450px]:block"><Glyph icon="arrow"/></span>
          </span>
          <span className="mt-2 flex flex-wrap items-baseline gap-x-1.5 font-display text-[clamp(1.52rem,3vw,2.55rem)] leading-none tracking-[-.065em]">{category.kpi[0]} <span className="font-sans text-sm font-extrabold tracking-normal">{category.kpi[1]}</span></span>
          <span className="mt-2 block text-sm leading-tight font-semibold text-muted">{category.kpi[2]}</span>
        </button>)}
      </div>
      <p className="mt-3 px-1 text-xs font-bold text-muted">Illustrative figures, not current official statistics. BU = billion units (TWh).</p>
    </div>
  </section>
}

import { useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'

const ink = '#27313B'
const blue = '#77B6CF'
const sky = '#B9DCEB'
const gold = '#F5D36B'
const orange = '#F2A65A'
const green = '#91B9A0'
const number = (value: number) => value.toLocaleString('en-IN')
const hours = Array.from({length:24},(_,i) => `${String(i).padStart(2,'0')}:00`)
const years = Array.from({length:12},(_,i) => `${2014+i}–${15+i}`)
const states = ['Maharashtra','Gujarat','Tamil Nadu','Uttar Pradesh','Rajasthan','Karnataka','Madhya Pradesh','Telangana']
const stateShort = ['MH','GJ','TN','UP','RJ','KA','MP','TS']

type Series = { name: string; color: string; values: number[] }
type Chart = {
  id: string; title: string; kind: 'line' | 'area' | 'bar' | 'group'
  unit: string; axis: string; xAxis: string; description: string
  labels: string[]; short?: string[]; series: Series[]
  sort?: boolean; latest?: boolean; gap?: number; floor?: number
}
const series = (name: string, color: string, values: number[]): Series => ({name,color,values})
const demand = [173400,169800,166900,165200,166000,171100,184400,202200,218700,225800,230500,232400,228900,222500,216200,217500,224100,235700,247800,251200,243600,229700,207300,188200]
const generation = [
  series('Thermal',ink,[137000,136000,134000,134000,135000,138000,143000,147000,150000,151000,152000,153000,154000,152000,151000,153000,156000,159000,162000,165000,162000,157000,149000,142000]),
  series('Hydro',blue,[12000,11100,10300,9500,10200,12100,14200,16700,17600,17000,15900,15100,14900,15100,16600,18100,20200,22500,24200,25000,23500,20000,17200,14400]),
  series('Nuclear',green,hours.map((_,i) => i > 14 ? 7920 : 7850)),
  series('Solar',gold,[0,0,0,0,0,0,1600,6200,14900,27900,36800,42700,45200,44400,39800,31100,21100,10500,2600,0,0,0,0,0]),
  series('Wind',sky,[14200,15100,15800,16500,15400,14700,13100,12500,11800,12400,13000,13700,15300,16500,17900,18500,19400,22000,24100,26000,24400,21600,18400,16300]),
  series('Other renewables',orange,hours.map((_,i) => 4100 + (i % 7) * 140)),
]
const lineAdditions = [22300,28100,27100,23800,19900,15500,16600,14950,17600,18950,20400,23200]
const charts: Chart[] = [
  {id:'demand',title:'All India Demand Met (MW)',kind:'line',unit:'MW',axis:'Electricity demand',xAxis:'Time of day (IST)',labels:hours,floor:140000,description:'Hourly electricity demand served across a sample day.',series:[series('Demand met',blue,demand)]},
  {id:'generation',title:'All India Generation (MW)',kind:'area',unit:'MW',axis:'Electricity generation',xAxis:'Time of day (IST)',labels:hours,description:'Hourly output by source. Toggle a source to recalculate the stack.',series:generation},
  {id:'capacity',title:'Installed Capacity (MW)',kind:'group',unit:'MW',axis:'Installed capacity',xAxis:'Selected states · sorted by visible capacity',labels:states,short:stateShort,sort:true,description:'Renewable and conventional installed capacity in selected states.',series:[series('Renewable',green,[22900,32400,27400,13400,36900,20600,12200,9800]),series('Conventional',orange,[47600,31500,24100,31700,10800,14300,25900,18400])]},
  {id:'transmission',title:'Transmission Line Capacity Addition Since 2014–15 (CKM)',kind:'bar',unit:'CKM',axis:'Transmission lines added',xAxis:'Financial year',labels:years,latest:true,description:'Yearly circuit-kilometres added to the network. Amber marks the final sample year.',series:[series('Line capacity added',blue,lineAdditions)]},
  {id:'transformation',title:'Transformation Capacity Addition Since 2014–15 (MVA)',kind:'bar',unit:'MVA',axis:'Transformation capacity added',xAxis:'Financial year',labels:years,latest:true,description:'Yearly substation transformation additions. Amber marks the final sample year.',series:[series('Transformation capacity added',blue,[68100,62800,81500,85700,72100,75400,91800,89300,104700,112800,125300,137900])]},
  {id:'peak',title:'Peak Demand vs Peak Demand Met (State-wise)',kind:'group',unit:'MW',axis:'Peak electricity demand',xAxis:'Selected states',labels:states,short:stateShort,gap:1,description:'Compare peak electricity demand with demand met across selected states.',series:[series('Peak demand',blue,[29700,24800,20940,29200,18400,16750,16200,15120]),series('Peak demand met',orange,[29480,24720,20800,28250,17860,16670,15990,14810])]},
  {id:'energy',title:'Energy Requirement vs Energy Supplied (State-wise)',kind:'group',unit:'MU',axis:'Electricity in million units',xAxis:'Selected states',labels:states,short:stateShort,gap:1,description:'Compare energy requirements with supply in selected states over a sample financial year.',series:[series('Energy requirement',sky,[204500,172800,132400,158200,113100,99200,96400,89400]),series('Energy supplied',green,[203300,171750,131960,155300,111210,98700,94800,88180])]},
]

const generationTotals = hours.map((_,i) => generation.reduce((sum,s) => sum+s.values[i],0))
const generationPeak = Math.max(...generationTotals)
const share = generation.filter(s => !['Thermal','Nuclear'].includes(s.name)).reduce((sum,s) => sum+s.values.reduce((total,value) => total+value,0),0) / generationTotals.reduce((sum,value) => sum+value,0)
const growth = (lineAdditions.at(-1)! / lineAdditions.at(-2)! - 1) * 100
const stats = [
  {label:'Total Electricity Demand',value:number(Math.max(...demand)),unit:'MW',note:'Sample-day peak served',icon:'bolt',tone:sky},
  {label:'Total Electricity Generation',value:number(generationPeak),unit:'MW',note:'Sample-day peak output',icon:'plant',tone:gold},
  {label:'Renewable Energy Share',value:(share*100).toFixed(1),unit:'%',note:'Share of sample-day output',icon:'leaf',tone:green},
  {label:'Transmission Network Growth',value:`+${growth.toFixed(1)}`,unit:'%',note:'Annual additions vs. prior sample',icon:'tower',tone:orange},
] as const

function Glyph({ name }: { name: typeof stats[number]['icon'] | 'previous' | 'next' | 'download' | 'chart' }) {
  const paths = {
    bolt:'m13 2-9 12h7l-1 8 10-12h-7z',plant:'M3 21V11l6-3v5l6-4v4h2l1-10h3l1 18H3Zm4-5v2m5-2v2m5-2v2',
    leaf:'M5 20c5-9 8-9 12-14M4 13C4 6 12 4 21 3c0 11-5 17-12 15-3-1-5-2-5-5Z',tower:'M10 3h4l4 19-6-4-6 4 4-19ZM4 8l8-3 8 3m-17 6 9-3 9 3M8 12l8 5m-8 0 8-5',
    previous:'m15 5-7 7 7 7',next:'m9 5 7 7-7 7',download:'M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5',chart:'M3 3v18h18M6 15l5-5 4 3 5-7',
  }
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="size-full"><path d={paths[name]}/></svg>
}

type Point = [number,number]
function smooth(points: Point[]) {
  return points.map(([x,y],i) => {
    if (!i) return `M${x},${y}`
    const [ax,ay] = points[i-1]
    const [px,py] = points[Math.max(0,i-2)]
    const [nx,ny] = points[Math.min(points.length-1,i+1)]
    return `C${ax+(x-px)/6},${ay+(y-py)/6} ${x-(nx-ax)/6},${y-(ny-ay)/6} ${x},${y}`
  }).join(' ')
}

function saveCSV(chart: Chart, order: number[], shown: Series[]) {
  const rows = [[chart.xAxis,...shown.map(s => `${s.name} (${chart.unit})`),'Data status'],...order.map(i => [chart.labels[i],...shown.map(s => s.values[i]),'Demonstration only'])]
  const file = new Blob([rows.map(row => row.map(value => `"${String(value).replaceAll('"','""')}"`).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8;'})
  const url = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `kinetiq-demo-${chart.id}.csv`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url),1000)
}

function ChartView({ chart, ordinal, direction }: { chart: Chart; ordinal: number; direction: number }) {
  const [hidden, setHidden] = useState<string[]>([])
  const [hover, setHover] = useState<number | null>(null)
  const [pinned,setPinned] = useState<number | null>(null)
  const [width,setWidth] = useState(320)
  const plot = useRef<HTMLDivElement>(null)
  const id = useId()
  useEffect(() => {
    const element = plot.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => { if (entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width)) })
    observer.observe(element)
    return () => observer.disconnect()
  },[])

  const shown = chart.series.filter(s => !hidden.includes(s.name))
  const totalAt = (i: number) => shown.reduce((sum,s) => sum+s.values[i],0)
  const order = chart.labels.map((_,i) => i)
  if (chart.sort) order.sort((a,b) => totalAt(b)-totalAt(a))
  const min = chart.floor ?? 0
  const peak = chart.kind === 'area' ? Math.max(...order.map(totalAt)) : Math.max(...shown.flatMap(s => s.values))
  const rawStep = (peak-min)/4
  const base = 10 ** Math.floor(Math.log10(rawStep || 1))
  const step = ([1,2,2.5,5,10].find(n => n*base >= rawStep) ?? 10)*base
  const max = Math.ceil((peak-min)/step)*step+min
  const marks = Array.from({length:Math.round((max-min)/step)+1},(_,i) => min+i*step)
  const isTime = chart.kind === 'line' || chart.kind === 'area'
  const height = width < 580 ? 268 : 326
  const left = width < 580 ? 50 : 66
  const right = width - (width < 580 ? 12 : 24)
  const top = 20
  const bottom = height-36
  const band = (right-left)/(isTime ? order.length-1 : order.length)
  const X = (index: number) => left + (index+(isTime ? 0 : .5))*band
  const Y = (value: number) => bottom-(value-min)/(max-min)*(bottom-top)
  const majorCount = width < 460 ? 4 : width < 680 ? 6 : isTime ? 9 : order.length
  const xMarks = new Set(Array.from({length:Math.min(majorCount,order.length)},(_,i) => Math.round(i*(order.length-1)/(Math.min(majorCount,order.length)-1))))
  const inspected = hover ?? pinned
  const at = inspected === null ? -1 : order.indexOf(inspected)
  const activeGap = inspected === null || !chart.gap || shown.length < 2 ? null : chart.series[0].values[inspected] - chart.series[1].values[inspected]
  const comparison = inspected === null || !chart.latest || inspected === 0 ? null : (shown[0].values[inspected]/shown[0].values[inspected-1]-1)*100
  const getPoint = (event: PointerEvent | { clientX: number; currentTarget: EventTarget }) => {
    const x = event.clientX-(event.currentTarget as HTMLElement).getBoundingClientRect().left
    const i = Math.round((x-left)/band-(isTime ? 0 : .5))
    return order[Math.min(order.length-1,Math.max(0,i))]
  }
  const chartKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') { setPinned(null); setHover(null); return }
    const moves: Record<string,number> = {ArrowLeft:Math.max(0,at-1),ArrowRight:Math.min(order.length-1,at+1),Home:0,End:order.length-1}
    if (moves[event.key] === undefined) return
    event.preventDefault()
    setHover(null)
    setPinned(order[moves[event.key]])
  }
  const marksLabel = (value: number) => width < 580 && value >= 1000 ? `${+(value/1000).toFixed(1)}k` : number(value)
  const tooltipWidth = Math.min(242,width-14)
  const tooltipLeft = Math.max(6,Math.min(width-tooltipWidth-6, X(at)+(X(at) > width*.57 ? -tooltipWidth-12 : 13)))
  const barWidth = Math.min(chart.kind === 'bar' ? 48 : 31,band*.73/shown.length)
  let running = order.map(() => 0)

  return <div style={{'--slide-offset':`${direction*22}px`} as CSSProperties} className="motion-safe:animate-[analytics-slide_.24s_ease-out_both]">
    <div className="flex items-start justify-between gap-2 sm:gap-4">
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-xs font-extrabold tracking-[.12em] text-muted uppercase"><span className="size-3.5"><Glyph name="chart"/></span> Chart {ordinal} of {charts.length}</p>
        <h3 aria-live="polite" className="mt-1.5 font-display text-[clamp(1.5rem,3vw,2.25rem)] leading-[1.03] tracking-[-.035em]">{chart.title}</h3>
        <p className="mt-1.5 text-sm text-muted">{chart.description}</p>
      </div>
      <button type="button" onClick={() => saveCSV(chart,order,shown)} className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border border-[#e5e7dc] bg-[#f7f7f0] px-3 text-sm font-extrabold hover:bg-[#ecefe5]" aria-label="Download chart data as CSV"><span className="size-[17px]"><Glyph name="download"/></span><span className="hidden sm:inline">CSV</span></button>
    </div>
    <div className="mt-4 rounded-[20px] border border-[#e9eae2] bg-white px-2 pt-3 pb-2 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-1 px-1 text-sm font-extrabold"><span>{chart.axis} <span className="font-semibold text-muted">({chart.unit})</span></span><span className="text-xs font-bold text-muted">{chart.latest ? '2014–15 to 2025–26 · sample' : isTime ? 'Sample day' : 'Illustrative state comparison'}</span></div>
      <div ref={plot} role="group" aria-label={`${chart.title}. Use left and right arrow keys to inspect values.`} tabIndex={0} onKeyDown={chartKeys} className="relative mt-1 rounded-xl">
        <svg aria-hidden="true" width="100%" height={height} viewBox={`0 0 ${width} ${height}`} className="block overflow-hidden">
          <defs>
            <linearGradient id={`${id}-area`} x1="0" y1="0" x2="0" y2="1"><stop stopColor={blue} stopOpacity=".42"/><stop offset="1" stopColor={sky} stopOpacity=".12"/></linearGradient>
            <linearGradient id={`${id}-bar`} x1="0" y1="1" x2="0" y2="0"><stop stopColor={blue}/><stop offset="1" stopColor={sky}/></linearGradient>
          </defs>
          {marks.map(value => <g key={value}><path d={`M${left},${Y(value)}H${right}`} stroke={value === min ? '#cdd8d1' : '#e6eae5'} strokeDasharray={value === min ? undefined : '4 4'}/><text x={left-8} y={Y(value)+4} fontSize="12" fontWeight="650" fill="#50594f" textAnchor="end">{marksLabel(value)}</text></g>)}
          {at >= 0 && <path d={`M${X(at)},${top}V${bottom}`} stroke="#899b91" strokeDasharray="3 5"/>}
          {chart.kind === 'line' && (() => {
            const points: Point[] = order.map((i,j) => [X(j),Y(shown[0].values[i])])
            const line = smooth(points)
            return <><path d={`${line} L${X(order.length-1)},${bottom} H${X(0)} Z`} fill={`url(#${id}-area)`}/><path d={line} fill="none" stroke="#568ca0" strokeWidth="2.6" strokeLinecap="round"/>{at >= 0 && <circle cx={X(at)} cy={points[at][1]} r="5" fill={orange} stroke={ink} strokeWidth="1.5"/>}</>
          })()}
          {chart.kind === 'area' && shown.map(s => {
            const start = running
            running = order.map((i,j) => start[j]+s.values[i])
            const cap = smooth(running.map((value,j) => [X(j),Y(value)]))
            const basePath = smooth(start.map((value,j): Point => [X(j),Y(value)]).reverse())
            return <path key={s.name} d={`${cap} ${basePath.replace(/^M/,'L')} Z`} fill={s.color} fillOpacity=".89" stroke={s.color} strokeWidth="1"/>
          })}
          {!isTime && order.map((i,j) => <g key={i}>
            {shown.map((s,k) => {
              const x = X(j)+(k-shown.length/2)*barWidth*1.13+barWidth*.065
              const y = Y(s.values[i])
              const fill = chart.latest ? (i === chart.labels.length-1 || at === j ? orange : `url(#${id}-bar)`) : s.color
              return <rect key={s.name} x={x} y={y} width={barWidth} height={bottom-y} rx={2.5} fill={fill} stroke={at === j ? ink : 'none'} strokeWidth="1.1"/>
            })}
            {!!chart.gap && shown.length === 2 && (chart.series[0].values[i]-chart.series[1].values[i])/chart.series[0].values[i]*100 >= chart.gap && <path d={`M${X(j)},${Y(chart.series[0].values[i])-12}l4 4-4 4-4-4Z`} fill={orange} stroke="#845225" strokeWidth=".7"/>}
          </g>)}
          {chart.kind === 'area' && at >= 0 && <><path d={`M${X(at)},${top}V${bottom}`} stroke={ink} strokeDasharray="3 5"/><circle cx={X(at)} cy={Y(totalAt(order[at]))} r="5" fill={orange} stroke={ink} strokeWidth="1.2"/></>}
          {order.map((i,j) => xMarks.has(j) && <text key={i} x={X(j)} y={bottom+19} fontSize="12" fill="#50594f" fontWeight={chart.latest && i === order.length-1 ? '800' : '650'} textAnchor="middle">{isTime && width < 580 ? chart.labels[i].slice(0,2)+'h' : (chart.short?.[i] ?? chart.labels[i])}</text>)}
        </svg>
        <div aria-hidden="true" className="absolute cursor-crosshair touch-pan-y" style={{left,right:width-right,top,height:bottom-top}} onPointerMove={event => { if (event.pointerType !== 'touch') { const i = getPoint({clientX:event.clientX,currentTarget:plot.current!}); setHover(i) } }} onPointerLeave={() => setHover(null)} onClick={event => { const i = getPoint({clientX:event.clientX,currentTarget:plot.current!}); setPinned(pinned === i ? null : i) }}/>
        {inspected !== null && <div className="pointer-events-none absolute top-2 z-10 rounded-xl border border-[#e9e5d9] bg-[#fbfbf8] px-3 py-2 text-sm shadow-[0_7px_25px_#27313b24]" style={{left:tooltipLeft,width:tooltipWidth}}>
          <p className="mb-1 font-extrabold">{chart.labels[inspected]}{isTime ? ' IST' : ''}</p>
          {shown.map(s => <div key={s.name} className="flex items-baseline justify-between gap-1 leading-snug"><span className="font-semibold text-muted">{s.name}</span><strong className="shrink-0 tabular-nums">{number(s.values[inspected])} {chart.unit}</strong></div>)}
          {(chart.kind === 'area' || chart.sort) && <p className="mt-1 border-t border-[#e7e7dd] pt-1 font-extrabold">Visible total: {number(totalAt(inspected))} {chart.unit}{chart.sort ? ` · ${(totalAt(inspected)/1000).toFixed(1)} GW` : ''}</p>}
          {activeGap !== null && <p className="mt-1 border-t border-[#e7e7dd] pt-1 font-extrabold">{activeGap > 0 ? 'Shortfall' : activeGap < 0 ? 'Surplus' : 'No gap'}: {number(Math.abs(activeGap))} {chart.unit}</p>}
          {comparison !== null && <p className="mt-1 border-t border-[#e7e7dd] pt-1 font-extrabold">{comparison > 0 ? '+' : ''}{comparison.toFixed(1)}% vs. previous year</p>}
        </div>}
        <span className="sr-only" aria-live="polite">{pinned !== null && `${chart.labels[pinned]}: ${shown.map(s => `${s.name} ${number(s.values[pinned])} ${chart.unit}`).join('; ')}`}</span>
      </div>
      <p className="-mt-1 text-center text-sm font-bold text-muted">{chart.xAxis}</p>
    </div>
    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3">
      <div className="flex flex-wrap items-center gap-x-1" role="group" aria-label="Chart legend">
        {chart.series.map(s => chart.series.length === 1 ? <span key={s.name} className="inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-bold"><span className="size-2.5 rounded-full border border-ink/15" style={{background:s.color}}/>{s.name}</span> :
          <button type="button" key={s.name} aria-pressed={!hidden.includes(s.name)} aria-disabled={shown.length === 1 && shown[0].name === s.name} onClick={() => {
            if (hidden.includes(s.name)) setHidden(hidden.filter(name => name !== s.name))
            else if (shown.length > 1) setHidden([...hidden,s.name])
          }} className={`flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-1.5 text-sm font-bold hover:bg-[#efefe8] ${hidden.includes(s.name) ? 'text-muted line-through' : ''}`}><span className="size-2.5 rounded-full border border-ink/15" style={{background:hidden.includes(s.name) ? '#d2d7ce' : s.color}}/>{s.name}</button>)}
        {!!chart.gap && shown.length === 2 && <span className="inline-flex min-h-11 items-center gap-2 px-1.5 text-sm font-bold"><span className="size-2 rotate-45 border border-[#845225] bg-sector-orange"/> Gap ≥ {chart.gap}%</span>}
      </div>
      <label className="inline-flex items-center gap-2 text-sm font-bold text-muted">Inspect
        <select value={pinned ?? ''} onChange={event => {setHover(null);setPinned(event.target.value === '' ? null : Number(event.target.value))}} className="min-h-11 max-w-[165px] cursor-pointer rounded-lg border border-[#e2e6dc] bg-white px-2 text-sm font-bold text-sector-charcoal">
          <option value="">Select a point</option>{order.map(i => <option key={i} value={i}>{chart.labels[i]}</option>)}
        </select>
      </label>
    </div>
  </div>
}

const navButton = 'grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-[#e4e7dd] bg-[#f4f5ef] text-sector-charcoal transition hover:bg-[#e9ede4]'

export default function PowerAnalytics() {
  const [active,setActive] = useState(0)
  const [direction,setDirection] = useState(1)
  const change = (index: number, way = index >= active ? 1 : -1) => {setDirection(way);setActive((index+charts.length)%charts.length)}
  const touchStart = useRef<{x:number;y:number} | null>(null)
  return <section id="power-sector-analytics" aria-labelledby="power-analytics-heading" className="mt-5 scroll-mt-4 rounded-[28px] border border-white bg-sector-ivory px-3 pt-7 pb-5 text-sector-charcoal shadow-[0_18px_65px_#32362923] sm:px-6 sm:pt-9 sm:pb-6 lg:px-9">
    <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-3xl">
        <p className="mb-2.5 inline-flex items-center gap-1.5 rounded-full border border-white bg-[#edf1e9] px-3 py-1.5 text-xs font-extrabold tracking-[.12em] text-[#40584b] uppercase"><span className="size-2 rounded-full bg-sector-green"/> Electricity analytics</p>
        <h2 id="power-analytics-heading" className="font-display text-[clamp(2.65rem,4.1vw,4rem)] leading-[.98] font-normal tracking-[-.06em]">Power Sector Analytics</h2>
        <p className="mt-3 text-sm font-semibold text-muted sm:text-base">Explore India's electricity demand, generation, infrastructure growth and state-wise energy performance through interactive data visualization.</p>
      </div>
      <span className="inline-flex items-center gap-2 rounded-full border border-white bg-[#f9efd5] px-3 py-2 text-sm font-extrabold text-[#624722]"><span className="size-2 rounded-full bg-sector-orange"/> Demo data · Not live</span>
    </header>
    <div className="grid grid-cols-2 gap-2 sm:gap-3 min-[950px]:grid-cols-4">
      {stats.map(stat => <div key={stat.label} className="min-w-0 rounded-[24px] border border-white bg-[#fbfbf8] p-2.5 shadow-[0_5px_16px_#34382b0b] sm:p-4">
        <div className="flex items-center gap-1.5 text-sm leading-tight font-extrabold"><span className="grid size-7 shrink-0 place-items-center rounded-full" style={{background:stat.tone}}><span className="size-4"><Glyph name={stat.icon}/></span></span>{stat.label}</div>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-1 font-display text-[clamp(1.55rem,3.2vw,2.6rem)] leading-none tracking-[-.06em]">{stat.value}<span className="font-sans text-xs font-extrabold tracking-normal">{stat.unit}</span></div>
        <p className="mt-2 text-xs font-bold text-muted">{stat.note}</p>
      </div>)}
    </div>
    <div role="region" aria-roledescription="carousel" aria-label="Power sector charts" className="mt-3 overflow-hidden rounded-[24px] border border-white bg-[#fbfbf8] p-2.5 shadow-[0_5px_16px_#34382b0b] sm:p-4 lg:p-5"
      onTouchStart={event => {const t = event.touches[0];touchStart.current = event.touches.length === 1 ? {x:t.clientX,y:t.clientY} : null}}
      onTouchCancel={() => {touchStart.current=null}}
      onTouchEnd={event => {
        if (!touchStart.current) return
        const t = event.changedTouches[0]
        const dx = t.clientX-touchStart.current.x
        const dy = t.clientY-touchStart.current.y
        touchStart.current = null
        if (Math.abs(dx) > 55 && Math.abs(dx) > 1.5*Math.abs(dy)) change(active+(dx < 0 ? 1 : -1),dx < 0 ? 1 : -1)
      }}>
      <ChartView key={charts[active].id} chart={charts[active]} ordinal={active+1} direction={direction}/>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 border-t border-[#e7e9e1] pt-2">
        <button type="button" onClick={() => change(active-1,-1)} className={navButton} aria-label="Previous chart"><span className="size-4"><Glyph name="previous"/></span></button>
        <div className="order-last flex w-full flex-wrap justify-center sm:order-none sm:w-auto" role="group" aria-label="Choose an analytics chart">
          {charts.map((chart,i) => <button type="button" key={chart.id} onClick={() => change(i)} aria-label={`Chart ${i+1}: ${chart.title}`} aria-current={active === i ? 'true' : undefined} className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-[#f1f2ec]"><span className={`h-2.5 rounded-full transition-all ${active === i ? 'w-5 border border-[#a16434] bg-sector-orange' : 'w-2.5 bg-[#929e94]'}`}/></button>)}
        </div>
        <button type="button" onClick={() => change(active+1,1)} className={navButton} aria-label="Next chart"><span className="size-4"><Glyph name="next"/></span></button>
      </div>
    </div>
    <p className="mt-3 px-1 text-xs font-bold text-muted">Source: Kinetiq illustrative dataset · No live source connected. CKM = circuit kilometres; MU = million units (GWh).</p>
  </section>
}

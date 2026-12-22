import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'

const P = { ivory:'#F7F5EF', white:'#FFFFFF', sky:'#B9DCEB', blue:'#77B6CF', yellow:'#F5D36B', orange:'#F2A65A', ink:'#27313B', green:'#91B9A0' }
const YEARS = ['2024–25','2023–24','2022–23','2021–22','2020–21'] as const
const YEAR_FACTORS = [
  [1,1,1,1,1,1,1,1,1,1,1,1],
  [.96,.93,.97,.87,.95,.91,.96,.96,.94,.93,1.01,.96],
  [.91,.89,.94,.76,.89,.98,.84,.91,.89,.88,1.04,.93],
  [.83,.86,.90,.67,.86,.92,.72,.85,.88,.84,1.05,.91],
  [.75,.78,.84,.57,.81,.89,.66,.77,.74,.79,1.08,.83],
]
const WIDTH = 1320
const HEIGHT = 807
const stages = [
  {x:30, label:'Primary sources'}, {x:309, label:'Processing & conversion'}, {x:841, label:'Transformation & losses'}, {x:1110, label:'Final destinations'},
]
type Spec = [id: string, label: string, column: number, tier: number, center: number, color: string]
const specs: Spec[] = [
  ['dom-coal','Domestic Coal',0,0,145,P.ink], ['imp-coal','Imported Coal',0,0,242,P.blue], ['lignite','Domestic Lignite',0,0,288,P.ink],
  ['renewables','Renewables',0,0,335,P.green], ['nuclear','Nuclear',0,0,381,P.orange], ['hydro','Hydro',0,0,427,P.sky],
  ['power-import','Electricity Imports',0,0,471,P.blue], ['imp-crude','Imported Crude',0,0,545,P.orange], ['pp-import','PP Imports',0,0,623,P.yellow],
  ['lng','Imported LNG',0,0,668,P.green], ['dom-crude','Domestic Crude',0,0,712,P.orange], ['dom-gas','Domestic Gas',0,0,757,P.green],
  ['coal','Coal',1,1,224,P.blue], ['refinery','Refinery',1,1,560,P.orange], ['gas','Natural Gas',1,1,709,P.green],
  ['fossil','Fossil Fuels for|Electricity',2,2,213,P.yellow], ['products','Petroleum Products',2,2,549,P.orange],
  ['electricity','Electricity',3,3,383,P.blue],
  ['statistical','Statistical Differences',4,4,112,P.sky], ['thermal','Thermal Losses in|Power Plants',4,4,225,P.orange],
  ['ref-loss','Oil Refinery Own|Consumption and Losses',4,4,655,P.yellow], ['flaring','Natural Gas Flaring|and Re-injection',4,4,711,P.green], ['cgd','CGD and Others',4,4,768,P.green],
  ['industry','Industry',5,5,140,P.blue], ['td','T&D Losses',5,5,239,P.sky], ['aux','Auxiliary Consumption',5,5,292,P.yellow], ['agri','Agriculture',5,5,346,P.yellow],
  ['commercial','Commercial',5,5,397,P.orange], ['residential','Residential',5,5,450,P.green], ['other','Other',5,5,501,P.ivory],
  ['transport','Transport',5,5,574,P.green], ['pp-export','PP Exports',5,5,665,P.orange], ['non-energy','Non-Energy',5,5,729,P.ivory],
]
type Rule = [id: string, quantity: number]
const input: [source: string, target: string, baseline: number][] = [
  ['dom-coal','coal',410],['imp-coal','coal',105],['lignite','coal',16],['renewables','electricity',24],['nuclear','electricity',9],['hydro','electricity',15],
  ['power-import','electricity',2],['imp-crude','refinery',249],['pp-import','products',36],['lng','gas',30],['dom-crude','refinery',32],['dom-gas','gas',26],
]
const rules: [from: string, outputs: Rule[]][] = [
  ['coal',[['fossil',365],['industry',161],['statistical',5]]],
  ['refinery',[['products',258],['ref-loss',23]]],
  ['gas',[['fossil',14],['industry',29],['cgd',9],['flaring',4]]],
  ['fossil',[['electricity',147],['thermal',232]]],
  ['products',[['industry',42],['agri',9],['commercial',7],['residential',30],['other',15],['transport',129],['pp-export',39],['non-energy',23]]],
  ['electricity',[['industry',71],['td',23],['aux',12],['agri',32],['commercial',19],['residential',31],['other',7],['transport',2]]],
]

type Link = { from: string; to: string; value: number; id: string }
type Node = { id: string; label: string; tier: number; x: number; y: number; height: number; color: string; value: number; column: number; center: number }
type Ribbon = Link & { path: string; sx: number; tx: number; sy: number; ty: number; color: string; tier: number }
type Selection = { kind:'node' | 'link'; id:string }
const scale = .385
const bar = 13
const positions = [181,329,515,705,858,1125]
const fmt = (value: number) => value.toLocaleString('en-IN',{maximumFractionDigits:1})
const percent = (value: number) => `${value.toFixed(1)}%`
const sum = (links: Link[]) => links.reduce((acc,link) => acc+link.value,0)
const round = (n: number) => Math.round(n*10)/10
const flatLabel = (label: string) => label.replaceAll('|',' ')

function makeLinks(year: number) {
  const links: Link[] = []
  const add = (from: string,to: string,value: number) => links.push({from,to,value:round(value),id:`${from}:${to}`})
  input.forEach(([from,to,value],i) => add(from,to,value*YEAR_FACTORS[year][i]))
  for (const [from,outputs] of rules) {
    const total = sum(links.filter(link => link.to === from))
    const denominator = outputs.reduce((n,[,v]) => n+v,0)
    let allocated = 0
    outputs.forEach(([to,part],i) => {
      const value = i === outputs.length-1 ? total-allocated : round(total*part/denominator)
      add(from,to,value)
      allocated += value
    })
  }
  return links
}

function makeGraph(year: number) {
  const links = makeLinks(year)
  const total = sum(links.slice(0,input.length))
  const nodes: Node[] = specs.map(([id,label,column,tier,center,color]) => {
    const value = Math.max(sum(links.filter(l => l.to === id)),sum(links.filter(l => l.from === id)))
    return {id,label,column,tier,center,color,value,x:positions[column],y:0,height:value*scale}
  })
  for (let column=0; column<positions.length; column++) {
    const group = nodes.filter(n => n.column === column).sort((a,b) => a.center-b.center)
    let floor = 76
    for (const node of group) {
      const half = Math.max(node.height,44)/2
      node.center = Math.max(node.center,floor+half)
      floor = node.center+half+3
    }
    let ceiling = HEIGHT-17
    for (const node of [...group].reverse()) {
      const half = Math.max(node.height,44)/2
      node.center = Math.min(node.center,ceiling-half)
      node.y = node.center-node.height/2
      ceiling = node.center-half-3
    }
  }
  const byId = new Map(nodes.map(node => [node.id,node]))
  const ribbons = new Map<string,Ribbon>()
  const ports = new Map<string,{source?:number;target?:number}>()
  links.forEach(link => ports.set(link.id,{}))
  for (const node of nodes) {
    let outgoing = node.y
    let incoming = node.y
    links.filter(link => link.from === node.id).sort((a,b) => byId.get(a.to)!.center-byId.get(b.to)!.center).forEach(link => {
      ports.get(link.id)!.source=outgoing
      outgoing+=link.value*scale
    })
    links.filter(link => link.to === node.id).sort((a,b) => byId.get(a.from)!.center-byId.get(b.from)!.center).forEach(link => {
      ports.get(link.id)!.target=incoming
      incoming+=link.value*scale
    })
  }
  for (const link of links) {
    const source = byId.get(link.from)!
    const target = byId.get(link.to)!
    const {source:sy,target:ty} = ports.get(link.id)! as {source:number;target:number}
    const sx = source.x+bar, tx = target.x, offset = (tx-sx)*.52, h=link.value*scale
    const path = `M${sx},${sy} C${sx+offset},${sy} ${tx-offset},${ty} ${tx},${ty} L${tx},${ty+h} C${tx-offset},${ty+h} ${sx+offset},${sy+h} ${sx},${sy+h} Z`
    ribbons.set(link.id,{...link,path,sx,tx,sy,ty,color:source.id === 'fossil' ? (target.id === 'thermal' ? P.orange : P.yellow) : source.color === P.ink ? '#64717a' : source.color,tier:target.tier})
  }
  return {nodes,byId,ribbons:[...ribbons.values()],total}
}

function trace(graph: ReturnType<typeof makeGraph>, selection: Selection | null) {
  if (!selection) return {edges:new Set<string>(),nodes:new Set<string>()}
  const edges = new Set<string>()
  const nodes = new Set<string>()
  const walk = (start: string,forward: boolean, visited = new Set<string>()) => {
    if (visited.has(start)) return
    visited.add(start); nodes.add(start)
    graph.ribbons.filter(link => (forward ? link.from : link.to) === start).forEach(link => {
      edges.add(link.id); walk(forward ? link.to : link.from,forward,visited)
    })
  }
  if (selection.kind === 'node') {
    walk(selection.id,false); walk(selection.id,true)
  } else {
    const link = graph.ribbons.find(link => link.id === selection.id)!
    edges.add(link.id); walk(link.from,false); walk(link.to,true)
  }
  return {edges,nodes}
}

function Icon({ name }: { name:'replay'|'skip'|'reset'|'plus'|'minus'|'download'|'close'|'arrow' }) {
  const path = {
    replay:'M3 11a9 9 0 1 1 2 7M3 5v6h6',skip:'m5 5 10 7-10 7V5Zm13 0v14',
    reset:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M8 12h8',
    plus:'M5 12h14m-7-7v14',minus:'M5 12h14',download:'M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5',close:'m6 6 12 12M18 6 6 18',arrow:'M6 18 18 6M8 6h10v10',
  }[name]
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="size-full"><path d={path}/></svg>
}

function NodeDetail({ node, graph, year }: { node: Node; graph: ReturnType<typeof makeGraph>; year:number }) {
  const incoming = graph.ribbons.filter(link => link.to === node.id)
  const outgoing = graph.ribbons.filter(link => link.from === node.id)
  const links = [...incoming,...outgoing].sort((a,b) => b.value-a.value)
  const exact = (from:string,to:string) => graph.ribbons.find(link => link.from === from && link.to === to)?.value ?? 0
  const unit = (value:number) => `${fmt(value)} Mtoe`
  let stats: [string,string][] = [[node.tier === 0 ? 'Total supply' : incoming.length && outgoing.length ? 'Total throughput' : 'Total received',unit(node.value)],['Share of primary supply',percent(node.value/graph.total*100)]]
  if (node.id === 'dom-coal') {
    const previous = year < YEARS.length-1 ? makeLinks(year+1).find(link => link.from === node.id)?.value : null
    const totalCoal = graph.byId.get('coal')!.value
    stats = [
      ['Total coal supply',unit(node.value)],['Share of primary supply',percent(node.value/graph.total*100)],
      ['Coal for electricity generation¹',unit(node.value/totalCoal*exact('coal','fossil'))],['Coal for industry¹',unit(node.value/totalCoal*exact('coal','industry'))],
      ['Year-on-year change',previous ? `+${percent((node.value/previous-1)*100)}` : 'No prior sample'],
    ]
  } else if (node.id === 'refinery') {
    const combined = exact('refinery','ref-loss')
    stats = [['Total crude oil input',unit(node.value)],['Petroleum products output',unit(exact('refinery','products'))],['Refinery own consumption¹',unit(combined*16/23)],['Refinery losses¹',unit(combined*7/23)],['Output as a share of input',percent(exact('refinery','products')/node.value*100)]]
  } else if (node.id === 'industry') {
    stats = [['Total industrial consumption',unit(node.value)],...([['Coal','coal'],['Petroleum','products'],['Electricity','electricity'],['Natural gas','gas']] as const).map(([label,from]):[string,string] => [`${label} consumption`,unit(exact(from,'industry'))])]
  }
  return <>
    <dl className="divide-y divide-[#e7e7dc]">
      {stats.map(([label,value]) => <div key={label} className="flex items-baseline justify-between gap-2 py-1.5 text-sm"><dt className="text-muted">{label}</dt><dd className="shrink-0 font-extrabold tabular-nums">{value}</dd></div>)}
    </dl>
    {['dom-coal','refinery'].includes(node.id) && <p className="text-xs font-bold text-muted">¹ Allocated proportionally in this demo model.</p>}
    <div className="mt-2 rounded-xl bg-[#eeefe8] p-2.5">
      <p className="mb-1 text-sm font-extrabold">Direct connections</p>
      {links.slice(0,4).map(link => {
        const isFrom = link.from === node.id
        const target = graph.byId.get(isFrom ? link.to : link.from)!
        return <div key={link.id} className="mb-1.5 last:mb-0">
          <div className="flex items-baseline justify-between gap-2 text-xs font-extrabold"><span>{isFrom ? 'To' : 'From'} {flatLabel(target.label)}</span><span className="shrink-0">{unit(link.value)}</span></div>
          <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full" style={{width:`${link.value/node.value*100}%`,background:link.color}}/></div>
        </div>
      })}
      {links.length > 4 && <p className="mt-1 text-xs font-bold text-muted">Top 4 of {links.length} connections shown.</p>}
    </div>
  </>
}

const button = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#e5e7dc] bg-[#fafaf5] px-3 text-sm font-extrabold hover:bg-[#eeefe7] disabled:cursor-default disabled:text-[#6a7067]'
type Phase = 'waiting' | 'playing' | 'complete'
const delay = [0,270,770,1170,1540,1920]
const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

export default function EnergyFlows() {
  const [year,setYear] = useState(0)
  const [phase,setPhase] = useState<Phase>(() => reduced() ? 'complete' : 'waiting')
  const [run,setRun] = useState(0)
  const [zoom,setZoom] = useState(1)
  const [selected,setSelected] = useState<Selection | null>(null)
  const [hover,setHover] = useState<{id:string;x:number;y:number} | null>(null)
  const [cardPosition,setCardPosition] = useState({left:10,top:10})
  const frame = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const trigger = useRef<SVGElement | null>(null)
  const graph = useMemo(() => makeGraph(year),[year])
  const highlighted = useMemo(() => trace(graph,hover ? {kind:'link',id:hover.id} : selected),[graph,hover?.id,selected])
  const explored = !!(selected || hover)
  const playing = phase === 'playing'

  useEffect(() => {
    if (phase !== 'waiting' || !frame.current) return
    if (typeof IntersectionObserver === 'undefined' || reduced()) { setPhase('complete'); return }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setPhase('playing')
    },{threshold:.14})
    observer.observe(frame.current)
    return () => observer.disconnect()
  },[phase])
  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => setPhase('complete'),2760)
    return () => window.clearTimeout(timer)
  },[playing,run])

  const closeDetail = () => { setSelected(null); trigger.current?.focus({preventScroll:true}) }
  useEffect(() => {
    if (!selected) return
    const position = () => {
      if (!frame.current || !trigger.current) return
      const host = frame.current.getBoundingClientRect()
      const item = trigger.current.getBoundingClientRect()
      const w = Math.min(322,host.width-20)
      const left = item.right-host.left+w+22 < host.width ? item.right-host.left+10 : item.left-host.left-w-10
      const viewportBottom = Math.min(window.innerHeight-host.top,host.height)
      const space = Math.min(card.current?.offsetHeight ?? 350,window.innerHeight*.58)
      setCardPosition({left:Math.max(10,Math.min(host.width-w-10,left)),top:Math.max(Math.max(10,-host.top+10),Math.min(viewportBottom-space-10,item.top-host.top-12))})
    }
    position()
    closeButton.current?.focus({preventScroll:true})
    const pane = scroll.current
    const outside = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('[data-energy-target],[data-energy-card]')) setSelected(null)
    }
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) { setSelected(null); trigger.current?.focus({preventScroll:true}) }
    }
    pane?.addEventListener('scroll',position,{passive:true})
    window.addEventListener('resize',position)
    document.addEventListener('pointerdown',outside)
    document.addEventListener('keydown',escape)
    return () => {
      pane?.removeEventListener('scroll',position)
      window.removeEventListener('resize',position)
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('keydown',escape)
    }
  },[selected,zoom])

  const choose = (element:SVGElement,next:Selection) => {
    trigger.current = element
    setHover(null)
    setPhase('complete')
    setSelected(selected?.kind === next.kind && selected.id === next.id ? null : next)
  }
  const onNodeKey = (event:KeyboardEvent<SVGGElement>,id:string) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(event.currentTarget,{kind:'node',id}) }
  }
  const move = (event:PointerEvent<SVGPathElement>,id:string) => {
    if (event.pointerType === 'touch' || phase !== 'complete' || !frame.current) return
    const rect=frame.current.getBoundingClientRect()
    setHover({id,x:Math.min(Math.max(event.clientX-rect.left+12,12),rect.width-Math.min(245,rect.width-24)-12),y:Math.max(10,event.clientY-rect.top-67)})
  }
  const reset = () => {setSelected(null);setHover(null);setZoom(1);scroll.current?.scrollTo({left:0,top:0})}
  const restart = () => {reset();setRun(n=>n+1);setPhase(reduced() ? 'complete' : 'playing')}
  const download = () => {
    if (!svg.current) return
    const copy = svg.current.cloneNode(true) as SVGSVGElement
    copy.setAttribute('xmlns','http://www.w3.org/2000/svg')
    copy.setAttribute('width',String(WIDTH))
    copy.setAttribute('height',String(HEIGHT))
    copy.setAttribute('style','font-family:Manrope,Arial,sans-serif')
    copy.querySelectorAll('[data-hit]').forEach(element => element.remove())
    copy.querySelectorAll('clipPath').forEach(element => element.remove())
    copy.querySelectorAll('[data-ribbon]').forEach(element => {element.removeAttribute('clip-path');element.setAttribute('opacity','.4')})
    copy.querySelectorAll('[data-node-content]').forEach(element => {element.removeAttribute('style');element.removeAttribute('opacity')})
    const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:'image/svg+xml;charset=utf-8'}))
    const anchor=document.createElement('a'); anchor.href=url; anchor.download=`kinetiq-energy-flows-demo-${YEARS[year]}.svg`; anchor.click(); setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  const currentNode = selected?.kind === 'node' ? graph.byId.get(selected.id) : null
  const currentLink = selected?.kind === 'link' ? graph.ribbons.find(x => x.id === selected.id) : null
  const hoverLink = hover ? graph.ribbons.find(x => x.id === hover.id) : null

  return <section id="energy-flows" aria-labelledby="energy-flows-heading" className="mt-5 scroll-mt-4 rounded-[28px] border border-white bg-sector-ivory px-3 pt-8 pb-5 text-sector-charcoal shadow-[0_18px_65px_#32362923] sm:px-6 sm:pt-10 sm:pb-6">
    <header className="mx-auto mb-5 max-w-3xl text-center">
      <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-white bg-[#edf1e9] px-3 py-1.5 text-xs font-extrabold tracking-[.12em] text-[#40584b] uppercase"><span className="size-2 rounded-full bg-sector-green"/> Sankey analysis</p>
      <h2 id="energy-flows-heading" className="font-display text-[clamp(2.65rem,4.1vw,4rem)] leading-[.98] tracking-[-.06em]">Energy Flows</h2>
      <p className="mt-3 text-sm font-semibold text-muted sm:text-base">Visualizing India's energy journey from primary sources to transformation, distribution and final consumption.</p>
      <label className="mt-4 inline-flex min-h-11 flex-wrap items-center justify-center gap-2 text-sm font-extrabold">
        Financial year
        <select value={year} onChange={event => {setYear(Number(event.target.value));restart()}} className="min-h-11 cursor-pointer rounded-full border border-[#e0e5da] bg-white px-3 text-sm font-extrabold text-sector-charcoal">
          {YEARS.map((item,i) => <option key={item} value={i}>{item}</option>)}
        </select>
      </label>
    </header>
    <div className="rounded-[24px] border border-white bg-[#fbfbf8] p-2.5 shadow-[0_5px_16px_#34382b0b] sm:p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="px-1">
          <p className="text-base font-extrabold">India’s energy balance</p>
          <p className="text-sm font-semibold text-muted"><span className="font-extrabold text-sector-charcoal">{fmt(graph.total)} Mtoe</span> primary supply <span aria-hidden="true">·</span> {YEARS[year]} demo</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Energy flow controls" role="group">
          <button type="button" className={button} onClick={restart}><span className="size-4"><Icon name="replay"/></span>Replay</button>
          <button type="button" className={button} onClick={() => setPhase('complete')} disabled={phase === 'complete'}><span className="size-4"><Icon name="skip"/></span>Skip animation</button>
          <button type="button" className={button} onClick={reset} aria-label="Reset view" title="Reset view"><span className="size-4"><Icon name="reset"/></span><span className="hidden lg:inline">Reset</span></button>
          <button type="button" className={`${button} !size-11 !px-0`} onClick={() => setZoom(value => Math.max(1,round(value-.2)))} disabled={zoom === 1} aria-label="Zoom out"><span className="size-4"><Icon name="minus"/></span></button>
          <button type="button" className={`${button} !size-11 !px-0`} onClick={() => setZoom(value => Math.min(2,round(value+.2)))} disabled={zoom === 2} aria-label="Zoom in"><span className="size-4"><Icon name="plus"/></span></button>
          <button type="button" className={button} onClick={download} aria-label="Download diagram as SVG"><span className="size-4"><Icon name="download"/></span><span className="hidden lg:inline">Download SVG</span></button>
        </div>
      </div>
      <div ref={frame} className="relative isolate rounded-[18px] border border-[#e8ebe3] bg-white">
        <div ref={scroll} tabIndex={0} role="region" aria-label="Scrollable Sankey diagram" onScroll={() => setHover(null)} className="overflow-x-auto rounded-[17px] [scrollbar-color:#a8b8ae_#edeFE8]">
          <svg key={run} ref={svg} role="group" aria-labelledby="sankey-title" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} style={{ width:`${zoom*100}%`,minWidth:`${1190*zoom}px`,height:'auto',display:'block',fontFamily:'Manrope, Arial, sans-serif'}} className="max-w-none">
            <title id="sankey-title">India energy flows, {YEARS[year]}, demonstration data in million tonnes of oil equivalent</title>
            <rect width={WIDTH} height={HEIGHT} fill={P.white}/>
            <defs>
              {playing && graph.ribbons.map((link,i) => <clipPath id={`energy-clip-${i}`} key={link.id}>
                <rect x={link.sx-1} y={0} width={link.tx-link.sx+2} height={HEIGHT} style={{transformBox:'fill-box',transformOrigin:'left center',animation:`energy-ribbon .49s cubic-bezier(.21,.62,.36,1) ${delay[link.tier]-175+(i%7)*16}ms both`}}/>
              </clipPath>)}
            </defs>
            <rect x="16" y="16" width="1288" height="47" rx="13" fill={P.ivory}/>
            {stages.map((stage,i) => <g key={stage.label}>
              <circle cx={stage.x+12} cy="39.5" r="12" fill={[P.yellow,P.sky,P.orange,P.green][i]}/>
              <text x={stage.x+12} y="44" textAnchor="middle" fontSize="12" fontWeight="800" fill={P.ink}>0{i+1}</text>
              <text x={stage.x+31} y="45" fontSize="16.5" fontWeight="800" fill={P.ink}>{stage.label}</text>
            </g>)}
            {graph.ribbons.map((link,i) => <g key={link.id}>
              <path d={link.path} fill={link.color} opacity={phase === 'waiting' ? 0 : explored ? (highlighted.edges.has(link.id) ? .72 : .12) : .4} clipPath={playing ? `url(#energy-clip-${i})` : undefined} data-ribbon
                style={{transition:'opacity .17s ease',pointerEvents:'none'}}/>
              {phase === 'complete' && <path d={link.path} data-hit data-energy-target fill="transparent" stroke="transparent" strokeWidth="1.5" className="cursor-pointer"
                onPointerMove={event => move(event,link.id)} onPointerLeave={() => setHover(null)} onClick={event => choose(event.currentTarget,{kind:'link',id:link.id})}/>}
            </g>)}
            {graph.nodes.map((node,i) => {
              const inactive = phase !== 'complete' && node.tier !== 0
              const active = highlighted.nodes.has(node.id)
              const left = node.column === 0
              const labelX = left ? node.x-9 : node.x+bar+8
              const rows = node.label.split('|')
              return <g key={node.id} data-energy-target role="button" tabIndex={inactive ? -1 : 0} aria-hidden={inactive || undefined} aria-label={`${flatLabel(node.label)}, ${fmt(node.value)} Mtoe`} aria-pressed={selected?.kind === 'node' && selected.id === node.id} onKeyDown={event => onNodeKey(event,node.id)} onClick={event => choose(event.currentTarget,{kind:'node',id:node.id})}
                className="group cursor-pointer focus-visible:outline-none" style={inactive ? {pointerEvents:'none'} : undefined}>
                <g data-node-content opacity={phase === 'waiting' && node.tier !== 0 ? 0 : undefined} style={playing ? {animation:`energy-node .23s ease-out ${delay[node.tier]+(node.tier === 0 ? 0 : (i%10)*30)}ms both`} : undefined}>
                  <rect data-hit x={left ? 12 : node.x-4} y={node.center-Math.max(44,node.height)/2} width={left ? node.x+bar-8 : node.column === 5 ? 177 : node.column === 4 ? 211 : 169} height={Math.max(44,node.height)} fill="transparent"/>
                  <rect x={node.x} y={node.center-Math.max(3,node.height)/2} width={bar} height={Math.max(3,node.height)} rx="2.5"
                    fill={node.color} stroke={active ? P.ink : node.color === P.ivory ? '#a6afa6' : node.color} strokeWidth={active ? '2' : '1'} className="group-focus-visible:stroke-[#27313b] group-focus-visible:stroke-[3px]"/>
                  <text x={labelX} y={node.center+5-(rows.length-1)*8} textAnchor={left ? 'end' : 'start'} fontSize="15.5" fontWeight={active ? '800' : '700'} fill={P.ink} paintOrder="stroke" stroke={P.white} strokeWidth="3.7" strokeOpacity=".9" strokeLinejoin="round" pointerEvents="none">
                    {rows.map((label,n) => <tspan key={label} x={labelX} dy={n ? 17 : 0}>{label}</tspan>)}
                  </text>
                </g>
              </g>
            })}
            {phase === 'waiting' && <text data-hit x="659" y="361" textAnchor="middle" fontSize="17" fontWeight="700" fill="#555c52">The energy journey begins with primary sources.</text>}
            <text x="1295" y="791" textAnchor="end" fontSize="12" fontWeight="700" fill="#555c52">{YEARS[year]} · Mtoe · Demonstration model</text>
          </svg>
        </div>
        {hoverLink && hover && <div aria-hidden="true" className="pointer-events-none absolute z-10 w-[min(245px,calc(100%-24px))] rounded-xl border border-[#e8e7dd] bg-[#fbfbf8] px-3 py-2 text-sm shadow-lg" style={{left:hover.x,top:hover.y}}>
          <p className="font-bold">{flatLabel(graph.byId.get(hoverLink.from)!.label)} → {flatLabel(graph.byId.get(hoverLink.to)!.label)}</p><p className="font-extrabold">{fmt(hoverLink.value)} Mtoe</p>
        </div>}
        {selected && (currentNode || currentLink) && <div ref={card} data-energy-card role="region" aria-labelledby="energy-detail-title" className="absolute z-20 max-h-[58vh] w-[min(322px,calc(100%-20px))] animate-[sector-reveal_.2s_ease-out_both] overflow-y-auto rounded-[22px] border border-white bg-[#fbfbf8] px-3.5 pt-1.5 pb-3.5 shadow-[0_12px_35px_#20241e32]" style={cardPosition}>
          <div className="flex items-center justify-between gap-1">
            <h3 id="energy-detail-title" className="font-display text-[22px] leading-tight tracking-tight">{currentNode ? (currentNode.id === 'industry' ? 'Industrial Energy Consumption' : flatLabel(currentNode.label)) : 'Selected energy flow'}</h3>
            <button ref={closeButton} type="button" aria-label="Close energy details" onClick={closeDetail} className="-mr-1 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-black/5"><span className="size-4"><Icon name="close"/></span></button>
          </div>
          <p className="mb-1.5 text-xs font-extrabold text-muted">{YEARS[year]} · DEMONSTRATION DATA</p>
          {currentNode && <NodeDetail graph={graph} node={currentNode} year={year}/>}
          {currentLink && <div className="space-y-1.5 rounded-xl bg-[#eeefe8] p-3 text-sm">
            <p><strong>From:</strong> {flatLabel(graph.byId.get(currentLink.from)!.label)}</p>
            <p><strong>To:</strong> {flatLabel(graph.byId.get(currentLink.to)!.label)}</p>
            <p className="font-extrabold">{fmt(currentLink.value)} Mtoe · {percent(currentLink.value/graph.byId.get(currentLink.from)!.value*100)} of source output</p>
          </div>}
        </div>}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-sm font-semibold text-muted">
        <span>Ribbon width represents energy quantity. Select a node to trace connected paths.</span>
        <span className="text-xs font-extrabold min-[1340px]:hidden">Swipe or scroll sideways to explore all stages.</span>
        <span aria-live="polite" className="sr-only">{playing ? 'Energy flow animation playing.' : phase === 'complete' ? 'All energy flows shown.' : 'Primary sources shown.'}</span>
      </div>
    </div>
    <footer className="mt-3 flex flex-wrap items-center justify-between gap-x-4 px-1 text-sm">
      <div className="py-1 text-muted"><p className="font-semibold">Energy flows represent the movement of primary energy through conversion processes to final consumption.</p>
        <p className="mt-1 text-xs font-bold">{YEARS[year]} · Mtoe (million tonnes of oil equivalent) · Kinetiq demonstration model, not official statistics</p></div>
      <a href="https://iess2047.gov.in/" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 font-extrabold text-[#354f4b] underline decoration-[#91b9a0] underline-offset-4 hover:decoration-current">Explore India Energy Security Scenarios (IESS 2047)<span className="size-4 shrink-0"><Icon name="arrow"/></span></a>
    </footer>
  </section>
}

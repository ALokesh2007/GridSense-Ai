import { useState } from 'react'
import { districts, permissions, roles, shutdownConflicts, type Entry, type Log } from './ManagementData'

const card='min-w-0 rounded-[24px] border border-white bg-[#fbfbf8] p-4 shadow-sm sm:p-5'
const button='inline-flex min-h-11 cursor-pointer items-center rounded-full bg-[#edf0e8] px-3.5 text-sm font-extrabold hover:brightness-95 aria-pressed:bg-sector-charcoal aria-pressed:text-white'
const note='mt-1 text-sm text-muted'
const title='font-display text-2xl tracking-tight'
const select='min-h-11 max-w-full rounded-xl border border-[#dce2d8] bg-white px-3 text-sm font-bold'
type Open=(id:string)=>void
type Update=(i:number,row:Entry,message:string)=>void

export default function ManagementInsights({index,rows,workspace,logs,open,update}:{index:number;rows:Entry[];workspace:Entry[][];logs:Log[];open:Open;update:Update}) {
  if(index===2)return <DistrictView rows={rows} inspections={workspace[8]} open={open} technician/>
  if(index===5||index===6){
    const demoDistrictRows=rows.filter(row=>row.source!=='2025 workbook')
    return demoDistrictRows.length?<div className="grid gap-3 lg:grid-cols-2"><Forecast rows={demoDistrictRows} index={index}/><DistrictView rows={demoDistrictRows} inspections={workspace[8]} open={open}/></div>:null
  }
  if(index===3)return <Complaints rows={rows} open={open}/>
  if(index===7)return <StateSnapshot rows={rows}/>
  if(index===8)return <section className={card}><h2 className={title}>Inspection workflow</h2><p className={note}>Photos stay in browser memory. These steps do not dispatch field teams.</p><ol className="mt-3 flex flex-wrap gap-2 text-sm font-extrabold">{['Identify asset','Review faults','Assign team','Capture evidence','Review findings','Plan follow-up'].map((step,i)=><li className="rounded-full bg-[#edf0e8] px-3 py-2" key={step}>{i+1}. {step}</li>)}</ol></section>
  if(index===9)return <Roles rows={workspace[9]} logs={logs} update={update}/>
  if(index===10)return <Schedule rows={rows} workspace={workspace} open={open}/>
  return null
}

function DistrictView({rows,inspections,open,technician=false}:{rows:Entry[];inspections:Entry[];open:Open;technician?:boolean}) {
  const pins=[[365,37],[245,106],[154,207],[310,69],[215,129],[277,107],[281,74],[186,167],[113,130],[80,171]]
  const [choice,setChoice]=useState('')
  const area=choice||rows[0]?.area||districts[0]
  const selected=rows.filter(row=>row.area===area)
  return <section className={card}>
    <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className={title}>{technician?'Field task allocation':'District asset coverage'}</h2><p className={note}>Schematic districts · {technician?'no staff GPS or personal locations':'not an authoritative GIS map'}</p></div><select aria-label="Explore map district" value={area} onChange={e=>setChoice(e.target.value)} className={select}>{districts.map(name=><option key={name}>{name}</option>)}</select></div>
    <svg viewBox="28 5 388 230" role="img" aria-label={`Schematic Andhra Pradesh districts. ${area} highlighted.`} className="mt-3 h-48 w-full rounded-2xl bg-[#e9f0ed]">
      <path d="m388 19 19 24-32 28-56 14-36 51-46 14-26 37-24 32-58 7-31-22-50-11-12-40 52-35 39 3 55-25 50-32 62-20Z" fill="#F7F5EF" stroke="#829d93" strokeWidth="2"/>
      <path d="m79 171 34-41 102-1 30-23 36-32 29-5 55-32m-150 92-29 38-32 40m91-101 32 1" stroke="#77B6CF" strokeWidth="2" strokeDasharray="4 5" fill="none"/>
      {pins.map(([x,y],i)=><circle key={districts[i]} cx={x} cy={y} r={area===districts[i]?9:6} fill={area===districts[i]?'#F2A65A':'#91B9A0'} stroke="#27313B" strokeWidth="1.2"/>)}
      <text x="260" y="195" fontSize="15" fontWeight="700" fill="#45605e">Bay of Bengal</text>
    </svg>
    <p className="mt-3 text-sm font-extrabold">{area} · {selected.length} matching records · {inspections.filter(row=>row.area===area).length} district inspections</p>
    <div className="mt-2 flex flex-wrap gap-2">{selected.slice(0,12).map(row=><button type="button" onClick={()=>open(row.id)} key={row.id} className={button}>{row.id} · {row.status}</button>)}</div>{selected.length>12&&<p className={note}>Showing 12 map entries. Use the directory district filter to browse the full list.</p>}
  </section>
}

function Forecast({rows,index}:{rows:Entry[];index:number}) {
  const [choice,setChoice]=useState('')
  const [range,setRange]=useState(0)
  const row=rows.find(item=>item.id===choice)??rows[0]
  const rating=Number(row?.rating),load=Number(row?.load),unit=index===5?'MW':'kVA'
  const factors=[[.84,.9,1.04,1.12,1.19,1.03],[.94,.98,1.08,1.02,1.18,1.23],[.91,1.01,1.09,1.26,1.13,1.21]]
  const values=factors[range].map(factor=>load*factor),peak=Math.max(...values),max=Math.max(peak,rating)*1.2,ratio=peak/rating
  const axes=[['00:00','04:00','08:00','12:00','18:00','23:00'],['Day 1','Day 2','Day 3','Day 4','Day 5','Day 7'],['Day 1','Day 6','Day 12','Day 18','Day 24','Day 30']]
  const points=values.map((value,i)=>`${12+i*55},${110-value/max*97}`).join(' ')
  return <section className={card}><h2 className={title}>Load trend & forecast</h2><p className={note}>Illustrative scenario from sample load. Not a prediction or operating recommendation.</p>
    {row&&<select aria-label="Asset for load scenario" className={`${select} mt-3 w-full`} value={row.id} onChange={e=>setChoice(e.target.value)}>{rows.map(item=><option key={item.id} value={item.id}>{item.id} · {item.name}</option>)}</select>}
    <div role="group" aria-label="Forecast horizon" className="mt-2 flex flex-wrap gap-1.5">{['24 hours','7 days','30 days'].map((label,i)=><button type="button" key={label} aria-pressed={i===range} onClick={()=>setRange(i)} className={button}>{label}</button>)}</div>
    {row&&rating>0&&load>0?<><svg role="img" aria-label={`Demo peak ${peak.toFixed(1)} ${unit}`} viewBox="0 0 306 130" className="mt-2 h-36 w-full">
      <path d="M12 34h275m-275 38h275m-275 38h275" stroke="#d8ddd4" strokeDasharray="4 4"/><polygon points={`12,110 ${points} 287,110`} fill="#B9DCEB"/><polyline points={points} stroke="#467683" strokeWidth="2.5" fill="none"/><path d={`M12 ${110-rating/max*97}h275`} stroke="#a36235" strokeDasharray="5 4"/>
      {axes[range].map((label,i)=>(i===0||i===5||i===3)&&<text key={label} x={12+i*55} y="125" textAnchor={i===0?'start':i===5?'end':'middle'} fontSize="12" fill="#46574e">{label}</text>)}
    </svg><div className="flex flex-wrap justify-between gap-2 text-sm font-extrabold"><span>Peak {peak.toFixed(1)} {unit} · {axes[range][values.indexOf(peak)]}{range===0?' IST':''}</span><span className="rounded-full bg-[#f6e7cc] px-2">{ratio>=1?'High':ratio>=.82?'Medium':'Low'} scenario risk</span></div><p className={note}>Dashed line: {rating} {unit} rating. {ratio>=1?`At or over rating: ${axes[range].filter((_,i)=>values[i]>=rating).join(', ')}.`:'No exceedance in this sample window.'}</p><p className={note}>Sample historical peak: {row.peak?`${Number(row.peak).toFixed(1)} ${unit}`:'not recorded'}.</p></>:<p className={note}>No matching asset with a positive load and rating.</p>}
  </section>
}

function Complaints({rows,open}:{rows:Entry[];open:Open}) {
  const groups=new Map<string,Entry[]>()
  rows.filter(row=>row.feeder&&row.date&&row.status!=='Resolved – Verified (demo)').forEach(row=>{const key=`${row.feeder} · ${row.area} · ${row.date}`;groups.set(key,[...(groups.get(key)??[]),row])})
  const matches=[...groups].filter(([,group])=>group.length>1)
  return <section className={card}><h2 className={title}>Suggested complaint groupings</h2><p className={note}>Rule-based, not AI or verified outages. Reports must share a feeder, district, and date. Search recognizes common Telugu, Romanised Telugu, and English complaint terms.</p>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">{matches.length?matches.map(([key,group])=><div className="rounded-xl bg-[#f5eed9] p-3 text-sm" key={key}><strong>{group.length} potentially related reports</strong><p className={note}>Shared record details: {key}</p><div className="mt-2 flex flex-wrap gap-1">{group.map(row=><button type="button" key={row.id} onClick={()=>open(row.id)} className={button}>{row.id}</button>)}</div></div>):<p className={note}>No matching groups in this view.</p>}</div>
  </section>
}

function StateSnapshot({rows}:{rows:Entry[]}) {
  const values=rows.map(row=>({row,values:row.info.replace(/,/g,'').match(/\d+/g)?.map(Number)??[]}))
  const max=Math.max(1,...values.map(({values:v})=>v[0]??0))
  const fmt=new Intl.NumberFormat('en-IN')
  return <section className={card}><h2 className={title}>Peak demand vs. demand served</h2><p className={note}>Illustrative regional comparison in MW. Selected regions are not a complete statewide total.</p>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">{values.map(({row,values:[demand=0,served=0]})=><div key={row.id} className="rounded-xl bg-[#edf0e8] p-3 text-sm"><div className="flex flex-wrap justify-between gap-1 font-extrabold"><span>{row.name}</span><span>{fmt.format(demand-served)} MW gap</span></div><p className={note}>Peak {fmt.format(demand)} MW · Served {fmt.format(served)} MW</p><div aria-hidden="true" className="mt-2 space-y-1"><div className="h-2 rounded-full bg-sector-blue" style={{width:`${100*demand/max}%`}}/><div className="h-2 rounded-full bg-sector-green" style={{width:`${100*served/max}%`}}/></div></div>)}</div>
  </section>
}

const baseline:Record<string,string[]>={'Super Admin':permissions,Manager:['View','Create','Edit','Assign','Approve','Export'],Engineer:['View','Create','Edit'],'Field Technician':['View','Edit'],'Control Room Operator':['View','Create','Export']}
function Roles({rows,logs,update}:{rows:Entry[];logs:Log[];update:Update}) {
  const [role,setRole]=useState(roles[1])
  const settings=rows.find(row=>row.id==='ADM-101')
  return <div className="grid gap-3 lg:grid-cols-2"><section className={card}><h2 className={title}>Role-permission matrix</h2><p className={note}>These checkboxes change sample permissions, not real access.</p><select aria-label="Role to configure" className={`${select} mt-3`} value={role} onChange={e=>setRole(e.target.value)}>{roles.map(value=><option key={value}>{value}</option>)}</select><div className="mt-2 grid grid-cols-2 gap-1">{permissions.map(p=>{const key=`permission:${role}:${p}`,checked=settings?.[key]==null?baseline[role].includes(p):settings[key]==='1';return <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-[#edf0e8] px-2 text-sm font-bold" key={p}><input type="checkbox" checked={checked} disabled={!settings||role==='Super Admin'} onChange={e=>{if(settings)update(9,{...settings,[key]:e.target.checked?'1':'0'},`Changed ${role}: ${p} (demo)`)}} className="size-4 accent-[#27313b]"/>{p}</label>})}</div></section>
    <section className={card}><h2 className={title}>Session audit log</h2><p className={note}>Changes made in this browser session.</p><ul className="mt-2 divide-y divide-[#e8eae2]">{logs.length?logs.slice(0,8).map((log,i)=><li className="py-2 text-sm" key={i}><strong>{log.message}</strong><p className="text-muted">{log.id} · {new Date(log.time).toLocaleTimeString()}</p></li>):<li className="py-2 text-sm text-muted">No changes recorded in this session.</li>}</ul></section></div>
}

function Schedule({rows,workspace,open}:{rows:Entry[];workspace:Entry[][];open:Open}) {
  const [offset,setOffset]=useState(0)
  const days=Array.from({length:7},(_,i)=>new Date(Date.now()+(offset*7+i)*86400000).toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'}))
  const conflicts=rows.filter(row=>shutdownConflicts(row,workspace).length)
  return <section className={card}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className={title}>Shutdown calendar</h2><p className={note}>IST · sample coverage only · no notifications are sent</p></div><div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={()=>setOffset(n=>n-1)}>Previous week</button><button type="button" className={button} onClick={()=>setOffset(n=>n+1)}>Next week</button></div></div>
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 2xl:grid-cols-7">{days.map(day=><div key={day} className="min-h-20 rounded-xl bg-[#edf0e8] p-2"><strong className="text-sm">{new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IN',{weekday:'short',month:'short',day:'numeric',timeZone:'Asia/Kolkata'})}</strong>{rows.filter(row=>row.start?.slice(0,10)<=day&&row.end?.slice(0,10)>=day&&row.end!==`${day}T00:00`).map(row=><button type="button" className="mt-1 block min-h-11 w-full cursor-pointer rounded-lg bg-[#f5e3c8] px-1 text-left text-sm font-bold" onClick={()=>open(row.id)} key={row.id}>{row.id} · {row.start.startsWith(day)?row.start.slice(11):'00:00'}–{row.end.startsWith(day)?row.end.slice(11):'24:00'}</button>)}</div>)}</div>
    <p className={`${note} rounded-xl ${conflicts.length?'bg-[#f5e3c8]':'bg-[#edf0e8]'} p-2`}>{conflicts.length?`Overlapping sample coverage: ${conflicts.map(row=>row.id).join(', ')}`:'No overlapping asset coverage in this view.'}</p>
  </section>
}

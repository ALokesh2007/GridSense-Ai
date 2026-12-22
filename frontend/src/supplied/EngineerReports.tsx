import { useState } from 'react'
import type { Entry } from './ManagementData'
import { action, button, input, surface, title } from './ManagerCentre'
import { isOpen, risk, today } from './ManagerData'
import { exportExcel, exportPdf, LoadScenario } from './ManagerVisuals'
import { alertRisk, number, relatedReports, type Open } from './EngineerData'

const note='mt-1 text-sm text-muted'
export default function EngineerReports({rows,go}:{rows:Entry[][];go:Open}) {
  const [from,setFrom]=useState(today(-30))
  const [to,setTo]=useState(today(30))
  const [series,setSeries]=useState(3)
  const [point,setPoint]=useState(0)
  const invalid=!!(from&&to&&from>to)
  const inWindow=(row:Entry)=>!invalid&&!!row.date&&(!from||row.date>=from)&&(!to||row.date<=to)
  const complaints=rows[3].filter(inWindow),inspections=rows[8].filter(inWindow),maintenance=rows[10].filter(inWindow)
  const completed=inspections.filter(row=>!isOpen(row))
  const repeated=complaints.filter(row=>relatedReports(row,rows).length)
  const assets=[...rows[5].map(row=>({i:5,row})),...rows[6].map(row=>({i:6,row}))]
  const high=assets.filter(({row})=>alertRisk(row))
  const teams=rows[2].map(tech=>{
    const work=inspections.filter(row=>row.technician===tech.id)
    return {tech,total:work.length,completed:work.filter(row=>!isOpen(row)).length}
  })
  const dates=[...new Set([...complaints,...inspections,...maintenance].map(row=>row.date))].sort()
  const active=series===3?complaints:series===8?inspections:maintenance
  const points=dates.map(date=>active.filter(row=>row.date===date).length)
  const max=Math.max(1,...points),selected=Math.min(point,Math.max(0,dates.length-1))
  const x=(n:number)=>dates.length<2?155:12+n*286/(dates.length-1)
  const y=(n:number)=>108-n/max*88
  const summary=[['Assigned complaints',complaints.length],['Potential repeat reports',repeated.length],['Completed inspections',completed.length],['High-risk scenarios',high.length]] as const
  const exportRows=[
    ['Kinetiq | Engineering Reports','Synthetic sample only'],
    [from||'Any start date',to||'Any end date'],
    ...summary.map(([label,count])=>[label,String(count)]),
    [],['Assigned asset','Division','Rating','Sample load','Historical peak','Scenario risk'],
    ...assets.map(({row})=>[row.id,row.division,number(row.rating),number(row.load),number(row.peak),risk(row)]),
    [],['Complaint category','Count'],...byCategory(complaints).map(([label,count])=>[label,String(count)]),
    [],['Technician','Assigned inspections','Completed inspections'],...teams.map(({tech,total,completed:done})=>[tech.id,String(total),String(done)]),
    [],['Date','Complaints','Inspections','Maintenance'],...dates.map(d=>[d,...[complaints,inspections,maintenance].map(source=>String(source.filter(row=>row.date===d).length))]),
  ]
  return <>
    <section className={surface}><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className={title}>Technical reporting</h2><p className={note}>Assigned records only. Date filters apply to complaints, inspections and maintenance, not asset readings.</p></div><div className="flex flex-wrap gap-2"><button type="button" disabled={invalid} className={action} onClick={()=>exportExcel(exportRows,'kinetiq-engineering-report.xml')}>Download Excel</button><button type="button" disabled={invalid} className={button} onClick={()=>exportPdf(exportRows,'kinetiq-engineering-report.pdf')}>Download PDF</button></div></div>
      <div className="mt-3 grid max-w-lg gap-2 sm:grid-cols-2"><label className="min-w-0 text-sm font-bold">From date<input type="date" className={`${input} mt-1`} value={from} onChange={e=>{setFrom(e.target.value);setPoint(0)}}/></label><label className="min-w-0 text-sm font-bold">Through date<input type="date" className={`${input} mt-1`} value={to} onChange={e=>{setTo(e.target.value);setPoint(0)}}/></label></div>
      {invalid&&<p role="alert" className="mt-2 rounded-xl bg-sector-orange p-3 text-sm font-bold">Choose an end date on or after the start date.</p>}
    </section>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{summary.map(([label,count])=><div className={surface} key={label}><p className="font-display text-3xl">{count}</p><p className="text-sm font-bold text-muted">{label}</p></div>)}</div>
    <div className="grid gap-3 lg:grid-cols-2"><LoadScenario index={5} rows={rows[5]}/><LoadScenario index={6} rows={rows[6]}/></div>
    <div className="grid gap-3 lg:grid-cols-2">
      <section className={surface}><h2 className={title}>Technical activity trends</h2><div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Select trend series">{[[3,'Complaints'],[8,'Inspections'],[10,'Maintenance']].map(([key,label])=><button className={`${button} aria-pressed:bg-sector-charcoal aria-pressed:text-white`} aria-pressed={series===key} type="button" key={key} onClick={()=>{setSeries(Number(key));setPoint(0)}}>{label}</button>)}</div>
      {dates.length?<><svg className="mt-2 h-36 w-full" viewBox="0 0 310 116" role="img" aria-label={`Trend containing ${active.length} sample records`}><path d="M12 20h286M12 64h286M12 108h286" stroke="#27313B" strokeOpacity=".15"/><polyline fill="none" stroke="#27313B" strokeWidth="2" points={points.map((value,i)=>`${x(i)},${y(value)}`).join(' ')}/>{points.map((value,i)=><circle key={i} cx={x(i)} cy={y(value)} r={i===selected?5:3} fill={i===selected?'#F2A65A':'#77B6CF'} stroke="#27313B"/>)}</svg><label className="text-sm font-bold">{dates[selected]} · {points[selected]} records<input type="range" aria-label="Choose a chart date" disabled={dates.length<2} min={0} max={dates.length-1} value={selected} onChange={e=>setPoint(Number(e.target.value))} className="block h-11 w-full accent-sector-charcoal"/></label></>:<p className={note}>No dated records in this period.</p>}</section>
      <section className={surface}><h2 className={title}>Reported fault frequency</h2><p className={note}>Complaint categories, not verified fault causes.</p><div className="mt-3 space-y-2">{byCategory(complaints).map(([label,count])=><div key={label} className="rounded-xl bg-sector-ivory p-2 text-sm"><div className="flex justify-between gap-2 font-bold"><span>{label}</span><span>{count}</span></div><div className="mt-1 h-2 rounded-full bg-sector-blue" style={{width:`${100*count/Math.max(1,complaints.length)}%`}}/></div>)}{!complaints.length&&<p className={note}>No assigned complaints in this period.</p>}</div>
      {repeated.length>0&&<div className="mt-2 flex flex-wrap gap-2">{repeated.map(row=><button key={row.id} type="button" className={button} onClick={()=>go(3,row.id)}>{row.id} · Possible repeat</button>)}</div>}</section>
    </div>
    <div className="grid gap-3 lg:grid-cols-2"><section className={surface}><h2 className={title}>Technician task performance</h2><p className={note}>{completed.length} of {inspections.length} inspection reports completed in this period.</p><div className="mt-2 space-y-1">{teams.map(({tech,total,completed:done})=><button key={tech.id} className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl bg-sector-ivory px-3 text-left text-sm" type="button" onClick={()=>go(2,tech.id)}><strong>{tech.name} · {tech.id}</strong><span>{done} / {total} completed</span></button>)}</div></section>
      <section className={surface}><h2 className={title}>Maintenance history</h2><p className={note}>Sample windows for assigned assets, including drafts.</p><ul className="mt-2 divide-y divide-sector-charcoal/10">{maintenance.map(row=><li className="py-2 text-sm" key={row.id}><strong>{row.asset} · {row.status}</strong><p className={note}>{row.date} · {row.info}</p></li>)}</ul>{!maintenance.length&&<p className={note}>No maintenance windows in this period.</p>}</section></div>
    <section className={surface}><h2 className={title}>Infrastructure comparison</h2><p className={note}>High risk indicates the sample scenario reaches rated capacity; it is not an overload probability.</p><div className="mt-3 overflow-x-auto" tabIndex={0} aria-label="Scrollable asset comparison"><table className="w-full text-left text-sm"><thead className="bg-sector-ivory"><tr>{['Asset','Rating','Current','Utilization','Historical peak','Scenario risk'].map(label=><th scope="col" className="whitespace-nowrap px-3 py-2" key={label}>{label}</th>)}</tr></thead><tbody>{assets.map(({i,row})=>{const unit=i===5?'MW':'kVA';return <tr className="border-b border-sector-charcoal/10" key={row.id}><th scope="row" className="px-2 py-1"><button type="button" className={button} onClick={()=>go(i,row.id)}>{row.id}</button></th><td className="px-3">{number(row.rating)} {unit}</td><td className="px-3">{number(row.load)} {unit}</td><td className="px-3">{Number(row.rating)>0?`${Math.round(Number(row.load)/Number(row.rating)*100)}%`:'—'}</td><td className="px-3">{number(row.peak)} {unit}</td><td className="px-3"><span className={`rounded-full px-2 py-1 font-bold ${alertRisk(row)?'bg-sector-orange':'bg-sector-sky'}`}>{risk(row)}</span></td></tr>})}</tbody></table></div></section>
  </>
}

function byCategory(rows:Entry[]):[string,number][] {
  const counts=new Map<string,number>()
  for(const row of rows){const label=row.category||row.name;counts.set(label,(counts.get(label)||0)+1)}
  return [...counts]
}

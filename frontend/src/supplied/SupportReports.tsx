import { useState } from 'react'
import type { Entry } from './ManagementData'
import { action, button, input, surface, title } from './ManagerCentre'
import { exportExcel, exportPdf } from './ManagerVisuals'
import { asDate, displayCategory, openComplaint, statusOf, timestamp, verified, type Navigate } from './SupportData'
import { choice } from './SupportForms'

const note='mt-1 text-sm text-muted'
type Group='Daily'|'Weekly'|'Monthly'
function groupDate(date:string,mode:Group) {
  if(mode==='Monthly')return date.slice(0,7)
  if(mode==='Daily')return date
  const day=new Date(`${date}T12:00:00Z`)
  day.setUTCDate(day.getUTCDate()-((day.getUTCDay()+6)%7))
  return day.toISOString().slice(0,10)
}
function by(items:Entry[],get:(row:Entry)=>string) {
  const groups=new Map<string,number>()
  for(const row of items){const value=get(row)||'Not recorded';groups.set(value,(groups.get(value)||0)+1)}
  return [...groups]
}
export default function SupportReports({rows,workspace,go}:{rows:Entry[];workspace:Entry[][];go:Navigate}) {
  const [start,setStart]=useState(asDate(Date.now()-30*86400000))
  const [end,setEnd]=useState(asDate())
  const [district,setDistrict]=useState('')
  const [division,setDivision]=useState('')
  const [category,setCategory]=useState('')
  const [period,setPeriod]=useState<Group>('Daily')
  const [point,setPoint]=useState(0)
  const invalid=!!(start&&end&&start>end)
  const filtered=rows.filter(row=>!invalid&&(!district||row.area===district)&&(!division||row.division===division)&&(!category||displayCategory(row)===category)&&(!start||row.date>=start)&&(!end||row.date<=end))
  const response=filtered.filter(row=>Number(row.firstResponseAt)>0&&timestamp(row)>0&&Number(row.firstResponseAt)>=timestamp(row)).map(row=>(Number(row.firstResponseAt)-timestamp(row))/60000)
  const average=response.length?Math.round(response.reduce((a,b)=>a+b,0)/response.length):null
  const metrics:[string,string][]=[['Received',String(filtered.length)],['Pending',String(filtered.filter(openComplaint).length)],['Technically verified',String(filtered.filter(verified).length)],['Escalated',String(filtered.filter(row=>row.escalatedAt).length)],['Reopened',String(filtered.filter(row=>row.reopenedAt).length)],['Average first response',average===null?'Not recorded':`${average} min`]]
  const trend=by(filtered.filter(row=>/^\d{4}-\d{2}-\d{2}$/.test(row.date||'')),row=>groupDate(row.date,period)).sort(([a],[b])=>a.localeCompare(b))
  const districts=by(filtered,row=>row.area), villages=by(filtered,row=>`${row.area} · ${row.village||'Not recorded'}`), categories=by(filtered,displayCategory)
  const top=Math.max(1,...trend.map(([,n])=>n)), cursor=Math.min(point,trend.length-1)
  const x=(i:number)=>trend.length===1?155:14+i*280/(trend.length-1)
  const y=(n:number)=>110-n/top*92
  const data=[
    ['Kinetiq | Customer Support Analytics','Session-only sample data'],
    [start||'Any start date',end||'Any end date',district||'All assigned districts',division||'All divisions',category||'All categories'],
    ...metrics,[],[`${period} complaint volume`,'Count'],...trend.map(([label,n])=>[label,String(n)]),
    [],['District','Complaints'],...districts.map(([label,n])=>[label,String(n)]),
    [],['Village','Complaints'],...villages.map(([label,n])=>[label,String(n)]),
    [],['Category','Complaints'],...categories.map(([label,n])=>[label,String(n)]),
    [],['Complaint ID','District','Division','Category','Status'],...filtered.map(row=>[row.id,row.area,row.division||'',displayCategory(row),statusOf(row,workspace)]),
  ]
  return <>
    <section className={surface}><div className="flex flex-wrap justify-between gap-2"><div><h2 className={title}>Complaint reporting</h2><p className={note}>Filtered reports contain no consumer contact details.</p></div><div className="flex flex-wrap gap-2"><button className={action} disabled={invalid} type="button" onClick={()=>exportExcel(data,'kinetiq-support-report.xml')}>Download Excel</button><button className={button} disabled={invalid} type="button" onClick={()=>exportPdf(data,'kinetiq-support-report.pdf')}>Download PDF</button></div></div>
      <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-5">
        <label className="min-w-0 text-sm font-bold">From<input className={`${input} mt-1`} type="date" value={start} onChange={e=>{setStart(e.target.value);setPoint(0)}}/></label><label className="min-w-0 text-sm font-bold">Through<input className={`${input} mt-1`} type="date" value={end} onChange={e=>{setEnd(e.target.value);setPoint(0)}}/></label>
        <label className="text-sm font-bold">District<select className={`${input} mt-1`} value={district} onChange={e=>{setDistrict(e.target.value);setDivision('');setPoint(0)}}><option value="">All assigned</option>{choice([...new Set(rows.map(row=>row.area))])}</select></label>
        <label className="text-sm font-bold">Division<select className={`${input} mt-1`} value={division} onChange={e=>{setDivision(e.target.value);setPoint(0)}}><option value="">All divisions</option>{choice([...new Set(rows.filter(row=>!district||row.area===district).map(row=>row.division).filter(Boolean))])}</select></label>
        <label className="text-sm font-bold">Category<select className={`${input} mt-1`} value={category} onChange={e=>{setCategory(e.target.value);setPoint(0)}}><option value="">All categories</option>{choice([...new Set(rows.map(displayCategory))])}</select></label>
      </div>{invalid&&<p className="mt-3 rounded-xl bg-sector-orange p-3 text-sm font-bold" role="alert">The end date must be on or after the start date.</p>}
    </section>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">{metrics.map(([label,value])=><div className={surface} key={label}><p className="font-display text-2xl">{value}</p><p className="text-sm font-bold text-muted">{label}</p></div>)}</div>
    <div className="grid gap-3 lg:grid-cols-2">
      <section className={surface}><h2 className={title}>Complaint volume</h2><p className={note}>{period==='Weekly'?'Grouped by week starting Monday.':'Grouped by submission date.'}</p><div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Complaint trends period">{(['Daily','Weekly','Monthly'] as const).map(mode=><button type="button" className={`${button} aria-pressed:bg-sector-charcoal aria-pressed:text-white`} onClick={()=>{setPeriod(mode);setPoint(0)}} key={mode} aria-pressed={period===mode}>{mode}</button>)}</div>
        {trend.length?<><svg viewBox="0 0 310 115" role="img" aria-label={`${period} complaint counts across ${trend.length} periods`} className="mt-2 h-36 w-full"><path d="M14 20h280M14 65h280M14 110h280" stroke="#27313B" strokeOpacity=".16"/><polyline fill="none" stroke="#27313B" strokeWidth="2" points={trend.map(([,n],i)=>`${x(i)},${y(n)}`).join(' ')}/>{trend.map(([day,n],i)=><circle key={day} cx={x(i)} cy={y(n)} r={i===cursor?5:3} fill={i===cursor?'#F2A65A':'#77B6CF'} stroke="#27313B"/>)}</svg><label className="block text-sm font-extrabold">{trend[cursor][0]} · {trend[cursor][1]} complaints<input type="range" className="block h-11 w-full accent-sector-charcoal" aria-label="Select a trend period" min="0" max={trend.length-1} value={cursor} disabled={trend.length<2} onChange={e=>setPoint(Number(e.target.value))}/></label></>:<p className={note}>No submissions in this date range.</p>}
      </section>
      <Breakdown label="Complaint categories" data={categories}/>
      <Breakdown label="District comparison" data={districts}/>
      <Breakdown label="Village comparison" data={villages}/>
    </div>
    <section className={surface}><h2 className={title}>Filtered complaint records</h2><p className={note}>Average response uses measured intake and first response timestamps, where both are recorded.</p><div className="mt-3 flex flex-wrap gap-2">{filtered.map(row=><button type="button" className={button} onClick={()=>go('tracking',row.id)} key={row.id}>{row.id} · {statusOf(row,workspace)}</button>)}{!filtered.length&&<p className={note}>No records match these filters.</p>}</div></section>
  </>
}

function Breakdown({label,data}:{label:string;data:[string,number][]}) {
  const top=Math.max(1,...data.map(([,n])=>n))
  return <section className={surface}><h2 className={title}>{label}</h2><ul className="mt-3 space-y-2">{data.map(([name,n],i)=><li className="rounded-xl bg-sector-ivory p-2 text-sm" key={name}><div className="flex items-start justify-between gap-2 font-bold"><span>{name}</span><span>{n}</span></div><div aria-hidden="true" className={`mt-1 h-2 rounded-full ${['bg-sector-blue','bg-sector-green','bg-sector-yellow','bg-sector-orange'][i%4]}`} style={{width:`${100*n/top}%`}}/></li>)}</ul>{!data.length&&<p className={note}>No matching records.</p>}</section>
}

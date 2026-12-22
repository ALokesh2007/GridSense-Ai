import { useState } from 'react'
import type { Entry } from './ManagementData'
import { areas, forecasts, horizonLabels, isOpen, risk, today } from './ManagerData'

const surface='min-w-0 rounded-[24px] border border-white bg-white p-4 shadow-[0_5px_16px_#34382b0b] sm:p-5'
const title='font-display text-[24px] leading-tight tracking-[-.035em]'
const note='mt-1 text-sm text-muted'
const button='inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-sector-ivory px-3 text-sm font-extrabold hover:brightness-95 aria-pressed:bg-sector-charcoal aria-pressed:text-white'
const field='min-h-11 w-full min-w-0 rounded-xl border border-sector-charcoal/25 bg-white px-3 text-sm font-semibold'
type Link=(i:number,id?:string)=>void

export function NetworkMap({workspace,go,select,mode}:{workspace:Entry[][];go:Link;select?:(area:string,division:string)=>void;mode?:number}) {
  const active=areas.filter(a=>[2,3,5,6,8].some(i=>workspace[i].some(row=>row.area===a.district)))
  return <section className={surface}>
    <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className={title}>{mode===2?'Field operations map':mode===5?'Regional feeder network':mode===6?'Transformer network':'Operational region map'}</h2><p className={note}>Schematic topology · sample assets and tasks, not GIS or staff tracking.</p></div><span className="rounded-full bg-sector-sky px-3 py-1.5 text-xs font-extrabold">ASSIGNED REGIONS</span></div>
    <div className={`mt-3 grid gap-2 ${mode===5||mode===6?'':'sm:grid-cols-2'}`}>
    {active.map((a,n)=>{
      const feeder=workspace[5].filter(row=>row.area===a.district), transformers=workspace[6].filter(row=>row.area===a.district), faults=workspace[3].filter(row=>row.area===a.district&&isOpen(row)), inspections=workspace[8].filter(row=>row.area===a.district&&isOpen(row))
      const assets=[...(mode===6?[]:feeder.map(row=>({i:5,row}))),...(mode===5?[]:transformers.map(row=>({i:6,row}))),...(mode?[]:faults.map(row=>({i:3,row}))),...(!mode||mode===2?inspections.map(row=>({i:8,row})):[])].filter(({i})=>mode!==2||i===8)
      return <div key={a.district} className="relative isolate min-h-44 overflow-hidden rounded-2xl border border-sector-blue/40 bg-sector-ivory p-3">
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 h-full w-full" viewBox="0 0 260 172" preserveAspectRatio="none"><path d={n===0?'M13 25 82 10l59 8 97-5 12 51-23 34 17 40-61 24-68-17-90 10-16-56Z':'M10 35 77 5l49 16 66-8 51 31-5 47 12 41-55 19-103 12-63-28 7-45Z'} fill={n===0?'#B9DCEB':'#91B9A0'} fillOpacity=".35" stroke="#77B6CF" strokeDasharray="5 4"/><path d="M15 103h54l35-30h52l45 34h46M104 73v-41m52 41v54m45-20v35" fill="none" stroke="#77B6CF" strokeWidth="2"/><circle cx="104" cy="73" r="5" fill="#F5D36B" stroke="#27313B"/><circle cx="201" cy="107" r="5" fill="#F2A65A" stroke="#27313B"/></svg>
        <div className="flex flex-wrap items-center gap-1.5">{select?<><button type="button" className={`${button} bg-white`} onClick={()=>select(a.district,'')}>{a.district}</button><button type="button" className={button} onClick={()=>select(a.district,a.division)}>{a.division}</button></>:<p className="text-sm font-extrabold">{a.district} · {a.division}</p>}</div>
        {mode!==2&&feeder.length>0&&<p className="mt-2 text-sm font-bold">Substation · {feeder[0].info}</p>}
        <div className="mt-2 flex flex-wrap gap-1.5">{assets.length?assets.map(({i,row})=><button key={row.id} type="button" title={`${row.name} · ${row.village||row.area} · ${row.status}`} className={`${button} ${i===3?'bg-sector-orange':i===5?'bg-sector-sky':i===6?'bg-sector-green':'bg-sector-yellow'}`} onClick={()=>go(i,row.id)}>{row.id}{i===8?` · ${row.status}`:''}</button>):<p className={note}>No matching assets or open tasks.</p>}</div>
      </div>
    })}
    </div>
    {!active.length&&<p className={note}>No mapped records in the selected scope.</p>}
    <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-sm font-semibold">{[['Feeder','bg-sector-sky'],['Transformer','bg-sector-green'],['Consumer report','bg-sector-orange'],['Inspection','bg-sector-yellow']].filter(([label])=>!mode||mode===2&&label==='Inspection'||mode===5&&label==='Feeder'||mode===6&&label==='Transformer').map(([label,color])=><span key={label} className="flex items-center gap-1"><span className={`size-2.5 rounded-full ${color}`}/>{label}</span>)}</div>
  </section>
}

export function LoadScenario({rows,index}:{rows:Entry[];index:number}) {
  const [id,setId]=useState('')
  const [period,setPeriod]=useState(0)
  const [point,setPoint]=useState(0)
  const row=rows.find(item=>item.id===id)??rows[0]
  const values=forecasts(row,period), peak=Math.max(...values), rating=Number(row?.rating||0), unit=index===5?'MW':'kVA'
  const axis=[['00:00','04:00','08:00','12:00','18:00','23:00'],['Day 1','Day 2','Day 3','Day 4','Day 5','Day 7'],['Day 1','Day 6','Day 12','Day 18','Day 24','Day 30']][period]
  const max=Math.max(1,rating,peak)*1.12
  const y=(v:number)=>109-v/max*90
  const pointString=values.map((value,i)=>`${16+i*55},${y(value)}`).join(' ')
  const level=peak>=rating?'High':peak/rating>=.82?'Medium':'Low'
  return <section className={surface}><h2 className={title}>Load trend & risk</h2><p className={note}>Scenario derived from recorded sample load, not live telemetry or an AI prediction.</p>
    {!!rows.length&&<select value={row?.id||''} onChange={e=>setId(e.target.value)} aria-label="Select asset for load chart" className={`${field} mt-3`}>{rows.map(item=><option key={item.id} value={item.id}>{item.id} · {item.name}</option>)}</select>}
    <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Load forecast range" role="group">{horizonLabels.map((label,i)=><button type="button" className={button} aria-pressed={period===i} onClick={()=>{setPeriod(i);setPoint(0)}} key={label}>{label}</button>)}</div>
    {row&&rating>0&&peak>0?<><svg viewBox="0 0 310 130" className="mt-2 h-36 w-full" role="img" aria-label={`Scenario peak ${peak.toFixed(1)} ${unit}; rated capacity ${rating} ${unit}`}><path d="M16 35h275M16 72h275M16 109h275" stroke="#27313B" strokeOpacity=".18"/><polygon points={`16,109 ${pointString} 291,109`} fill="#B9DCEB"/><polyline points={pointString} fill="none" stroke="#27313B" strokeWidth="2"/><path d={`M16 ${y(rating)}h275`} stroke="#27313B" strokeDasharray="5 4"/><circle cx={16+point*55} cy={y(values[point])} r="5" fill="#F2A65A" stroke="#27313B"/>{[0,3,5].map(i=><text key={i} x={16+i*55} y="125" fontSize="12" textAnchor={i===0?'start':i===5?'end':'middle'} fill="#27313B">{axis[i]}</text>)}</svg>
      <label className="block text-sm font-extrabold">Scenario checkpoint: {axis[point]} · {values[point].toFixed(1)} {unit}<input type="range" min="0" max="5" value={point} onChange={e=>setPoint(Number(e.target.value))} className="block h-11 w-full accent-sector-charcoal"/></label>
      <p className="text-sm font-bold"><span className={`mr-2 rounded-full px-2 py-1 ${level==='High'?'bg-sector-orange':level==='Medium'?'bg-sector-yellow':'bg-sector-green'}`}>{level} risk</span>Peak {peak.toFixed(1)} {unit} · {axis[values.indexOf(peak)]}</p><p className={note}>Dashed rating: {rating} {unit}. Scenario peak is {Math.round(peak/rating*100)}% of rating; checks use capacity, not field evidence.</p></>:<p className={note}>No sample asset with positive load and capacity.</p>}
  </section>
}

export function RegionalReports({workspace,stateRows,go,scope}:{workspace:Entry[][];stateRows:Entry[];go:Link;scope:string}) {
  const [start,setStart]=useState(today(-30))
  const [end,setEnd]=useState(today(30))
  const [series,setSeries]=useState(0)
  const [bucket,setBucket]=useState(0)
  const invalid=!!(start&&end&&start>end)
  const inRange=(row:Entry)=>!invalid&&!!row.date&&(!start||row.date>=start)&&(!end||row.date<=end)
  const complaints=workspace[3].filter(inRange),inspections=workspace[8].filter(inRange),maintenance=workspace[10].filter(inRange)
  const assets=[...workspace[5].map(row=>({i:5,row})),...workspace[6].map(row=>({i:6,row}))]
  const critical=assets.filter(({row})=>risk(row)==='High'), completed=inspections.filter(row=>!isOpen(row)).length,resolved=complaints.filter(row=>!isOpen(row)).length
  const totals:[string,number][]=[['Complaints resolved (demo)',resolved],['Inspection completion %',Math.round(completed/Math.max(1,inspections.length)*100)],['Maintenance windows',maintenance.length],['High-risk asset scenarios',critical.length]]
  const dates=[...new Set([...complaints,...inspections,...maintenance].map(row=>row.date))].sort()
  const buckets=dates.length?dates:[start||today()]
  const samples=(series===0?complaints:series===1?inspections:maintenance)
  const values=buckets.map(date=>samples.filter(row=>row.date===date).length)
  const last=Math.min(bucket,buckets.length-1), max=Math.max(1,...values)
  const pos=(n:number)=>buckets.length===1?150:13+n*274/(buckets.length-1)
  const y=(n:number)=>102-n/max*86
  const byRegion=areas.filter(a=>workspace.some(items=>items.some(row=>row.area===a.district))).map(a=>({a,feeders:workspace[5].filter(row=>row.area===a.district),trf:workspace[6].filter(row=>row.area===a.district),complaints:complaints.filter(row=>row.area===a.district),inspections:inspections.filter(row=>row.area===a.district)}))
  const team=[...workspace[1].map(row=>({row,i:1})),...workspace[2].map(row=>({row,i:2}))].map(({row,i})=>{const work=inspections.filter(item=>i===1?item.assigned===row.id:item.technician===row.id);return {row,i,done:work.filter(item=>!isOpen(item)).length,total:work.length}})
  const exported=[['Kinetiq Manager | Regional Operational Analytics'],[scope,`${start||'Any date'} to ${end||'Any date'}`],['Synthetic sample only'],[],...totals.map(([label,value])=>[label,String(value)]),[],['District','Division','Feeders','Transformers','Complaints','Inspections'],...byRegion.map(({a,feeders,trf,complaints,inspections})=>[a.district,a.division,String(feeders.length),String(trf.length),String(complaints.length),String(inspections.length)]),[],['Employee ID','Team member','Completed inspections','Assigned inspections'],...team.map(({row,done,total})=>[row.id,row.name,String(done),String(total)]),[],['Asset','District','Rating','Current load','Scenario risk'],...assets.map(({row})=>[row.id,row.area,row.rating,row.load,risk(row)]),[],['Date','Complaints','Inspections','Maintenance windows'],...dates.map(d=>[d,...[complaints,inspections,maintenance].map(rows=>String(rows.filter(row=>row.date===d).length))])]
  return <>
    <section className={surface}><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className={title}>Regional reporting</h2><p className={note}>{scope} · date filters apply to complaints, inspections and maintenance; asset inventory is a snapshot.</p></div><div className="flex flex-wrap gap-2 print:hidden"><button type="button" className={`${button} bg-sector-blue disabled:cursor-not-allowed disabled:opacity-60`} disabled={invalid} onClick={()=>exportExcel(exported)}>Download Excel</button><button type="button" className={`${button} disabled:cursor-not-allowed disabled:opacity-60`} disabled={invalid} onClick={()=>exportPdf(exported)}>Download PDF</button></div></div>
      <div className="mt-3 grid max-w-lg gap-2 sm:grid-cols-2 print:hidden"><label className="min-w-0 text-sm font-bold">From date<input type="date" className={`${field} mt-1`} value={start} onChange={e=>{setStart(e.target.value);setBucket(0)}}/></label><label className="min-w-0 text-sm font-bold">Through date<input type="date" className={`${field} mt-1`} value={end} onChange={e=>{setEnd(e.target.value);setBucket(0)}}/></label></div>
      {invalid&&<p className="mt-2 rounded-xl bg-sector-orange p-2 text-sm font-bold" role="alert">The end date must be on or after the start date.</p>}
    </section>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{totals.map(([label,value])=><section key={label} className={surface}><p className="font-display text-3xl">{value}{label.endsWith('%')?'%':''}</p><p className="text-sm font-bold text-muted">{label.replace(/ %$/,'')}</p></section>)}</div>
    <div className="grid gap-3 lg:grid-cols-2">
      <section className={surface}><h2 className={title}>Operational trends</h2><p className={note}>Sample records by date in the filtered period.</p><div className="mt-2 flex flex-wrap gap-1">{['Complaints','Inspections','Maintenance'].map((label,i)=><button type="button" key={label} className={button} onClick={()=>{setSeries(i);setBucket(0)}} aria-pressed={i===series}>{label}</button>)}</div>
        <svg viewBox="0 0 300 114" role="img" aria-label={`${values.reduce((a,b)=>a+b,0)} records in this series`} className="mt-2 h-36 w-full"><path d="M12 20h276M12 62h276M12 104h276" stroke="#27313B" strokeOpacity=".15"/><polyline fill="none" stroke="#27313B" strokeWidth="2" points={values.map((v,i)=>`${pos(i)},${y(v)}`).join(' ')}/>{values.map((v,i)=><circle key={i} cx={pos(i)} cy={y(v)} r={i===last?5:3} fill={i===last?'#F2A65A':'#77B6CF'} stroke="#27313B"/>)}</svg>
        <label className="text-sm font-extrabold">{buckets[last]} · {values[last]} records<input aria-label="Choose report date point" type="range" className="block h-11 w-full accent-sector-charcoal" min="0" max={buckets.length-1} value={last} disabled={buckets.length<=1} onChange={e=>setBucket(Number(e.target.value))}/></label>
      </section>
      <section className={surface}><h2 className={title}>Transformer health</h2><p className={note}>Operational status across the selected inventory.</p><Health rows={workspace[6]}/></section>
      <section className={surface}><h2 className={title}>Feeder load comparison</h2><div className="mt-3 space-y-2">{workspace[5].map(row=>{const pct=Number(row.rating)?Number(row.load)/Number(row.rating)*100:0;return <button key={row.id} type="button" onClick={()=>go(5,row.id)} className="block min-h-11 w-full cursor-pointer rounded-xl bg-sector-ivory p-2 text-left text-sm"><span className="flex flex-wrap justify-between gap-1 font-extrabold"><span>{row.id} · {row.area}</span><span>{row.load||'—'} / {row.rating||'—'} MW</span></span><span className="mt-1 block h-2 overflow-hidden rounded-full bg-white"><span className="block h-full rounded-full bg-sector-blue" style={{width:`${Math.min(100,Math.max(0,pct))}%`}}/></span></button>})}{!workspace[5].length&&<p className={note}>No scoped feeders.</p>}</div></section>
      <section className={surface}><h2 className={title}>Team performance</h2><p className={note}>Completed versus assigned inspections in this period.</p><div className="mt-2 space-y-1">{team.map(({row,i,done,total})=><button type="button" key={row.id} className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl bg-sector-ivory px-3 py-1 text-left text-sm" onClick={()=>go(i,row.id)}><strong>{row.name}<span className="block font-normal text-muted">{i===1?'Engineer':'Field technician'}</span></strong><span>{done} / {total}</span></button>)}</div></section>
    </div>
    <section className={surface}><h2 className={title}>District and division comparison</h2><div className="mt-3 overflow-x-auto" tabIndex={0} aria-label="Scrollable regional summary"><table className="w-full text-left text-sm"><thead className="bg-sector-ivory"><tr>{['District','Division','Feeders','Transformers','Complaints','Inspections'].map(value=><th key={value} className="px-3 py-2">{value}</th>)}</tr></thead><tbody>{byRegion.map(({a,feeders,trf,complaints,inspections})=><tr key={a.district} className="border-b border-sector-charcoal/10">{[a.district,a.division,feeders.length,trf.length,complaints.length,inspections.length].map((value,i)=><td key={i} className="px-3 py-2">{value}</td>)}</tr>)}</tbody></table></div></section>
    <div className="grid gap-3 lg:grid-cols-2"><section className={surface}><h2 className={title}>High-risk asset reports</h2><p className={note}>Capacity scenarios are not verified alerts.</p><div className="mt-2 flex flex-wrap gap-2">{critical.length?critical.map(({i,row})=><button key={row.id} type="button" className={`${button} bg-sector-orange`} onClick={()=>go(i,row.id)}>{row.id} · {row.area}</button>):<p className={note}>No high-risk assets in this selection.</p>}</div><h3 className="mt-4 text-sm font-extrabold">Maintenance summary · {maintenance.length} windows</h3><p className={note}>{maintenance.map(row=>`${row.asset} · ${row.status}`).join(' / ')||'No windows in the selected period.'}</p></section>
    <section className={surface}><h2 className={title}>State comparison</h2><p className={note}>Read-only synthetic regional aggregates. Not included in scoped exports.</p><ul className="mt-2 divide-y divide-sector-charcoal/10">{stateRows.map(row=><li key={row.id} className="flex flex-wrap justify-between gap-1 py-2 text-sm"><strong>{row.name}</strong><span>{row.info}</span></li>)}</ul></section></div>
  </>
}

function Health({rows}:{rows:Entry[]}) {
  const labels=['Operational','High load','Under inspection','Attention required']
  const colors=['#91B9A0','#F5D36B','#77B6CF','#F2A65A']
  const distribution=labels.map(status=>rows.filter(row=>row.status===status).length)
  let pointer=0
  return <div className="mt-3 flex flex-wrap items-center gap-4">
    <svg viewBox="0 0 120 120" className="size-32 shrink-0" role="img" aria-label={labels.map((label,i)=>`${label}: ${distribution[i]}`).join(', ')}><circle cx="60" cy="60" r="43" fill="none" stroke="#F7F5EF" strokeWidth="18"/>{distribution.map((count,i)=>{const share=count/Math.max(1,rows.length)*100;const offset=pointer;pointer+=share;return <circle key={i} cx="60" cy="60" r="43" pathLength="100" transform="rotate(-90 60 60)" fill="none" stroke={colors[i]} strokeWidth="18" strokeDasharray={`${share} ${100-share}`} strokeDashoffset={-offset}/>})}<text x="60" y="67" textAnchor="middle" fontSize="24" fill="#27313B">{rows.length}</text></svg>
    <ul className="min-w-0 flex-1 space-y-1">{labels.map((label,i)=><li key={label} className="flex items-center gap-2 text-sm font-bold"><span className="size-2.5 shrink-0 rounded-full" style={{background:colors[i]}}/>{label}: {distribution[i]}</li>)}</ul>
  </div>
}

function download(content:string,type:string,name:string) {
  const url=URL.createObjectURL(new Blob([content],{type}))
  const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export function exportExcel(rows:string[][], filename='kinetiq-manager-report.xml') {
  const esc=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]??c))
  const data=rows.map(row=>`<Row>${row.map(v=>`<Cell><Data ss:Type="String">${esc(v||'')}</Data></Cell>`).join('')}</Row>`).join('')
  download(`<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Regional summary"><Table>${data}</Table></Worksheet></Workbook>`,'application/vnd.ms-excel',filename)
}
export function exportPdf(rows:string[][], filename='kinetiq-manager-report.pdf') {
  const lines=rows.flatMap(row=>row.join('  |  ').match(/.{1,94}(?: |$)|.{1,94}/g)??[''])
  const pages=Array.from({length:Math.ceil(lines.length/45)},(_,i)=>lines.slice(i*45,i*45+45))
  const objects=['<< /Type /Catalog /Pages 2 0 R >>',`<< /Type /Pages /Kids [${pages.map((_,i)=>`${4+i*2} 0 R`).join(' ')}] /Count ${pages.length} >>`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
  for(const [i,page] of pages.entries()){
    const body=page.map(line=>`(${line.replace(/[^\x20-\x7e]/g,'-').replace(/[\\()]/g,'\\$&')}) Tj T*`).join('\n')
    const stream=`BT /F1 10 Tf 13 TL 38 802 Td\n${body}\nET`
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5+i*2} 0 R >>`,`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
  }
  let file='%PDF-1.4\n'
  const offsets=objects.map((value,i)=>{const offset=file.length;file+=`${i+1} 0 obj\n${value}\nendobj\n`;return offset})
  const cross=file.length
  file+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.map(offset=>`${String(offset).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${cross}\n%%EOF\n`
  download(file,'application/pdf',filename)
}

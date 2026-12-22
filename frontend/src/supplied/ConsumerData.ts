import type { Entry } from './ManagementData'
import { asDate, safeService, statusOf } from './SupportData'

export const accountName = 'Ananya Reddy'
export const connectionIds = ['CON-531','CON-549']
export const supportTopics = [
  'Power Cut','Low Voltage','High Voltage','Transformer Fault','Feeder Fault','Meter Problem','Damaged Supply Equipment','Billing-Related Query','Incorrect Meter Reading','New Connection Request','Load Enhancement','Load Reduction','Meter Inspection','Meter Replacement','Name Correction','Address Update','Service Feedback','Other',
]
export const notices = [
  {id:'NOTICE-DEMO-01',name:'Electrical safety during the monsoon',category:'Safety Awareness',date:asDate(Date.now()-2*86400000),pinned:true,body:'Stay away from fallen power lines, flooded electrical areas and damaged equipment. Report the location to your electricity provider from a safe distance. In an immediate emergency in India, call 112.'},
  {id:'NOTICE-DEMO-02',name:'Understand your electricity bill',category:'Consumer Services',date:asDate(Date.now()-5*86400000),pinned:false,body:'Compare units used and billing-period length before comparing your totals. Fixed charges and applicable adjustments can affect the amount even when usage stays similar.'},
  {id:'NOTICE-DEMO-03',name:'Plan for scheduled maintenance',category:'Maintenance Notices',date:asDate(Date.now()-8*86400000),pinned:false,body:'Check the Planned Shutdowns module for a window that matches your service area. A planned window does not confirm a current interruption or restoration.'},
]
const money = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2})
export const rupees=(value:number)=>money.format(value)
export const dateText=(value:string)=>value?new Date(`${value.slice(0,10)}T12:00:00+05:30`).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}):'Not available'
export const periodText=(value:string)=>new Date(`${value.slice(0,7)}-01T12:00:00+05:30`).toLocaleDateString('en-IN',{month:'short',year:'numeric',timeZone:'Asia/Kolkata'})
const monthDate=(delta:number,day=1)=>{const [year,month]=asDate().split('-').map(Number);return new Date(Date.UTC(year,month-1+delta,day,12)).toISOString().slice(0,10)}
export const billsFor=(connection:Entry)=>{
  const units=[151,160,154,169,181,201,224,246,229,209,191,214]
  let reading=12450
  return units.map((value,i)=>{
    const period=monthDate(i-12), previous=reading
    const units=value+(connection.id===connectionIds[1]?31:0)
    reading+=units
    const energy=units*5, fixed=85, additional=0, tax=0, total=energy+fixed+additional+tax
    return {id:`BILL-${connection.id.slice(4)}-${period.slice(0,7).replace('-','')}`,period,previous,reading,units,energy,fixed,additional,tax,total,due:monthDate(i-11,25),paid:i<11}
  }).reverse()
}
export const ownComplaints=(rows:Entry[],connection:Entry)=>rows.filter(row=>row.connectionId?row.connectionId===connection.id:row.area===connection.area&&!!connection.service&&safeService(row.service||'')===safeService(connection.service))
export const publicStages=['Complaint submitted','Received by Customer Support','Complaint registered','Forwarded to technical team','Engineer review','Technician assignment','Field investigation','Technical verification','Consumer update','Complaint closed']
export function publicProgress(row:Entry,workspace:Entry[][]){
  const state=statusOf(row,workspace), jobs=workspace[8].filter(task=>task.source===row.id)
  const sent=row.consumerInformed==='1'||!!row.consumerInformedAt
  const reached=[true,true,!!row.registeredAt,!!row.assigned,!!row.assigned, jobs.some(task=>!!task.technician),jobs.some(task=>['In progress','Awaiting review','Reviewed (demo)'].includes(task.status)),state==='Resolved'||state==='Closed',sent,state==='Closed']
  return {state,reached}
}
export function publishedWindows(rows:Entry[],connection:Entry){
  return rows.filter(row=>row.area===connection.area&&row.division===connection.division&&row.village===connection.village&&[connection.feeder,connection.transformer].includes(row.asset)&&['Approved (demo)','Active (demo)','Completed (demo)'].includes(row.status))
}
export function downloadSample(id:string,rows:string[]){
  const ascii=(value:string)=>value.replace(/[^\x20-\x7e]/g,'-').replace(/[\\()]/g,'\\$&')
  const stream=`BT /F1 12 Tf 48 780 Td 20 TL ${['Kinetiq | DEMONSTRATION COPY',id,...rows.flatMap(row=>row.match(/.{1,85}(?:\s|$)|.{1,85}/g)||[])].map(row=>`(${ascii(row)}) Tj T*`).join(' ')} ET`
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`]
  let pdf='%PDF-1.4\n'
  const offsets=objects.map((object,i)=>{const start=pdf.length;pdf+=`${i+1} 0 obj\n${object}\nendobj\n`;return start})
  const start=pdf.length
  pdf+=`xref\n0 6\n0000000000 65535 f \n${offsets.map(offset=>`${String(offset).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`
  const url=URL.createObjectURL(new Blob([pdf],{type:'application/pdf'})), link=document.createElement('a')
  link.href=url;link.download=`${id}.pdf`;link.click();window.setTimeout(()=>URL.revokeObjectURL(url),5000)
}

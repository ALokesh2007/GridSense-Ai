import { normalise, type Entry, type Log } from './ManagementData'

export const supportModules=[
  ['overview','Overview','Customer Support Centre','overview'],
  ['inbox','Incoming Complaints','Incoming Complaints','message'],
  ['register','Complaint Registration','Register New Consumer Complaint','checklist'],
  ['consumers','Consumer Database','Consumer Information Centre','people'],
  ['tracking','Complaint Tracking','Complaint Tracking & Resolution Centre','hierarchy'],
  ['technicians','Technician Coordination','Field Technician Communication Centre','tools'],
  ['engineers','Engineer Coordination','Engineering Communication Centre','engineer'],
  ['communications','Notifications & Communication','Notifications & Communication','bell'],
  ['reports','Reports & Analytics','Customer Support Analytics','chart'],
] as const
export type Page=typeof supportModules[number][0]
export type Write=(index:number,row:Entry,message:string)=>void | Promise<Entry | undefined>
export type Navigate=(page:Page,id?:string)=>void
export type Message={time:number;lang:string;kind:string;text:string;state:'Draft'|'Awaiting approval'}
export const categories=['Power Cut','Low Voltage','High Voltage','Transformer Fault','Feeder Fault','Meter Problem','Damaged Supply Equipment','Electricity Connection Issue','Billing-Related Query','Other']
export const channels=['Phone call','Consumer portal','Mobile application','Email','Walk-in request']
export const languages=['English','Telugu','Hindi','Romanised Telugu']
export const consumerTypes=['Residential','Commercial','Industrial','Agricultural']
export const supportAreas=['NTR','Tirupati','Guntur']
export const inScope=(row:Entry)=>supportAreas.includes(row.area)||row.source==='canonical-complaint'
export const supportStages=['New','Registered','Assigned','Technician notified','Inspection in progress','Awaiting engineer review','Resolution pending verification','Resolved','Closed']
export const milestones=['Submitted','Received by support','Registered','Forwarded to engineer','Technician notified','Field inspection','Technical review','Resolution verified','Consumer informed','Closed']
export const safeService=(value:string)=>value.match(/\d{2,4}$/)?.[0] ? `••••${value.match(/\d{2,4}$/)?.[0]}` : ''
export const maskedContact=(value:string)=>value.match(/\d{2,4}$/)?.[0] ? `••••••${value.match(/\d{2,4}$/)?.[0]}`:''
export const verified=(row:Entry)=>row.status==='Resolved – Verified (demo)'&&!!row.evidence?.trim()&&!row.evidence.startsWith('Consumer report only.')
export const stamp=()=>String(Date.now())
export const instant=(time:number)=>new Date(time).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})
export const word=(value:string)=>normalise(value||'').replace(/\s+/g,' ')
export const openComplaint=(row:Entry)=>!verified(row)
export const timestamp=(row:Entry)=>Number(row.receivedAt)||Date.parse(`${row.date}T${row.reported||'00:00'}:00+05:30`)||0
export const displayCategory=(row:Entry)=>categories.find(label=>word(label)===word(row.category||row.name))||row.category||'Other'
export const asDate=(time=Date.now())=>new Date(time).toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'})
export const asTime=(time=Date.now())=>new Date(time).toLocaleTimeString('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'})
export const inboxId=()=>`CMP-${crypto.randomUUID().slice(0,8).toUpperCase()}`
export const relatedInspections=(row:Entry,workspace:Entry[][])=>workspace[8].filter(item=>item.source===row.id)
export const connectionFor=(row:Entry,workspace:Entry[][])=>workspace[4].find(c=>inScope(c)&&c.area===row.area&&(row.connectionId?c.id===row.connectionId:!!row.service&&safeService(c.service||'')===safeService(row.service)))
export const messages=(row:Entry):Message[]=>{try{return JSON.parse(row.supportMessages||'[]') as Message[]}catch{return []}}

export function statusOf(row:Entry,workspace:Entry[][]) {
  const inspections=relatedInspections(row,workspace)
  if(verified(row))return row.supportClosed==='1'?'Closed':'Resolved'
  if(row.status==='Awaiting verification')return 'Resolution pending verification'
  if(inspections.some(item=>item.status==='Awaiting review'||item.status==='Reviewed (demo)'))return 'Awaiting engineer review'
  if(inspections.some(item=>item.status==='In progress'))return 'Inspection in progress'
  if(inspections.some(item=>item.technician&&item.technicianNotified))return 'Technician notified'
  if(row.assigned)return 'Assigned'
  if(row.registeredAt)return 'Registered'
  return 'New'
}
export function related(row:Entry,rows:Entry[]) {
  return rows.filter(other=>other.id!==row.id&&row.area===other.area&&row.village&&word(row.village)===word(other.village)&&(
    !!row.feeder&&row.feeder===other.feeder||!!row.transformer&&row.transformer===other.transformer||displayCategory(row)===displayCategory(other)
  ))
}
export function urgent(row:Entry,rows:Entry[]) {
  const category=displayCategory(row)
  return openComplaint(row)&&(row.priority==='High'||row.priority==='Critical'||row.criticalService==='1'||['Power Cut','Transformer Fault','Feeder Fault','High Voltage','Damaged Supply Equipment'].includes(category)||related(row,rows).filter(other=>other.date===row.date&&openComplaint(other)).length>0)
}
export function duplicate(row:Entry,rows:Entry[]) {
  return rows.find(other=>other.id!==row.id&&openComplaint(other)&&row.area===other.area&&!!row.connectionId&&
    (other.connectionId?other.connectionId===row.connectionId:!!other.service&&safeService(other.service)===safeService(row.service))&&
    row.issueAt&&row.issueAt===other.issueAt&&displayCategory(row)===displayCategory(other)&&word(row.description)===word(other.description)&&word(row.name)===word(other.name))
}
export function assignment(row:Entry,workspace:Entry[][]) {
  const engineers=workspace[1].filter(item=>item.area===row.area&&item.division===row.division&&item.status!=='Inactive')
  const assets=[...workspace[6],...workspace[5]]
  const mapped=assets.find(asset=>asset.area===row.area&&asset.division===row.division&&(asset.id===row.transformer||asset.id===row.feeder))
  return engineers.find(item=>item.id===(row.assigned||mapped?.assigned))||(!row.assigned&&mapped&&engineers.length===1?engineers[0]:undefined)
}
export function interpret(text:string) {
  const clean=word(text).replace(/current (?:ledhu|ledu)|కరెంటు లేదు|కరెంట్ లేదు/g,'power cut')
  const choices:[RegExp,string,string][]=[
    [/power cut|power interruption|no (?:power|electricity)|power outage|supply cut|vidyut ledu|కరెంటు లేదు/,'Power Cut','Consumer reports a possible interruption in electricity supply.'],
    [/low voltage|voltage takku|voltage thakku/,'Low Voltage','Consumer reports low voltage.'],
    [/high voltage|voltage ekku|అధిక వోల్టేజ్/,'High Voltage','Consumer reports unusually high voltage.'],
    [/transformer|ట్రాన్స్‌ఫార్మర్/,'Transformer Fault','Consumer mentions a possible transformer issue.'],
    [/feeder/,'Feeder Fault','Consumer mentions a possible feeder issue.'],
    [/meter|మీటర్/,'Meter Problem','Consumer reports an issue involving a meter.'],
    [/bill|billing/,'Billing-Related Query','Consumer is asking about an electricity bill.'],
    [/damaged|spark|broken/,'Damaged Supply Equipment','Consumer reports possible supply equipment damage.'],
  ]
  const match=choices.find(([regex])=>regex.test(clean))
  return {category:match?.[1]||'Other',summary:match?(match[2]+(/morning|udayam|ఉదయం/.test(clean)?' The report mentions morning.':'')):'No reliable template match. Review the original message with a qualified speaker.'}
}
export function supportAlerts(rows:Entry[],workspace:Entry[][],logs:Log[]) {
  const ids=new Set(rows.map(row=>row.id))
  const result=logs.flatMap(log=>{
    if(log.index===3&&ids.has(log.id))return [{id:log.id,time:log.time,label:log.message,key:`${log.id}-${log.time}-${log.message}`}]
    const inspection=log.index===8?workspace[8].find(item=>item.id===log.id):undefined
    return inspection&&ids.has(inspection.source)?[{id:inspection.source,time:log.time,label:`Inspection ${inspection.id} · ${inspection.status}`,key:`${inspection.id}-${log.time}`}]:[]
  })
  for(const row of rows){if(!result.some(item=>item.id===row.id))result.push({id:row.id,time:timestamp(row),label:`${statusOf(row,workspace)} · ${displayCategory(row)}`,key:row.id});if(urgent(row,rows)&&row.followup&&row.followup<asDate())result.push({id:row.id,time:timestamp(row),label:'Overdue consumer follow-up',key:`overdue-${row.id}-${row.followup}`})}
  return result.sort((a,b)=>b.time-a.time)
}

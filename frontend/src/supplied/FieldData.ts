import type { Entry, Log } from './ManagementData'
import { asDate, safeService } from './SupportData'

export const fieldModules=[
  ['overview','Overview','Field Operations Centre','overview'],
  ['complaints','Assigned Complaints','Assigned Consumer Complaints','message'],
  ['tasks','Field Tasks & Assignments','My Field Assignments','hierarchy'],
  ['consumers','Consumer Connection Information','Consumer Supply Connection Explorer','people'],
  ['feeders','Feeder Information','Feeder Field Monitoring','bolt'],
  ['transformers','Transformer Information','Transformer Field Monitoring','layers'],
  ['inspections','Field Inspections','Field Inspection Workspace','checklist'],
  ['faults','Fault Reporting','Electrical Fault Reporting Centre','pin'],
  ['maintenance','Maintenance Activities','Maintenance & Field Work Centre','tools'],
  ['reports','Field Reports','My Field Reports','chart'],
  ['notifications','Notifications','Field Notifications','bell'],
] as const
export type Page=typeof fieldModules[number][0]|'performance'
export type Go=(page:Page,id?:string)=>void
export type Write=(index:number,row:Entry,message:string)=>void | Promise<Entry | undefined>
const technicianId='TEC-322'
export const checks=['Visual condition','External equipment condition','Oil leakage observation','Unusual noise observation','Overheating evidence','Physical damage','Connection condition','Available meter readings','Surrounding safety conditions']
export const checkStates=['Normal','Needs Attention','Fault Observed','Not Applicable']
export const faultCategories=['Feeder Damage','Transformer Abnormality','Low Voltage','High Voltage','Supply Interruption','Damaged Electrical Equipment','Meter Connection Issue','Other Technical Fault']
export const severityLevels=['Critical','High','Medium','Low']
export type Evidence={notes:string;observations:string;condition:string;voltage:string;current:string;load:string;meter:string;meterCheck:string;locationCheck:string;next:string;photo:string;checklist:Record<string,string>;site:string;faultCategory:string;severity:string;observed:string;concern:boolean}
export const blankEvidence:Evidence={notes:'',observations:'',condition:'',voltage:'',current:'',load:'',meter:'',meterCheck:'',locationCheck:'',next:'',photo:'',checklist:{},site:'',faultCategory:'',severity:'Medium',observed:'',concern:false}
export type FieldReport={id:string;type:'Inspection'|'Fault';version:number;time:number;data:Evidence}
export type Event={key:string;task:Entry;label:string;time:number;direction:'Incoming'|'Outgoing'}
export type Action={type:'acknowledge'|'start'|'progress'|'assist';text?:string}|{type:'draft'|'submit'|'fault';data:Evidence}
export const reportsFor=(row:Entry):FieldReport[]=>{try{return JSON.parse(row.fieldReports||'[]') as FieldReport[]}catch{return []}}
export const draftFor=(row:Entry):Evidence=>{try{return {...blankEvidence,...JSON.parse(row.fieldDraft||'{}')} as Evidence}catch{return blankEvidence}}
export const complete=(row:Entry)=>row.status==='Reviewed (demo)'
export const pending=(row:Entry)=>row.status==='Pending'||row.status==='Scheduled'
export const urgentTask=(row:Entry)=>row.priority==='Critical'||row.priority==='High'||/emergency/i.test(row.category||'')
export const maintenanceTask=(row:Entry)=>/maintenance/i.test(`${row.category} ${row.name}`)
export const timeOf=(value:string|undefined)=>value?(Number(value)||Date.parse(value)||0):0
export const nameStatus=(row:Entry)=>complete(row)?'Reviewed (demo)':row.status==='Awaiting review'?'Awaiting Engineer review':pending(row)?row.acknowledgedAt?'Accepted':'New assignment':row.status
export const needsEvidence=(row:Entry)=>/additional evidence|reinspection/i.test(row.engineeringReview||'')&&row.status!=='Awaiting review'&&!complete(row)
export const reported=(row:Entry)=>reportsFor(row).length>0||row.status==='Awaiting review'||complete(row)
export const canInspect=(row:Entry)=>row.status==='In progress'
export const fieldDate=asDate

export function fieldScope(workspace:Entry[][]) {
  const technician=workspace[2].find(row=>row.id===technicianId)
  const same=(row:Entry)=>!!technician&&!!technician.division&&row.area===technician.area&&row.division===technician.division
  const staff=workspace[1].filter(same)
  const engineer=staff.find(row=>row.id===technician?.supervisor)
  const tasks=workspace[8].filter(row=>same(row)&&row.technician===technician?.id&&staff.some(member=>member.id===row.assigned)).sort((a,b)=>(a.date||'').localeCompare(b.date||''))
  const direct=new Set(tasks.map(row=>row.asset).filter(Boolean))
  const assignedTransformers=workspace[6].filter(row=>same(row)&&(direct.has(row.id)||row.id===technician?.asset))
  const feeders=workspace[5].filter(row=>same(row)&&(direct.has(row.id)||row.id===technician?.asset||assignedTransformers.some(asset=>asset.feeder===row.id)))
  const transformers=assignedTransformers
  const complaints=workspace[3].filter(row=>same(row)&&tasks.some(task=>task.source===row.id&&task.assigned===row.assigned))
  const consumers=workspace[4].filter(row=>same(row)&&complaints.some(item=>item.connectionId?item.connectionId===row.id:!!safeService(item.service||'')&&safeService(item.service||'')===safeService(row.service||'')))
  const assets=[...feeders,...transformers]
  return {technician,engineer,staff,tasks,complaints,consumers,feeders,transformers,assets,maintenance:workspace[10].filter(row=>same(row)&&assets.some(asset=>asset.id===row.asset))}
}
export type Scope=ReturnType<typeof fieldScope>

export function fieldEvents(tasks:Entry[],logs:Log[]):Event[] {
  const events=logs.flatMap((log):Event[]=>{
    const task=log.index===8?tasks.find(row=>row.id===log.id):undefined
    return task?[{key:`${task.id}-${log.time}-${log.message}`,task,label:log.message.replace(/^Field demo · /,''),time:log.time,direction:log.message.startsWith('Field demo · ')?'Outgoing':'Incoming'}]:[]
  })
  tasks.forEach(task=>{
    const label=task.acknowledgedAt?'Assigned inspection record':urgentTask(task)?'Priority field assignment':'New field assignment'
    events.push({key:`assigned-${task.id}`,task,label,time:timeOf(task.assignedAt),direction:'Incoming'})
    if(needsEvidence(task)&&!events.some(item=>item.task.id===task.id&&item.label.toLowerCase().includes('evidence')))events.push({key:`feedback-${task.id}`,task,label:task.engineeringReview,time:0,direction:'Incoming'})
  })
  return events.sort((a,b)=>b.time-a.time)
}

export function applyFieldAction(task:Entry,command:Action):{row:Entry;message:string}|{error:string} {
  const stamp=String(Date.now())
  if(command.type==='acknowledge'&&pending(task)&&!task.acknowledgedAt)return {row:{...task,acknowledgedAt:stamp,technicianNotified:stamp},message:`Acknowledged assignment ${task.id}`}
  if(command.type==='start'&&pending(task)&&task.acknowledgedAt)return {row:{...task,status:'In progress',startedAt:task.startedAt||stamp},message:`Started field visit for ${task.id}`}
  if(command.type==='progress'||command.type==='assist'){
    const text=command.text?.trim()
    if(!text||complete(task))return {error:'Add a note on an open task first.'}
    if(command.type==='progress'&&!canInspect(task))return {error:'Start the field visit before recording a progress update.'}
    return {row:{...task,[command.type==='progress'?'fieldProgress':'fieldAssistance']:text},message:`${command.type==='progress'?'Field visit update':'Requested coordination assistance'} · ${task.id} · ${text.slice(0,180)}`}
  }
  if(!('data' in command)||!canInspect(task))return {error:'Only an active field visit can be edited. Submitted reports stay locked until the Engineer requests more work.'}
  const data=command.data
  if(command.type==='draft')return {row:{...task,fieldDraft:JSON.stringify(data)},message:`Saved inspection draft · ${task.id}`}
  if(!data.observations.trim())return {error:'Record an observation before submitting.'}
  if(command.type==='fault'&&(!faultCategories.includes(data.faultCategory)||!data.observed||!data.site.trim()))return {error:'Enter a fault category, observation time and work-site reference.'}
  if(command.type==='submit'&&checks.some(item=>!checkStates.includes(data.checklist[item])))return {error:'Complete every checklist item, using Not Applicable where appropriate.'}
  const isFault=command.type==='fault'
  const history=reportsFor(task)
  const type=isFault?'Fault':'Inspection'
  const version=history.filter(item=>item.type===type).length+1
  const report:FieldReport={id:`${isFault?'FLT':'RPT'}-${task.id}-${version}`,type,version,time:Number(stamp),data}
  const measurements=[['Voltage (V)',data.voltage],['Current (A)',data.current],['Load (recorded unit)',data.load],['Meter reading (kWh)',data.meter]].filter(([,value])=>value.trim()).map(([label,value])=>`${label}: ${value}`).join(' · ')
  const evidence=[isFault?`Unverified field observation: ${data.faultCategory} · ${data.severity}${data.concern?' · immediate safety concern reported':''} · ${data.site} · ${data.observed} IST`:null,data.observations,data.notes].filter(Boolean).join('\n')
  return {row:{...task,status:'Awaiting review',submittedAt:stamp,fieldDraft:'',fieldReports:JSON.stringify([...history,report]),evidence,readings:measurements,equipment:data.condition||task.equipment||'',photo:data.photo,recommendation:data.next||task.recommendation||''},
    message:`${isFault&&data.severity==='Critical'?'Critical fault observation queued for Engineer review (demo)':isFault?'Submitted unverified fault observation':'Submitted inspection for Engineer review'} · ${report.id}`}
}

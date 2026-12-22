import type { Entry, Log } from './ManagementData'
import { isOpen, matches, risk, today } from './ManagerData'

export const engineerId='ENG-242'
export const modules=[
  {id:0,label:'Overview',title:'Engineer Control Centre',icon:'overview'},
  {id:2,label:'Field Technicians',title:'Field Team Coordination',icon:'tools'},
  {id:3,label:'Complaints & Fault Investigation',title:'Technical Fault Investigation Centre',icon:'message'},
  {id:4,label:'Consumer Information',title:'Consumer & Supply Connection Explorer',icon:'people'},
  {id:5,label:'Feeder Monitoring',title:'Feeder Technical Monitoring',icon:'bolt'},
  {id:6,label:'Transformer Monitoring',title:'Transformer Technical Intelligence',icon:'layers'},
  {id:8,label:'Inspection Management',title:'Technical Inspection & Maintenance Workspace',icon:'checklist'},
  {id:11,label:'Team Assignments & Responsibilities',title:'Engineering Team Task Allocation',icon:'hierarchy'},
] as const
export const indexes=[2,3,4,5,6,8]
export type Ref={i:number;row:Entry}
export type Open=(i:number,id?:string)=>void
export type Metric=[label:string,value:number,link?:number]
export type Alert={key:string;i:number;id:string;label:string;detail:string}
export const taskTypes=['Feeder Inspection','Transformer Inspection','Routine Inspection','Fault Investigation','Preventive Maintenance','Emergency Inspection']
export const number=(value:string|undefined)=>value&&Number.isFinite(Number(value))?Number(value).toFixed(1):'—'
export const alertRisk=(row:Entry)=>Number(row.rating)>0&&risk(row)==='High'

export function engineerScope(workspace:Entry[][]) {
  const engineer=workspace[1].find(row=>row.id===engineerId)
  const rows:Entry[][]=workspace.map(()=>[])
  if(!engineer?.division||!engineer.area)return {engineer,rows,manager:undefined}
  const inDivision=(row:Entry)=>row.area===engineer.area&&row.division===engineer.division
  const nominated=(row:Entry,ref:string)=>inDivision(row)&&(row.assigned?row.assigned===engineer.id:row.id===ref)
  rows[2]=workspace[2].filter(row=>inDivision(row)&&row.supervisor===engineer.id)
  rows[5]=workspace[5].filter(row=>nominated(row,engineer.feeder))
  rows[6]=workspace[6].filter(row=>nominated(row,engineer.transformer))
  const assets=[...rows[5],...rows[6]]
  const ownsAsset=(id:string)=>!!id&&assets.some(row=>row.id===id)
  rows[3]=workspace[3].filter(row=>inDivision(row)&&row.assigned===engineer.id)
  rows[4]=workspace[4].filter(row=>inDivision(row)&&ownsAsset(row.transformer||row.feeder))
  rows[8]=workspace[8].filter(row=>inDivision(row)&&row.assigned===engineer.id&&ownsAsset(row.asset))
  rows[10]=workspace[10].filter(row=>inDivision(row)&&ownsAsset(row.asset))
  return {engineer,rows,manager:workspace[0].find(row=>row.id===engineer.supervisor&&row.area===engineer.area)}
}

export const techSearch=(scoped:Entry[][],query:string)=>indexes.flatMap(i=>scoped[i].filter(row=>matches(row,query)).map(row=>({i,row})))
export const byAsset=(rows:Entry[][],id:string)=>[...rows[5],...rows[6]].find(row=>row.id===id)
export function relatedReports(row:Entry,rows:Entry[][]) {
  return rows[3].filter(other=>other.id!==row.id&&other.date===row.date&&other.village===row.village&&!!other.village&&((!!row.transformer&&other.transformer===row.transformer)||(!!row.feeder&&other.feeder===row.feeder)))
}
export function metrics(i:number,rows:Entry[][]):Metric[] {
  const jobs=rows[8], openJobs=jobs.filter(isOpen), complaints=rows[3], assets=[...rows[5],...rows[6]]
  const status=(index:number,value:string)=>rows[index].filter(row=>row.status===value).length
  if(i===0)return [['Assigned field technicians',rows[2].length,2],['Open technical complaints',complaints.filter(isOpen).length,3],['Feeders under monitoring',rows[5].length,5],['Transformers under monitoring',rows[6].length,6],['Pending inspections',openJobs.length,8],['Critical fault reports',complaints.filter(row=>row.priority==='Critical'&&isOpen(row)).length,3],['Completed inspections',jobs.length-openJobs.length,8],['Assets requiring attention',assets.filter(row=>row.status!=='Operational'||alertRisk(row)).length,6]]
  if(i===2)return [['Assigned technicians',rows[2].length],['Available technicians',status(2,'Available')],['On field duty',status(2,'Assigned')+status(2,'On inspection')],['Pending tasks',openJobs.filter(row=>row.technician).length],['Completed tasks',jobs.filter(row=>row.technician&&!isOpen(row)).length],['Emergency tasks',openJobs.filter(row=>row.category==='Emergency Inspection').length]]
  if(i===3)return [['Newly assigned',status(3,'New')+status(3,'Unverified')],['Under investigation',status(3,'Investigating')],['Possible feeder faults',complaints.filter(row=>/feeder/i.test(row.category)||(row.suspectedAsset||'').startsWith('FDR-')).length],['Possible transformer faults',complaints.filter(row=>/transformer/i.test(row.category)||(row.suspectedAsset||'').startsWith('TRF-')).length],['Low voltage',complaints.filter(row=>/low voltage/i.test(row.category||row.name)).length],['Critical fault reports',complaints.filter(row=>isOpen(row)&&row.priority==='Critical').length],['Awaiting field verification',status(3,'Awaiting verification')],['Investigations completed',complaints.filter(row=>!isOpen(row)).length]]
  if(i===4)return [['Assigned consumers',rows[4].length],...['Residential','Commercial','Industrial','Agricultural'].map((name):Metric=>[name,rows[4].filter(row=>row.category===name).length]),['Consumers with active complaints',rows[4].filter(row=>row.service&&complaints.some(other=>other.service===row.service&&isOpen(other))).length]]
  if(i===5||i===6)return [[i===5?'Assigned feeders':'Assigned transformers',rows[i].length],['Operational',status(i,'Operational')],['High load',status(i,'High load')],['Scenario overload risk',rows[i].filter(alertRisk).length],['Under inspection',rows[i].filter(asset=>openJobs.some(row=>row.asset===asset.id)).length],['Requiring attention',rows[i].filter(row=>/maintenance|attention|inspection required/i.test(row.status)).length]]
  if(i===8)return [['Assigned inspections',jobs.length],['Pending inspections',status(8,'Pending')+status(8,'Scheduled')],['In progress',status(8,'In progress')],['Completed',jobs.length-openJobs.length],['Critical findings',jobs.filter(row=>row.priority==='Critical'&&row.evidence).length],['Awaiting review',status(8,'Awaiting review')]]
  return [['Assigned technicians',rows[2].length],['Active assignments',openJobs.filter(row=>row.technician).length],['Pending tasks',openJobs.length],['Completed tasks',jobs.length-openJobs.length],['Overdue tasks',openJobs.filter(row=>row.date&&row.date<today()).length]]
}

export function engineeringAlerts(rows:Entry[][],logs:Log[]):Alert[] {
  const make=(i:number,row:Entry,label:string,key=''):Alert=>({key:key||`${i}-${row.id}-${label}`,i,id:row.id,label,detail:`${row.id} · ${row.status}`})
  return [
    ...logs.flatMap(log=>{const row=indexes.includes(log.index)?rows[log.index].find(item=>item.id===log.id):undefined;return row?[make(log.index,row,log.message,`${log.index}-${log.id}-${log.time}-${log.message}`)]:[]}),
    ...rows[3].filter(isOpen).map(row=>make(3,row,relatedReports(row,rows).length?'Potential repeated fault report':'Assigned consumer report')),
    ...rows[8].map(row=>make(8,row,isOpen(row)?row.status==='Awaiting review'?'Inspection report awaiting review':'Pending field inspection':'Inspection completed in demo')),
    ...[5,6].flatMap(i=>rows[i].filter(alertRisk).map(row=>make(i,row,`${i===5?'Feeder':'Transformer'} overload scenario`))),
  ]
}

import { fieldGroups, moduleMetrics, normalise, type Entry } from './ManagementData'

export const areas = [
  { district:'NTR', division:'Vijayawada urban', region:'Central Andhra' },
  { district:'Tirupati', division:'Tirupati rural', region:'Southern Andhra' },
]
export const modules = [
  {id:0,label:'Overview',title:'Manager Control Centre',icon:'overview'},
  {id:1,label:'Engineers Management',title:'Engineering Team Management',icon:'engineer'},
  {id:2,label:'Field Technicians Management',title:'Field Operations Management',icon:'tools'},
  {id:3,label:'Complaints Management',title:'Consumer Complaint Management',icon:'message'},
  {id:4,label:'Consumer Management',title:'Consumer Database Management',icon:'people'},
  {id:5,label:'Feeders Management',title:'Feeder Network Management',icon:'bolt'},
  {id:6,label:'Transformers Management',title:'Transformer Asset Management',icon:'layers'},
  {id:8,label:'Inspection Management',title:'Inspection & Maintenance Control',icon:'checklist'},
  {id:11,label:'Staff Roles & Responsibilities',title:'Team Roles & Responsibility Management',icon:'hierarchy'},
  {id:12,label:'Reports & Analytics',title:'Regional Operational Analytics',icon:'chart'},
] as const
export const registers = [1,2,3,4,5,6,8]
export const today = (offset=0) => new Date(Date.now()+offset*86400000).toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'})
export const isOpen = (row:Entry) => !['Resolved – Verified (demo)','Reviewed (demo)'].includes(row.status)
export const scoped = (row:Entry, district:string, division:string) => areas.some(a=>a.district===row.area&&a.division===row.division&&(!district||district===row.area)&&(!division||division===row.division))
export const matches = (row:Entry, text:string) => {
  const needle=normalise(text)
  const values=Object.entries(row).filter(([key])=>key!=='photo').map(([,value])=>value)
  return normalise(values.join(' ')).includes(needle)||(/^\d{2,4}$/.test(needle)&&row.service?.endsWith(needle))
}
export const horizonLabels=['24 hours','7 days','30 days']
export const forecasts = (row:Entry|undefined, horizon:number) => [0,1,2,3,4,5].map(i=>Number(row?.load||0)*[[.78,.83,.89,1.05,1.23,1.09],[.85,.92,1.05,.99,1.11,1.19],[.96,1.05,.93,1.16,1.28,1.22]][horizon][i])
export const ratio = (row:Entry) => Number(row.rating)>0?Math.max(...forecasts(row,0))/Number(row.rating):0
export const risk = (row:Entry) => !Number(row.rating)||!Number(row.load)?'Not scored':ratio(row)>=1?'High':ratio(row)>=.82?'Medium':'Low'

export function overviewMetrics(workspace:Entry[][]):[number,string,number][] {
  return [[1,'Total Engineers',workspace[1].length],[2,'Field Technicians',workspace[2].length],[4,'Registered Consumers',workspace[4].length],[5,'Total Feeders',workspace[5].length],[6,'Total Transformers',workspace[6].length],[3,'Open Complaints',workspace[3].filter(isOpen).length],[8,'Pending Inspections',workspace[8].filter(isOpen).length],[5,'Critical Network Alerts',[...workspace[5],...workspace[6]].filter(row=>risk(row)==='High').length]]
}

export function managerMetrics(index:number,workspace:Entry[][],rows:Entry[]):[string,number][] {
  const staffWork=workspace[8].filter(row=>rows.some(staff=>index===1?staff.id===row.assigned:staff.id===row.technician))
  const status=(value:string)=>rows.filter(row=>row.status===value).length
  const work=(filter:(row:Entry)=>boolean)=>staffWork.filter(filter).length
  if(index===1)return [['Total engineers',rows.length],['Available',status('Available')],['On inspection',new Set(staffWork.filter(row=>row.status==='In progress').map(row=>row.assigned)).size],['Handling critical faults',new Set(staffWork.filter(row=>isOpen(row)&&row.priority==='Critical'&&row.category==='Fault Investigation').map(row=>row.assigned)).size],['Pending technical reports',work(row=>row.status==='Awaiting review')],['Completed investigations',work(row=>!isOpen(row)&&row.category==='Fault Investigation')]]
  if(index===2)return [['Available technicians',status('Available')],['On field duty',status('Assigned')],['On inspection',status('On inspection')],['Pending field tasks',work(isOpen)],['Completed field tasks',work(row=>!isOpen(row))],['Emergency assignments',work(row=>isOpen(row)&&row.category==='Emergency Inspection')]]
  if(index===3)return [['Total complaints',rows.length],['New complaints',status('New')+status('Unverified')],['Under investigation',status('Investigating')],['High priority',rows.filter(row=>['High','Critical'].includes(row.priority)).length],['Awaiting field inspection',rows.filter(row=>isOpen(row)&&workspace[8].some(inspection=>inspection.source===row.id&&isOpen(inspection))).length],['Resolved · demo verified',status('Resolved – Verified (demo)')]]
  if(index===5||index===6)return [[index===5?'Total feeders':'Total transformers',rows.length],...fieldGroups[index].status.map(value=>[value,status(value)] as [string,number])]
  return moduleMetrics(index,workspace,rows)
}

type Column=[key:string,label:string]
export const columns:Record<number,Column[]> = {
  1:[['division','Division'],['substation','Substation'],['info','Specialization'],['contact','Work contact'],['responsibility','Responsibilities']],
  2:[['division','Division'],['village','Assigned area'],['supervisor','Engineer'],['info','Skill category'],['asset','Assignment']],
  3:[['consumer','Masked consumer'],['service','Service number'],['category','Category'],['village','Village'],['street','Street'],['reported','Reported (IST)'],['feeder','Feeder'],['transformer','Transformer'],['assigned','Engineer'],['priority','Priority']],
  4:[['service','Service number'],['category','Category'],['village','Village'],['street','Street'],['feeder','Feeder'],['transformer','Transformer']],
  5:[['division','Division'],['info','Substation'],['voltage','Voltage (kV)'],['rating','Capacity (MW)'],['load','Load (MW)'],['peak','History (MW)'],['prediction','Scenario peak (MW)'],['transformers','Transformers'],['consumers','Consumers']],
  6:[['division','Division'],['village','Location'],['feeder','Feeder'],['rating','Capacity (kVA)'],['load','Load (kVA)'],['peak','History (kVA)'],['prediction','Scenario peak (kVA)'],['consumers','Consumers'],['date','Installed']],
  8:[['category','Inspection type'],['asset','Asset ID'],['village','Location'],['assigned','Engineer'],['technician','Technician'],['priority','Priority'],['date','Scheduled']],
  11:[['staffRole','Role'],['supervisor','Supervisor'],['division','Division'],['village','Assigned area'],['responsibility','Responsibilities'],['workload','Open tasks']],
}

export const scopedValue = (row:Entry,key:string) => key==='prediction' ? Number(row.load)>0?Math.max(...forecasts(row,0)).toFixed(1):'—' : key==='peak'&&row.peak ? Number(row.peak).toFixed(1) : row[key]||'—'

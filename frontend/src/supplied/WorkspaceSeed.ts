import type { Entry } from './ManagementData'
import workbook from './ElectricityWorkbook.json'

const first=['Aadhya','Aarav','Anika','Anirudh','Avani','Charan','Deepika','Dev','Diya','Gautam','Ishani','Jai','Kavya','Kiran','Lavanya','Mahesh','Mira','Nikhil','Pallavi','Pranav','Radhika','Rohan','Saanvi','Sanjay','Tanvi','Varun','Vidya']
const last=['Rao','Naidu','Reddy','Kumar','Devi','Raju','Sharma','Varma','Murthy','Das','Iyer','Raman','Shetty','Menon','Prasad','Babu','Joshi']
const regions=[
  ['NTR','Vijayawada urban','Patamata','FDR-610','TRF-728','MGR-112','ENG-207'],
  ['Tirupati','Tirupati rural','Renigunta','FDR-634','TRF-741','MGR-127','ENG-242'],
  ['Visakhapatnam','Waltair','Waltair','FDR-623','TRF-732','MGR-104','ENG-240'],
] as const
const prefix=['MGR','ENG','TEC','SUP']
const sizes=[27,55,207,109]
const statuses=[['Active','Active','Active','On leave','Active','Inactive'],['Available','Assigned','Available','On leave','Assigned','Inactive'],['Available','Assigned','On inspection','On leave','Available','Unavailable','Assigned'],['Available','Handling cases','Available','On leave','Handling cases','Unavailable']]
const specialties=[['District operations','Service quality','Work planning','Incident coordination'],['Feeder protection','Distribution maintenance','Asset condition review','Metering investigations'],['Feeder inspection','Transformer condition reporting','Meter verification','Preventive inspection'],['Complaint intake','Billing enquiries','Case tracking','Consumer updates']]
const date=(delta:number,now:number)=>new Date(now+delta*86400000).toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'})
const record=(id:string,name:string,area:string,info:string,status:string):Entry=>({id,name,area,info,status})
const masks=(value:string)=>`••••${value.slice(-4)}`
const readable=(value:string)=>value.replaceAll('_',' ').replace(/^\w/,letter=>letter.toUpperCase())
const category=(value:string)=>({domestic:'Residential',commercial:'Commercial',agricultural:'Agricultural',industrial:'Industrial'}[value]||readable(value))
const severity=(value:string)=>({low:'Routine',medium:'Medium',high:'High',critical:'Critical'}[value]||'Routine')
const history:Record<string,Record<string,(number|string)[]>>=workbook.history
const alertCounts=workbook.alerts as Record<string,number>
export const workbookHistory=(id:string)=>Object.entries(history[id]??{}).sort(([a],[b])=>a.localeCompare(b)).flatMap(([month,[sum,count,peak,at]])=>typeof sum==='number'&&typeof count==='number'&&count>0&&typeof peak==='number'&&typeof at==='string'?[{month,average:sum/100/count,energy:sum/100,peak:peak/100,at,count}]:[])

export function workSummary(items:Entry[]){
  const completed=items.filter(row=>!!row.completedAt)
  const scored=completed.filter(row=>row.outcome!=='External hold'&&row.date)
  const onTime=scored.filter(row=>row.completedAt.slice(0,10)<=row.date).length
  return {assigned:items.length,completed:completed.length,open:items.length-completed.length,onTime,scored:scored.length,rate:scored.length?onTime/scored.length*100:null,holds:items.filter(row=>row.outcome==='External hold').length,rework:items.filter(row=>row.outcome==='Rework requested').length}
}
export function personnelWork(index:number,id:string,workspace:Entry[][]){
  return index===0?workspace[8].filter(row=>row.manager===id):index===1?workspace[8].filter(row=>row.assigned===id):index===2?workspace[8].filter(row=>row.technician===id):(workspace[12]??[]).filter(row=>row.assigned===id)
}

export function expandWorkspace(workspace:Entry[][],now=Date.now()){
  const result=workspace.map(rows=>[...rows])
  const teams=sizes.map((size,role)=>Array.from({length:size},(_,i)=>{
    const [area,division,village,feeder,transformer]=regions[i%3]
    const n=sizes.slice(0,role).reduce((total,count)=>total+count,0)+i
    const id=`${prefix[role]}-${1000+i}`
    const profile=record(id,`${first[n%first.length]} ${last[Math.floor(n/first.length)]}`,area,specialties[role][i%specialties[role].length],statuses[role][(Math.floor(i/3)+i%3)%statuses[role].length])
    return {...profile,division,village,feeder,transformer,asset:transformer,substation:`${village} 33/11 kV`,date:date(-90-i*7,now),email:`${id.toLowerCase()}@example.com`,contact:`Demo desk · ext. ${3000+n}`,responsibility:`${profile.info}. Track assigned work, document outcomes and hand cases to the appropriate team.`,samplePersonnel:'1'}
  }))
  const active=(rows:Entry[],area:string)=>rows.filter(row=>row.area===area&&!['On leave','Inactive','Unavailable'].includes(row.status))
  const managers=teams[0] as Entry[], engineers=teams[1] as Entry[], techs=teams[2] as Entry[], support=teams[3] as Entry[]
  engineers.forEach((row,i)=>{const choices=active(managers,row.area);row.supervisor=choices[i%choices.length].id})
  techs.forEach((row,i)=>{const choices=active(engineers,row.area);row.supervisor=choices[Math.floor(i/3)%choices.length].id})
  support.forEach((row,i)=>{const choices=active(managers,row.area);row.supervisor=choices[i%choices.length].id})
  for(const [index,people] of [[0,managers],[1,engineers],[2,techs],[11,support]] as const)result[index].push(...people)
  result[11].unshift({...record('SUP-104','Isha Rao','NTR','Consumer care','Available'),division:'Vijayawada urban',supervisor:'MGR-112',responsibility:'Intake and coordination for the existing Customer Support preview.'})

  techs.forEach((tech,i)=>{
    const engineer=engineers.find(row=>row.id===tech.supervisor)!
    const asset=i%2?tech.transformer:tech.feeder
    const available=active([tech],tech.area).length>0
    const historicalCount=1+i%3
    for(let j=0;j<historicalCount;j++){
      // Score on-time delivery from dates, never from staff availability or external holds.
      const pattern=(Math.floor(i/3)+j*3)%8
      const due=-9-j*7-i%5, late=pattern===0||pattern===1
      const completedAt=`${date(due+(late?2:-1),now)}T15:00+05:30`
      const workType=i%4===2?'Fault Investigation':i%4===3?'Preventive Maintenance':asset===tech.feeder?'Feeder Inspection':'Transformer Inspection'
      const row=record(`INS-${2000+i*4+j}`,`${workType} · ${tech.village}`,tech.area,asset,'Reviewed (demo)')
      result[8].push({...row,division:tech.division,village:tech.village,asset,category:workType,assigned:engineer.id,technician:tech.id,manager:engineer.supervisor,priority:pattern===0?'High':'Routine',date:date(due,now),assignedAt:`${date(due-4,now)}T09:00+05:30`,startedAt:`${date(due-3,now)}T10:00+05:30`,submittedAt:completedAt,completedAt,outcome:pattern===0?'Rework requested':late?'Completed after target':'Completed on time',evidence:'Synthetic observation reviewed for the demo. Not a live network finding.'})
    }
    if(available){
      const status=tech.status==='On inspection'?'In progress':i%5===0?'Awaiting review':tech.status==='Assigned'?'Scheduled':'Pending'
      const row=record(`INS-${2000+i*4+3}`,`Condition review · ${tech.village}`,tech.area,asset,status)
      result[8].push({...row,division:tech.division,village:tech.village,asset,category:asset===tech.feeder?'Feeder Inspection':'Transformer Inspection',assigned:engineer.id,technician:tech.id,manager:engineer.supervisor,priority:i%9===0?'High':'Routine',date:date(status==='In progress'?0:i%6===0?-2:2,now),outcome:i%7===0?'External hold':status==='Awaiting review'?'Awaiting review':'Open',evidence:status==='Awaiting review'?'Sample condition report submitted for review.':'',instructions:'Review assigned sample records and document observations for Engineering.'})
    }
  })
  support.forEach((person,i)=>{
    for(let j=0;j<4;j++){
      const isOpen=j===3&&active([person],person.area).length>0
      const pattern=(i+j*2)%9, late=pattern<2, hold=isOpen&&i%5===0
      const due=isOpen?(hold?-1:2):-3-j*5-i%5
      const row=record(`SWR-${1000+i*4+j}`,person.info,person.area,'Synthetic support work sample',isOpen?'Open':'Completed')
      result[12].push({...row,division:person.division,assigned:person.id,category:person.info,date:date(due,now),completedAt:isOpen?'':`${date(due+(late?2:-1),now)}T16:00+05:30`,outcome:hold?'External hold':isOpen?'Open':pattern===0?'Rework requested':late?'Completed after target':'Completed on time'})
    }
  })

  const consumerMap=new Map(workbook.consumers.map(row=>[row.consumer_id,row]))
  const feederCount=new Map<string,number>(), transformerCount=new Map<string,number>()
  workbook.consumers.forEach(row=>{
    feederCount.set(row.feeder_id,(feederCount.get(row.feeder_id)??0)+1)
    transformerCount.set(row.transformer_id,(transformerCount.get(row.transformer_id)??0)+1)
    const type=category(row.consumer_category)
    result[4].push({...record(row.consumer_id,`Consumer ••${row.consumer_id.slice(-4)}`,row.city,type,row.is_active==='1'?'Active':'Inactive'),division:row.city,village:row.locality,feeder:row.feeder_id,transformer:row.transformer_id,category:type,service:masks(row.service_number),meterType:readable(row.meter_type),source:'2025 workbook'})
  })
  workbook.complaints.forEach(row=>{
    const owner=consumerMap.get(row.consumer_id)
    const stage:Record<string,string>={new:'New',under_review:'Investigating',resolved:'Awaiting verification'}
    const description=readable(row.complaint_type)
    result[3].push({...record(row.complaint_id,description,row.city,'Historical workbook complaint',stage[row.status]||'Unverified'),division:row.city,village:row.locality,feeder:row.feeder_id,transformer:row.transformer_id,connectionId:row.consumer_id,consumer:`Consumer ••${row.consumer_id.slice(-4)}`,service:masks(owner?.service_number||row.consumer_id),category:description,priority:severity(row.priority),date:row.reported_at.slice(0,10),reported:row.reported_at.slice(11,16),description:row.complaint_description,language:row.language,sourceStatus:row.status,source:'2025 workbook'})
  })
  workbook.feeders.forEach(row=>{
    const monthly=workbookHistory(row.feeder_id)
    result[5].push({...record(row.feeder_id,row.feeder_name,row.city,row.substation_id,'Historical'),division:row.city,village:row.city,voltage:row.voltage_kv,rating:String(Number(row.rated_capacity_kw)/1000),peak:String(Math.max(0,...monthly.map(item=>item.peak))/1000),consumers:String(feederCount.get(row.feeder_id)??0),transformers:String(workbook.transformers.filter(item=>item.feeder_id===row.feeder_id).length),historicalAlerts:String(alertCounts[row.feeder_id]??0),source:'2025 workbook'})
  })
  workbook.transformers.forEach(row=>{
    const monthly=workbookHistory(row.transformer_id)
    result[6].push({...record(row.transformer_id,row.transformer_name,row.city,'2025 workbook · fictional network','Historical'),division:row.city,village:row.city,feeder:row.feeder_id,voltage:row.primary_voltage_kv,rating:row.rated_capacity_kva,consumers:String(transformerCount.get(row.transformer_id)??0),peakKw:String(Math.max(0,...monthly.map(item=>item.peak))),historicalAlerts:String(alertCounts[row.transformer_id]??0),source:'2025 workbook'})
  })
  workbook.faults.forEach(row=>result[13].push({...record(row.fault_id,readable(row.fault_type),row.city,'Fault report','Historical'),asset:row.transformer_id||row.feeder_id,feeder:row.feeder_id,category:'Fault report',date:row.reported_at.slice(0,10),sourceStatus:row.field_status,priority:severity(row.severity),source:'2025 workbook'}))
  workbook.maintenance.forEach(row=>result[13].push({...record(row.maintenance_id,readable(row.maintenance_reason),row.city,'Maintenance record','Historical'),asset:row.asset_id,feeder:row.feeder_id,village:row.affected_locality,category:'Maintenance record',date:row.planned_start.slice(0,10),start:row.planned_start,end:row.planned_end,sourceStatus:row.status,source:'2025 workbook'}))
  return result
}

export type Entry = { id:string; name:string; area:string; info:string; status:string; [key:string]: string }
export type Log = { id:string; index:number; message:string; time:number }
type Field = [key:string, label:string, type?:string | string[], table?:true]
type Group = { status:string[]; fields:Field[] }
export const districts=['Visakhapatnam','NTR','Tirupati','Kakinada','Guntur','Krishna','East Godavari','SPSR Nellore','Kurnool','Ananthapuramu']
export const priority=['Routine','Medium','High','Critical']
export const roles=['Super Admin','Manager','Engineer','Field Technician','Control Room Operator']
export const permissions=['View','Create','Edit','Assign','Approve','Export','Manage Users']
const category=['Power Cut','Low Voltage','Meter Problem','Damaged Supply Equipment','Transformer Fault','Feeder Fault','Other']
const consumer=['Residential','Commercial','Industrial','Agricultural']
const inspection=['Routine Inspection','Feeder Inspection','Transformer Inspection','Fault Investigation','Preventive Maintenance','Emergency Inspection']
const division:Field=['division','Assigned division',undefined,true]
const assigned:Field=['assigned','Assigned employee ID',undefined,true]
const coverage:Field[]=[['village','Village / area'],['street','Street']]
const load:Field[]=[['rating','Rated capacity','number',true],['load','Current load','number',true],['peak','Historical peak load','number'],['consumers','Connected consumer count','number']]
export const fieldGroups:Group[]=[
  {status:['Active','Inactive','On leave'],fields:[['contact','Work contact',undefined,true],['email','Work email','email',true],['date','Date of joining','date',true],['responsibility','Responsibilities','textarea']]},
  {status:['Available','Assigned','On leave','Inactive'],fields:[division,['substation','Assigned substation',undefined,true],['contact','Work contact',undefined,true],['supervisor','Manager ID'],['feeder','Assigned feeder ID'],['transformer','Assigned transformer ID'],['responsibility','Responsibilities','textarea']]},
  {status:['Available','Assigned','On inspection','On leave','Unavailable'],fields:[division,['village','Assigned area',undefined,true],['contact','Work contact',undefined,true],['supervisor','Engineer supervisor ID'],['asset','Assigned asset / task ID'],['responsibility','Field tasks','textarea']]},
  {status:['Unverified','New','Investigating','Awaiting verification','Resolved – Verified (demo)'],fields:[['consumer','Masked consumer reference'],['service','Masked service number',undefined,true],['category','Complaint category',category],...coverage,['date','Reported date','date'],['reported','Reported time (IST)','time'],['feeder','Related feeder ID',undefined,true],['transformer','Related transformer ID'],['priority','Priority',priority,true],assigned,['evidence','Field evidence or reference','textarea'],['draft','Consumer update draft','textarea']]},
  {status:['Active','Pending','Inactive'],fields:[['category','Consumer category',consumer,true],['service','Masked service number',undefined,true],...coverage,['feeder','Feeder ID',undefined,true],['transformer','Transformer ID'],['tariff','Tariff category'],['usage','Latest sample reading (kWh)','number'],['interruptions','Interruption notes','textarea'],['maintenance','Maintenance notice references','textarea']]},
  {status:['Operational','High load','Under maintenance','Inspection required'],fields:[['voltage','Voltage (kV)','number',true],...load,['transformers','Connected transformer count','number'],assigned,...coverage]},
  {status:['Operational','High load','Under inspection','Attention required'],fields:[['feeder','Connected feeder',undefined,true],...load,...coverage,['date','Installation date','date'],assigned,['evidence','Fault history','textarea'],['recommendation','Maintenance recommendation','textarea']]},
  {status:['15 MW gap','6 MW gap','23 MW gap','2 MW gap'],fields:[]},
  {status:['Pending','Scheduled','In progress','Awaiting review','Reviewed (demo)'],fields:[['asset','Asset ID',undefined,true],['category','Inspection category',inspection],['village','Location'],assigned,['technician','Assigned field technician'],['priority','Priority',priority,true],['date','Scheduled date','date',true],['equipment','Equipment condition'],['readings','Field readings','textarea'],['evidence','Field notes and fault observations','textarea'],['recommendation','Maintenance recommendations','textarea'],['followup','Follow-up date','date']]},
  {status:['Assigned','Inactive','Reset requested (demo)'],fields:[['role','Assigned demo role',roles,true],['assigned','Employee ID'],['reason','Access change reason','textarea']]},
  {status:['Draft','Pending approval','Approved (demo)','Active (demo)','Completed (demo)'],fields:[['asset','Feeder or transformer',undefined,true],...coverage,['start','Scheduled start (IST)','datetime-local',true],['end','Scheduled end (IST)','datetime-local',true],['consumers','Estimated affected consumers','number'],['assigned','Responsible engineer ID'],['maintenance','Maintenance details','textarea'],['draft','Consumer notification draft','textarea']]},
  {status:['Available','Handling cases','On leave','Unavailable'],fields:[division,['supervisor','Manager ID'],['contact','Demo desk',undefined,true],['email','Demo email','email'],['date','Date of joining','date'],['responsibility','Responsibilities','textarea']]},
  {status:['Open','Completed'],fields:[division,assigned,['category','Work type'],['date','Target date','date',true],['completedAt','Completed time'],['outcome','Work outcome',undefined,true]]},
  {status:['Historical'],fields:[['asset','Asset ID',undefined,true],['feeder','Feeder ID'],...coverage,['date','Source date','date',true],['start','Workbook start'],['end','Workbook end'],['sourceStatus','Workbook status',undefined,true],['priority','Priority']]},
]
export function normalise(value:string) {
  return value.toLowerCase().trim().replace(/పవర్ కట్|కరెంటు లేదు|కరెంట్ లేదు|current (?:ledu|ledhu)|powercut/g,'power cut').replace(/తక్కువ వోల్టేజ్|వోల్టేజ్ తక్కువ|voltage (?:takkuva|thakkuva)/g,'low voltage').replace(/మీటర్ సమస్య|meter samasya/g,'meter problem')
}
export function shutdownConflicts(row:Entry,workspace:Entry[][]) {
  const overlapsAsset=(a:string,b:string)=>!!a&&!!b&&(a===b||workspace[6].some(asset=>(asset.id===a&&asset.feeder===b)||(asset.id===b&&asset.feeder===a)))
  return workspace[10].filter(other=>other.id!==row.id&&row.status!=='Completed (demo)'&&other.status!=='Completed (demo)'&&overlapsAsset(row.asset,other.asset)&&other.start<row.end&&other.end>row.start)
}
const date=(offset:number)=>new Date(Date.now()+offset*86400000).toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'})
const sampleAreas:Record<string,[string,string,string,string,string]> = {
  NTR:['Vijayawada urban','Patamata','Benz Circle Service Road','FDR-610','TRF-728'],
  Visakhapatnam:['Waltair','Waltair','RK Beach Road','FDR-623','TRF-732'],
  Tirupati:['Tirupati rural','Renigunta','Station Road','FDR-634','TRF-741'],
  Guntur:['Guntur urban','Nallapadu','Nallapadu Main Road','FDR-645','TRF-745'],
  Kakinada:['Kakinada urban','Sarpavaram','Junction Road','FDR-649','TRF-749'],
  Krishna:['Machilipatnam','Chilakalapudi','Beach Road','FDR-650','TRF-750'],
}
const staff:Record<string,string>={NTR:'ENG-207',Kakinada:'ENG-215',Guntur:'ENG-229',Visakhapatnam:'ENG-240',Tirupati:'ENG-242'}
export function initialRecords(i:number,tuples:[string,string,string,string,string][]):Entry[] {
  const records=tuples.map(([id,name,area,info,status],n):Entry=>{
    const [division,village,street,feeder,transformer]=sampleAreas[area]??[area,area,'','','']
    const assigned=staff[area]??'';
    const row={id,name,area,info,status}
    if(i===0)return {...row,division,date:date(-680-n*260),email:`manager${n+1}@example.com`,contact:`Office extension 10${n+1}`,responsibility:`Coordinate field teams and pending approvals for ${info}.`}
    if(i===1)return {...row,division,substation:`${village} 33/11 kV`,contact:`Engineering desk · ext. 20${n+1}`,supervisor:area==='NTR'?'MGR-112':area==='Tirupati'?'MGR-127':area==='Visakhapatnam'?'MGR-104':'',feeder,transformer,responsibility:'Feeder and transformer monitoring, load analysis, fault investigation, inspection, maintenance supervision, reporting.'}
    if(i===2)return {...row,division,village,contact:`Dispatch desk · ext. 30${n+1}`,supervisor:assigned,asset:transformer,responsibility:'Sample field inspection and equipment condition reporting.'}
    if(i===3)return {...row,division,village,street,feeder,transformer,assigned,category:name,date:date(-1),reported:`1${n+1}:20`,consumer:`Consumer ••${285+n}`,service:info.match(/•+\d+/)?.[0]??'',priority:n===0?'High':'Routine',evidence:'Consumer report only. No independent field confirmation.'}
    if(i===4)return {...row,division,village,street,feeder,transformer,category:info.split(' · ')[0],service:info.match(/•+\d+/)?.[0]??'',tariff:`${info.split(' · ')[0]} sample tariff`,usage:String(214+n*27)}
    if(i===5||i===6){const values=info.match(/[\d.]+/g)??[];return {...row,info:i===5?`${village} 33/11 kV`:village,division,village,street,feeder,assigned,rating:values[1]??'',load:values[0]??'',peak:String(Number(values[0]??0)*1.08),consumers:String(85+n*57),date:date(-420-n*250),voltage:'11',transformers:String(3+n),recommendation:'Review recurring peak loads before the next service window.'}}
    if(i===8)return {...row,info:info.split(' · ')[0],division,village,asset:info.split(' · ')[0],assigned,technician:area==='Tirupati'?'TEC-322':area==='Visakhapatnam'?'TEC-303':'',category:n===0?'Feeder Inspection':'Routine Inspection',priority:n===0?'Critical':'Routine',date:date(n+1),equipment:n===1?'Housing intact in sample observation':'Visual assessment pending',evidence:n===1?'Synthetic inspection note: no visible oil leakage in sample evidence. Load reading requires engineer review.':''}
    if(i===9)return {...row,role:['Manager','Engineer','Field Technician','Control Room Operator'][n]??'Super Admin',assigned:id}
    if(i===10)return {...row,info:'Preventive equipment maintenance',division,village,street,asset:name.split(' · ')[1],assigned,start:`${date(n+1)}T09:00`,end:`${date(n+1)}T11:30`,date:date(n+1),consumers:String(85+(n===1?2:n===2?1:0)*57),draft:'Draft only — not issued.'}
    return row
  })
  if(i===1) for (const [id,name,area] of [['ENG-240','Anil Raju','Visakhapatnam'],['ENG-242','Divya Naidu','Tirupati']]) records.push({id,name,area,info:'Distribution maintenance',status:'Available',division:sampleAreas[area][0],substation:sampleAreas[area][1]+' 33/11 kV',contact:'Internal engineering desk',supervisor:area==='Tirupati'?'MGR-127':'MGR-104'})
  if(i===3&&records[0]) records.push({...records[0],id:'CMP-440',consumer:'Consumer ••619',service:'••••6557',reported:'11:41',status:'New'})
  if(i===8){
    const context={area:'Tirupati',division:'Tirupati rural',village:'Renigunta',assigned:'ENG-242',technician:'TEC-322',assignedAt:`${date(-1)}T10:00+05:30`,status:'Scheduled'}
    records.push(
      {...context,id:'INS-846',name:'Consumer supply investigation',info:'TRF-741',asset:'TRF-741',source:'CMP-437',category:'Fault Investigation',priority:'High',date:date(0),scheduledTime:'10:30',instructions:'Review the assigned consumer report and available records. Document only authorized observations. Refer any unexpected condition to the assigned Engineer.'},
      {...context,id:'INS-852',name:'Feeder maintenance observation',info:'FDR-634',asset:'FDR-634',category:'Preventive Maintenance',priority:'Routine',date:date(1),scheduledTime:'09:00',instructions:'Review the existing maintenance record and record authorized site observations. No switching or maintenance authorization is part of this assignment.'},
    )
  }
  if(i===9) records.push({id:'ADM-101',name:'Demo Administrator',area:'NTR',info:'Workspace administration only',status:'Assigned',role:'Super Admin',assigned:'ADM-101'})
  return records
}
export function moduleMetrics(i:number,workspace:Entry[][],rows:Entry[]):[string,number][] {
  const status=(s:string)=>rows.filter(x=>x.status===s).length
  const state=(...statuses:string[])=>rows.filter(x=>statuses.includes(x.status)).length
  const ids=new Set(rows.map(row=>row.id))
  const byAssignee=(module:number,filter:(record:Entry)=>boolean=()=>true)=>workspace[module].filter(x=>ids.has(i===2?x.technician:x.assigned)&&filter(x)).length
  const total:[string,number]=['Total records',rows.length]
  if(i===0){const managed=(x:Entry)=>rows.some(row=>row.area===x.area);return [['Managers',rows.length],['Engineers in managed districts',workspace[1].filter(managed).length],['Technicians in managed districts',workspace[2].filter(managed).length],['Pending shutdown approvals',workspace[10].filter(x=>managed(x)&&x.status==='Pending approval').length],['Completed demo inspections',workspace[8].filter(x=>managed(x)&&x.status==='Reviewed (demo)').length]]}
  if(i===1)return [['Engineers',rows.length],['Assigned inspections',byAssignee(8)],['Pending fault investigations',byAssignee(8,x=>x.category==='Fault Investigation'&&x.status!=='Reviewed (demo)')],['Completed inspections',byAssignee(8,x=>x.status==='Reviewed (demo)')],['Critical cases',byAssignee(8,x=>x.priority==='Critical')],['Maintenance recommendations',byAssignee(8,x=>!!x.recommendation)]]
  if(i===2)return [['Field technicians',rows.length],['Assigned inspections',byAssignee(8)],['Transformer inspection requests',byAssignee(8,x=>x.asset?.startsWith('TRF-')&&x.status!=='Reviewed (demo)')],['Feeder inspection requests',byAssignee(8,x=>x.asset?.startsWith('FDR-')&&x.status!=='Reviewed (demo)')],['Damage reports',byAssignee(8,x=>/damage/i.test(x.evidence||''))],['Pending visits',byAssignee(8,x=>x.status==='Scheduled'||x.status==='Pending')],['Completed field reports',byAssignee(8,x=>x.status==='Reviewed (demo)')]]
  if(i===3)return [['Total complaints',rows.length],['New complaints',state('New','Unverified')],['Under investigation',status('Investigating')],['High priority',rows.filter(x=>['High','Critical'].includes(x.priority)).length],['Resolved · demo verified',status('Resolved – Verified (demo)')],['Awaiting verification',status('Awaiting verification')]]
  if(i===4)return [['Registered consumers',rows.length],...consumer.map((name):[string,number]=>[name,rows.filter(x=>x.category===name).length]),['Active connections',status('Active')]]
  if(i===8)return [['Total inspections',rows.length],['Pending inspections',state('Scheduled','Pending')],['In progress',status('In progress')],['Completed demo reviews',status('Reviewed (demo)')],['Critical findings',rows.filter(x=>x.priority==='Critical'&&!!x.evidence).length],['Awaiting engineer review',status('Awaiting review')]]
  if(i===10)return [['Upcoming windows',rows.filter(x=>x.start?.slice(0,10)>=date(0)&&x.status==='Approved (demo)').length],['Active · demo',status('Active (demo)')],['Completed · demo',status('Completed (demo)')],['Pending approvals',status('Pending approval')]]
  if(i===11)return [['Support staff',rows.length],...fieldGroups[i].status.map(value=>[value,status(value)] as [string,number]),['Open support work',byAssignee(12,row=>row.status==='Open')]]
  if(i===12)return [['Support work items',rows.length],['Open',status('Open')],['Completed',status('Completed')],['External holds',rows.filter(row=>row.outcome==='External hold').length]]
  if(i===13)return [['Historical records',rows.length],['Fault reports',rows.filter(row=>row.category==='Fault report').length],['Maintenance records',rows.filter(row=>row.category==='Maintenance record').length]]
  return [total,...fieldGroups[i].status.map((s):[string,number]=>[s,status(s)])]
}

import { useState } from 'react'
import type { Entry } from './ManagementData'
import { action, button, input, surface, title } from './ManagerCentre'
import { asDate, asTime, categories, channels, consumerTypes, duplicate, inboxId, languages, maskedContact, messages, safeService, stamp, supportAreas, verified, word, type Message } from './SupportData'

const help='mt-1 text-sm text-muted'
const scripts="font-['Manrope','Noto_Sans_Telugu','Noto_Sans_Devanagari',sans-serif]"
export const choice=(values:string[])=>values.map(value=><option key={value}>{value}</option>)

export function RegisterComplaint({connections,complaints,selected,portal,create,open}:{connections:Entry[];complaints:Entry[];selected?:Entry;portal:boolean;create:(row:Entry,message:string)=>void;open:(id:string,communicate?:boolean)=>void}) {
  const defaults=(connection?:Entry)=>({connectionId:connection?.id||'',consumer:connection?.name||'',service:safeService(connection?.service||''),mobile:maskedContact(connection?.supportContact||''),consumerCategory:connection?.category||consumerTypes[0],area:connection?.area||supportAreas[0],division:connection?.division||'',village:connection?.village||'',street:connection?.street||'',pin:'',landmark:'',category:portal?'Power Cut':categories[0],name:'',description:'',issueAt:`${asDate()}T${asTime()}`,language:languages[0],channel:portal?'Consumer portal':channels[0],multiple:false,urgent:false,critical:false,photo:''})
  const [form,setForm]=useState(()=>defaults(selected))
  const [error,setError]=useState('')
  const [dupe,setDupe]=useState('')
  const [done,setDone]=useState<Entry|null>(null)
  const [saved,setSaved]=useState(false)
  const set=<K extends keyof typeof form>(key:K,value:(typeof form)[K])=>{setForm(current=>({...current,[key]:value}));setSaved(false);setError('');setDupe('')}
  const select=(id:string)=>{
    const val=defaults(connections.find(item=>item.id===id))
    const {consumer,connectionId,service,mobile,consumerCategory,area,division,village,street}=val
    setForm(current=>({...current,consumer,connectionId,service,mobile,consumerCategory,area,division,village,street}))
    setError('');setDupe('');setSaved(false)
  }
  const submit=()=>{
    const {name,description,issueAt,multiple,urgent,critical,photo,...fields}=form
    if(!name.trim()||!description.trim()||!fields.village.trim()||!fields.division.trim()){setError('Enter a subject, description, division and village.');return}
    if(!/^Consumer [•*]{2,}\d{2,4}$/i.test(fields.consumer.trim())||!/^[•*]{3,}\d{2,4}$/.test(fields.service)){setError('Use a masked sample alias and service number, such as Consumer ••123 and ••••4281.');return}
    if(fields.mobile&&!/^[•*]{4,}\d{2,4}$/.test(fields.mobile)){setError('Enter a masked contact, such as ••••••4821. Do not enter a real number.');return}
    const consumer=connections.find(item=>fields.connectionId?item.id===fields.connectionId&&item.area===fields.area&&safeService(item.service||'')===safeService(fields.service):false)
    const validated=consumer&&[consumer.division,consumer.village,consumer.street].every((value,i)=>word(value)===word([fields.division,fields.village,fields.street][i]))
    const {mobile,...shared}=fields
    const row:Entry={...shared,id:inboxId(),name:name.trim(),info:`${fields.village} · Service ${safeService(fields.service)}`,status:'New',date:asDate(),reported:asTime(),receivedAt:stamp(),issueAt,description:description.trim(),registeredAt:portal?'':stamp(),contactMasked:maskedContact(mobile),feeder:validated?consumer.feeder||'':'',transformer:validated?consumer.transformer||'':'',priority:critical?'Critical':urgent?'High':multiple?'Medium':'Routine',criticalService:critical?'1':'',multiple:multiple?'1':'',evidence:'Consumer report only. No independent field confirmation.',locationCheck:validated?'Matches demo connection record':consumer?'Location differs from the connection record':'No matching demo connection',photo}
    const existing=duplicate(row,complaints)
    if(existing){setError(`An open complaint has the same connection, issue time and description: ${existing.id}. No duplicate was created.`);setDupe(existing.id);return}
    create(row,portal?'Demo consumer submission received':'Complaint registered by Support')
    setDone(row)
  }
  if(done)return <section className={surface}><div className="rounded-2xl bg-sector-green p-4"><h2 className={title}>{portal?'Demo Submission Received':'Complaint Registered Successfully'}</h2><p className="mt-1 text-sm font-bold">{done.id} · {done.locationCheck}</p><p className="mt-1 text-sm">No consumer message has been sent.</p></div><div className="mt-3 flex flex-wrap gap-2"><button type="button" className={action} onClick={()=>open(done.id)}>Open complaint</button>{!portal&&<button className={button} type="button" onClick={()=>open(done.id,true)}>Prepare registration update</button>}<button className={button} type="button" onClick={()=>{setDone(null);setForm(defaults())}}>Enter another complaint</button></div></section>
  return <section className={surface}><h2 className={title}>{portal?'Register a consumer portal complaint':'Complaint intake form'}</h2><p className={help}>Use synthetic information only. Contact and service fields are masked. Photo evidence is not yet accepted by the backend.</p>
    <form className="mt-3 space-y-4" onSubmit={e=>{e.preventDefault();submit()}}>
      <fieldset className="grid gap-2.5 rounded-2xl bg-sector-ivory p-3 sm:grid-cols-2"><legend className="px-1 text-sm font-extrabold">Consumer details</legend>
        <label className="text-sm font-bold sm:col-span-2">Demo connection<select className={`${input} mt-1`} value={form.connectionId} onChange={e=>select(e.target.value)}><option value="">Enter masked details manually</option>{connections.map(item=><option key={item.id} value={item.id}>{item.name} · {safeService(item.service||'')} · {item.area}</option>)}</select></label>
        <Text label="Masked consumer name" value={form.consumer} change={v=>set('consumer',v)} placeholder="Consumer ••123" required/><Text label="Masked service number" value={form.service} change={v=>set('service',v)} placeholder="••••4281" required/><Text label="Registered mobile · masked" value={form.mobile} change={v=>set('mobile',v)} placeholder="••••••4821"/><label className="text-sm font-bold">Consumer category<select className={`${input} mt-1`} value={form.consumerCategory} onChange={e=>set('consumerCategory',e.target.value)}>{choice(consumerTypes)}</select></label>
      </fieldset>
      <fieldset className="grid gap-2.5 rounded-2xl bg-sector-ivory p-3 sm:grid-cols-2"><legend className="px-1 text-sm font-extrabold">Location</legend>
        <label className="text-sm font-bold">District<select className={`${input} mt-1`} value={form.area} onChange={e=>set('area',e.target.value)}>{choice(supportAreas)}</select></label>
        <Text label="Division" value={form.division} change={v=>set('division',v)} required/><Text label="Village" value={form.village} change={v=>set('village',v)} required/><Text label="Street / landmark" value={form.street} change={v=>set('street',v)}/><Text label="PIN code" value={form.pin} change={v=>set('pin',v)} pattern="[0-9]{6}"/><Text label="Public landmark pin reference (optional)" value={form.landmark} change={v=>set('landmark',v)}/>
      </fieldset>
      <fieldset className="grid gap-2.5 rounded-2xl bg-sector-ivory p-3 sm:grid-cols-2"><legend className="px-1 text-sm font-extrabold">Complaint details</legend>
        <label className="text-sm font-bold">Category<select className={`${input} mt-1`} value={form.category} onChange={e=>set('category',e.target.value)}>{choice(categories)}</select></label><label className="text-sm font-bold">Issue date and time (IST)<input type="datetime-local" required className={`${input} mt-1`} value={form.issueAt} onChange={e=>set('issueAt',e.target.value)}/></label>
        <label className="text-sm font-bold">Preferred language<select className={`${input} mt-1`} value={form.language} onChange={e=>set('language',e.target.value)}>{choice(languages)}</select></label><label className="text-sm font-bold">Intake channel<select className={`${input} mt-1`} value={form.channel} onChange={e=>set('channel',e.target.value)}>{choice(portal?channels.slice(1,3):channels)}</select></label>
        <div className="sm:col-span-2"><Text label="Complaint subject" value={form.name} change={v=>set('name',v)} required/></div>
        <label className="text-sm font-bold sm:col-span-2">Original description<textarea required rows={3} maxLength={1100} className={`${input} ${scripts} mt-1 py-2`} value={form.description} onChange={e=>set('description',e.target.value)}/></label>
        {([['multiple','Multiple consumers affected (reported)'],['urgent','Mark urgent'],['critical','Critical-service consumer']] as const).map(([key,label])=><label className="flex min-h-11 items-center gap-2 text-sm font-bold" key={key}><input type="checkbox" checked={form[key]} onChange={e=>set(key,e.target.checked)} className="size-4 accent-sector-charcoal"/>{label}</label>)}
        <label className="text-sm font-bold sm:col-span-2">Supporting photograph (optional)<input type="file" accept="image/jpeg,image/png,image/webp" className={`${input} mt-1 py-2`} onChange={e=>{const file=e.target.files?.[0];if(!file){set('photo','');return}if(file.size>3000000||!['image/jpeg','image/png','image/webp'].includes(file.type)){set('photo','');setError('Choose JPG, PNG or WebP under 3 MB.');e.currentTarget.value='';return}const reader=new FileReader();reader.onload=()=>set('photo',String(reader.result));reader.readAsDataURL(file)}}/>{form.photo&&<span className="mt-1 block">Photo attached for this session.</span>}</label>
      </fieldset>
      {error&&<div className="rounded-xl bg-sector-orange p-3 text-sm font-bold" role="alert">{error}{dupe&&<button type="button" className={`${button} ml-2`} onClick={()=>open(dupe)}>Open existing complaint</button>}</div>}
      {saved&&<p className="rounded-xl bg-sector-sky p-3 text-sm font-bold" role="status">Draft kept in this form only. Register it to add it to the shared inbox.</p>}
      <div className="flex flex-wrap gap-2"><button className={action} type="submit">{portal?'Submit demo complaint':'Register Complaint'}</button><button className={button} type="button" onClick={()=>setSaved(true)}>Save Complaint Draft</button><button className={button} type="reset" onClick={()=>{setForm(defaults());setSaved(false);setError('');setDupe('')}}>Clear Form</button></div>
    </form>
  </section>
}

function Text({label,value,change,required=false,placeholder,pattern}:{label:string;value:string;change:(v:string)=>void;required?:boolean;placeholder?:string;pattern?:string}) {
  return <label className="min-w-0 text-sm font-bold">{label}<input className={`${input} ${scripts} mt-1`} maxLength={120} required={required} placeholder={placeholder} pattern={pattern} value={value} onChange={e=>change(e.target.value)}/></label>
}

const templateKinds=['Registration','Forwarded to technical team','Field inspection requested','Inspection update','Verified resolution']
const templates:Record<string,string[]> = {
  English:['Your electricity complaint has been registered. Complaint ID: {id}.','Your complaint {id} has been forwarded to the technical team for review.','A field inspection has been requested for complaint {id}.','The technical team has updated complaint {id}.','Complaint {id} was reported resolved after technical verification. Please confirm if your supply is normal.'],
  Telugu:['మీ విద్యుత్ ఫిర్యాదు నమోదైంది. ఫిర్యాదు ఐడీ: {id}.','ఫిర్యాదు {id} సాంకేతిక బృందానికి పంపబడింది.','ఫిర్యాదు {id} కోసం క్షేత్ర తనిఖీ అభ్యర్థించబడింది.','సాంకేతిక బృందం ఫిర్యాదు {id} స్థితిని నవీకరించింది.','సాంకేతిక ధృవీకరణ తర్వాత ఫిర్యాదు {id} పరిష్కరించబడినట్లు నివేదించారు. విద్యుత్ సరఫరా సాధారణంగా ఉందో తెలియజేయండి.'],
  Hindi:['आपकी बिजली शिकायत दर्ज कर ली गई है। शिकायत आईडी: {id}।','शिकायत {id} तकनीकी दल को भेज दी गई है।','शिकायत {id} के लिए स्थल निरीक्षण का अनुरोध किया गया है।','तकनीकी दल ने शिकायत {id} की स्थिति अपडेट की है।','तकनीकी पुष्टि के बाद शिकायत {id} का समाधान बताया गया है। कृपया पुष्टि करें कि बिजली आपूर्ति सामान्य है।'],
  'Romanised Telugu':['Mee vidyut firyaadu namodu ayyindi. Firyaadu ID: {id}.','Firyaadu {id} saanketika brundaaniki pampabadindi.','Firyaadu {id} kosam field tanikhi abhyarthinchabadindi.','Saanketika brundam firyaadu {id} sthitini update chesindi.','Saanketika dhruveekarana tarvata firyaadu {id} parishkaramainattu nivedincharu. Sarafaraa maamoolugaa undo teliyajeyandi.'],
}
export function MessageComposer({row,hasInspection,save}:{row:Entry;hasInspection:boolean;save:(entry:Entry,message:string)=>void}) {
  const [lang,setLang]=useState(languages.includes(row.language)?row.language:'English')
  const [kind,setKind]=useState(0)
  const [text,setText]=useState('')
  const [editing,setEditing]=useState(false)
  const enabled=(n:number)=>n===0?!!row.registeredAt:n===1?!!row.assigned:n===4?verified(row):hasInspection
  const available=templateKinds.map((_,i)=>i).filter(enabled)
  const current=available.includes(kind)?kind:available[0]
  const generated=current==null?'':templates[lang][current].replace('{id}',row.id)
  const value=editing?text:generated
  const submit=(state:Message['state'])=>{
    if(!value.trim()||current==null||!enabled(current))return
    const item:Message={time:Date.now(),lang,kind:templateKinds[current],text:value.trim(),state}
    save({...row,draft:item.text,supportMessages:JSON.stringify([item,...messages(row)])},`${state==='Draft'?'Saved consumer draft':'Requested approval for consumer update'} · ${item.kind} · ${lang}`)
    setEditing(false)
  }
  return <div className="space-y-3"><p className={help}>Preview a fixed-language template, edit it, and queue it for approval. Nothing is sent, and resolution templates require recorded technical verification.</p>
    <div className="grid gap-2 sm:grid-cols-2"><label className="text-sm font-bold">Language<select className={`${input} mt-1`} value={lang} onChange={e=>{setLang(e.target.value);setEditing(false)}}>{choice(languages)}</select></label><label className="text-sm font-bold">Message template<select className={`${input} mt-1`} value={current??''} onChange={e=>{setKind(Number(e.target.value));setEditing(false)}}>{!available.length&&<option value="">No eligible template</option>}{available.map(i=><option key={i} value={i}>{templateKinds[i]}</option>)}</select></label></div>
    <label className="block text-sm font-bold">Message preview / editable draft<textarea rows={4} maxLength={800} lang={lang==='Telugu'?'te':lang==='Hindi'?'hi':'en'} disabled={current==null} className={`${input} ${scripts} mt-1 py-2`} value={value} onChange={e=>{setText(e.target.value);setEditing(true)}}/></label>
    <div className="flex flex-wrap gap-2"><button disabled={!value.trim()} className={`${button} disabled:cursor-not-allowed disabled:opacity-60`} type="button" onClick={()=>submit('Draft')}>Save draft</button><button disabled={!value.trim()} className={`${action} disabled:cursor-not-allowed disabled:opacity-60`} type="button" onClick={()=>submit('Awaiting approval')}>Submit for approval</button></div>
  </div>
}

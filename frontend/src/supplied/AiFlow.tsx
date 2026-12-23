type FlowResult = {
  route:string[]; evidence:{source_id:string}[]; staff_review_required?:boolean
  embedding?:{model:string;dimensions:number}|null
  provider_explanation?:{provider:string;text:string}|null
  gemini_explanation?:string|null; provider_error?:string|null
}

export default function AiFlow({result}:{result:FlowResult}) {
  const specialists=result.route.filter(value=>value!=='retrieval_only')
  const provider=result.provider_explanation?.provider||(result.gemini_explanation?'gemini':null)
  const steps=[
    ['Saved records','The selected asset or complaint sets the scope.'],
    ['Permission check','The server checks your account role and permitted tools.'],
    ['Shared evidence',`${result.evidence.length} cited passages${result.embedding?` · ${result.embedding.model}`:' · local search'}.`],
    ['Specialist checks',specialists.length?specialists.map(value=>value==='demand_network'?'Load and risk agent':'Complaint and field agent').join(' + '):'Rules retrieved directly; no specialist needed.'],
    ['Language explanation',provider?`${provider} explains selected aggregate findings. It cannot run tools or change the evidence.`:result.provider_error?'Cloud explanation unavailable. The local findings remain available.':'Local explanation. A cloud LLM is optional; no API key is needed.'],
    ['Staff review',result.staff_review_required===false?'Evidence ready to check. Operational actions still need staff approval.':'Conflicts, old rules and unverified observations need staff review.'],
  ]
  return <section id="ai-flow" aria-label="AI evidence flow" className="mt-4 rounded-2xl border border-white bg-[#edf1e8] p-4 text-[#27313b]"><div className="mb-3"><p className="text-xs font-extrabold uppercase tracking-widest">How this result was made</p><h3 className="mt-1 font-display text-xl">Records → evidence → agents → explanation → review</h3></div><ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{steps.map(([label,description],index)=><li className="rounded-xl bg-white p-3" key={label}><span className="inline-grid size-6 place-items-center rounded-full bg-[#b9dceb] text-xs font-extrabold">{index+1}</span><strong className="ml-2 text-sm">{label}</strong><p className="mt-2 text-xs leading-relaxed text-[#536257]">{description}</p></li>)}</ol><p className="mt-3 text-xs">New evidence starts another saved case version. Staff reviews of older versions are rejected. No switching, dispatch or public message is performed.</p></section>
}

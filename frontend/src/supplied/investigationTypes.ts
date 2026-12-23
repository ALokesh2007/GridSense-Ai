import type { WeatherPrediction } from './WeatherForecast'

export type Source = {source_id:string;title:string;version:string;effective_date:string;page_or_row?:string;kind:string;status?:string;trusted?:boolean;citation?:string}
export type Brief = {
  asset_id?:string
  network:{predicted_24h_peak_pct:number|null;typical_peak_pct:number|null;risk:string;peak_at?:string;uncertainty_points?:number|null;model_evaluation?:{model_mae_kva?:number;baseline_mae_kva?:number}}
  complaints:{report_count:number;unverified_count?:number;groups:{location:string;asset_id:string;reports:number}[];separate_other_feeder_refs:string[]}
  field:{evidence_id?:string;inspected_asset_id?:string;asset_conflict:boolean;verification:string;observation_count?:number}
  maintenance:{planned:{source:string;actual_coverage?:string[]}[];coverage_gaps:string[]}
  review_reasons:string[]
  recommended_actions:{order:number;draft:string;evidence_refs:string[]}[]
  communication_drafts?:Record<string,{draft:string;sent:boolean}|null>
  staff_review_required:boolean
}
export type InvestigationResult = {
  answer:string;route:string[];evidence:Source[];conflicts:string[];staff_review_required:boolean
  mode:string;retrieval_method?:string;embedding?:{model:string;dimensions:number}|null
  provider_explanation?:{provider:string;text:string}|null;provider_error?:string|null
  case_brief?:Brief|null;weather_forecast?:WeatherPrediction|null
  agent_results?:{agent:string;calculations:Record<string,unknown>[];predictions:Record<string,unknown>[];recommendations:string[];handoff?:{forecast_horizons?:{horizon:string;peak_load:number;unit:string;risk:string;utilization_pct:number;peak_at:string}[];summary?:{report_count:number;groups:{location:string;asset_id:string;reports:number}[]}}}[]
  handoff_trace?:{from:string;to:string}[]
  draft_update?:{draft:string;language:string;last_verified_at:string|null;source:string;evidence_refs:string[];sent:boolean}
  context?:{asset_id:string;complaint_id:string|null;checked_at:string;input_fingerprint:string;action:string}
}
export type LiveCase = {id:string;asset_id:string;generation:number;status:string;updated_at:string;review_decision:string|null;result:InvestigationResult|null}
export type AgentEvent = {sequence:number;at:string;kind:string;sender:string;recipient:string;payload:Record<string,unknown>}
export type Complaint = {id:string;type:string;village:string;asset:string;feeder:string;status:string;verification:string;created_at?:string}

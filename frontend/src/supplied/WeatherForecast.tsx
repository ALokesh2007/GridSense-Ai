export type WeatherPrediction = {
  status: string
  source?: string
  area?: string
  as_of?: string
  coverage?: string
  reason?: string
  method?: string
  observed_recent?: {date:string; temperature_max_c?:number; temperature_min_c?:number; rainfall_mm?:number}[]
  horizons?: {horizon:string; max_temperature_c:number|null; total_rainfall_mm:number|null}[]
  values?: {date:string; temperature_max_c_range?:[number,number]}[]
}

export default function WeatherForecast({prediction}: {prediction?:WeatherPrediction|null}) {
  if (!prediction) return null
  if (prediction.status !== 'available') {
    return <p className="sd-muted">Weather prediction unavailable. {prediction.reason}</p>
  }
  const latest = prediction.observed_recent?.at(-1)
  const range = prediction.values?.[0]?.temperature_max_c_range
  return <section aria-label="Synthetic weather prediction" className="mt-4 rounded-2xl border border-[#d7e4da] bg-white p-4">
    <h3 className="font-display text-xl">A1 · Weather details and prediction</h3>
    <p className="mt-1 text-sm">Historical simulation for {prediction.area}, following {prediction.as_of}. {prediction.coverage}</p>
    {latest && <p className="mt-2 text-sm">
      Last recorded high {latest.temperature_max_c ?? '—'}°C
      {latest.temperature_min_c !== undefined && ` · low ${latest.temperature_min_c}°C`}
      {latest.rainfall_mm !== undefined && ` · rainfall ${latest.rainfall_mm} mm`}
    </p>}
    <ul className="mt-3 grid gap-2 sm:grid-cols-3">
      {prediction.horizons?.map(item => <li key={item.horizon} className="rounded-lg bg-[#edf4ee] p-3 text-sm">
        <strong>{item.horizon}</strong>
        <p>Forecast high {item.max_temperature_c ?? '—'}°C</p>
        {item.total_rainfall_mm !== null && <p>Forecast rainfall {item.total_rainfall_mm} mm</p>}
      </li>)}
    </ul>
    {range && <p className="mt-2 text-sm">Next-day high range {range[0]}–{range[1]}°C</p>}
    <p className="mt-2 break-words text-xs text-muted">{prediction.method} Source {prediction.source}.</p>
  </section>
}

// Local demo helpers; no operation here performs a network action.
export const SERVER_ROLES = {
  admin: 'ADMIN',
  manager: 'MANAGER',
  engineer: 'ENGINEER',
  technician: 'FIELD_TECHNICIAN',
  support: 'CUSTOMER_SUPPORT_EXECUTIVE',
  consumer: 'CONSUMER',
}
export const ISSUE_CODES = {
  'Power cut': 'POWER_CUT',
  'Low voltage': 'LOW_VOLTAGE',
  'Meter issue': 'METER_ISSUE',
  'Equipment damage': 'DAMAGED_EQUIPMENT',
}
export function maintenancePayload(form) {
  const starts = Date.parse(form.starts),
    ends = Date.parse(form.ends)
  if (
    !form.asset.trim() ||
    !form.village.trim() ||
    !form.description.trim() ||
    !Number.isFinite(starts) ||
    !Number.isFinite(ends) ||
    starts <= Date.now() ||
    ends <= starts
  )
    throw new Error(
      'Enter the covered asset, village, reason, future start and later end.',
    )
  return {
    asset_id: form.asset.trim(),
    village: form.village.trim(),
    description: form.description.trim(),
    starts_at: new Date(starts).toISOString(),
    ends_at: new Date(ends).toISOString(),
  }
}
export function intakePayload(form) {
  if (
    !form.service.trim() ||
    !form.village.trim() ||
    !ISSUE_CODES[form.type] ||
    form.description.trim().length < 10 ||
    !Number.isFinite(Date.parse(form.reported))
  )
    throw new Error(
      'Service number, village, issue, report time and a description of 10+ characters are required.',
    )
  const reported = new Date(form.reported)
  if (+reported > Date.now())
    throw new Error('Report time cannot be in the future.')
  return {
    service_id: form.service.trim(),
    category: ISSUE_CODES[form.type],
    village: form.village.trim(),
    description: form.description.trim(),
    reported_at: reported.toISOString(),
    urgent: form.urgent,
    landmark: form.landmark.trim() || null,
    reported_feeder_id: form.feeder.trim() || null,
    reported_transformer_id: form.transformer.trim() || null,
  }
}
export function parseSample(text) {
  let value
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error('Use a valid JSON sample file.')
  }
  if (
    value?.simulated !== true ||
    !Array.isArray(value.assets) ||
    !Array.isArray(value.services) ||
    !Array.isArray(value.events) ||
    !Array.isArray(value.history)
  )
    throw new Error(
      'Expected synthetic sample: simulated=true, assets, services, events, history arrays.',
    )
  const ids = new Set(value.assets.map((x) => x?.asset_id))
  if (
    ids.has(undefined) ||
    ids.size !== value.assets.length ||
    value.assets.some(
      (x) =>
        !['feeder', 'transformer'].includes(x.kind) ||
        !Number.isFinite(x.rated_kva) ||
        x.rated_kva <= 0 ||
        (x.kind === 'transformer' && !ids.has(x.feeder_id)),
    )
  )
    throw new Error(
      'Asset IDs, parent feeder and positive capacity must be valid.',
    )
  if (
    value.services.some((x) => !ids.has(x.asset_id) || !ids.has(x.feeder_id)) ||
    value.history.some((x) => !ids.has(Array.isArray(x) ? x[0] : x.asset_id))
  )
    throw new Error('Unmapped service or history asset.')
  return {
    feeders: value.assets.filter((x) => x.kind === 'feeder').length,
    transformers: value.assets.filter((x) => x.kind === 'transformer').length,
    services: value.services.length,
    events: value.events.length,
    history: value.history.length,
  }
}
export function fileDraft(file) {
  if (
    !file ||
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 5 * 1024 * 1024 ||
    !file.size
  )
    throw new Error('Choose a nonempty JPG, PNG or WebP image, up to 5 MB.')
  return { name: file.name, size: file.size, type: file.type }
}
export function registerConflicts(ml, record) {
  const checks = [
    ['rated capacity (kVA)', ml.rated_kva, record.rated_kva],
    ['connected consumers', ml.connected_consumers, record.connected_consumers],
  ]
  if (ml.kind === 'transformer')
    checks.push(
      ['feeder', ml.feeder_id, record.parent_id],
      ['village', ml.village, record.village],
    )
  return checks
    .filter(([, a, b]) => a !== b)
    .map(
      ([name, a, b]) =>
        name +
        ': ML ' +
        String(a ?? 'unknown') +
        '; register ' +
        String(b ?? 'unknown'),
    )
}

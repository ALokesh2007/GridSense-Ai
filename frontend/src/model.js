export const ROLES = Object.freeze({
  admin: 'Administrator',
  manager: 'Operations manager',
  engineer: 'Network engineer',
  technician: 'Field technician',
  support: 'Customer support',
  consumer: 'Consumer',
})
export const PAGES = Object.freeze({
  admin: [
    'case',
    'overview',
    'network',
    'directory',
    'complaints',
    'field',
    'maintenance',
    'approvals',
    'assistant',
    'reports',
    'audit',
  ],
  manager: [
    'case',
    'overview',
    'network',
    'directory',
    'complaints',
    'field',
    'maintenance',
    'approvals',
    'assistant',
    'reports',
  ],
  engineer: [
    'overview',
    'network',
    'workplan',
    'maintenance',
    'assistant',
    'reports',
  ],
  technician: ['overview', 'field'],
  support: ['overview', 'complaints', 'directory', 'assistant'],
  consumer: ['overview', 'service', 'complaints'],
})
export const PAGE_NAMES = {
  overview: 'Overview',
  case: 'F-12 case center',
  network: 'Network & forecast',
  complaints: 'Complaints',
  field: 'Field operations',
  approvals: 'Review queue',
  assistant: 'AI evidence assistant',
  audit: 'System & audit',
  directory: 'People & services',
  maintenance: 'Maintenance plans',
  workplan: 'Inspection planning',
  service: 'My connection',
  reports: 'Reports & validation',
}
export const canAccess = (role, page) => Boolean(PAGES[role]?.includes(page))
export const isRole = (role) => Object.hasOwn(ROLES, role)
export const normalizeRole = (role) =>
  ({
    administrator: 'admin',
    operations_manager: 'manager',
    network_engineer: 'engineer',
    field_technician: 'technician',
    customer_support_executive: 'support',
    customer_support: 'support',
  })[String(role).toLowerCase()] || String(role).toLowerCase()
export const AI_ROLE = {
  admin: 'admin',
  manager: 'planner',
  engineer: 'operator',
  support: 'staff',
}
export const COMPLAINT_TYPES = [
  'Power cut',
  'Low voltage',
  'Meter issue',
  'Equipment damage',
]
export const riskLevel = (value) =>
  typeof value !== 'number' || !Number.isFinite(value)
    ? 'Unknown'
    : value >= 100
      ? 'High'
      : value >= 85
        ? 'Medium'
        : 'Low'
export const whatIf = (peak, demandChange) =>
  Number.isFinite(peak) && Number.isFinite(demandChange) && demandChange >= -100
    ? Math.round(peak * (1 + demandChange / 100) * 10) / 10
    : null
export function searchRecords(records, query, fields) {
  const term = query.trim().toLocaleLowerCase()
  return records.filter((item) =>
    fields.some((key) =>
      String(item[key] ?? '')
        .toLocaleLowerCase()
        .includes(term),
    ),
  )
}
export function groupingDecision(a, b) {
  const keys = ['village', 'asset', 'feeder']
  const mismatches = keys.filter((key) => a[key] && b[key] && a[key] !== b[key])
  if (mismatches.length)
    return {
      candidate: false,
      reason: 'Different ' + mismatches.join(', ') + '; keep separate',
    }
  if (keys.some((key) => !a[key] || !b[key]))
    return {
      candidate: false,
      reason: 'Missing asset or location evidence; keep separate',
    }
  if (a.id === b.id) return { candidate: false, reason: 'Same ticket' }
  if (!a.type || a.type !== b.type)
    return {
      candidate: false,
      reason: 'Different or unknown issue type; keep separate',
    }
  return {
    candidate: true,
    reason:
      'Matching village, transformer and feeder; review wording and field evidence',
  }
}
export const maskService = (value) =>
  typeof value === 'string' && value.length > 4
    ? '•••• ' + value.slice(-4)
    : 'Not provided'
export function freshness(
  timestamp,
  now = Date.now(),
  maxAge = 24 * 60 * 60 * 1000,
) {
  if (
    !timestamp ||
    !Number.isFinite(Date.parse(timestamp)) ||
    Date.parse(timestamp) > now
  )
    return 'Unknown freshness'
  return now - Date.parse(timestamp) > maxAge ? 'Stale' : 'Recent'
}
export function fmtTime(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Not verified'
  return new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}
export function complaintPayload(form) {
  const type = form.type
  const location = String(form.location || '').trim()
  const description = String(form.description || '').trim()
  if (
    !COMPLAINT_TYPES.includes(type) ||
    !location ||
    description.length < 10 ||
    description.length > 1000 ||
    location.length > 200
  )
    throw new Error(
      'Choose an issue, enter a location (up to 200 characters), and describe it in 10–1,000 characters.',
    )
  return { type, location, description }
}
export function validTicket(data) {
  if (
    !data ||
    typeof data.reference !== 'string' ||
    !data.reference.trim() ||
    typeof data.status !== 'string' ||
    !data.status.trim()
  )
    throw new Error(
      'The server did not return a ticket reference and status. Check complaint history before retrying.',
    )
  return data
}

export function authorisedConfirmation(record) {
  return Boolean(
    record?.verification === 'authorized_confirmed' &&
      typeof record.confirmation_source === 'string' &&
      record.confirmation_source.trim() &&
      record.verified_at &&
      Number.isFinite(Date.parse(record.verified_at)) &&
      Date.parse(record.verified_at) <= Date.now() &&
      freshness(record.verified_at) === 'Recent',
  )
}
export function complaintStatus(record) {
  const status = String(record?.status || 'Unknown')
  return /restor|outage.{0,20}confirm|confirm.{0,20}outage|supply normal|power back/i.test(
    status,
  ) && !authorisedConfirmation(record)
    ? 'Unverified — confirmation required'
    : status
}

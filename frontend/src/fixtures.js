const source = 'PS03 written scenario / synthetic demonstration'
export const fixtureMeta = {
  source,
  verified_at: null,
  verification: 'unverified',
  synthetic: true,
}
export const demoNetwork = [
  {
    id: 'F-12',
    name: 'Market district feeder',
    type: 'Feeder',
    consumers: 1850,
    transformer_count: 4,
    capacity_pct: 100,
    baseline_pct: 82,
    current_pct: null,
    risk: 'High',
    forecasts: [
      {
        horizon: '24h',
        peak_pct: 108,
        uncertainty_pct: 8,
        method: 'AI branch synthetic baseline',
      },
      {
        horizon: '7d',
        peak_pct: 101,
        uncertainty_pct: 8,
        method: 'AI branch synthetic baseline',
      },
      {
        horizon: '30d',
        peak_pct: 96,
        uncertainty_pct: 8,
        method: 'AI branch synthetic baseline',
      },
    ],
    factors: [
      'Next-evening predicted demand exceeds rated limit by 8 percentage points.',
      'T-04 has repeated high-load alerts.',
      '26 low-voltage reports across two villages; common cause unverified.',
    ],
    history: [72, 78, 81, 84, 86, 91, 94].map((value, index) => ({
      label: 'Sample ' + (index + 1),
      load_pct: value,
    })),
    ...fixtureMeta,
  },
  {
    id: 'T-04',
    name: 'Village A distribution transformer',
    type: 'Transformer',
    feeder: 'F-12',
    risk: 'Unknown',
    factors: [
      'Repeated high-load alerts',
      'Planned maintenance covers Village A only',
      'Rated capacity and measured load not supplied',
    ],
    forecasts: [],
    history: [],
    ...fixtureMeta,
  },
  {
    id: 'T-09',
    name: 'Village C transformer',
    type: 'Transformer',
    feeder: 'F-08',
    risk: 'Unknown',
    factors: ['Field note references this asset rather than T-04.'],
    forecasts: [],
    history: [],
    ...fixtureMeta,
  },
]
export const complaints = [
  {
    id: 'C-101',
    type: 'Low voltage',
    name: 'Masked consumer',
    service_last4: '0101',
    village: 'Village A',
    street: 'Market road',
    landmark: 'Market',
    asset: 'T-04',
    feeder: 'F-12',
    description: 'Low voltage near market',
    status: 'Pending confirmation',
    priority: 'High',
    ...fixtureMeta,
  },
  {
    id: 'C-102',
    type: 'Low voltage',
    name: 'Masked consumer',
    service_last4: '0102',
    village: 'Village A',
    street: 'Market road',
    landmark: 'Market',
    asset: 'T-04',
    feeder: 'F-12',
    description: 'కరెంట్ వోల్టేజ్ తక్కువ market',
    status: 'Pending confirmation',
    priority: 'High',
    ...fixtureMeta,
  },
  {
    id: 'C-103',
    type: 'Low voltage',
    name: 'Masked consumer',
    service_last4: '0103',
    village: 'Village C',
    street: 'Market road',
    landmark: 'Market',
    asset: 'T-09',
    feeder: 'F-08',
    description: 'Low voltage near market',
    status: 'Pending confirmation',
    priority: 'Medium',
    ...fixtureMeta,
  },
  {
    id: 'C-104',
    type: 'Low voltage',
    service_last4: '0104',
    village: 'Village A',
    street: 'Market road',
    landmark: 'Market',
    asset: 'T-04',
    feeder: 'F-12',
    description: 'market daggara voltage takkuva undi',
    status: 'Pending confirmation',
    priority: 'High',
    ...fixtureMeta,
  },
]
export const demoConsumer = {
  display_name: 'Demo consumer',
  service_last4: '0101',
  village: 'Village A',
}
export const tasks = [
  {
    id: 'INS-F12',
    title: 'Inspect T-04 and validate mapping',
    asset: 'T-04',
    location: 'Village A · Market',
    urgency: 'High',
    skills: 'Distribution transformer inspection',
    status: 'Proposed — not assigned',
    evidence:
      'Predicted F-12 overload, repeated T-04 alerts, low-voltage complaints. Field note names T-09 instead.',
    ...fixtureMeta,
  },
]
export const reviews = [
  {
    id: 'REV-F12',
    title: 'Proposed T-04 inspection',
    impact: '1,850 connected consumers on F-12 (affected count unknown)',
    status: 'Review required',
    evidence:
      '108% next-evening forecast vs 100% capacity, repeated T-04 alerts and contradictory field note',
    ...fixtureMeta,
  },
]
export const demoRolePermissions = [
  { function: 'Network forecasts and risk', admin: 'Full', manager: 'Review', engineer: 'Full', technician: 'Assigned', support: '—', consumer: '—' },
  { function: 'Complaint search', admin: 'Full', manager: 'Review', engineer: '—', technician: 'Related', support: 'Full', consumer: 'Own only' },
  { function: 'Field observations', admin: 'Full', manager: 'Review', engineer: 'Review', technician: 'Assigned', support: 'Request', consumer: '—' },
  { function: 'Approvals and drafts', admin: 'Full', manager: 'Full', engineer: 'Request', technician: '—', support: 'Request', consumer: '—' },
  { function: 'Users and audit', admin: 'Full', manager: '—', engineer: '—', technician: '—', support: '—', consumer: '—' },
]
export const draftMessage =
  'We are reviewing low-voltage reports near the market. The affected asset and service status have not been confirmed. Planned maintenance applies to Village A only. An authorised team must verify the field evidence before a restoration or outage update is issued.'

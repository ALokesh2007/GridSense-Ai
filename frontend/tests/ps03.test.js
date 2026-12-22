import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  canAccess,
  complaintStatus,
  groupingDecision,
  riskLevel,
  whatIf,
} from '../src/model.js'
import { complaints } from '../src/fixtures.js'
import {
  intakePayload,
  maintenancePayload,
  fileDraft,
  parseSample,
} from '../src/managementModel.js'
import { createApi } from '../src/api.js'
const registry = JSON.parse(
  readFileSync(new URL('../src/demoRegistry.json', import.meta.url)),
)
const base = {
  service: 'S-01-001',
  type: 'Low voltage',
  village: 'Village A',
  landmark: 'Market',
  feeder: 'F-12',
  transformer: 'T-04',
  description: 'Reported low voltage near market',
  reported: new Date(Date.now() - 60000).toISOString(),
  urgent: true,
}
const plan = {
  asset: 'T-04',
  village: 'Village A',
  description: 'Inspect planned scope',
  starts: new Date(Date.now() + 60000).toISOString(),
  ends: new Date(Date.now() + 120000).toISOString(),
}
test('dataset matches PS03 range and retains actual hourly count', () => {
  assert.equal(registry.assets.filter((a) => a.kind === 'feeder').length, 10)
  assert.equal(
    registry.assets.filter((a) => a.kind === 'transformer').length,
    24,
  )
  assert.equal(registry.services.length, 400)
  assert.equal(registry.events.length, 80)
  assert.equal(registry.history_count, 297840)
})
test('consumer cannot deep-link to staff management, reports, or maintenance', () => {
  for (const page of [
    'directory',
    'reports',
    'maintenance',
    'workplan',
    'audit',
    'assistant',
  ])
    assert.equal(canAccess('consumer', page), false)
})
test('engineer has dedicated workplan but cannot approve or edit user accounts', () => {
  assert.ok(canAccess('engineer', 'workplan'))
  assert.ok(!canAccess('engineer', 'directory'))
  assert.ok(!canAccess('engineer', 'approvals'))
})
test('support cannot access network administration or field roster', () => {
  assert.equal(canAccess('support', 'maintenance'), false)
  assert.equal(canAccess('support', 'field'), false)
})
test('three-language complaints are candidates only, differently mapped reports separate', () => {
  assert.ok(groupingDecision(complaints[0], complaints[1]).candidate)
  assert.ok(groupingDecision(complaints[0], complaints[3]).candidate)
  assert.ok(!groupingDecision(complaints[0], complaints[2]).candidate)
})
test('wrong feeder evidence blocks grouping', () =>
  assert.ok(
    !groupingDecision(complaints[0], { ...complaints[1], feeder: 'F-08' })
      .candidate,
  ))
test('duplicate ticket never merges itself', () =>
  assert.equal(groupingDecision(complaints[0], complaints[0]).candidate, false))
test('same location and different issue type stays separate', () =>
  assert.ok(
    !groupingDecision(complaints[0], { ...complaints[1], type: 'Meter issue' })
      .candidate,
  ))
test('stale restoration claim suppressed even with prior confirmation', () =>
  assert.match(
    complaintStatus({
      status: 'Restoration confirmed',
      verification: 'authorized_confirmed',
      confirmation_source: 'FE-1',
      verified_at: '2025-01-01T00:00:00Z',
    }),
    /Unverified/,
  ))
test('repair reported remains unverified status, not restoration', () =>
  assert.equal(
    complaintStatus({ status: 'Repair reported — unverified' }),
    'Repair reported — unverified',
  ))
test('urgent intake preserves claims for independent confirmation', () => {
  const data = intakePayload(base)
  assert.equal(data.urgent, true)
  assert.equal(data.reported_transformer_id, 'T-04')
  assert.equal(data.category, 'LOW_VOLTAGE')
  assert.equal(data.service_id, 'S-01-001')
})
test('future complaint and absent location rejected', () => {
  assert.throws(() =>
    intakePayload({
      ...base,
      reported: new Date(Date.now() + 60000).toISOString(),
    }),
  )
  assert.throws(() => intakePayload({ ...base, village: '' }))
})
test('maintenance creates only explicit covered village/asset timing', () => {
  assert.equal(maintenancePayload(plan).asset_id, 'T-04')
  assert.equal(maintenancePayload(plan).village, 'Village A')
  assert.throws(() => maintenancePayload({ ...plan, ends: plan.starts }))
})
test('photo draft rejects oversized and non-image files', () => {
  assert.equal(
    fileDraft({ name: 'synthetic.png', size: 100, type: 'image/png' }).size,
    100,
  )
  assert.throws(() =>
    fileDraft({ name: 'bad.txt', size: 100, type: 'text/plain' }),
  )
  assert.throws(() =>
    fileDraft({ name: 'large.jpg', size: 6000000, type: 'image/jpeg' }),
  )
})
test('sample import rejects unmarked records and unmapped assets', () => {
  const sample = {
    simulated: true,
    assets: registry.assets,
    services: registry.services,
    events: registry.events,
    history: [['T-04', 'date', 10]],
  }
  assert.equal(parseSample(JSON.stringify(sample)).services, 400)
  assert.throws(() =>
    parseSample(JSON.stringify({ ...sample, simulated: false })),
  )
  assert.throws(() =>
    parseSample(JSON.stringify({ ...sample, history: [['unknown']] })),
  )
})
test('demand changes impact forecast risk without performing operations', () => {
  assert.equal(riskLevel(whatIf(108, -10)), 'Medium')
  assert.equal(riskLevel(whatIf(108, 10)), 'High')
})
test('native account and work-plan requests use inspected endpoints and exact verbs', async () => {
  const calls = []
  const api = createApi({
    base: 'https://test.invalid',
    fetcher: async (url, options) => {
      calls.push({ url, ...options })
      return new Response('{}', { status: 200 })
    },
  })
  await api.createUser({
    username: 'demo',
    password: 'demo-password',
    role: 'CONSUMER',
    service_id: 'S-01-001',
  })
  await api.updateStaff('demo/engineer', { role: 'ENGINEER', active: false })
  await api.inspectionDraft('C-01')
  await api.staffComplaint(intakePayload(base))
  assert.equal(calls[0].url, 'https://test.invalid/api/operations/admin/users')
  assert.equal(calls[1].method, 'PATCH')
  assert.match(calls[1].url, /demo%2Fengineer$/)
  assert.deepEqual(JSON.parse(calls[2].body), { kind: 'INSPECTION' })
  assert.equal(calls[3].url, 'https://test.invalid/api/operations/complaints')
  assert.ok(calls.every((x) => x.credentials === 'include'))
})
test('conflicting operational capacity, location or topology is never combined with ML', async () => {
  const { registerConflicts } = await import('../src/managementModel.js')
  const ml = {
    kind: 'transformer',
    rated_kva: 225,
    connected_consumers: 462,
    feeder_id: 'F-12',
    village: 'Village A',
  }
  const record = {
    rated_kva: 225,
    connected_consumers: 462,
    parent_id: 'F-12',
    village: 'Village A',
  }
  assert.deepEqual(registerConflicts(ml, record), [])
  assert.equal(
    registerConflicts(ml, { ...record, rated_kva: 200, village: 'Village B' })
      .length,
    2,
  )
})

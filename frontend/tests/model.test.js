import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ROLES,
  PAGES,
  canAccess,
  normalizeRole,
  riskLevel,
  whatIf,
  groupingDecision,
  freshness,
  complaintPayload,
  validTicket,
  searchRecords,
} from '../src/model.js'
import { complaints, demoNetwork } from '../src/fixtures.js'
test('six roles have distinct module journeys; consumer never sees staff modules', () => {
  assert.equal(Object.keys(ROLES).length, 6)
  assert.equal(new Set(Object.values(PAGES).map((v) => v.join())).size, 6)
  assert.equal(canAccess('consumer', 'network'), false)
  assert.equal(canAccess('technician', 'approvals'), false)
  assert.equal(canAccess('support', 'audit'), false)
  assert.equal(canAccess('admin', 'audit'), true)
  assert.equal(canAccess('unknown', 'overview'), false)
  assert.equal(normalizeRole('FIELD_TECHNICIAN'), 'technician')
})
test('risk handles lower, at and above capacity without interpreting missing data', () => {
  assert.equal(riskLevel(82), 'Low')
  assert.equal(riskLevel(85), 'Medium')
  assert.equal(riskLevel(100), 'High')
  assert.equal(riskLevel(108), 'High')
  assert.equal(riskLevel(null), 'Unknown')
  assert.equal(riskLevel(NaN), 'Unknown')
})
test('sensitivity uses predicted peak, never fabricates missing forecast', () => {
  assert.equal(whatIf(108, 10), 118.8)
  assert.equal(whatIf(108, -10), 97.2)
  assert.equal(whatIf(undefined, 10), null)
  assert.equal(whatIf(108, -101), null)
})
test('F-12 includes all horizons and exact scenario boundaries', () => {
  const f = demoNetwork[0]
  assert.equal(f.consumers, 1850)
  assert.equal(f.transformer_count, 4)
  assert.equal(f.baseline_pct, 82)
  assert.equal(f.forecasts[0].peak_pct, 108)
  assert.deepEqual(
    f.forecasts.map((v) => v.horizon),
    ['24h', '7d', '30d'],
  )
  assert.equal(f.current_pct, null)
  assert.equal(f.verified_at, null)
  assert.equal(f.synthetic, true)
})
test('multilingual same-asset candidate is review-only; similar other asset kept separate', () => {
  assert.equal(groupingDecision(complaints[0], complaints[1]).candidate, true)
  assert.equal(groupingDecision(complaints[0], complaints[2]).candidate, false)
  assert.match(groupingDecision(complaints[0], complaints[2]).reason, /Different/)
  assert.equal(groupingDecision(complaints[0], { id: 'other' }).candidate, false)
  assert.equal(groupingDecision(complaints[0], complaints[0]).candidate, false)
})
test('search by masked service suffix, village and landmark', () => {
  const fields = ['service_last4', 'village', 'landmark']
  assert.equal(searchRecords(complaints, '0101', fields).length, 1)
  assert.equal(searchRecords(complaints, 'Village A', fields).length, 3)
  assert.equal(searchRecords(complaints, 'Village B', fields).length, 0)
  assert.equal(searchRecords(complaints, 'market', fields).length, 4)
  assert.equal(searchRecords(complaints, 'Village C', fields).length, 1)
})
test('missing, future, stale and recent evidence stays distinct', () => {
  const now = Date.parse('2026-12-22T12:00:00Z')
  assert.equal(freshness(null, now), 'Unknown freshness')
  assert.equal(freshness('2026-12-24', now), 'Unknown freshness')
  assert.equal(freshness('2026-12-20T10:00:00Z', now), 'Stale')
  assert.equal(freshness('2026-12-22T10:00:00Z', now), 'Recent')
})
test('complaint validation trims input, rejects invalid category and missing location', () => {
  assert.deepEqual(
    complaintPayload({
      type: 'Power cut',
      location: ' Market ',
      description: ' Power is unavailable. ',
    }),
    { type: 'Power cut', location: 'Market', description: 'Power is unavailable.' },
  )
  assert.throws(() =>
    complaintPayload({ type: 'Unknown', location: 'Market', description: 'Outage reported' }),
  )
  assert.throws(() => complaintPayload({ type: 'Power cut', location: '', description: 'Short' }))
  assert.throws(() => validTicket({ status: 'Submitted' }), /reference/)
  assert.equal(validTicket({ reference: 'C-123', status: 'Received' }).reference, 'C-123')
})
test('restoration/outage wording requires authorised source and valid verification timestamp', async () => {
  const { complaintStatus } = await import('../src/model.js')
  assert.equal(complaintStatus({ status: 'Supply restored' }), 'Unverified — confirmation required')
  assert.equal(
    complaintStatus({ status: 'Confirmed outage', verification: 'authorized_confirmed' }),
    'Unverified — confirmation required',
  )
  assert.equal(
    complaintStatus({
      status: 'Supply restored',
      verification: 'authorized_confirmed',
      confirmation_source: 'authorised inspection',
      verified_at: new Date().toISOString(),
    }),
    'Supply restored',
  )
  assert.equal(complaintStatus({ status: 'Pending confirmation' }), 'Pending confirmation')
})

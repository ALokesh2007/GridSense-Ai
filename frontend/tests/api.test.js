import test from 'node:test'
import assert from 'node:assert/strict'
import { createApi, recordsFrom, ApiError } from '../src/api.js'
function mock(returned, status = 200) {
  const calls = []
  const fetcher = async (url, options) => {
    calls.push({ url, ...options })
    return new Response(JSON.stringify(returned), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  return { calls, api: createApi({ base: 'https://example.test/', fetcher }) }
}
test('consumer requests mine without client-supplied identity', async () => {
  const { api, calls } = mock([])
  await api.complaints(true)
  assert.equal(calls[0].url, 'https://example.test/api/complaints/mine')
  assert.equal(calls[0].credentials, 'include')
})
test('support queries are encoded and fetched server-side', async () => {
  const { api, calls } = mock([])
  await api.complaints(false, undefined, 'Market & Village')
  assert.equal(calls[0].url, 'https://example.test/api/complaints?q=Market%20%26%20Village')
})
test('AI assistant maps role names to inspected contract and forbids consumer', async () => {
  const { api, calls } = mock({ answer: 'Evidence review' })
  await api.chat('Forecast F-12', 'engineer')
  assert.equal(calls[0].url, 'https://example.test/api/chat')
  assert.deepEqual(JSON.parse(calls[0].body), { question: 'Forecast F-12', role: 'operator' })
  assert.throws(() => api.chat('forecast', 'consumer'), /does not have assistant access/)
  assert.equal(calls.length, 1)
})
test('auth accepts only known server-authorised role and id', async () => {
  const good = mock({ role: 'field_technician', id: 'user-1' })
  assert.equal((await good.api.session()).role, 'technician')
  const bad = mock({ role: 'manager' })
  await assert.rejects(bad.api.session(), (e) => e.status === 403)
})
test('401, 403, 404 and backend failures are explicit; no fallback fixtures', async () => {
  for (const [status, match] of [
    [401, /Sign in/],
    [403, /Permission denied/],
    [404, /not available/],
    [500, /unavailable/],
  ]) {
    const { api } = mock({}, status)
    await assert.rejects(
      api.network(),
      (e) => e instanceof ApiError && e.status === status && match.test(e.message),
    )
  }
  const api = createApi({
    fetcher: async () => {
      throw new TypeError('network failure')
    },
  })
  await assert.rejects(api.network(), /connection unavailable/)
})
test('response must be JSON and collection must have supported shape', async () => {
  const api = createApi({ fetcher: async () => new Response('<html>not API</html>') })
  await assert.rejects(api.network(), /Unexpected server response/)
  assert.throws(() => recordsFrom({ error: 'unavailable' }), /unsupported/)
  assert.deepEqual(recordsFrom({ items: [{ id: 1 }] }), [{ id: 1 }])
})
test('ticket reference required, no optimistic success', async () => {
  const { api, calls } = mock({ reference: 'C-900', status: 'Received' })
  const input = {
    type: 'Low voltage',
    location: 'Village A',
    description: 'Low voltage observation',
  }
  assert.equal((await api.submitComplaint(input)).reference, 'C-900')
  assert.deepEqual(JSON.parse(calls[0].body), input)
  await assert.rejects(mock({ status: 'Received' }).api.submitComplaint(input), /reference/)
})
test('field note marked observation and paths encode asset/task identity', async () => {
  const { api, calls } = mock({ accepted: true })
  await api.note('task/a', 'Observed low voltage')
  assert.match(calls[0].url, /task%2Fa\/notes$/)
  assert.deepEqual(JSON.parse(calls[0].body), {
    note: 'Observed low voltage',
    verification: 'observation',
  })
})
test('authorized confirmation and priority APIs use explicit evidence fields', async () => {
  const { api, calls } = mock({ accepted: true })
  await api.taskPriority()
  await api.confirmTask('task/a', {
    state: 'confirmed_restoration',
    confirmation_source: 'authorized inspection',
    evidence_refs: ['FE-12'],
    evidence_verified: true,
  })
  await api.confirmComplaint('complaint/a', {
    state: 'confirmed_outage',
    confirmation_source: 'authorized inspection',
    evidence_refs: ['FE-12'],
    evidence_verified: true,
  })
  assert.equal(calls[0].url, 'https://example.test/api/field/tasks/priority')
  assert.match(calls[1].url, /task%2Fa\/confirmation$/)
  assert.match(calls[2].url, /complaint%2Fa\/confirmation$/)
  assert.equal(JSON.parse(calls[1].body).evidence_verified, true)
})

test('ML adapter uses read-only contracts and maps returned asset fields', async () => {
  const fetcher = async (url, options) => {
    if (url.endsWith('/api/ml/assets'))
      return new Response(
        JSON.stringify({
          assets: [
            { asset_id: 'F-12', kind: 'feeder', rated_kva: 1000, connected_consumers: 1850 },
          ],
          simulated: true,
        }),
      )
    return new Response(JSON.stringify({ ok: true, method: options.method }))
  }
  const api = createApi({ base: 'https://example.test', fetcher })
  const assets = await api.network()
  assert.equal(assets[0].id, 'F-12')
  assert.equal(assets[0].rated_kva, 1000)
  assert.equal(assets[0].synthetic, true)
  await api.mlForecast('F-12', '24h')
  await api.mlRisk('F-12', '7d')
  await api.mlHistory('T-04', 168)
  await api.mlEvaluation('F-12')
  await api.mlAnomalies('F-09')
  await api.mlMaintenance()
  await api.mlScenario()
  await api.mlWhatIf({ asset_id: 'F-12', horizon: '24h', demand_pct: 10 })
})

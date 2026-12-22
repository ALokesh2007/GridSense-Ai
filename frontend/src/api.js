import { AI_ROLE, normalizeRole, isRole, validTicket } from './model.js'
const configured = import.meta.env?.VITE_API_BASE || ''
export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}
export function createApi({
  base = configured,
  fetcher = globalThis.fetch,
} = {}) {
  const root = base.replace(/\/$/, '')
  async function request(path, { method = 'GET', body, signal } = {}) {
    const headers = { Accept: 'application/json' }
    if (body !== undefined && !(body instanceof FormData))
      headers['Content-Type'] = 'application/json'
    if (typeof document !== 'undefined' && !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) {
      const csrf = document.cookie
        .split('; ')
        .find((item) => item.startsWith('gridsense_csrf='))
        ?.split('=')[1]
      if (csrf) headers['X-CSRF-Token'] = decodeURIComponent(csrf)
    }
    let result
    try {
      result = await fetcher(root + path, {
        method,
        credentials: 'include',
        headers,
        body:
          body === undefined
            ? undefined
            : body instanceof FormData
              ? body
              : JSON.stringify(body),
        signal,
      })
    } catch (err) {
      if (err.name === 'AbortError') throw err
      throw new ApiError(
        'Backend connection unavailable. Check the service and API configuration.',
      )
    }
    if (!result.ok) {
      if (result.status === 401 && path !== '/api/auth/login' && typeof window !== 'undefined') {
        window.dispatchEvent(new Event('gridsense-session-expired'))
      }
      const msg =
        result.status === 401
          ? 'Sign in is required.'
          : result.status === 403
            ? 'Permission denied by the server.'
            : result.status === 404
              ? 'This integration endpoint is not available.'
              : result.status === 422
                ? 'The server rejected the submitted values.'
                : result.status >= 500
                  ? 'Backend service unavailable.'
                  : 'The request could not be completed.'
      const authError = ['/api/auth/login', '/api/auth/verify-email'].includes(path)
        ? await result.json().catch(() => null)
        : null
      throw new ApiError(typeof authError?.detail === 'string' ? authError.detail : msg, result.status)
    }
    if (result.status === 204) return null
    try {
      return await result.json()
    } catch {
      throw new ApiError(
        'Unexpected server response. Verify the API configuration.',
        result.status,
      )
    }
  }
  // These routes are implemented by the integrated FastAPI host.
  const id = (value) => encodeURIComponent(value)
  const session = async () => {
    const profile = await request('/api/auth/me')
    const role = normalizeRole(profile?.role)
    if (!profile || !isRole(role) || !profile.id)
      throw new ApiError(
        'A recognised server-authorised session is required.',
        403,
      )
    return { ...profile, role }
  }
  return {
    request,
    ml: (path, signal) => request('/api/ml/' + path, { signal }),
    whatIf: (body) => request('/api/ml/what-if', { method: 'POST', body }),
    session,
    login: async (credentials) => {
      const result = await request('/api/auth/login', { method: 'POST', body: credentials })
      return result?.verification_required ? result : session()
    },
    verifyEmail: async (challengeId, code) => {
      await request('/api/auth/verify-email', {
        method: 'POST', body: { challenge_id: challengeId, code },
      })
      return session()
    },
    logout: () => request('/api/auth/logout', { method: 'POST' }),
    network: async (signal) => {
      const data = await request('/api/ml/assets', { signal })
      if (!Array.isArray(data?.assets))
        throw new ApiError('ML assets response is missing assets.')
      return data.assets.map((asset) => ({
        ...asset,
        id: asset.asset_id,
        name: asset.village
          ? asset.village + ' distribution asset'
          : asset.asset_id + ' feeder',
        type: asset.kind === 'feeder' ? 'Feeder' : 'Transformer',
        feeder: asset.kind === 'feeder' ? undefined : asset.feeder_id,
        capacity_pct: 100,
        risk: 'Unknown',
        synthetic: data.simulated === true,
        source: 'ps03-synthetic-v1',
        verified_at: null,
      }))
    },
    mlForecast: (asset, horizon, signal) =>
      request(
        '/api/ml/forecast/' +
          encodeURIComponent(asset) +
          '?horizon=' +
          encodeURIComponent(horizon),
        { signal },
      ),
    mlRisk: (asset, horizon, signal) =>
      request(
        '/api/ml/risk/' +
          encodeURIComponent(asset) +
          '?horizon=' +
          encodeURIComponent(horizon),
        { signal },
      ),
    mlHistory: (asset, hours, signal) =>
      request(
        '/api/ml/history/' +
          encodeURIComponent(asset) +
          '?hours=' +
          encodeURIComponent(hours),
        { signal },
      ),
    mlEvaluation: (asset, signal) =>
      request('/api/ml/evaluation/' + encodeURIComponent(asset), { signal }),
    mlAnomalies: (asset, signal) =>
      request('/api/ml/anomalies/' + encodeURIComponent(asset), { signal }),
    mlMaintenance: (signal) =>
      request('/api/ml/maintenance-priority', { signal }),
    mlScenario: (signal) => request('/api/ml/scenario/f12', { signal }),
    mlWhatIf: (input, signal) =>
      request('/api/ml/what-if', { method: 'POST', body: input, signal }),
    complaints: (own, signal, query = '') =>
      request(
        own
          ? '/api/complaints/mine'
          : '/api/complaints' +
              (query ? '?q=' + encodeURIComponent(query) : ''),
        { signal },
      ),
    submitComplaint: async (form) =>
      validTicket(
        await request('/api/complaints', { method: 'POST', body: form }),
      ),
    tasks: (own, signal) =>
      request(own ? '/api/field/tasks/mine' : '/api/field/tasks', { signal }),
    note: (task, note) =>
      request('/api/field/tasks/' + id(task) + '/notes', {
        method: 'POST',
        body: { note, verification: 'observation' },
      }),
    taskStatus: (task, status) =>
      request('/api/field/tasks/' + id(task) + '/status', { method: 'POST', body: { status } }),
    taskPriority: (signal) => request('/api/field/tasks/priority', { signal }),
    fieldPlan: (signal) => request('/api/field/plan', { signal }),
    confirmTask: (task, confirmation) => request('/api/field/tasks/' + id(task) + '/confirmation', { method: 'POST', body: confirmation }),
    reviews: (signal) => request('/api/reviews', { signal }),
    review: (review, decision) =>
      request('/api/reviews/' + id(review) + '/decision', {
        method: 'POST',
        body: { decision },
      }),
    escalate: (complaint, draft) =>
      request('/api/complaints/' + id(complaint) + '/escalations', {
        method: 'POST',
        body: { draft },
      }),
    draftUpdate: (complaint, language) => request('/api/complaints/' + id(complaint) + '/draft-update?language=' + id(language)),
    confirmComplaint: (complaint, confirmation) => request('/api/complaints/' + id(complaint) + '/confirmation', { method: 'POST', body: confirmation }),
    audit: (signal) => request('/api/admin/audit', { signal }),
    users: (signal) => request('/api/admin/users', { signal }),
    opsUsers: (signal) => request('/api/operations/admin/users', { signal }),
    createUser: (body) =>
      request('/api/operations/admin/users', { method: 'POST', body }),
    updateStaff: (username, body) =>
      request('/api/operations/admin/users/' + id(username), {
        method: 'PATCH',
        body,
      }),
    config: (signal) => request('/api/operations/admin/config', { signal }),
    ownService: (signal) => request('/api/operations/services/me', { signal }),
    serviceDetail: (service, signal) =>
      request('/api/operations/services/' + id(service), { signal }),
    meterReadings: (service, signal) =>
      request('/api/operations/services/' + id(service) + '/meter-readings', {
        signal,
      }),
    crews: (signal) => request('/api/operations/crews', { signal }),
    jobs: (signal) => request('/api/operations/jobs', { signal }),
    workQueue: (signal) =>
      request('/api/operations/work-planning/queue', { signal }),
    operationalAssets: (signal) =>
      request('/api/operations/assets', { signal }),
    assetRecord: (asset, signal) =>
      request('/api/operations/assets/' + id(asset), { signal }),
    maintenance: (signal) => request('/api/operations/maintenance', { signal }),
    createMaintenance: (body) =>
      request('/api/operations/maintenance', { method: 'POST', body }),
    cancelMaintenance: (plan) =>
      request('/api/operations/maintenance/' + id(plan) + '/cancel', {
        method: 'POST',
      }),
    staffComplaint: (body) =>
      request('/api/operations/complaints', { method: 'POST', body }),
    scopedComplaint: (complaint, signal) =>
      request('/api/operations/complaints/' + id(complaint), { signal }),
    inspectionDraft: (complaint) =>
      request('/api/operations/complaints/' + id(complaint) + '/drafts', {
        method: 'POST',
        body: { kind: 'INSPECTION' },
      }),

    // These match feature/ai-rag-agents as inspected. Server session/RBAC still required for non-demo deployment.
    chat: (question, role, signal) => {
      if (!AI_ROLE[role])
        throw new ApiError('This role does not have assistant access.', 403)
      return request('/api/chat', {
        method: 'POST',
        body: { question, role: AI_ROLE[role] },
        signal,
      })
    },
    retrieval: (query, signal) =>
      request('/api/retrieval/search', {
        method: 'POST',
        body: { query, top_k: 5 },
        signal,
      }),
    upload: (file) => {
      const body = new FormData()
      body.append('file', file)
      return request('/api/documents/upload', { method: 'POST', body })
    },
  }
}
export const api = createApi()
export const recordsFrom = (data) => {
  const items = Array.isArray(data) ? data : data?.items
  if (
    !Array.isArray(items) ||
    items.some(
      (item) => !item || typeof item !== 'object' || Array.isArray(item),
    )
  )
    throw new ApiError('Server returned an unsupported record collection.')
  return items
}

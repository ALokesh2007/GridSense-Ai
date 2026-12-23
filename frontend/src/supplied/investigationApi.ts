export type Session = { id:string; role:string; masked_name?:string; username?:string }
export class ApiError extends Error {
  constructor(message:string, public status:number) { super(message) }
}
export async function investigationApi<T>(path:string, options:RequestInit = {}):Promise<T> {
  const headers = new Headers(options.headers)
  headers.set('Accept','application/json')
  if(options.body && !(options.body instanceof FormData)) headers.set('Content-Type','application/json')
  if(options.method && options.method!=='GET' && path!=='/api/auth/login') {
    headers.set('X-CSRF-Token',decodeURIComponent(document.cookie.split('; ').find(x=>x.startsWith('gridsense_csrf='))?.split('=')[1]||''))
  }
  const response = await fetch(path,{...options,headers,credentials:'include'})
  if(!response.ok) {
    const body = await response.json().catch(()=>({}))
    if(response.status===401 && !['/api/auth/login','/api/auth/me'].includes(path) && !options.signal?.aborted) window.dispatchEvent(new Event('gridsense-session-expired'))
    throw new ApiError(typeof body.detail==='string'?body.detail:'The request could not be completed. Try again.',response.status)
  }
  return response.status===204 ? undefined as T : response.json() as Promise<T>
}
export const dashboardFor:Record<string,string>={admin:'#admin',manager:'#manager',engineer:'#engineer',support:'#support',technician:'#field',consumer:'#consumer'}

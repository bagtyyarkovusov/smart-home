export const api = process.env.NEXT_PUBLIC_SMART_HOME_API || 'http://127.0.0.1:8160'

// A delayed save can fail after the same administrator has signed back in.
let sessionVersion = 0

export async function apiFetch(url, options = {}) {
  const version = sessionVersion
  const response = await fetch(url, {
    cache: 'no-store', credentials: 'include', signal: AbortSignal.timeout(10000), ...options,
  })
  if (response.ok && url === api + '/api/session' && ['POST','DELETE'].includes(options.method)) {
    sessionVersion += 1
  }
  if (response.status === 401 && version === sessionVersion) {
    window.dispatchEvent(new Event('haven-login'))
  }
  return response
}

export async function request(path, { body, ...options } = {}) {
  const response = await apiFetch(api + path, {
    ...options,
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json', ...options.headers },
      body: JSON.stringify(body),
    }),
  })
  const data = response.status === 204 ? null : await response.json()
  if (!response.ok) {
    const message = data?.detail || data?.error?.message
    throw Object.assign(new Error(typeof message === 'string' ? message : 'HTTP ' + response.status), { status: response.status })
  }
  return data
}

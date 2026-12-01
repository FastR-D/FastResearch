export type Health = {
  healthStatus: 'healthy' | 'degraded' | 'down' | 'unknown'
  httpStatus: number
  latencyMs: number
  healthError: '' | 'unreachable' | 'timeout' | 'invalid' | 'unavailable'
}

export const uncheckedHealth: Health = { healthStatus: 'unknown', httpStatus: 0, latencyMs: 0, healthError: '' }

export async function probeHealth(url: string, signal: AbortSignal): Promise<Health> {
  const started = performance.now()
  const timeout = AbortSignal.timeout(4000)
  const elapsed = () => Math.round(performance.now() - started)
  try {
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, timeout]),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
    })
    if (response.status !== 200) {
      return { healthStatus: 'down', httpStatus: response.status, latencyMs: elapsed(), healthError: 'unavailable' }
    }
    const body = await response.json().catch(() => undefined) as unknown
    if (body && typeof body === 'object' && 'ok' in body && body.ok === true) {
      return { healthStatus: 'healthy', httpStatus: response.status, latencyMs: elapsed(), healthError: '' }
    }
    return { healthStatus: 'degraded', httpStatus: response.status, latencyMs: elapsed(), healthError: 'invalid' }
  } catch {
    return { ...uncheckedHealth, latencyMs: elapsed(), healthError: timeout.aborted ? 'timeout' : 'unreachable' }
  }
}

import { AxiosError } from 'axios'
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  api,
  invalidateCsrf,
  onAuthenticationRequired,
} from '../../../services/api'
import { authApi } from './authApi'

const originalAdapter = api.defaults.adapter
function response(
  config: InternalAxiosRequestConfig,
  data: unknown,
  status = 200,
) {
  return { config, data, status, statusText: '', headers: {} }
}

describe('credentialed API and CSRF integration', () => {
  beforeEach(() => invalidateCsrf())
  afterEach(() => {
    api.defaults.adapter = originalAdapter
  })

  it('initializes CSRF, refreshes after login, and uses the new token for logout', async () => {
    let csrfCalls = 0
    const calls: InternalAxiosRequestConfig[] = []
    api.defaults.adapter = async (config) => {
      calls.push(config)
      if (config.url === 'auth/csrf/')
        return response(config, { csrfToken: `masked-${++csrfCalls}` })
      if (config.url === 'auth/login/')
        return response(config, { user: { id: 1, username: 'test' } })
      return response(config, { message: 'Logout successful.' })
    }
    await authApi.login({ username: 'test', password: 'test-only' })
    await authApi.logout()
    expect(calls.map((call) => call.url)).toEqual([
      'auth/csrf/',
      'auth/login/',
      'auth/csrf/',
      'auth/logout/',
    ])
    expect(calls[1].headers.get('X-CSRFToken')).toBe('masked-1')
    expect(calls[3].headers.get('X-CSRFToken')).toBe('masked-2')
    expect(calls.every((call) => call.withCredentials)).toBe(true)
    expect(api.defaults.baseURL).toBe('/api/')
    expect(window.localStorage.length).toBe(0)
    expect(window.sessionStorage.length).toBe(0)
  })

  it('shares concurrent current-user restoration requests', async () => {
    const adapter = vi
      .fn<AxiosAdapter>()
      .mockImplementation(async (config) =>
        response(config, { id: 1, username: 'test' }),
      )
    api.defaults.adapter = adapter
    await Promise.all([authApi.currentUser(), authApi.currentUser()])
    expect(adapter).toHaveBeenCalledTimes(1)
  })

  it('notifies only on missing authentication, not CSRF or permission denials, and never retries', async () => {
    let code = 'csrf_failed'
    const listener = vi.fn()
    const unsubscribe = onAuthenticationRequired(listener)
    const adapter = vi.fn<AxiosAdapter>().mockImplementation(async (config) => {
      throw new AxiosError(
        'Denied',
        undefined,
        config,
        undefined,
        response(config, { code }, 403),
      )
    })
    api.defaults.adapter = adapter
    try {
      await expect(api.get('auth/me/')).rejects.toBeInstanceOf(AxiosError)
      expect(listener).not.toHaveBeenCalled()
      code = 'permission_denied'
      await expect(api.get('auth/me/')).rejects.toBeInstanceOf(AxiosError)
      expect(listener).not.toHaveBeenCalled()
      code = 'authentication_required'
      await expect(api.get('auth/me/')).rejects.toBeInstanceOf(AxiosError)
      expect(listener).toHaveBeenCalledTimes(1)
      expect(adapter).toHaveBeenCalledTimes(3)
    } finally {
      unsubscribe()
    }
  })

  it('does not submit credentials when CSRF initialization is unavailable', async () => {
    const adapter = vi
      .fn<AxiosAdapter>()
      .mockRejectedValue(new AxiosError('Network failure'))
    api.defaults.adapter = adapter
    await expect(
      authApi.login({ username: 'test', password: 'test-only' }),
    ).rejects.toBeInstanceOf(AxiosError)
    expect(adapter).toHaveBeenCalledTimes(1)
    expect(adapter.mock.calls[0][0].url).toBe('auth/csrf/')
  })
})

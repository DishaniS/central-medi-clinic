import axios from 'axios'
import { env } from '../config/env'

export const api = axios.create({
  baseURL: env.apiBaseUrl.endsWith('/') ? env.apiBaseUrl : `${env.apiBaseUrl}/`,
  timeout: 5000,
  withCredentials: true,
  headers: { Accept: 'application/json' },
})

let csrfToken: string | undefined
let csrfRequest: Promise<string> | undefined
const authRequiredListeners = new Set<() => void>()

export function onAuthenticationRequired(listener: () => void) {
  authRequiredListeners.add(listener)
  return () => {
    authRequiredListeners.delete(listener)
  }
}

export function invalidateCsrf() {
  csrfToken = undefined
}

export async function ensureCsrf(): Promise<string> {
  if (csrfToken) return csrfToken
  if (!csrfRequest) {
    csrfRequest = api
      .get<{ csrfToken: string }>('auth/csrf/')
      .then(({ data }) => {
        if (typeof data?.csrfToken !== 'string' || !data.csrfToken) {
          throw new Error('Unable to initialize CSRF protection')
        }
        csrfToken = data.csrfToken
        return data.csrfToken
      })
      .finally(() => {
        csrfRequest = undefined
      })
  }
  return csrfRequest
}

api.interceptors.request.use(async (config) => {
  if (
    !['get', 'head', 'options'].includes(config.method?.toLowerCase() ?? 'get')
  ) {
    config.headers.set('X-CSRFToken', await ensureCsrf())
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error)) {
      const code = error.response?.data?.code
      if (code === 'csrf_failed') invalidateCsrf()
      if (
        error.response?.status === 401 ||
        code === 'authentication_required'
      ) {
        invalidateCsrf()
        authRequiredListeners.forEach((listener) => listener())
      }
    }
    return Promise.reject(error)
  },
)

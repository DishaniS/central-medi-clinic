import { api, ensureCsrf, invalidateCsrf } from '../../../services/api'
import type { Credentials, LoginResponse, User } from '../types/auth'

let currentRequest: Promise<User> | undefined

export const authApi = {
  currentUser() {
    // Share an in-flight restoration request, including React StrictMode mounts.
    currentRequest ??= api
      .get<User>('auth/me/')
      .then(({ data }) => data)
      .finally(() => {
        currentRequest = undefined
      })
    return currentRequest
  },
  async login(credentials: Credentials) {
    const { data } = await api.post<LoginResponse>('auth/login/', credentials)
    invalidateCsrf()
    // Login rotates Django's CSRF secret. A failed refresh leaves no stale token;
    // the next unsafe request must initialize it successfully before proceeding.
    await ensureCsrf().catch(() => undefined)
    return data.user
  },
  async logout() {
    await api.post('auth/logout/')
    invalidateCsrf()
  },
}

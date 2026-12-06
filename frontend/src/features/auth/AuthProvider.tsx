import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { onAuthenticationRequired } from '../../services/api'
import { AuthContext } from './AuthContext'
import { authApi } from './services/authApi'
import { isAuthenticationRequired } from './services/authErrors'
import type { AuthState, Credentials } from './types/auth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    status: 'loading',
    user: null,
  })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    authApi
      .currentUser()
      .then((user) => {
        if (active) setState({ status: 'authenticated', user })
      })
      .catch((error: unknown) => {
        if (active)
          setState({
            status: isAuthenticationRequired(error) ? 'anonymous' : 'error',
            user: null,
          })
      })
    return () => {
      active = false
    }
  }, [attempt])

  useEffect(
    () =>
      onAuthenticationRequired(() => {
        setState({ status: 'anonymous', user: null })
      }),
    [],
  )

  useEffect(() => {
    if (state.status !== 'authenticated') return
    const verify = () => {
      if (document.visibilityState !== 'visible') return
      authApi.currentUser().catch((error: unknown) => {
        // A network/CSRF/permission failure is not evidence of session expiry.
        if (isAuthenticationRequired(error))
          setState({ status: 'anonymous', user: null })
      })
    }
    window.addEventListener('focus', verify)
    document.addEventListener('visibilitychange', verify)
    const timer = window.setInterval(verify, 60_000)
    return () => {
      window.removeEventListener('focus', verify)
      document.removeEventListener('visibilitychange', verify)
      window.clearInterval(timer)
    }
  }, [state.status])

  async function login(credentials: Credentials) {
    const user = await authApi.login(credentials)
    setState({ status: 'authenticated', user })
  }

  async function logout() {
    // Clear protected content only after the server confirms invalidation.
    await authApi.logout()
    setState({ status: 'anonymous', user: null })
  }

  function retry() {
    setState({ status: 'loading', user: null })
    setAttempt((value) => value + 1)
  }

  return (
    <AuthContext.Provider value={{ state, login, logout, retry }}>
      {children}
    </AuthContext.Provider>
  )
}

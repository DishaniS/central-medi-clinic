import { useState } from 'react'
import { useAuth } from './useAuth'
import { authErrorMessage } from '../services/authErrors'

export function useSignOut() {
  const { logout } = useAuth()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function signOut() {
    if (pending) return
    setPending(true)
    setError('')
    try {
      await logout()
    } catch (failure: unknown) {
      setError(authErrorMessage(failure))
    } finally {
      setPending(false)
    }
  }
  return { pending, error, signOut }
}

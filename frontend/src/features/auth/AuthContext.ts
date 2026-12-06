import { createContext } from 'react'
import type { AuthState, Credentials } from './types/auth'

export interface AuthContextValue {
  state: AuthState
  login: (credentials: Credentials) => Promise<void>
  logout: () => Promise<void>
  retry: () => void
}

export const AuthContext = createContext<AuthContextValue | undefined>(
  undefined,
)

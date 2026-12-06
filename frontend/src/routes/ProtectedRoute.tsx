import { Navigate, Outlet } from 'react-router-dom'
import { AuthGate } from '../features/auth/components/AuthGate'
import { useAuth } from '../features/auth/hooks/useAuth'

export function ProtectedRoute() {
  const { state } = useAuth()
  if (state.status === 'loading' || state.status === 'error')
    return <AuthGate />
  return state.status === 'authenticated' ? (
    <Outlet />
  ) : (
    <Navigate to="/login" replace />
  )
}

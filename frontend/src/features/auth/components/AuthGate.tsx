import { useAuth } from '../hooks/useAuth'

export function AuthGate() {
  const { state, retry } = useAuth()
  return (
    <div className="mx-auto max-w-md px-6 py-24 text-center" role="status">
      <h1 className="text-xl font-semibold">Central Medi Clinic</h1>
      <p className="mt-4 text-slate-600">
        {state.status === 'error'
          ? 'Unable to verify your session. Check your connection.'
          : 'Checking your session…'}
      </p>
      {state.status === 'error' && (
        <button onClick={retry} className="auth-button mt-6">
          Try again
        </button>
      )}
    </div>
  )
}

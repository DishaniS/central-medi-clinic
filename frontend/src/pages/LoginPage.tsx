import { Navigate } from 'react-router-dom'
import logo from '../assets/clinic-logo.png'
import { AuthGate } from '../features/auth/components/AuthGate'
import { LoginForm } from '../features/auth/components/LoginForm'
import { useAuth } from '../features/auth/hooks/useAuth'

export function LoginPage() {
  const { state } = useAuth()
  if (state.status === 'loading' || state.status === 'error')
    return <AuthGate />
  if (state.status === 'authenticated') return <Navigate to="/" replace />
  return (
    <main className="flex min-h-screen items-center justify-center border-t-4 border-primary bg-app-bg px-5 py-10">
      <div className="w-full max-w-md">
        <header className="text-center">
          <img
            src={logo}
            alt="Central Medi Clinic logo"
            className="mx-auto w-28 rounded-xl"
          />
          <h1 className="mt-6 text-3xl font-bold tracking-tight text-ink">
            Central Medi Clinic
          </h1>
          <p className="mx-auto mt-3 max-w-xs text-sm leading-6 text-muted">
            Pharmaceutical Store &amp; Expiry Management System
          </p>
        </header>
        <section
          className="mt-8 rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8"
          aria-labelledby="login-title"
        >
          <h2 id="login-title" className="text-xl font-semibold text-ink">
            Sign in to your clinic
          </h2>
          <p className="mt-2 text-sm text-muted">
            Use the account provided by your administrator.
          </p>
          <LoginForm />
        </section>
        <p className="mt-6 text-center text-xs text-muted">
          Private access · Central Medi Clinic
        </p>
      </div>
    </main>
  )
}

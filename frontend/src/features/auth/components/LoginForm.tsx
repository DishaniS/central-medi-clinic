import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '../hooks/useAuth'
import { authErrorMessage } from '../services/authErrors'

export function LoginForm() {
  const { login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState<{
    username?: string
    password?: string
  }>({})
  const usernameInput = useRef<HTMLInputElement>(null)
  const passwordInput = useRef<HTMLInputElement>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const errors = {
      username: username.trim() ? undefined : 'Enter your username.',
      password: password ? undefined : 'Enter your password.',
    }
    setFields(errors)
    setError('')
    if (errors.username || errors.password) {
      ;(errors.username ? usernameInput : passwordInput).current?.focus()
      return
    }
    setPending(true)
    try {
      await login({ username: username.trim(), password })
    } catch (failure: unknown) {
      setError(authErrorMessage(failure))
      setPassword('')
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-8 space-y-6">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-danger"
        >
          {error}
        </div>
      )}
      <div>
        <label
          htmlFor="username"
          className="text-sm font-semibold text-slate-800"
        >
          Username
        </label>
        <input
          ref={usernameInput}
          id="username"
          name="username"
          autoComplete="username"
          required
          maxLength={150}
          className="auth-input mt-2"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          aria-invalid={Boolean(fields.username)}
          aria-describedby={fields.username ? 'username-error' : undefined}
        />
        {fields.username && (
          <p
            id="username-error"
            role="alert"
            className="mt-2 text-sm text-danger"
          >
            {fields.username}
          </p>
        )}
      </div>
      <div>
        <label
          htmlFor="password"
          className="text-sm font-semibold text-slate-800"
        >
          Password
        </label>
        <div className="relative mt-2">
          <input
            ref={passwordInput}
            id="password"
            name="password"
            autoComplete="current-password"
            required
            maxLength={4096}
            type={visible ? 'text' : 'password'}
            className="auth-input pr-20"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(fields.password)}
            aria-describedby={fields.password ? 'password-error' : undefined}
          />
          <button
            type="button"
            onClick={() => setVisible((value) => !value)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
            className="absolute inset-y-0 right-1 rounded-lg px-3 text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {visible ? 'Hide' : 'Show'}
          </button>
        </div>
        {fields.password && (
          <p
            id="password-error"
            role="alert"
            className="mt-2 text-sm text-danger"
          >
            {fields.password}
          </p>
        )}
      </div>
      <button
        type="submit"
        disabled={pending}
        className="auth-button w-full"
        aria-busy={pending}
      >
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  )
}

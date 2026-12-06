import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, AxiosHeaders } from 'axios'
import { StrictMode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../routes/router'
import { AuthProvider } from './AuthProvider'
import { authApi } from './services/authApi'
import { inventoryApi } from '../../features/inventory/services/inventoryApi'

vi.mock('./services/authApi', () => ({
  authApi: {
    currentUser: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
  },
}))
vi.mock('../../features/inventory/services/inventoryApi', () => ({
  inventoryApi: {
    getExpirySummary: vi.fn(),
    getExpiringSoonItems: vi.fn(),
    getExpiredItems: vi.fn(),
  },
}))
vi.mock('../../hooks/useHealthCheck', () => ({
  useHealthCheck: () => 'Connected',
}))

const user = { id: 1, username: 'test-pharmacist' }
function apiFailure(code: string, status = 403, detail = 'Request failed.') {
  return new AxiosError('Request failed', undefined, undefined, undefined, {
    status,
    data: { code, detail },
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
  })
}
function mount(path = '/', strict = false) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const app = (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  )
  render(strict ? <StrictMode>{app}</StrictMode> : app)
  return router
}
async function enterCredentials() {
  const keyboard = userEvent.setup()
  await keyboard.type(
    await screen.findByLabelText('Username'),
    'test-pharmacist',
  )
  await keyboard.type(
    screen.getByLabelText('Password', { exact: true }),
    'test-only-password',
  )
  return keyboard
}

describe('authentication routes and form', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(inventoryApi.getExpirySummary).mockResolvedValue({
      as_of_date: '2026-12-01',
      warning_months: 3,
      total_items: 0,
      normal_items: 0,
      expiring_soon_items: 0,
      expired_items: 0,
      expiring_today_items: 0,
    })
    vi.mocked(inventoryApi.getExpiringSoonItems).mockResolvedValue({
      count: 0,
      next: null,
      previous: null,
      results: [],
    })
    vi.mocked(inventoryApi.getExpiredItems).mockResolvedValue({
      count: 0,
      next: null,
      previous: null,
      results: [],
    })
    vi.mocked(authApi.currentUser).mockRejectedValue(
      apiFailure('authentication_required'),
    )
    vi.mocked(authApi.logout).mockResolvedValue(undefined)
  })

  it('hides protected content while authentication is loading', () => {
    vi.mocked(authApi.currentUser).mockReturnValue(new Promise(() => {}))
    mount()
    expect(screen.getByText('Checking your session…')).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Sign out' }),
    ).not.toBeInTheDocument()
  })

  it('redirects anonymous protected visits to login', async () => {
    const router = mount()
    expect(
      await screen.findByRole('heading', { name: 'Sign in to your clinic' }),
    ).toBeVisible()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('validates required fields before sending credentials', async () => {
    mount('/login')
    await userEvent.click(
      await screen.findByRole('button', { name: 'Sign in' }),
    )
    expect(screen.getByText('Enter your username.')).toBeVisible()
    expect(screen.getByText('Enter your password.')).toBeVisible()
    expect(authApi.login).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Username')).toHaveFocus()
  })

  it('supports showing and hiding the password', async () => {
    mount('/login')
    await userEvent.click(
      await screen.findByRole('button', { name: 'Show password' }),
    )
    expect(screen.getByLabelText('Password', { exact: true })).toHaveAttribute(
      'type',
      'text',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(screen.getByLabelText('Password', { exact: true })).toHaveAttribute(
      'type',
      'password',
    )
  })

  it('signs in and displays the protected username and health status', async () => {
    vi.mocked(authApi.login).mockResolvedValue(user)
    const router = mount('/login')
    const keyboard = await enterCredentials()
    await keyboard.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('test-pharmacist')).toBeVisible()
    expect(screen.getByText('Connected')).toBeVisible()
    expect(router.state.location.pathname).toBe('/')
    expect(authApi.login).toHaveBeenCalledWith({
      username: 'test-pharmacist',
      password: 'test-only-password',
    })
  })

  it('disables duplicate submissions while pending', async () => {
    vi.mocked(authApi.login).mockReturnValue(new Promise(() => {}))
    mount('/login')
    const keyboard = await enterCredentials()
    await keyboard.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByRole('button', { name: 'Signing in…' })).toBeDisabled()
    expect(authApi.login).toHaveBeenCalledTimes(1)
  })

  it.each([
    [
      apiFailure('invalid_credentials', 400, 'Invalid username or password.'),
      'Invalid username or password.',
    ],
    [
      apiFailure('rate_limited', 429),
      'Too many login attempts. Please wait 15 minutes before trying again.',
    ],
    [
      new AxiosError('Network error'),
      'Unable to connect. Check your connection and try again.',
    ],
    [
      apiFailure('csrf_failed'),
      'Your security token changed. Please try again.',
    ],
  ])(
    'displays an accessible authentication error',
    async (failure, message) => {
      vi.mocked(authApi.login).mockRejectedValue(failure)
      mount('/login')
      const keyboard = await enterCredentials()
      await keyboard.click(screen.getByRole('button', { name: 'Sign in' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(message)
      expect(screen.getByLabelText('Password', { exact: true })).toHaveValue('')
    },
  )

  it('restores an existing session on initial load', async () => {
    vi.mocked(authApi.currentUser).mockResolvedValue(user)
    mount()
    expect(await screen.findByText('test-pharmacist')).toBeVisible()
    expect(authApi.currentUser).toHaveBeenCalledTimes(1)
  })

  it('redirects authenticated login visits home', async () => {
    vi.mocked(authApi.currentUser).mockResolvedValue(user)
    const router = mount('/login')
    expect(await screen.findByText('test-pharmacist')).toBeVisible()
    expect(router.state.location.pathname).toBe('/')
  })

  it('logs out and browser back cannot reveal protected content', async () => {
    vi.mocked(authApi.currentUser).mockResolvedValue(user)
    const router = mount('/login')
    await userEvent.click(
      await screen.findByRole('button', { name: 'Open account menu' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeVisible()
    expect(authApi.logout).toHaveBeenCalledTimes(1)
    await act(() => router.navigate(-1))
    expect(
      screen.queryByRole('button', { name: 'Sign out' }),
    ).not.toBeInTheDocument()
  })

  it('keeps authenticated content and reports a failed logout', async () => {
    vi.mocked(authApi.currentUser).mockResolvedValue(user)
    vi.mocked(authApi.logout).mockRejectedValue(
      new AxiosError('Network failure'),
    )
    mount()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Open account menu' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unable to connect.',
    )
    expect(screen.getByText('test-pharmacist')).toBeVisible()
  })

  it('shows a recoverable error when initial session verification cannot connect', async () => {
    vi.mocked(authApi.currentUser)
      .mockRejectedValueOnce(new AxiosError('Network failure'))
      .mockResolvedValue(user)
    mount()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Try again' }),
    )
    expect(await screen.findByText('test-pharmacist')).toBeVisible()
  })

  it('detects an expired session on focus without mistaking permission failures for expiry', async () => {
    vi.mocked(authApi.currentUser)
      .mockResolvedValueOnce(user)
      .mockRejectedValueOnce(apiFailure('permission_denied'))
      .mockRejectedValueOnce(apiFailure('authentication_required'))
    mount()
    await screen.findByText('test-pharmacist')
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(screen.getByText('test-pharmacist')).toBeVisible()
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Sign in' })).toBeVisible(),
    )
  })
})

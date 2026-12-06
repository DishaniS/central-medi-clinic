import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../features/auth/AuthProvider'
import { authApi } from '../features/auth/services/authApi'
import { routes } from '../routes/router'
import { inventoryApi } from '../features/inventory/services/inventoryApi'

vi.mock('../features/auth/services/authApi', () => ({
  authApi: { currentUser: vi.fn(), login: vi.fn(), logout: vi.fn() },
}))
vi.mock('../features/inventory/services/inventoryApi', () => ({
  inventoryApi: {
    getCategories: vi.fn(),
    getExpirySummary: vi.fn(),
    getExpiringSoonItems: vi.fn(),
    getExpiredItems: vi.fn(),
    getItems: vi.fn(),
    getArchivedItems: vi.fn(),
    getItem: vi.fn(),
  },
}))
vi.mock('../hooks/useHealthCheck', () => ({
  useHealthCheck: () => 'Connected',
}))
const account = { id: 9, username: 'pharmacist.with.a.long.account.name' }
function mount(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}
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
  vi.mocked(inventoryApi.getCategories).mockResolvedValue([])
  const empty = { count: 0, next: null, previous: null, results: [] }
  vi.mocked(inventoryApi.getItems).mockResolvedValue(empty)
  vi.mocked(inventoryApi.getArchivedItems).mockResolvedValue(empty)
  vi.mocked(inventoryApi.getItem).mockReturnValue(new Promise(() => {}))
  vi.mocked(authApi.currentUser).mockResolvedValue(account)
  vi.mocked(authApi.logout).mockResolvedValue(undefined)
})

describe('authenticated application shell', () => {
  it('renders branding, actual identity, outlet, landmarks and skip link', async () => {
    mount()
    expect(
      await screen.findByRole('heading', { name: 'Dashboard', level: 1 }),
    ).toBeVisible()
    expect(screen.getAllByAltText('Central Medi Clinic logo')).toHaveLength(2)
    expect(screen.getByText(account.username)).toBeVisible()
    expect(screen.getByText('Connected')).toBeVisible()
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content')
    expect(
      screen.getByRole('link', { name: 'Skip to main content' }),
    ).toHaveAttribute('href', '#main-content')
  })
  it.each([
    ['/items', 'All Items'],
    ['/items/new', 'Add New Item'],
    ['/expiry-alerts', 'Expiry Alerts'],
    ['/items/archived', 'Archived Items'],
    ['/items/42/edit', 'Edit Item'],
    ['/unknown', 'Page not found'],
  ])('restores and protects direct route %s', async (path, title) => {
    mount(path)
    expect(
      await screen.findByRole('heading', { name: title, level: 1 }),
    ).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Open account menu' }),
    ).toBeVisible()
    expect(authApi.currentUser).toHaveBeenCalledOnce()
    expect(authApi.login).not.toHaveBeenCalled()
  })
  it('hides the entire shell until the session is verified', () => {
    vi.mocked(authApi.currentUser).mockReturnValue(new Promise(() => {}))
    mount('/items/new')
    expect(screen.getByText('Checking your session…')).toBeVisible()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Add New Item' }),
    ).not.toBeInTheDocument()
  })
  it('routes every nested anonymous visit to public login', async () => {
    const { AxiosError, AxiosHeaders } = await import('axios')
    vi.mocked(authApi.currentUser).mockRejectedValue(
      new AxiosError('Unauthenticated', undefined, undefined, undefined, {
        status: 403,
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { code: 'authentication_required' },
      }),
    )
    const router = mount('/items/42/edit')
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeVisible()
    expect(router.state.location.pathname).toBe('/login')
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
  it('navigates all primary destinations and only marks the correct section current', async () => {
    const router = mount()
    const nav = await screen.findByRole('navigation', {
      name: 'Primary navigation',
    })
    for (const [title, path] of [
      ['All Items', '/items'],
      ['Add New Item', '/items/new'],
      ['Expiry Alerts', '/expiry-alerts'],
      ['Archived Items', '/items/archived'],
      ['Dashboard', '/'],
    ]) {
      const link = within(nav).getByRole('link', { name: title })
      await userEvent.click(link)
      expect(
        screen.getByRole('heading', { level: 1, name: title }),
      ).toBeVisible()
      expect(router.state.location.pathname).toBe(path)
      expect(
        within(nav)
          .getAllByRole('link')
          .filter((item) => item.getAttribute('aria-current') === 'page'),
      ).toEqual([link])
    }
    await act(() => router.navigate('/items/42/edit'))
    expect(
      within(nav).getByRole('link', { name: 'All Items' }),
    ).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('main')).toHaveFocus()
  })
  it('opens the account dialog by keyboard, closes with Escape and restores focus', async () => {
    mount('/items')
    const keyboard = userEvent.setup()
    const trigger = await screen.findByRole('button', {
      name: 'Open account menu',
    })
    trigger.focus()
    await keyboard.keyboard('{Enter}')
    expect(screen.getByRole('dialog', { name: 'Account' })).toHaveTextContent(
      `Signed in as ${account.username}`,
    )
    expect(screen.getByRole('button', { name: 'Close account' })).toHaveFocus()
    await keyboard.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Sign out' })).toHaveFocus()
    await keyboard.tab()
    expect(screen.getByRole('button', { name: 'Close account' })).toHaveFocus()
    await keyboard.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
  it('opens More, closes it and navigates Archived Items without stale overlays', async () => {
    const router = mount('/items')
    const trigger = await screen.findByRole('button', {
      name: 'More navigation',
    })
    await userEvent.click(trigger)
    expect(screen.getByRole('dialog', { name: 'More' })).toBeVisible()
    await userEvent.keyboard('{Escape}')
    expect(trigger).toHaveFocus()
    await userEvent.click(trigger)
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('link', {
        name: 'Archived Items',
      }),
    )
    expect(
      screen.getByRole('heading', { level: 1, name: 'Archived Items' }),
    ).toBeVisible()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/items/archived')
    expect(
      screen.getByRole('button', { name: 'More navigation' }),
    ).toHaveAttribute('aria-current', 'page')
  })
  it('closes an account overlay after an external route change', async () => {
    const router = mount()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Open account menu' }),
    )
    await act(() => router.navigate('/items'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe('')
  })
  it('disables duplicate logout attempts through More', async () => {
    vi.mocked(authApi.logout).mockReturnValue(new Promise(() => {}))
    mount()
    await userEvent.click(
      await screen.findByRole('button', { name: 'More navigation' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    const pending = screen.getByRole('button', { name: 'Signing out…' })
    expect(pending).toBeDisabled()
    await userEvent.click(pending)
    expect(authApi.logout).toHaveBeenCalledOnce()
  })
  it('signs out through More using the existing auth service', async () => {
    mount()
    await userEvent.click(
      await screen.findByRole('button', { name: 'More navigation' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeVisible()
    expect(authApi.logout).toHaveBeenCalledOnce()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
})

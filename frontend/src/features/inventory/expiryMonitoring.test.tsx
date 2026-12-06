import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, AxiosHeaders } from 'axios'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../auth/AuthProvider'
import { authApi } from '../auth/services/authApi'
import { routes } from '../../routes/router'
import { inventoryApi } from './services/inventoryApi'
import type {
  ExpirySummary,
  PharmaceuticalItem,
  PharmaceuticalItemListResponse,
} from './types/inventory'
import {
  expiryQuery,
  expiryView,
  readExpiryListState,
} from './utils/expiryViewState'
import { inventoryReturnPath } from './utils/listState'

vi.mock('../auth/services/authApi', () => ({
  authApi: { currentUser: vi.fn(), login: vi.fn(), logout: vi.fn() },
}))
vi.mock('../../hooks/useHealthCheck', () => ({
  useHealthCheck: () => 'Connected',
}))
vi.mock('./services/inventoryApi', () => ({
  inventoryApi: {
    getCategories: vi.fn(),
    getItems: vi.fn(),
    getArchivedItems: vi.fn(),
    getItem: vi.fn(),
    createItem: vi.fn(),
    updateItem: vi.fn(),
    archiveItem: vi.fn(),
    restoreItem: vi.fn(),
    getExpirySummary: vi.fn(),
    getExpiringSoonItems: vi.fn(),
    getExpiredItems: vi.fn(),
  },
}))
const summary: ExpirySummary = {
  as_of_date: '2026-12-01',
  warning_months: 3,
  total_items: 6,
  normal_items: 2,
  expiring_soon_items: 3,
  expired_items: 1,
  expiring_today_items: 1,
}
const row: PharmaceuticalItem = {
  id: 42,
  category: 17,
  category_name: 'Tablets',
  brand_name: 'Bexitil 500',
  generic_name: 'Cefuroxime 500 mg',
  manufacturing_date: '2026-01-15',
  expiry_date: '2027-01-01',
  remaining_expiry_units: '10 boxes or 300 tablets',
  is_archived: false,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  record_version: '"test-version"',
  remaining_days: 31,
  warning_start_date: '2026-10-01',
  expiry_status: 'expiring_soon',
}
const today: PharmaceuticalItem = {
  ...row,
  id: 40,
  brand_name: 'Today item',
  expiry_date: '2026-12-01',
  remaining_days: 0,
}
const expired: PharmaceuticalItem = {
  ...row,
  id: 41,
  brand_name: 'Expired item',
  expiry_date: '2026-11-25',
  remaining_days: -6,
  expiry_status: 'expired',
}
const page = (
  results: PharmaceuticalItem[] = [row],
  count = results.length,
  next: string | null = null,
  previous: string | null = null,
): PharmaceuticalItemListResponse => ({ results, count, next, previous })
const emptySummary: ExpirySummary = {
  ...summary,
  total_items: 0,
  normal_items: 0,
  expiring_soon_items: 0,
  expired_items: 0,
  expiring_today_items: 0,
}
function failure(code: string, status = 403) {
  return new AxiosError('Request failed', undefined, undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { code },
  })
}
function mount(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}
const primary = () =>
  screen.getByRole('navigation', { name: 'Primary navigation' })
const indicator = () =>
  within(primary()).getByRole('link', { name: 'Expiry Alerts' })
async function readyDashboard() {
  return screen.findByRole(
    'link',
    { name: 'Total Items: 6 records' },
    { timeout: 3000 },
  )
}
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(authApi.currentUser).mockResolvedValue({
    id: 1,
    username: 'test-pharmacist',
  })
  vi.mocked(authApi.login).mockResolvedValue({
    id: 2,
    username: 'other-pharmacist',
  })
  vi.mocked(authApi.logout).mockResolvedValue(undefined)
  vi.mocked(inventoryApi.getExpirySummary).mockResolvedValue(summary)
  vi.mocked(inventoryApi.getExpiringSoonItems).mockResolvedValue(
    page([today, row], 3),
  )
  vi.mocked(inventoryApi.getExpiredItems).mockResolvedValue(page([expired]))
  vi.mocked(inventoryApi.getCategories).mockResolvedValue([
    { id: 17, name: 'Tablets', display_order: 2 },
  ])
  vi.mocked(inventoryApi.getItems).mockResolvedValue(page())
  vi.mocked(inventoryApi.getArchivedItems).mockResolvedValue(
    page([{ ...row, is_archived: true }]),
  )
  vi.mocked(inventoryApi.getItem).mockResolvedValue(row)
  vi.mocked(inventoryApi.createItem).mockResolvedValue(row)
  vi.mocked(inventoryApi.updateItem).mockResolvedValue(row)
  vi.mocked(inventoryApi.archiveItem).mockResolvedValue(undefined)
  vi.mocked(inventoryApi.restoreItem).mockResolvedValue(row)
})

describe('dashboard overview and previews', () => {
  it('uses authoritative summary counts and one request for the overview and both navigation indicators', async () => {
    mount()
    await readyDashboard()
    for (const [label, count] of [
      ['Total Items', 6],
      ['Normal Items', 2],
      ['Expiring Soon', 3],
      ['Expired Items', 1],
    ])
      expect(
        screen.getByRole('link', {
          name: `${label}: ${count} ${count === 1 ? 'record' : 'records'}`,
        }),
      ).toBeVisible()
    expect(indicator()).toHaveAccessibleDescription(
      '4 expiry attention records.',
    )
    expect(
      within(
        screen.getByRole('navigation', { name: 'Mobile navigation' }),
      ).getByRole('link', { name: 'Alerts' }),
    ).toHaveAccessibleDescription('4 expiry attention records.')
    expect(inventoryApi.getExpirySummary).toHaveBeenCalledOnce()
    expect(
      within(screen.getByRole('region', { name: 'Expiry overview' })).getByText(
        '2026/12/01',
      ),
    ).toBeVisible()
    expect(screen.getByText('Connected')).toBeVisible()
    expect(screen.getByText('test-pharmacist')).toBeVisible()
    expect(screen.queryByText(/under development/i)).not.toBeInTheDocument()
  })
  it.each([
    ['Total Items: 6 records', '/items', ''],
    ['Normal Items: 2 records', '/items', '?expiry_status=normal'],
    ['Expiring Soon: 3 records', '/expiry-alerts', '?view=soon'],
    ['Expired Items: 1 record', '/expiry-alerts', '?view=expired'],
  ])('navigates the %s summary card', async (name, path, search) => {
    const router = mount()
    await readyDashboard()
    await userEvent.click(screen.getByRole('link', { name }))
    expect(router.state.location.pathname).toBe(path)
    expect(router.state.location.search).toBe(search)
  })
  it.each([
    ['Add New Item', '/items/new'],
    ['View All Items', '/items'],
    ['View Expiry Alerts', '/expiry-alerts'],
  ])('provides a working %s quick action', async (name, path) => {
    const router = mount()
    await readyDashboard()
    await userEvent.click(
      within(
        screen.getByRole('navigation', { name: 'Dashboard quick actions' }),
      ).getByRole('link', { name }),
    )
    expect(router.state.location.pathname).toBe(path)
  })
  it.each([
    [1, '1 item expires today.'],
    [3, '3 items expire today.'],
  ])('shows a precise today warning for count %i', async (count, message) => {
    vi.mocked(inventoryApi.getExpirySummary).mockResolvedValue({
      ...summary,
      expiring_today_items: count,
    })
    const router = mount()
    await readyDashboard()
    const notice = screen.getByRole('complementary', {
      name: 'Expiry today warning',
    })
    expect(notice).toHaveTextContent(message)
    await userEvent.click(within(notice).getByRole('link'))
    expect(router.state.location.search).toBe('?view=soon')
    expect(inventoryApi.getExpiringSoonItems).toHaveBeenCalledWith({
      page: 1,
      page_size: 20,
    })
    expect(inventoryApi.getExpiringSoonItems).not.toHaveBeenCalledWith(
      expect.objectContaining({ expiry_status: 'expires_today' }),
    )
  })
  it('hides a zero today warning, shows successful zeros and offers Add when active inventory is empty', async () => {
    vi.mocked(inventoryApi.getExpirySummary).mockResolvedValue(emptySummary)
    vi.mocked(inventoryApi.getExpiringSoonItems).mockResolvedValue(page([]))
    vi.mocked(inventoryApi.getExpiredItems).mockResolvedValue(page([]))
    mount()
    expect(
      await screen.findByRole('link', { name: 'Total Items: 0 records' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('complementary', { name: 'Expiry today warning' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Add your first item' }),
    ).toHaveAttribute('href', '/items/new')
    expect(
      await screen.findByRole('heading', { name: 'No near-expiry items' }),
    ).toBeVisible()
    expect(
      screen.getByRole('heading', { name: 'No expired items' }),
    ).toBeVisible()
    expect(indicator()).toHaveAccessibleDescription(
      '0 expiry attention records.',
    )
    expect(indicator().querySelector('.expiry-nav-count')).toBeNull()
  })
  it('keeps failed summary retrieval distinct from zero or empty inventory and provides a real retry', async () => {
    vi.mocked(inventoryApi.getExpirySummary).mockRejectedValueOnce(
      new Error('offline'),
    )
    mount()
    const overview = await screen.findByRole('region', {
      name: 'Expiry overview',
    })
    expect(
      await within(overview).findByRole('heading', {
        name: 'Unable to load expiry overview',
      }),
    ).toBeVisible()
    expect(
      screen.queryByRole('link', { name: /Total Items:/ }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'No inventory items yet' }),
    ).not.toBeInTheDocument()
    expect(indicator()).toHaveAccessibleDescription(
      'Expiry attention count unavailable.',
    )
    await userEvent.click(
      within(overview).getByRole('button', { name: 'Try again' }),
    )
    expect(await readyDashboard()).toBeVisible()
  })
  it('announces summary loading without fabricating counts', async () => {
    vi.mocked(inventoryApi.getExpirySummary).mockReturnValue(
      new Promise(() => {}),
    )
    mount()
    expect(await screen.findByText('Loading expiry overview…')).toBeVisible()
    expect(indicator()).toHaveAccessibleDescription(
      'Loading expiry attention count.',
    )
    expect(
      screen.queryByRole('link', { name: /Total Items:/ }),
    ).not.toBeInTheDocument()
  })
  it('requests bounded dedicated previews and preserves the backend order and full record values', async () => {
    mount()
    await readyDashboard()
    const soon = screen.getByRole('region', { name: 'Near-expiry priority' })
    await within(soon).findByRole('article', { name: 'Today item' })
    expect(
      within(soon)
        .getAllByRole('article')
        .map((e) => e.getAttribute('aria-label')),
    ).toEqual(['Today item', 'Bexitil 500'])
    expect(within(soon).getByText('Expires Today')).toBeVisible()
    expect(within(soon).getByText('2026/12/01')).toBeVisible()
    expect(within(soon).getAllByText('10 boxes or 300 tablets')).toHaveLength(2)
    expect(
      within(soon).queryByRole('article', { name: 'Expired item' }),
    ).not.toBeInTheDocument()
    const old = screen.getByRole('region', {
      name: 'Expired items — attention required',
    })
    expect(await within(old).findByText('Expired 6 days ago')).toBeVisible()
    expect(within(old).getByRole('article')).toHaveStyle({
      backgroundColor: '#B91C1C',
      color: '#FFFFFF',
    })
    expect(inventoryApi.getExpiringSoonItems).toHaveBeenCalledExactlyOnceWith({
      page: 1,
      page_size: 5,
    })
    expect(inventoryApi.getExpiredItems).toHaveBeenCalledExactlyOnceWith({
      page: 1,
      page_size: 5,
    })
    expect(inventoryApi.getItems).not.toHaveBeenCalled()
    expect(
      within(soon).getByRole('link', { name: 'View All Expiry Alerts' }),
    ).toHaveAttribute('href', '/expiry-alerts?view=soon')
    expect(
      within(old).getByRole('link', { name: 'View Expired Items' }),
    ).toHaveAttribute('href', '/expiry-alerts?view=expired')
  })
  it('never renders more than five preview records', async () => {
    const records = Array.from({ length: 5 }, (_, i) => ({
      ...row,
      id: i + 1,
      brand_name: `Preview ${i + 1}`,
    }))
    vi.mocked(inventoryApi.getExpiringSoonItems).mockResolvedValue(
      page(records, 40),
    )
    mount()
    await readyDashboard()
    const section = screen.getByRole('region', { name: 'Near-expiry priority' })
    expect(await within(section).findAllByRole('article')).toHaveLength(5)
    expect(
      within(section).getByText('Showing 5 of 40 records · Preview only'),
    ).toBeVisible()
  })
  it.each(['soon', 'expired'] as const)(
    'allows a partial %s preview failure without hiding independent successful sections',
    async (mode) => {
      vi.mocked(
        mode === 'soon'
          ? inventoryApi.getExpiringSoonItems
          : inventoryApi.getExpiredItems,
      ).mockRejectedValueOnce(new Error('offline'))
      mount()
      await readyDashboard()
      const section = screen.getByRole('region', {
        name:
          mode === 'soon'
            ? 'Near-expiry priority'
            : 'Expired items — attention required',
      })
      expect(await within(section).findByRole('alert')).toHaveTextContent(
        'Unable to connect',
      )
      const other = screen.getByRole('region', {
        name:
          mode === 'soon'
            ? 'Expired items — attention required'
            : 'Near-expiry priority',
      })
      expect(await within(other).findAllByRole('article')).not.toHaveLength(0)
      expect(
        screen.getByRole('link', { name: 'Total Items: 6 records' }),
      ).toBeVisible()
      await userEvent.click(
        within(section).getByRole('button', { name: 'Try again' }),
      )
      expect(await within(section).findAllByRole('article')).not.toHaveLength(0)
    },
  )
  it('refreshes all dashboard resources manually and deduplicates repeated focus reads', async () => {
    mount()
    await readyDashboard()
    await userEvent.click(
      screen.getByRole('button', { name: 'Refresh Dashboard' }),
    )
    await waitFor(() =>
      expect(inventoryApi.getExpirySummary).toHaveBeenCalledTimes(2),
    )
    expect(inventoryApi.getExpiringSoonItems).toHaveBeenCalledTimes(2)
    expect(inventoryApi.getExpiredItems).toHaveBeenCalledTimes(2)
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('focus'))
    })
    await waitFor(() =>
      expect(inventoryApi.getExpirySummary).toHaveBeenCalledTimes(3),
    )
    expect(inventoryApi.getExpiringSoonItems).toHaveBeenCalledTimes(3)
  })
  it('labels retained summary and indicator data after a transient refresh failure', async () => {
    mount()
    await readyDashboard()
    vi.mocked(inventoryApi.getExpirySummary).mockRejectedValueOnce(
      new Error('offline'),
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Refresh Dashboard' }),
    )
    expect(
      await screen.findByRole('heading', {
        name: 'Overview refresh failed — showing previously loaded counts',
      }),
    ).toBeVisible()
    expect(
      screen.getByRole('link', { name: 'Total Items: 6 records' }),
    ).toBeVisible()
    expect(indicator()).toHaveAccessibleDescription(
      'Previously loaded: 4 expiry attention records. Refresh failed.',
    )
  })
  it('caps large visible counts while preserving the exact accessible attention count', async () => {
    vi.mocked(inventoryApi.getExpirySummary).mockResolvedValue({
      ...summary,
      total_items: 110,
      expiring_soon_items: 100,
      expired_items: 8,
    })
    mount()
    expect(
      await screen.findByRole('link', { name: 'Total Items: 110 records' }),
    ).toBeVisible()
    expect(indicator()).toHaveAccessibleDescription(
      '108 expiry attention records.',
    )
    expect(indicator().querySelector('.expiry-nav-count')).toHaveTextContent(
      '99+',
    )
    expect(
      screen.getByRole('link', { name: 'Expired Items: 8 records' }),
    ).toBeVisible()
  })
})

describe('dedicated expiry list modes', () => {
  it.each([
    ['soon', 'getExpiringSoonItems', 'Today item'],
    ['expired', 'getExpiredItems', 'Expired item'],
  ] as const)(
    'uses the %s endpoint with reusable records/actions',
    async (mode, method, name) => {
      mount(`/expiry-alerts?view=${mode}`)
      const table = await screen.findByRole('table')
      expect(within(table).getByText(name)).toBeVisible()
      expect(inventoryApi[method]).toHaveBeenCalledExactlyOnceWith({
        page: 1,
        page_size: 20,
      })
      expect(
        screen.queryByLabelText('Expiry status filter'),
      ).not.toBeInTheDocument()
      expect(
        within(table).getByRole('link', { name: `Edit ${name}` }),
      ).toBeVisible()
      expect(
        within(table).getByRole('button', { name: `Archive ${name}` }),
      ).toBeVisible()
      expect(
        within(
          screen.getByRole('navigation', { name: 'Expiry alert views' }),
        ).getByRole('link', {
          name: mode === 'soon' ? 'Expiring Soon' : 'Expired',
        }),
      ).toHaveAttribute('aria-current', 'page')
    },
  )
  it.each(['today', 'unknown', ''])(
    'normalizes unsupported mode %s and strips conflicting status',
    async (view) => {
      const router = mount(`/expiry-alerts?view=${view}&expiry_status=normal`)
      await screen.findByRole('table')
      await waitFor(() =>
        expect(router.state.location.search).toBe('?view=soon'),
      )
      expect(inventoryApi.getExpiringSoonItems).toHaveBeenCalledWith({
        page: 1,
        page_size: 20,
      })
      expect(inventoryApi.getItems).not.toHaveBeenCalled()
    },
  )
  it('preserves allowed search/category/sort/size state when switching modes and resets the page', async () => {
    const router = mount(
      '/expiry-alerts?view=soon&search=cef&category=17&ordering=-brand_name&page=2&page_size=10&expiry_status=expired',
    )
    await screen.findByRole('table')
    expect(inventoryApi.getExpiringSoonItems).toHaveBeenCalledWith({
      search: 'cef',
      category: 17,
      ordering: '-brand_name',
      page: 2,
      page_size: 10,
    })
    await userEvent.click(
      within(
        screen.getByRole('navigation', { name: 'Expiry alert views' }),
      ).getByRole('link', { name: 'Expired' }),
    )
    await waitFor(() =>
      expect(inventoryApi.getExpiredItems).toHaveBeenCalledWith({
        search: 'cef',
        category: 17,
        ordering: '-brand_name',
        page: 1,
        page_size: 10,
      }),
    )
    expect(router.state.location.search).not.toContain('page=2')
    await act(() => router.navigate(-1))
    await waitFor(() =>
      expect(
        within(
          screen.getByRole('navigation', { name: 'Expiry alert views' }),
        ).getByRole('link', { name: 'Expiring Soon' }),
      ).toHaveAttribute('aria-current', 'page'),
    )
    expect(router.state.location.search).toContain('page=2')
    await act(() => router.navigate(1))
    await waitFor(() =>
      expect(router.state.location.search).toContain('view=expired'),
    )
  })
  it('combines debounced search, category, sort and pagination without a conflicting generic status', async () => {
    vi.mocked(inventoryApi.getExpiredItems).mockResolvedValue(
      page([expired], 30, '/api/items/expired/?page=2'),
    )
    mount('/expiry-alerts?view=expired')
    await screen.findByRole('table')
    await userEvent.type(screen.getByLabelText('Search inventory'), ' expired ')
    await waitFor(() =>
      expect(inventoryApi.getExpiredItems).toHaveBeenLastCalledWith({
        search: 'expired',
        page: 1,
        page_size: 20,
      }),
    )
    await userEvent.selectOptions(
      screen.getByLabelText('Category filter'),
      '17',
    )
    await userEvent.selectOptions(
      screen.getByLabelText('Sort items'),
      '-expiry_date',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() =>
      expect(inventoryApi.getExpiredItems).toHaveBeenLastCalledWith({
        search: 'expired',
        category: 17,
        ordering: '-expiry_date',
        page: 2,
        page_size: 20,
      }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Clear Filters' }))
    await waitFor(() =>
      expect(inventoryApi.getExpiredItems).toHaveBeenLastCalledWith({
        page: 1,
        page_size: 20,
      }),
    )
  })
  it.each(['soon', 'expired'] as const)(
    'shows confirmed empty %s mode and a retryable retrieval failure',
    async (mode) => {
      const method =
        mode === 'soon'
          ? inventoryApi.getExpiringSoonItems
          : inventoryApi.getExpiredItems
      vi.mocked(method)
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue(page([]))
      mount(`/expiry-alerts?view=${mode}`)
      expect(
        await screen.findByRole('heading', {
          name: 'Unable to load inventory',
        }),
      ).toBeVisible()
      expect(
        screen.queryByRole('heading', {
          name: mode === 'soon' ? 'No near-expiry items' : 'No expired items',
        }),
      ).not.toBeInTheDocument()
      await userEvent.click(
        within(
          screen
            .getByRole('heading', { name: 'Unable to load inventory' })
            .closest('section')!,
        ).getByRole('button', { name: 'Try again' }),
      )
      expect(
        await screen.findByRole('heading', {
          name: mode === 'soon' ? 'No near-expiry items' : 'No expired items',
        }),
      ).toBeVisible()
    },
  )
  it('returns from a confirmed edit to the same supported alert mode/query and refetches', async () => {
    const router = mount('/expiry-alerts?view=expired&search=expired')
    await userEvent.click(
      within(await screen.findByRole('table')).getByRole('link', {
        name: 'Edit Expired item',
      }),
    )
    await screen.findByRole('form')
    await userEvent.type(
      screen.getByLabelText(/^Remaining Expiry Units/),
      ' remaining',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    expect(
      await screen.findByText('Pharmaceutical item updated successfully.'),
    ).toBeVisible()
    expect(router.state.location.pathname).toBe('/expiry-alerts')
    expect(router.state.location.search).toBe('?search=expired&view=expired')
    expect(inventoryApi.getExpiredItems).toHaveBeenCalledTimes(2)
  })
  it('offers an identifying Archive confirmation and refreshes the dedicated list only on success', async () => {
    mount('/expiry-alerts?view=expired')
    await userEvent.click(
      within(await screen.findByRole('table')).getByRole('button', {
        name: 'Archive Expired item',
      }),
    )
    expect(screen.getByRole('dialog')).toHaveTextContent('Expired item')
    vi.mocked(inventoryApi.getExpiredItems).mockResolvedValue(page([]))
    await userEvent.click(screen.getByRole('button', { name: 'Archive item' }))
    expect(
      await screen.findByText('Pharmaceutical item archived successfully.'),
    ).toBeVisible()
    expect(
      await screen.findByRole('heading', { name: 'No expired items' }),
    ).toBeVisible()
    expect(inventoryApi.archiveItem).toHaveBeenCalledExactlyOnceWith(
      41,
      expired.record_version,
    )
    expect(inventoryApi.getExpirySummary).toHaveBeenCalledTimes(2)
  })
})

describe('shared summary mutation and session lifecycle', () => {
  it.each(['create', 'update', 'archive', 'restore'] as const)(
    'revalidates after confirmed %s instead of doing local count arithmetic',
    async (operation) => {
      const next =
        operation === 'archive' || operation === 'update'
          ? {
              ...summary,
              normal_items: operation === 'update' ? 3 : 2,
              total_items: operation === 'archive' ? 5 : 6,
              expiring_soon_items: 2,
            }
          : { ...summary, total_items: 7, expiring_soon_items: 4 }
      vi.mocked(inventoryApi.getExpirySummary)
        .mockResolvedValueOnce(summary)
        .mockResolvedValue(next)
      if (operation === 'create') {
        mount('/items/new')
        await screen.findByRole('form')
        await userEvent.selectOptions(screen.getByLabelText(/^Category/), '17')
        await userEvent.type(
          screen.getByLabelText(/^Brand Name/),
          'Bexitil 500',
        )
        await userEvent.type(
          screen.getByLabelText(/^Generic Name/),
          'Cefuroxime 500 mg',
        )
        fireEvent.change(screen.getByLabelText(/^Manufacturing Date/), {
          target: { value: '2026-01-15' },
        })
        fireEvent.change(screen.getByLabelText(/^Expiry Date/), {
          target: { value: '2027-01-01' },
        })
        await userEvent.type(
          screen.getByLabelText(/^Remaining Expiry Units/),
          '10 boxes or 300 tablets',
        )
        await userEvent.click(screen.getByRole('button', { name: 'Save Item' }))
      } else if (operation === 'update') {
        mount('/items/42/edit')
        await screen.findByRole('form')
        fireEvent.change(screen.getByLabelText(/^Expiry Date/), {
          target: { value: '2027-06-01' },
        })
        await userEvent.click(
          screen.getByRole('button', { name: 'Save Changes' }),
        )
      } else {
        mount(operation === 'archive' ? '/items' : '/items/archived')
        await userEvent.click(
          within(await screen.findByRole('table')).getByRole('button', {
            name: `${operation === 'archive' ? 'Archive' : 'Restore'} Bexitil 500`,
          }),
        )
        await userEvent.click(
          screen.getByRole('button', {
            name: operation === 'archive' ? 'Archive item' : 'Restore item',
          }),
        )
      }
      await waitFor(() =>
        expect(inventoryApi.getExpirySummary).toHaveBeenCalledTimes(2),
      )
      await waitFor(() =>
        expect(indicator()).toHaveAccessibleDescription(
          `${next.expiring_soon_items + next.expired_items} expiry attention records.`,
        ),
      )
    },
  )
  it.each(['archive', 'restore'] as const)(
    'does not invalidate counts for cancelled or failed %s',
    async (operation) => {
      vi.mocked(
        operation === 'archive'
          ? inventoryApi.archiveItem
          : inventoryApi.restoreItem,
      ).mockRejectedValue(new Error('offline'))
      mount(operation === 'archive' ? '/items' : '/items/archived')
      const name = `${operation === 'archive' ? 'Archive' : 'Restore'} Bexitil 500`
      await userEvent.click(
        within(await screen.findByRole('table')).getByRole('button', { name }),
      )
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(inventoryApi.getExpirySummary).toHaveBeenCalledOnce()
      await userEvent.click(
        within(screen.getByRole('table')).getByRole('button', { name }),
      )
      await userEvent.click(
        screen.getByRole('button', {
          name: operation === 'archive' ? 'Archive item' : 'Restore item',
        }),
      )
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Unable to connect',
      )
      expect(inventoryApi.getExpirySummary).toHaveBeenCalledOnce()
    },
  )
  it('queues a post-mutation summary behind an older in-flight summary read', async () => {
    let old!: (value: ExpirySummary) => void
    const next = { ...summary, total_items: 5, expiring_soon_items: 2 }
    vi.mocked(inventoryApi.getExpirySummary)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          old = resolve
        }),
      )
      .mockResolvedValue(next)
    mount('/items')
    await userEvent.click(
      within(await screen.findByRole('table')).getByRole('button', {
        name: 'Archive Bexitil 500',
      }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Archive item' }))
    await screen.findByText('Pharmaceutical item archived successfully.')
    await act(async () => old(summary))
    await waitFor(() =>
      expect(indicator()).toHaveAccessibleDescription(
        '3 expiry attention records.',
      ),
    )
    expect(inventoryApi.getExpirySummary).toHaveBeenCalledTimes(2)
  })
  it('clears shared counts on authentication loss without confusing permission errors for expiry', async () => {
    mount()
    await readyDashboard()
    vi.mocked(authApi.currentUser)
      .mockRejectedValueOnce(failure('permission_denied'))
      .mockRejectedValueOnce(failure('authentication_required'))
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(
      screen.getByRole('link', { name: 'Total Items: 6 records' }),
    ).toBeVisible()
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeVisible()
    expect(
      screen.queryByRole('link', { name: /Total Items:/ }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('navigation', { name: 'Primary navigation' }),
    ).not.toBeInTheDocument()
  })
  it('cannot expose an old user summary after logout and a different user signs in', async () => {
    let old!: (value: ExpirySummary) => void
    vi.mocked(inventoryApi.getExpirySummary)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          old = resolve
        }),
      )
      .mockResolvedValue({ ...emptySummary, total_items: 1, normal_items: 1 })
    mount()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Open account menu' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await screen.findByRole('button', { name: 'Sign in' })
    await userEvent.type(screen.getByLabelText('Username'), 'other-pharmacist')
    await userEvent.type(
      screen.getByLabelText('Password', { exact: true }),
      'unit-only',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(
      await screen.findByRole('link', { name: 'Total Items: 1 record' }),
    ).toBeVisible()
    await act(async () => old(summary))
    expect(
      screen.queryByRole('link', { name: 'Total Items: 6 records' }),
    ).not.toBeInTheDocument()
    expect(indicator()).toHaveAccessibleDescription(
      '0 expiry attention records.',
    )
    expect(inventoryApi.getExpirySummary).toHaveBeenCalledTimes(2)
  })
})

describe('expiry view URL helpers', () => {
  it('retains only allowlisted view/queries and removes conflicting status', () => {
    const input = new URLSearchParams(
      'view=today&expiry_status=expired&search=cef&page=2',
    )
    expect(expiryView(input)).toBe('soon')
    expect(
      expiryQuery(readExpiryListState(input), expiryView(input)).toString(),
    ).toBe('search=cef&page=2&view=soon')
  })
  it('restores an alert return path without allowing external navigation or today-only status', () => {
    expect(
      inventoryReturnPath(
        '/expiry-alerts?view=expired&expiry_status=normal&search=cef&page=2',
      ),
    ).toBe('/expiry-alerts?search=cef&page=2&view=expired')
    expect(inventoryReturnPath('//evil.example/expiry-alerts')).toBe('/items')
    expect(
      inventoryReturnPath(
        '/expiry-alerts?view=today&expiry_status=expires_today',
      ),
    ).toBe('/expiry-alerts?view=soon')
  })
})

describe('Phase 9 authenticated refresh integration', () => {
  it('does not start protected reads before verified authentication', async () => {
    vi.mocked(authApi.currentUser).mockReturnValue(new Promise(() => {}))
    mount()
    await act(async () => {
      await Promise.resolve()
    })
    expect(inventoryApi.getExpirySummary).not.toHaveBeenCalled()
    expect(inventoryApi.getItems).not.toHaveBeenCalled()
  })
  it('a coordinated focus cycle refreshes exactly the three mounted Dashboard resources', async () => {
    mount()
    await readyDashboard()
    vi.useFakeTimers()
    try {
      // Coordinator was created with real timers; remounting is tested separately.
      window.dispatchEvent(new Event('focus'))
      await act(async () => {
        await Promise.resolve()
      })
      expect(inventoryApi.getExpirySummary).toHaveBeenCalledTimes(2)
      expect(inventoryApi.getExpiringSoonItems).toHaveBeenCalledTimes(2)
      expect(inventoryApi.getExpiredItems).toHaveBeenCalledTimes(2)
      expect(inventoryApi.getItems).not.toHaveBeenCalled()
      expect(inventoryApi.getCategories).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
  it('preserves dirty form values and validation errors during coordinated refresh', async () => {
    mount('/items/42/edit')
    const brand = await screen.findByLabelText(/Brand Name/)
    fireEvent.change(brand, { target: { value: '' } })
    fireEvent.change(screen.getByLabelText(/Remaining Expiry Units/), {
      target: { value: 'unsaved 12 boxes' },
    })
    fireEvent.submit(
      screen.getByRole('form', { name: 'Edit pharmaceutical item' }),
    )
    const before = screen
      .getByLabelText(/Brand Name/)
      .getAttribute('aria-describedby')
    const { refreshInventory } = await import('./services/inventoryEvents')
    await act(async () => refreshInventory())
    expect(brand).toHaveValue('')
    expect(screen.getByLabelText(/Remaining Expiry Units/)).toHaveValue(
      'unsaved 12 boxes',
    )
    expect(brand).toHaveAttribute('aria-invalid', 'true')
    expect(brand).toHaveAttribute('aria-describedby', before)
    expect(inventoryApi.getItem).toHaveBeenCalledOnce()
    expect(inventoryApi.updateItem).not.toHaveBeenCalled()
    expect(inventoryApi.getExpirySummary).toHaveBeenCalledTimes(2)
  })
  it('preserves unsaved values when another session has archived the edited item', async () => {
    mount('/items/42/edit')
    const brand = await screen.findByLabelText(/Brand Name/)
    fireEvent.change(brand, { target: { value: 'My unsaved edit' } })
    vi.mocked(inventoryApi.updateItem).mockRejectedValue(
      failure('not_found', 404),
    )
    fireEvent.submit(
      screen.getByRole('form', { name: 'Edit pharmaceutical item' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'no longer available',
    )
    expect(brand).toHaveValue('My unsaved edit')
    expect(inventoryApi.updateItem).toHaveBeenCalledOnce()
    expect(inventoryApi.getExpirySummary).toHaveBeenCalledOnce()
  })
})

describe('Phase 10 conditional mutation review', () => {
  it('preserves unsaved values on stale save and requires explicit review before a new version is used', async () => {
    const latest = {
      ...row,
      brand_name: 'Other pharmacist brand',
      generic_name: 'Server generic',
      record_version: '"reviewed-v2"',
    }
    vi.mocked(inventoryApi.updateItem)
      .mockRejectedValueOnce(failure('record_conflict', 412))
      .mockResolvedValue(row)
    mount('/items/42/edit')
    const brand = await screen.findByLabelText(/Brand Name/)
    fireEvent.change(brand, { target: { value: 'My unsaved brand' } })
    fireEvent.submit(screen.getByRole('form'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Review the latest',
    )
    expect(brand).toHaveValue('My unsaved brand')
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled()
    expect(inventoryApi.updateItem).toHaveBeenCalledExactlyOnceWith(
      42,
      { brand_name: 'My unsaved brand' },
      row.record_version,
    )
    vi.mocked(inventoryApi.getItem).mockResolvedValue(latest)
    await userEvent.click(
      screen.getByRole('button', { name: 'Retrieve latest record' }),
    )
    await screen.findByRole('heading', { name: 'Latest server record' })
    expect(brand).toHaveValue('My unsaved brand')
    expect(inventoryApi.updateItem).toHaveBeenCalledOnce()
    await userEvent.click(
      screen.getByRole('button', {
        name: 'Keep my changes and use reviewed record',
      }),
    )
    expect(brand).toHaveValue('My unsaved brand')
    expect(screen.getByLabelText(/Generic Name/)).toHaveValue('Server generic')
    fireEvent.submit(screen.getByRole('form'))
    await screen.findByText('Pharmaceutical item updated successfully.')
    expect(inventoryApi.updateItem).toHaveBeenLastCalledWith(
      42,
      { brand_name: 'My unsaved brand' },
      latest.record_version,
    )
  })
  it('background refresh cannot silently upgrade the dirty form version', async () => {
    mount('/items/42/edit')
    const brand = await screen.findByLabelText(/Brand Name/)
    fireEvent.change(brand, { target: { value: 'Dirty original version' } })
    vi.mocked(inventoryApi.getItem).mockResolvedValue({
      ...row,
      record_version: '"unreviewed-new"',
    })
    const { refreshInventory } = await import('./services/inventoryEvents')
    await act(async () => refreshInventory(true))
    fireEvent.submit(screen.getByRole('form'))
    await screen.findByText('Pharmaceutical item updated successfully.')
    expect(inventoryApi.updateItem).toHaveBeenCalledWith(
      42,
      { brand_name: 'Dirty original version' },
      row.record_version,
    )
    expect(inventoryApi.getItem).toHaveBeenCalledOnce()
  })
  it('keeps input available when the latest record has become unavailable', async () => {
    mount('/items/42/edit')
    const brand = await screen.findByLabelText(/Brand Name/)
    fireEvent.change(brand, { target: { value: 'Keep this input' } })
    vi.mocked(inventoryApi.updateItem).mockRejectedValue(
      failure('record_conflict', 412),
    )
    fireEvent.submit(screen.getByRole('form'))
    await screen.findByRole('button', { name: 'Retrieve latest record' })
    vi.mocked(inventoryApi.getItem).mockRejectedValue(failure('not_found', 404))
    await userEvent.click(
      screen.getByRole('button', { name: 'Retrieve latest record' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'no longer available',
    )
    expect(brand).toHaveValue('Keep this input')
    expect(
      screen.queryByRole('button', {
        name: 'Keep my changes and use reviewed record',
      }),
    ).not.toBeInTheDocument()
    expect(inventoryApi.updateItem).toHaveBeenCalledOnce()
  })
  it.each(['archive', 'restore'] as const)(
    'requires current-record review after stale %s without unsafe replay',
    async (operation) => {
      const action =
        operation === 'archive'
          ? inventoryApi.archiveItem
          : inventoryApi.restoreItem
      vi.mocked(action).mockRejectedValue(failure('record_conflict', 412))
      mount(operation === 'archive' ? '/items' : '/items/archived')
      const title = operation === 'archive' ? 'Archive' : 'Restore'
      await userEvent.click(
        (
          await screen.findAllByRole('button', { name: `${title} Bexitil 500` })
        )[0],
      )
      await userEvent.click(
        screen.getByRole('button', { name: `${title} item` }),
      )
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Review the latest',
      )
      expect(
        screen.getByRole('button', { name: `${title} item` }),
      ).toBeDisabled()
      expect(action).toHaveBeenCalledOnce()
      expect(
        await screen.findByText(/Close this dialog and review/),
      ).toBeVisible()
      await waitFor(() =>
        expect(inventoryApi.getExpirySummary).toHaveBeenCalledTimes(2),
      )
    },
  )
  it('renders script-like inventory names as text without creating executable markup', async () => {
    const text = '<img src=x onerror="alert(1)"><script>alert(1)</script>'
    vi.mocked(inventoryApi.getExpiringSoonItems).mockResolvedValue(
      page([{ ...row, brand_name: text }]),
    )
    mount()
    await readyDashboard()
    const section = screen.getByRole('region', { name: 'Near-expiry priority' })
    expect(
      within(section).getByRole('heading', { name: text }),
    ).toHaveTextContent(text)
    expect(section.querySelector('script, img')).toBeNull()
  })
})

describe('Phase 10 filter reset race regression', () => {
  it('composes clear and a rapid category change without restoring old filters', async () => {
    const router = mount('/items?search=old&expiry_status=normal')
    const clear = await screen.findByRole('button', { name: 'Clear Filters' })
    await screen.findByRole('option', { name: 'Tablets' })
    const category = screen.getByLabelText('Category filter')
    await act(async () => {
      fireEvent.click(clear)
      fireEvent.change(category, { target: { value: '17' } })
    })
    await waitFor(() =>
      expect(router.state.location.search).toBe('?category=17'),
    )
    expect(inventoryApi.getItems).toHaveBeenLastCalledWith({
      category: 17,
      page: 1,
      page_size: 20,
    })
  })
})

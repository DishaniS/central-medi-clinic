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
  PharmaceuticalItem,
  PharmaceuticalItemListResponse,
} from './types/inventory'

vi.mock('../auth/services/authApi', () => ({
  authApi: { currentUser: vi.fn(), login: vi.fn(), logout: vi.fn() },
}))
vi.mock('../../hooks/useHealthCheck', () => ({
  useHealthCheck: () => 'Connected',
}))
vi.mock('./services/inventoryApi', () => ({
  inventoryApi: {
    getCategories: vi.fn(),
    getExpirySummary: vi.fn(),
    getExpiringSoonItems: vi.fn(),
    getExpiredItems: vi.fn(),
    getItems: vi.fn(),
    getArchivedItems: vi.fn(),
    getItem: vi.fn(),
    createItem: vi.fn(),
    updateItem: vi.fn(),
    archiveItem: vi.fn(),
    restoreItem: vi.fn(),
  },
}))
const categories = [
  { id: 17, name: 'Tablets', display_order: 2 },
  { id: 21, name: 'Syrup', display_order: 1 },
]
const item: PharmaceuticalItem = {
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
const page = (
  results: PharmaceuticalItem[] = [item],
  count = results.length,
  next: string | null = null,
  previous: string | null = null,
): PharmaceuticalItemListResponse => ({ results, count, next, previous })
function failure(
  status: number,
  errors?: Record<string, string[]>,
  code = status === 400 ? 'validation_error' : 'not_found',
) {
  return new AxiosError('Request failed', undefined, undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { code, errors },
  })
}
function mount(path = '/items', state?: object) {
  const router = createMemoryRouter(routes, {
    initialEntries: [
      {
        pathname: path.split('?')[0],
        search: path.includes('?') ? '?' + path.split('?')[1] : '',
        state,
      },
    ],
  })
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}
async function table() {
  return screen.findByRole('table')
}
async function fillForm() {
  await screen.findByRole('form')
  await userEvent.selectOptions(screen.getByLabelText(/^Category/), '17')
  await userEvent.type(screen.getByLabelText(/^Brand Name/), ' Bexitil 500 ')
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
  vi.mocked(authApi.currentUser).mockResolvedValue({
    id: 1,
    username: 'unit-pharmacist',
  })
  vi.mocked(authApi.logout).mockResolvedValue(undefined)
  vi.mocked(inventoryApi.getCategories).mockResolvedValue(categories)
  vi.mocked(inventoryApi.getItems).mockResolvedValue(page())
  vi.mocked(inventoryApi.getArchivedItems).mockResolvedValue(
    page([{ ...item, is_archived: true }]),
  )
  vi.mocked(inventoryApi.getItem).mockResolvedValue(item)
  vi.mocked(inventoryApi.createItem).mockResolvedValue(item)
  vi.mocked(inventoryApi.updateItem).mockResolvedValue(item)
  vi.mocked(inventoryApi.archiveItem).mockResolvedValue(undefined)
  vi.mocked(inventoryApi.restoreItem).mockResolvedValue({
    ...item,
    is_archived: false,
  })
})

describe('inventory records and server views', () => {
  it('does not move recovery forward if concurrent inserts make the requested page valid again', async () => {
    vi.mocked(inventoryApi.getItems)
      .mockRejectedValueOnce(failure(404))
      .mockResolvedValueOnce(page([item], 100))
      .mockResolvedValue(page([item], 100))
    const router = mount('/items?page=2')
    await table()
    expect(router.state.location.search).toBe('?page=2')
    expect(inventoryApi.getItems).toHaveBeenLastCalledWith({
      page: 2,
      page_size: 20,
    })
    expect(inventoryApi.getItems).toHaveBeenCalledTimes(3)
  })
  it('composes rapid filter changes before the next router render', async () => {
    mount()
    await table()
    act(() => {
      fireEvent.change(screen.getByLabelText('Category filter'), {
        target: { value: '17' },
      })
      fireEvent.change(screen.getByLabelText('Expiry status filter'), {
        target: { value: 'expired' },
      })
      fireEvent.change(screen.getByLabelText('Sort items'), {
        target: { value: '-brand_name' },
      })
    })
    await waitFor(() =>
      expect(inventoryApi.getItems).toHaveBeenLastCalledWith({
        category: 17,
        expiry_status: 'expired',
        ordering: '-brand_name',
        page: 1,
        page_size: 20,
      }),
    )
  })
  it('renders all six real response values, dates, counts and backend expiry without duplicate reads', async () => {
    mount()
    const grid = within(await table())
    for (const text of [
      'Bexitil 500',
      'Cefuroxime 500 mg',
      'Tablets',
      '2026/01/15',
      '2027/01/01',
      '10 boxes or 300 tablets',
      'Expiring Soon',
      '31 days remaining',
    ])
      expect(grid.getByText(text)).toBeVisible()
    expect(screen.getByText('1 matching record')).toBeVisible()
    expect(inventoryApi.getItems).toHaveBeenCalledTimes(1)
    expect(inventoryApi.getItems).toHaveBeenCalledWith({
      page: 1,
      page_size: 20,
    })
  })
  it.each([
    ['normal', 91, 'Normal', '#FFFFFF', '#111827'],
    ['expiring_soon', 10, 'Expiring Soon', '#FECACA', '#991B1B'],
    ['expired', -6, 'Expired', '#B91C1C', '#FFFFFF'],
    ['expiring_soon', 0, 'Expires Today', '#FECACA', '#991B1B'],
  ] as const)(
    'styles the entire %s/%i row and mobile card with readable status',
    async (expiry_status, remaining_days, label, backgroundColor, color) => {
      vi.mocked(inventoryApi.getItems).mockResolvedValue(
        page([{ ...item, expiry_status, remaining_days }]),
      )
      mount()
      const row = within(await table())
        .getByRole('rowheader')
        .closest('tr')!
      expect(row).toHaveStyle({ backgroundColor, color })
      expect(within(row).getByText(label)).toBeVisible()
      expect(
        screen.getByRole('article', { name: item.brand_name }),
      ).toHaveStyle({ backgroundColor, color })
    },
  )
  it('shows initial loading and retryable failure without fake data', async () => {
    vi.mocked(inventoryApi.getItems).mockRejectedValueOnce(new Error('offline'))
    mount()
    expect(
      await screen.findByRole('heading', { name: 'Unable to load inventory' }),
    ).toBeVisible()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await table()).toBeVisible()
  })
  it('displays pending retrieval', async () => {
    vi.mocked(inventoryApi.getItems).mockReturnValue(new Promise(() => {}))
    mount()
    expect(await screen.findByText('Loading inventory…')).toBeVisible()
  })
  it.each([
    ['/items', 'No inventory items yet'],
    ['/items?search=missing', 'No matching items'],
    ['/items/archived', 'No archived items'],
  ])('shows the appropriate empty state for %s', async (path, title) => {
    vi.mocked(inventoryApi.getItems).mockResolvedValue(page([]))
    vi.mocked(inventoryApi.getArchivedItems).mockResolvedValue(page([]))
    mount(path)
    expect(await screen.findByRole('heading', { name: title })).toBeVisible()
  })
  it('debounces trimmed search and combines filters while resetting page', async () => {
    const router = mount('/items?page=2')
    await table()
    const search = screen.getByLabelText('Search inventory')
    await userEvent.type(search, ' cef ')
    expect(inventoryApi.getItems).not.toHaveBeenCalledWith(
      expect.objectContaining({ search: 'cef' }),
    )
    await waitFor(() =>
      expect(inventoryApi.getItems).toHaveBeenLastCalledWith({
        search: 'cef',
        page: 1,
        page_size: 20,
      }),
    )
    await userEvent.selectOptions(
      screen.getByLabelText('Category filter'),
      '17',
    )
    await userEvent.selectOptions(
      screen.getByLabelText('Expiry status filter'),
      'expiring_soon',
    )
    await userEvent.selectOptions(
      screen.getByLabelText('Sort items'),
      '-brand_name',
    )
    await waitFor(() =>
      expect(inventoryApi.getItems).toHaveBeenLastCalledWith({
        search: 'cef',
        category: 17,
        expiry_status: 'expiring_soon',
        ordering: '-brand_name',
        page: 1,
        page_size: 20,
      }),
    )
    expect(router.state.location.search).toContain('search=cef')
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    await waitFor(() =>
      expect(inventoryApi.getItems).toHaveBeenLastCalledWith(
        expect.not.objectContaining({ search: 'cef' }),
      ),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Clear Filters' }))
    await waitFor(() =>
      expect(inventoryApi.getItems).toHaveBeenLastCalledWith({
        page: 1,
        page_size: 20,
      }),
    )
  })
  it('normalizes malformed URL settings before sending requests', async () => {
    const router = mount(
      '/items?category=bad&ordering=secret&page=-3&expiry_status=expires_today&page_size=999',
    )
    await table()
    expect(inventoryApi.getItems).toHaveBeenCalledWith({
      page: 1,
      page_size: 20,
    })
    await waitFor(() => expect(router.state.location.search).toBe(''))
  })
  it('preserves filter history when browser Back is used', async () => {
    const router = mount()
    await table()
    await userEvent.selectOptions(
      screen.getByLabelText('Expiry status filter'),
      'expired',
    )
    await waitFor(() =>
      expect(inventoryApi.getItems).toHaveBeenLastCalledWith(
        expect.objectContaining({ expiry_status: 'expired' }),
      ),
    )
    await act(() => router.navigate(-1))
    await waitFor(() =>
      expect(screen.getByLabelText('Expiry status filter')).toHaveValue(''),
    )
  })
  it('ignores an obsolete read that resolves after newer results', async () => {
    let old!: (value: PharmaceuticalItemListResponse) => void
    vi.mocked(inventoryApi.getItems)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          old = resolve
        }),
      )
      .mockResolvedValue(page([{ ...item, brand_name: 'New response' }]))
    mount()
    await screen.findByLabelText('Expiry status filter')
    await waitFor(() => expect(inventoryApi.getItems).toHaveBeenCalledOnce())
    await userEvent.selectOptions(
      screen.getByLabelText('Expiry status filter'),
      'expired',
    )
    await screen.findAllByText('New response')
    await act(async () =>
      old(page([{ ...item, brand_name: 'Obsolete response' }])),
    )
    expect(screen.queryByText('Obsolete response')).not.toBeInTheDocument()
  })
  it('retries category retrieval without blocking existing item display', async () => {
    vi.mocked(inventoryApi.getCategories).mockRejectedValueOnce(
      new Error('offline'),
    )
    mount()
    await table()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Retry categories' }),
    )
    await waitFor(() =>
      expect(screen.getByLabelText('Category filter')).toBeEnabled(),
    )
  })
  it('revalidates on focus, deduplicates pending reads and identifies refresh failures as stale', async () => {
    mount()
    await table()
    vi.mocked(inventoryApi.getItems).mockRejectedValueOnce(new Error('offline'))
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('focus'))
    })
    expect(
      await screen.findByRole('heading', { name: /Refresh failed/ }),
    ).toBeVisible()
    expect(inventoryApi.getItems).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('table')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: /Refresh failed/ }),
      ).not.toBeInTheDocument(),
    )
  })
  it('paginates using page numbers with retained filters and reports the item range', async () => {
    vi.mocked(inventoryApi.getItems)
      .mockResolvedValueOnce(page([item], 21, '/api/items/?page=2'))
      .mockResolvedValue(page([item], 21, null, '/api/items/?page=1'))
    mount('/items?search=cef')
    await table()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() =>
      expect(screen.getByText('21–21 of 21 items · Page 2 of 2')).toBeVisible(),
    )
    expect(inventoryApi.getItems).toHaveBeenLastCalledWith({
      search: 'cef',
      page: 2,
      page_size: 20,
    })
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Previous' }))
    await waitFor(() =>
      expect(inventoryApi.getItems).toHaveBeenLastCalledWith({
        search: 'cef',
        page: 1,
        page_size: 20,
      }),
    )
    await userEvent.selectOptions(screen.getByLabelText('Items per page'), '10')
    await waitFor(() =>
      expect(inventoryApi.getItems).toHaveBeenLastCalledWith({
        search: 'cef',
        page: 1,
        page_size: 10,
      }),
    )
  })
  it('recovers an invalid page to the nearest valid one and normalizes URL', async () => {
    vi.mocked(inventoryApi.getItems)
      .mockRejectedValueOnce(failure(404))
      .mockResolvedValueOnce(page([item], 45))
      .mockResolvedValue(page([item], 45, null, '/api/items/?page=2'))
    const router = mount('/items?page=99')
    await table()
    await waitFor(() => expect(router.state.location.search).toBe('?page=3'))
    expect(inventoryApi.getItems).toHaveBeenCalledWith({
      page: 1,
      page_size: 20,
    })
    expect(inventoryApi.getItems).toHaveBeenCalledWith({
      page: 3,
      page_size: 20,
    })
  })
  it('surfaces a second page race instead of retrying forever', async () => {
    vi.mocked(inventoryApi.getItems)
      .mockRejectedValue(failure(404))
      .mockRejectedValueOnce(failure(404))
      .mockResolvedValueOnce(page([item], 45))
    mount('/items?page=99')
    expect(
      await screen.findByRole('heading', { name: 'Unable to load inventory' }),
    ).toBeVisible()
    expect(inventoryApi.getItems).toHaveBeenCalledTimes(3)
  })
})

describe('archive and restore confirmations', () => {
  it('queues a post-mutation refresh behind an older focus read', async () => {
    let resolveFocus!: (value: PharmaceuticalItemListResponse) => void
    mount()
    await table()
    vi.mocked(inventoryApi.getItems)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFocus = resolve
        }),
      )
      .mockResolvedValue(page([]))
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    await userEvent.click(
      within(screen.getByRole('table')).getByRole('button', {
        name: 'Archive Bexitil 500',
      }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Archive item' }))
    await screen.findByText('Pharmaceutical item archived successfully.')
    await act(async () => resolveFocus(page()))
    expect(
      await screen.findByRole('heading', { name: 'No inventory items yet' }),
    ).toBeVisible()
    expect(inventoryApi.getItems).toHaveBeenCalledTimes(3)
  })
  it('identifies an archive, cancels safely, confirms once and refreshes after success', async () => {
    mount()
    await userEvent.click(
      within(await table()).getByRole('button', {
        name: 'Archive Bexitil 500',
      }),
    )
    const dialog = screen.getByRole('dialog', { name: 'Archive item' })
    expect(dialog).toHaveTextContent('Bexitil 500')
    expect(dialog).toHaveTextContent('2027/01/01')
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    )
    expect(inventoryApi.archiveItem).not.toHaveBeenCalled()
    await userEvent.click(
      within(await table()).getByRole('button', {
        name: 'Archive Bexitil 500',
      }),
    )
    vi.mocked(inventoryApi.getItems).mockResolvedValue(page([]))
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Archive item',
      }),
    )
    expect(
      await screen.findByText('Pharmaceutical item archived successfully.'),
    ).toBeVisible()
    expect(inventoryApi.archiveItem).toHaveBeenCalledExactlyOnceWith(
      42,
      item.record_version,
    )
    expect(
      await screen.findByRole('heading', { name: 'No inventory items yet' }),
    ).toBeVisible()
  })
  it('retains a failed archive and prevents duplicate pending requests or dismissal', async () => {
    let reject!: (error: Error) => void
    vi.mocked(inventoryApi.archiveItem).mockReturnValue(
      new Promise((_, fail) => {
        reject = fail
      }),
    )
    mount()
    await userEvent.click(
      within(await table()).getByRole('button', {
        name: 'Archive Bexitil 500',
      }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Archive item' }))
    expect(screen.getByRole('button', { name: 'Archiving…' })).toBeDisabled()
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeVisible()
    expect(inventoryApi.archiveItem).toHaveBeenCalledOnce()
    await act(async () => reject(new Error('offline')))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unable to connect',
    )
    expect(
      within(screen.getByRole('table')).getByText('Bexitil 500'),
    ).toBeVisible()
  })
  it('recovers after archiving the final record on a filtered last page', async () => {
    vi.mocked(inventoryApi.getItems)
      .mockResolvedValueOnce(page([item], 21, null, '/api/items/?page=1'))
      .mockRejectedValueOnce(failure(404))
      .mockResolvedValue(page([item], 20))
    const router = mount('/items?page=2&category=17')
    await userEvent.click(
      within(await table()).getByRole('button', {
        name: 'Archive Bexitil 500',
      }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Archive item' }))
    await waitFor(() =>
      expect(router.state.location.search).toBe('?category=17'),
    )
    expect(inventoryApi.getItems).toHaveBeenLastCalledWith({
      category: 17,
      page: 1,
      page_size: 20,
    })
  })
  it('loads archived records with server filters, marks Archived and only offers Restore', async () => {
    mount('/items/archived?search=cef&expiry_status=expired')
    const grid = within(await table())
    expect(grid.getByText('Archived')).toBeVisible()
    expect(grid.queryByRole('link', { name: /Edit/ })).not.toBeInTheDocument()
    expect(
      grid.queryByRole('button', { name: /Archive Bexitil/ }),
    ).not.toBeInTheDocument()
    expect(inventoryApi.getArchivedItems).toHaveBeenCalledWith({
      search: 'cef',
      expiry_status: 'expired',
      page: 1,
      page_size: 20,
    })
    await userEvent.click(
      grid.getByRole('button', { name: 'Restore Bexitil 500' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(inventoryApi.restoreItem).not.toHaveBeenCalled()
    await userEvent.click(
      grid.getByRole('button', { name: 'Restore Bexitil 500' }),
    )
    vi.mocked(inventoryApi.getArchivedItems).mockResolvedValue(page([]))
    await userEvent.click(screen.getByRole('button', { name: 'Restore item' }))
    expect(
      await screen.findByText('Pharmaceutical item restored successfully.'),
    ).toBeVisible()
    expect(inventoryApi.restoreItem).toHaveBeenCalledExactlyOnceWith(
      42,
      item.record_version,
    )
  })
  it('shows restore errors without removing the archived record', async () => {
    vi.mocked(inventoryApi.restoreItem).mockRejectedValue(
      failure(400, { non_field_errors: ['Unable to restore.'] }),
    )
    mount('/items/archived')
    await userEvent.click(
      within(await table()).getByRole('button', {
        name: 'Restore Bexitil 500',
      }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Restore item' }))
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(screen.getByRole('dialog')).toBeVisible()
  })
})

describe('create and edit forms', () => {
  it('loads categories in backend order, renders exactly six empty native fields and cancels cleanly', async () => {
    const router = mount('/items/new')
    const form = await screen.findByRole('form')
    expect(form.querySelectorAll('input,select')).toHaveLength(6)
    expect(screen.getByLabelText(/^Category/)).toHaveValue('')
    expect(
      within(screen.getByLabelText(/^Category/))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Select a category', 'Tablets', 'Syrup'])
    expect(screen.getByLabelText(/^Manufacturing Date/)).toHaveValue('')
    expect(screen.getByLabelText(/^Expiry Date/)).toHaveValue('')
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(router.state.location.pathname).toBe('/items')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  it('validates required and whitespace fields, date ordering, and focuses the first invalid control', async () => {
    mount('/items/new')
    await userEvent.click(
      await screen.findByRole('button', { name: 'Save Item' }),
    )
    expect(screen.getAllByRole('alert')).toHaveLength(6)
    expect(screen.getByLabelText(/^Category/)).toHaveFocus()
    expect(inventoryApi.createItem).not.toHaveBeenCalled()
    await fillForm()
    await userEvent.clear(screen.getByLabelText(/^Brand Name/))
    await userEvent.type(screen.getByLabelText(/^Brand Name/), '   ')
    fireEvent.change(screen.getByLabelText(/^Expiry Date/), {
      target: { value: '2026-01-15' },
    })
    await userEvent.click(screen.getByRole('button', { name: 'Save Item' }))
    expect(screen.getByText('Enter brand name.')).toBeVisible()
    expect(
      screen.getByText('Expiry date must be later than manufacturing date.'),
    ).toBeVisible()
  })
  it('creates the confirmed sample with six trimmed writable fields and refetches inventory with success feedback', async () => {
    let resolveInventory!: (response: PharmaceuticalItemListResponse) => void
    vi.mocked(inventoryApi.getItems).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveInventory = resolve
      }),
    )
    const router = mount('/items/new')
    await fillForm()
    await userEvent.click(screen.getByRole('button', { name: 'Save Item' }))
    expect(
      await screen.findByText('Pharmaceutical item added successfully.'),
    ).toBeVisible()
    expect(inventoryApi.createItem).toHaveBeenCalledExactlyOnceWith({
      category: 17,
      brand_name: 'Bexitil 500',
      generic_name: 'Cefuroxime 500 mg',
      manufacturing_date: '2026-01-15',
      expiry_date: '2027-01-01',
      remaining_expiry_units: '10 boxes or 300 tablets',
    })
    // The route notice can render before useResource starts its queued read.
    // Await that boundary, then prove the refreshed response actually renders.
    await waitFor(() =>
      expect(inventoryApi.getItems).toHaveBeenCalledExactlyOnceWith({
        page: 1,
        page_size: 20,
      }),
    )
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    await act(async () => resolveInventory(page()))
    expect(within(await table()).getByText('Bexitil 500')).toBeVisible()
    expect(router.state.location.pathname).toBe('/items')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: 'Dismiss success message' }),
    )
    expect(
      screen.queryByText('Pharmaceutical item added successfully.'),
    ).not.toBeInTheDocument()
  })
  it('disables duplicate create submissions while pending', async () => {
    vi.mocked(inventoryApi.createItem).mockReturnValue(new Promise(() => {}))
    mount('/items/new')
    await fillForm()
    await userEvent.click(screen.getByRole('button', { name: 'Save Item' }))
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByLabelText(/^Brand Name/)).toBeDisabled()
    fireEvent.submit(screen.getByRole('form'))
    expect(inventoryApi.createItem).toHaveBeenCalledOnce()
  })
  it('maps backend field errors, retains values and focuses the failing field', async () => {
    vi.mocked(inventoryApi.createItem).mockRejectedValue(
      failure(400, {
        manufacturing_date: ['Manufacturing date cannot be in the future.'],
      }),
    )
    mount('/items/new')
    await fillForm()
    await userEvent.click(screen.getByRole('button', { name: 'Save Item' }))
    expect(
      await screen.findByText('Manufacturing date cannot be in the future.'),
    ).toBeVisible()
    expect(screen.getByLabelText(/^Manufacturing Date/)).toHaveFocus()
    expect(screen.getByLabelText(/^Brand Name/)).toHaveValue(' Bexitil 500 ')
    expect(screen.getByRole('form')).toBeVisible()
  })
  it('shows non-field errors, preserves flexible units and does not report success', async () => {
    vi.mocked(inventoryApi.createItem).mockRejectedValue(
      failure(400, { non_field_errors: ['A concurrent conflict occurred.'] }),
    )
    mount('/items/new')
    await fillForm()
    await userEvent.click(screen.getByRole('button', { name: 'Save Item' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A concurrent conflict occurred.',
    )
    expect(screen.getByLabelText(/^Remaining Expiry Units/)).toHaveValue(
      '10 boxes or 300 tablets',
    )
    expect(
      screen.queryByText('Pharmaceutical item added successfully.'),
    ).not.toBeInTheDocument()
  })
  it('confirms dirty in-app navigation and supports keeping or discarding edits', async () => {
    const router = mount('/items/new')
    await screen.findByRole('form')
    await userEvent.type(screen.getByLabelText(/^Brand Name/), 'Unsaved')
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(
      screen.getByRole('dialog', { name: 'Discard unsaved changes?' }),
    ).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(screen.getByLabelText(/^Brand Name/)).toHaveValue('Unsaved')
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(
      screen.getByRole('button', { name: 'Discard changes' }),
    )
    expect(router.state.location.pathname).toBe('/items')
    const cleanEvent = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(cleanEvent)
    expect(cleanEvent.defaultPrevented).toBe(false)
  })
  it('loads all edit values, prevents an empty PATCH and sends changed fields only with list context', async () => {
    const router = mount('/items/42/edit', {
      returnTo: '/items?search=cef&page=2',
    })
    await screen.findByRole('form')
    expect(screen.getByLabelText(/^Brand Name/)).toHaveValue('Bexitil 500')
    expect(screen.getByLabelText(/^Category/)).toHaveValue('17')
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled()
    fireEvent.submit(screen.getByRole('form'))
    expect(inventoryApi.updateItem).not.toHaveBeenCalled()
    await userEvent.clear(screen.getByLabelText(/^Remaining Expiry Units/))
    await userEvent.type(
      screen.getByLabelText(/^Remaining Expiry Units/),
      '0 tablets',
    )
    vi.mocked(inventoryApi.getItems).mockResolvedValue(
      page([{ ...item, remaining_days: -1, expiry_status: 'expired' }]),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    expect(
      await screen.findByText('Pharmaceutical item updated successfully.'),
    ).toBeVisible()
    expect(inventoryApi.updateItem).toHaveBeenCalledExactlyOnceWith(
      42,
      {
        remaining_expiry_units: '0 tablets',
      },
      item.record_version,
    )
    expect(router.state.location.search).toBe('?search=cef&page=2')
    expect(within(await table()).getByText('Expired')).toBeVisible()
  })
  it('retains an inactive category without submitting its ID again', async () => {
    vi.mocked(inventoryApi.getCategories).mockResolvedValue([categories[1]])
    mount('/items/42/edit')
    await screen.findByRole('form')
    expect(
      screen.getByRole('option', { name: /Tablets \(inactive/ }),
    ).toBeVisible()
    expect(screen.getByLabelText(/^Category/)).toHaveValue('17')
    await userEvent.type(screen.getByLabelText(/^Brand Name/), ' XL')
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    await screen.findByText('Pharmaceutical item updated successfully.')
    expect(inventoryApi.updateItem).toHaveBeenCalledWith(
      42,
      {
        brand_name: 'Bexitil 500 XL',
      },
      item.record_version,
    )
  })
  it.each(['bad', '0', '9007199254740993'])(
    'rejects invalid route ID %s without fetching an item',
    async (id) => {
      mount(`/items/${id}/edit`)
      expect(
        await screen.findByRole('heading', { name: 'Item unavailable' }),
      ).toBeVisible()
      expect(inventoryApi.getItem).not.toHaveBeenCalled()
      expect(screen.queryByRole('form')).not.toBeInTheDocument()
    },
  )
  it('handles missing and archived items without an empty editable form', async () => {
    vi.mocked(inventoryApi.getItem).mockRejectedValue(failure(404))
    mount('/items/404/edit')
    expect(
      await screen.findByRole('heading', { name: 'Item unavailable' }),
    ).toBeVisible()
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
  })
  it('retrieval and category failures offer real retries', async () => {
    vi.mocked(inventoryApi.getItem).mockRejectedValueOnce(new Error('offline'))
    mount('/items/42/edit')
    const error = await screen.findByRole('heading', {
      name: 'Unable to load item',
    })
    expect(error).toBeVisible()
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('form')).toBeVisible()
  })
  it('keeps dirty content on a CSRF failure without logging out or replaying writes', async () => {
    vi.mocked(inventoryApi.createItem).mockRejectedValue(
      failure(403, undefined, 'csrf_failed'),
    )
    mount('/items/new')
    await fillForm()
    await userEvent.click(screen.getByRole('button', { name: 'Save Item' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your security token changed',
    )
    expect(screen.getByRole('form')).toBeVisible()
    expect(inventoryApi.createItem).toHaveBeenCalledOnce()
    expect(authApi.logout).not.toHaveBeenCalled()
  })
  it('lets successful logout bypass dirty-form blocking', async () => {
    mount('/items/new')
    await screen.findByRole('form')
    await userEvent.type(screen.getByLabelText(/^Brand Name/), 'Unsaved')
    await userEvent.click(
      screen.getByRole('button', { name: 'Open account menu' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeVisible()
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  it('clears protected records when existing session verification detects expiry', async () => {
    mount()
    await table()
    vi.mocked(authApi.currentUser).mockRejectedValue(
      failure(403, undefined, 'authentication_required'),
    )
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeVisible()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})

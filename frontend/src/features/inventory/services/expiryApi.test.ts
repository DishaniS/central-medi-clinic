import { AxiosError } from 'axios'
import type { InternalAxiosRequestConfig } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, onAuthenticationRequired } from '../../../services/api'
import { inventoryApi } from './inventoryApi'
import type { ExpirySummary, PharmaceuticalItem } from '../types/inventory'

const originalAdapter = api.defaults.adapter
const item: PharmaceuticalItem = {
  id: 7,
  category: 37,
  category_name: 'Tablets',
  brand_name: 'Bexitil 500',
  generic_name: 'Cefuroxime 500 mg',
  manufacturing_date: '2026-01-15',
  expiry_date: '2026-12-01',
  remaining_expiry_units: '10 boxes or 300 tablets',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  record_version: '"test-version"',
  is_archived: false,
  remaining_days: 0,
  warning_start_date: '2026-09-01',
  expiry_status: 'expiring_soon',
}
const summary: ExpirySummary = {
  as_of_date: '2026-12-01',
  warning_months: 3,
  total_items: 6,
  normal_items: 2,
  expiring_soon_items: 3,
  expired_items: 1,
  expiring_today_items: 1,
}

function response(
  config: InternalAxiosRequestConfig,
  data: unknown,
  status = 200,
) {
  return { config, data, status, statusText: '', headers: {} }
}

describe('expiry API methods', () => {
  let calls: InternalAxiosRequestConfig[]
  beforeEach(() => {
    calls = []
    api.defaults.adapter = async (config) => {
      calls.push(config)
      if (config.url === 'items/expiry-summary/')
        return response(config, summary)
      const row: PharmaceuticalItem =
        config.url === 'items/expired/'
          ? {
              ...item,
              expiry_date: '2026-11-25',
              remaining_days: -6,
              warning_start_date: '2026-08-25',
              expiry_status: 'expired',
            }
          : item
      return response(config, {
        count: 1,
        next: null,
        previous: null,
        results: [row],
      })
    }
  })
  afterEach(() => {
    api.defaults.adapter = originalAdapter
  })

  it('gets near-expiry records with combined filters and the shared credentialed client', async () => {
    const result = await inventoryApi.getExpiringSoonItems({
      search: 'Cefuroxime',
      category: 37,
      expiry_status: 'expiring_soon',
      ordering: ['expiry_date', 'brand_name'],
      page: 2,
      page_size: 20,
    })
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('items/expiring-soon/')
    expect(calls[0].method).toBe('get')
    expect(calls[0].baseURL).toBe('/api/')
    expect(calls[0].withCredentials).toBe(true)
    expect(calls[0].params).toEqual({
      search: 'Cefuroxime',
      category: 37,
      expiry_status: 'expiring_soon',
      ordering: 'expiry_date,brand_name',
      page: 2,
      page_size: 20,
    })
    expect(result.results[0]).toEqual(item)
  })

  it('gets expired records without clamping backend negative days', async () => {
    const result = await inventoryApi.getExpiredItems({
      ordering: '-expiry_date',
      page_size: 1,
    })
    expect(calls[0].url).toBe('items/expired/')
    expect(calls[0].method).toBe('get')
    expect(calls[0].params).toEqual({ ordering: '-expiry_date', page_size: 1 })
    expect(result.results[0].remaining_days).toBe(-6)
    expect(result.results[0].expiry_status).toBe('expired')
  })

  it('gets an unfiltered global summary without list parameters', async () => {
    expect(await inventoryApi.getExpirySummary()).toEqual(summary)
    expect(calls[0].url).toBe('items/expiry-summary/')
    expect(calls[0].method).toBe('get')
    expect(calls[0].params).toBeUndefined()
    expect(calls[0].withCredentials).toBe(true)
  })

  it.each(['active', 'archived'] as const)(
    'extends the %s list with expiry_status filtering',
    async (target) => {
      const method =
        target === 'active'
          ? inventoryApi.getItems
          : inventoryApi.getArchivedItems
      await method({
        expiry_status: 'expired',
        search: 'test',
        category: 37,
        ordering: 'brand_name',
        page: 1,
        page_size: 5,
      })
      expect(calls[0].url).toBe(
        target === 'active' ? 'items/' : 'items/archived/',
      )
      expect(calls[0].params).toEqual({
        expiry_status: 'expired',
        search: 'test',
        category: 37,
        ordering: 'brand_name',
        page: 1,
        page_size: 5,
      })
    },
  )

  it.each([
    [
      400,
      {
        detail: 'Validation failed.',
        code: 'validation_error',
        errors: { expiry_status: ['Invalid status.'] },
      },
    ],
    [
      403,
      {
        detail: 'Authentication credentials were not provided.',
        code: 'authentication_required',
      },
    ],
    [403, { detail: 'CSRF validation failed.', code: 'csrf_failed' }],
  ])('preserves API error propagation', async (status, data) => {
    const listener = vi.fn()
    const unsubscribe = onAuthenticationRequired(listener)
    api.defaults.adapter = async (config) => {
      throw new AxiosError(
        'Denied',
        undefined,
        config,
        undefined,
        response(config, data, status),
      )
    }
    try {
      await expect(inventoryApi.getExpiringSoonItems()).rejects.toMatchObject({
        response: { status, data },
      })
      expect(listener).toHaveBeenCalledTimes(
        data.code === 'authentication_required' ? 1 : 0,
      )
    } finally {
      unsubscribe()
    }
  })
})

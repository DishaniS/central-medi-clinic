import { AxiosError } from 'axios'
import type { InternalAxiosRequestConfig } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  api,
  invalidateCsrf,
  onAuthenticationRequired,
} from '../../../services/api'
import { inventoryApi } from './inventoryApi'
import type {
  CreatePharmaceuticalItemRequest,
  PharmaceuticalItem,
} from '../types/inventory'

const adapter = api.defaults.adapter
const input: CreatePharmaceuticalItemRequest = {
  category: 37,
  brand_name: 'Test brand',
  generic_name: 'Test generic',
  manufacturing_date: '2026-01-15',
  expiry_date: '2027-01-01',
  remaining_expiry_units: '10 boxes or 300 tablets',
}
const item: PharmaceuticalItem = {
  ...input,
  id: 41,
  category_name: 'Test category',
  is_archived: false,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  record_version: '"test-version"',
  remaining_days: 31,
  warning_start_date: '2026-10-01',
  expiry_status: 'expiring_soon',
}

function response(
  config: InternalAxiosRequestConfig,
  data: unknown,
  status = 200,
) {
  return { config, data, status, statusText: '', headers: {} }
}

describe('inventory services reuse the credentialed/CSRF Axios client', () => {
  let requests: InternalAxiosRequestConfig[]
  beforeEach(() => {
    requests = []
    invalidateCsrf()
    api.defaults.adapter = async (config) => {
      requests.push(config)
      if (config.url === 'auth/csrf/')
        return response(config, { csrfToken: 'test-masked-token' })
      if (config.url === 'categories/')
        return response(config, [
          { id: 37, name: 'Test category', display_order: 1 },
        ])
      if (config.method === 'delete') return response(config, undefined, 204)
      if (
        (config.url === 'items/' && config.method === 'get') ||
        config.url === 'items/archived/'
      ) {
        return response(config, {
          count: 1,
          next: '/api/items/?page=2',
          previous: null,
          results: [item],
        })
      }
      return response(
        config,
        item,
        config.method === 'post' && config.url === 'items/' ? 201 : 200,
      )
    }
  })
  afterEach(() => {
    api.defaults.adapter = adapter
  })

  it('gets unpaginated categories through the existing relative API client', async () => {
    expect(await inventoryApi.getCategories()).toEqual([
      { id: 37, name: 'Test category', display_order: 1 },
    ])
    expect(requests[0].url).toBe('categories/')
    expect(requests[0].method).toBe('get')
    expect(requests[0].baseURL).toBe('/api/')
    expect(requests[0].withCredentials).toBe(true)
  })

  it('serializes combined list parameters and returns typed pagination unchanged', async () => {
    const result = await inventoryApi.getItems({
      search: 'Cefuro',
      category: 37,
      ordering: ['-expiry_date', 'brand_name'],
      page: 2,
      page_size: 20,
    })
    expect(requests[0].url).toBe('items/')
    expect(requests[0].params).toEqual({
      search: 'Cefuro',
      category: 37,
      ordering: '-expiry_date,brand_name',
      page: 2,
      page_size: 20,
    })
    expect(result.results[0]).toEqual(item)
    expect(result.count).toBe(1)
    expect(result.next).toBe('/api/items/?page=2')
    expect(result.previous).toBeNull()
  })

  it('retrieves a single item using a relative detail path', async () => {
    expect(await inventoryApi.getItem(41)).toEqual(item)
    expect(requests[0].url).toBe('items/41/')
    expect(requests[0].method).toBe('get')
  })

  it('creates an item with JSON payload and CSRF initialization', async () => {
    expect(await inventoryApi.createItem(input)).toEqual(item)
    expect(requests.map((request) => request.url)).toEqual([
      'auth/csrf/',
      'items/',
    ])
    expect(requests[1].method).toBe('post')
    expect(requests[1].headers.get('If-Match')).toBeUndefined()
    expect(JSON.parse(requests[1].data)).toEqual(input)
    expect(requests[1].headers.get('X-CSRFToken')).toBe('test-masked-token')
  })

  it('partially updates only the supplied fields', async () => {
    await inventoryApi.updateItem(
      41,
      { remaining_expiry_units: '0 tablets' },
      item.record_version,
    )
    expect(requests[1].url).toBe('items/41/')
    expect(requests[1].method).toBe('patch')
    expect(requests[1].headers.get('If-Match')).toBe(item.record_version)
    expect(JSON.parse(requests[1].data)).toEqual({
      remaining_expiry_units: '0 tablets',
    })
  })

  it('supports full replacement using PUT', async () => {
    await inventoryApi.replaceItem(41, input, item.record_version)
    expect(requests[1].method).toBe('put')
    expect(requests[1].headers.get('If-Match')).toBe(item.record_version)
    expect(requests[1].url).toBe('items/41/')
    expect(JSON.parse(requests[1].data)).toEqual(input)
  })

  it('archives via DELETE and accepts an empty 204 response', async () => {
    expect(
      await inventoryApi.archiveItem(41, item.record_version),
    ).toBeUndefined()
    expect(requests[1].url).toBe('items/41/')
    expect(requests[1].method).toBe('delete')
    expect(requests[1].headers.get('If-Match')).toBe(item.record_version)
    expect(requests[1].headers.get('X-CSRFToken')).toBe('test-masked-token')
  })

  it('retrieves archived items with the same query parameters', async () => {
    await inventoryApi.getArchivedItems({
      category: 37,
      search: 'test',
      ordering: '-brand_name',
      page: 1,
      page_size: 5,
    })
    expect(requests[0].url).toBe('items/archived/')
    expect(requests[0].params).toEqual({
      category: 37,
      search: 'test',
      ordering: '-brand_name',
      page: 1,
      page_size: 5,
    })
  })

  it('restores using the dedicated CSRF-protected POST operation', async () => {
    expect(await inventoryApi.restoreItem(41, item.record_version)).toEqual(
      item,
    )
    expect(requests[1].url).toBe('items/41/restore/')
    expect(requests[1].method).toBe('post')
    expect(requests[1].headers.get('If-Match')).toBe(item.record_version)
    expect(requests[1].headers.get('X-CSRFToken')).toBe('test-masked-token')
    expect(requests[1].data).toBeUndefined()
  })

  it.each([
    [
      400,
      {
        detail: 'Validation failed.',
        code: 'validation_error',
        errors: { expiry_date: ['Invalid date order.'] },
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
  ])(
    'propagates field/authentication/CSRF errors without replacing them',
    async (status, data) => {
      const listener = vi.fn()
      const unsubscribe = onAuthenticationRequired(listener)
      api.defaults.adapter = async (config) => {
        throw new AxiosError(
          'Request rejected',
          undefined,
          config,
          undefined,
          response(config, data, status),
        )
      }
      try {
        await expect(inventoryApi.getItems()).rejects.toMatchObject({
          response: { status, data },
        })
        expect(listener).toHaveBeenCalledTimes(
          data.code === 'authentication_required' ? 1 : 0,
        )
      } finally {
        unsubscribe()
      }
    },
  )
})

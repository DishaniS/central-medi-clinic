import { useCallback } from 'react'
import { inventoryApi } from '../services/inventoryApi'
import type { PharmaceuticalItemListParams } from '../types/inventory'
import { statusCode } from '../utils/inventoryErrors'
import { useResource } from './useResource'
export type InventorySource = 'active' | 'archived' | 'soon' | 'expired'

export function useInventoryItems(
  source: boolean | InventorySource,
  params: PharmaceuticalItemListParams,
) {
  const key = JSON.stringify(params)
  const load = useCallback(async () => {
    const query: PharmaceuticalItemListParams = JSON.parse(key)
    const get =
      source === 'soon'
        ? inventoryApi.getExpiringSoonItems
        : source === 'expired'
          ? inventoryApi.getExpiredItems
          : source === true || source === 'archived'
            ? inventoryApi.getArchivedItems
            : inventoryApi.getItems
    if (source === 'soon' || source === 'expired') delete query.expiry_status
    try {
      return { response: await get(query), page: query.page ?? 1 }
    } catch (error: unknown) {
      if (statusCode(error) !== 404 || (query.page ?? 1) <= 1) throw error
      // One bounded recovery: learn count from page 1, then request the nearest valid page.
      // A second concurrent invalidation is surfaced to Retry instead of looping.
      const first = await get({ ...query, page: 1 })
      const page = Math.min(
        query.page ?? 1,
        Math.max(1, Math.ceil(first.count / (query.page_size ?? 20))),
      )
      return {
        response: page === 1 ? first : await get({ ...query, page }),
        page,
      }
    }
  }, [source, key])
  return useResource(`${source}:${key}`, load, true, true)
}

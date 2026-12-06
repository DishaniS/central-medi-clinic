import { useCallback } from 'react'
import { useResource } from './useResource'
import { inventoryApi } from '../services/inventoryApi'
export function useExpiryPreview(mode: 'soon' | 'expired') {
  const load = useCallback(
    () =>
      mode === 'soon'
        ? inventoryApi.getExpiringSoonItems({ page: 1, page_size: 5 })
        : inventoryApi.getExpiredItems({ page: 1, page_size: 5 }),
    [mode],
  )
  return useResource(`expiry-preview:${mode}`, load, true, true)
}

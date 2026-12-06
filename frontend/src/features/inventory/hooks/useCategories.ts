import { useResource } from './useResource'
import { inventoryApi } from '../services/inventoryApi'
export function useCategories() {
  return useResource('categories', inventoryApi.getCategories)
}

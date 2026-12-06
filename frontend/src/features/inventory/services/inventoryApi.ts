import { api } from '../../../services/api'
import type {
  Category,
  ExpirySummary,
  CreatePharmaceuticalItemRequest,
  PharmaceuticalItem,
  PharmaceuticalItemListParams,
  PharmaceuticalItemListResponse,
  UpdatePharmaceuticalItemRequest,
} from '../types/inventory'

function listParams(params: PharmaceuticalItemListParams) {
  return {
    ...params,
    ordering: Array.isArray(params.ordering)
      ? params.ordering.join(',')
      : params.ordering,
  }
}

export const inventoryApi = {
  async getExpiringSoonItems(
    params: PharmaceuticalItemListParams = {},
  ): Promise<PharmaceuticalItemListResponse> {
    return (
      await api.get<PharmaceuticalItemListResponse>('items/expiring-soon/', {
        params: listParams(params),
      })
    ).data
  },
  async getExpiredItems(
    params: PharmaceuticalItemListParams = {},
  ): Promise<PharmaceuticalItemListResponse> {
    return (
      await api.get<PharmaceuticalItemListResponse>('items/expired/', {
        params: listParams(params),
      })
    ).data
  },
  async getExpirySummary(): Promise<ExpirySummary> {
    return (await api.get<ExpirySummary>('items/expiry-summary/')).data
  },
  async getCategories(): Promise<Category[]> {
    return (await api.get<Category[]>('categories/')).data
  },
  async getItems(
    params: PharmaceuticalItemListParams = {},
  ): Promise<PharmaceuticalItemListResponse> {
    return (
      await api.get<PharmaceuticalItemListResponse>('items/', {
        params: listParams(params),
      })
    ).data
  },
  async getItem(id: number): Promise<PharmaceuticalItem> {
    return (await api.get<PharmaceuticalItem>(`items/${id}/`)).data
  },
  async createItem(
    payload: CreatePharmaceuticalItemRequest,
  ): Promise<PharmaceuticalItem> {
    return (await api.post<PharmaceuticalItem>('items/', payload)).data
  },
  async updateItem(
    id: number,
    payload: UpdatePharmaceuticalItemRequest,
    version: string,
  ): Promise<PharmaceuticalItem> {
    return (
      await api.patch<PharmaceuticalItem>(`items/${id}/`, payload, {
        headers: { 'If-Match': version },
      })
    ).data
  },
  async replaceItem(
    id: number,
    payload: CreatePharmaceuticalItemRequest,
    version: string,
  ): Promise<PharmaceuticalItem> {
    return (
      await api.put<PharmaceuticalItem>(`items/${id}/`, payload, {
        headers: { 'If-Match': version },
      })
    ).data
  },
  async archiveItem(id: number, version: string): Promise<void> {
    await api.delete(`items/${id}/`, { headers: { 'If-Match': version } })
  },
  async getArchivedItems(
    params: PharmaceuticalItemListParams = {},
  ): Promise<PharmaceuticalItemListResponse> {
    return (
      await api.get<PharmaceuticalItemListResponse>('items/archived/', {
        params: listParams(params),
      })
    ).data
  },
  async restoreItem(id: number, version: string): Promise<PharmaceuticalItem> {
    return (
      await api.post<PharmaceuticalItem>(`items/${id}/restore/`, undefined, {
        headers: { 'If-Match': version },
      })
    ).data
  },
}

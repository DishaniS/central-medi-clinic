import type { ApiError } from '../../auth/types/auth'

export interface Category {
  id: number
  name: string
  display_order: number
}

export interface CreatePharmaceuticalItemRequest {
  category: number
  brand_name: string
  generic_name: string
  manufacturing_date: string
  expiry_date: string
  remaining_expiry_units: string
}

export type UpdatePharmaceuticalItemRequest =
  Partial<CreatePharmaceuticalItemRequest>

export interface PharmaceuticalItem extends CreatePharmaceuticalItemRequest {
  id: number
  category_name: string
  created_at: string
  updated_at: string
  record_version: string
  is_archived: boolean
  remaining_days: number
  warning_start_date: string
  expiry_status: ExpiryStatus
}

export type ExpiryStatus = 'normal' | 'expiring_soon' | 'expired'

export interface ExpirySummary {
  as_of_date: string
  warning_months: number
  total_items: number
  normal_items: number
  expiring_soon_items: number
  expired_items: number
  expiring_today_items: number
}

export interface PharmaceuticalItemListResponse {
  count: number
  next: string | null
  previous: string | null
  results: PharmaceuticalItem[]
}

export type ItemOrderingField =
  | 'expiry_date'
  | 'brand_name'
  | 'generic_name'
  | 'manufacturing_date'
  | 'created_at'
  | 'updated_at'

export type ItemOrdering = ItemOrderingField | `-${ItemOrderingField}`

export interface PharmaceuticalItemListParams {
  expiry_status?: ExpiryStatus
  search?: string
  category?: number
  ordering?: ItemOrdering | readonly ItemOrdering[]
  page?: number
  page_size?: number
}

export type InventoryApiError = ApiError

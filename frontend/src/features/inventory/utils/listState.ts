import type {
  ExpiryStatus,
  ItemOrdering,
  PharmaceuticalItemListParams,
} from '../types/inventory'

export const sortOptions: { value: ItemOrdering; label: string }[] = [
  { value: 'expiry_date', label: 'Earliest Expiry First' },
  { value: '-expiry_date', label: 'Latest Expiry First' },
  { value: 'brand_name', label: 'Brand Name A–Z' },
  { value: '-brand_name', label: 'Brand Name Z–A' },
  { value: '-created_at', label: 'Recently Added' },
]
export const statuses: { value: ExpiryStatus; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'expiring_soon', label: 'Expiring Soon' },
  { value: 'expired', label: 'Expired' },
]
function positive(
  value: string | null,
  fallback: number,
  maximum = Number.MAX_SAFE_INTEGER,
): number {
  if (!value || !/^\d+$/.test(value)) return fallback
  const number = Number(value)
  return Number.isSafeInteger(number) && number > 0 && number <= maximum
    ? number
    : fallback
}
export function readListState(
  query: URLSearchParams,
): PharmaceuticalItemListParams & { page: number; page_size: number } {
  const search = query.get('search')?.trim()
  const category = positive(query.get('category'), 0)
  const expiry = statuses.find(
    (s) => s.value === query.get('expiry_status'),
  )?.value
  const sort = sortOptions.find((s) => s.value === query.get('ordering'))?.value
  const size = Number(query.get('page_size'))
  return {
    ...(search ? { search } : {}),
    ...(category ? { category } : {}),
    ...(expiry ? { expiry_status: expiry } : {}),
    ...(sort && sort !== 'expiry_date' ? { ordering: sort } : {}),
    page: positive(query.get('page'), 1, 999999999),
    page_size: [10, 20, 50].includes(size) ? size : 20,
  }
}
export function listQuery(
  state: PharmaceuticalItemListParams,
): URLSearchParams {
  const result = new URLSearchParams()
  for (const [key, value] of Object.entries(state)) {
    if (
      value !== undefined &&
      value !== '' &&
      !(key === 'page' && value === 1) &&
      !(key === 'page_size' && value === 20) &&
      !(key === 'ordering' && value === 'expiry_date')
    )
      result.set(key, String(value))
  }
  return result
}
export function inventoryReturnPath(value: unknown): string {
  if (typeof value !== 'string') return '/items'
  const match = /^(\/items(?:\/archived)?|\/expiry-alerts)(?:\?([^#]*))?$/.exec(
    value,
  )
  if (!match) return '/items'
  const input = new URLSearchParams(match[2])
  const params = readListState(input)
  if (match[1] === '/expiry-alerts') delete params.expiry_status
  const query = listQuery(params)
  if (match[1] === '/expiry-alerts')
    query.set('view', input.get('view') === 'expired' ? 'expired' : 'soon')
  return match[1] + (query.size ? `?${query}` : '')
}

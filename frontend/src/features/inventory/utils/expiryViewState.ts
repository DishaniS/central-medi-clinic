import type { PharmaceuticalItemListParams } from '../types/inventory'
import { listQuery, readListState } from './listState'
export type ExpiryView = 'soon' | 'expired'
export const expiryView = (query: URLSearchParams): ExpiryView =>
  query.get('view') === 'expired' ? 'expired' : 'soon'
export function readExpiryListState(query: URLSearchParams) {
  const params = readListState(query)
  delete params.expiry_status
  return params
}
export function expiryQuery(
  params: PharmaceuticalItemListParams,
  view: ExpiryView,
) {
  const clean = { ...params }
  delete clean.expiry_status
  const result = listQuery(clean)
  result.set('view', view)
  return result
}

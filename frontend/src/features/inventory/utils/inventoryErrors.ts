import axios from 'axios'
import type { InventoryApiError } from '../types/inventory'

export function statusCode(error: unknown) {
  return axios.isAxiosError(error) ? error.response?.status : undefined
}
export function inventoryError(error: unknown): string {
  if (!axios.isAxiosError<InventoryApiError>(error) || !error.response)
    return 'Unable to connect. Check your connection and try again.'
  const { status, data } = error.response
  if (data?.code === 'csrf_failed')
    return 'Your security token changed. Please try again. Your changes have not been submitted again.'
  if (status === 401 || data?.code === 'authentication_required')
    return 'Your session has ended. Please sign in again.'
  if (status === 403)
    return 'You do not have permission to perform this action.'
  if (status === 412 || status === 409)
    return 'This item changed or another write is in progress. Review the latest information before saving again. Your changes have not been retried.'
  if (status === 428)
    return 'Reload and review the record before submitting a versioned change.'
  if (status === 429)
    return 'Too many requests. Please wait and try again manually.'
  if (status === 404)
    return 'This item or page is no longer available. Refresh the inventory and try again.'
  if (status === 400)
    return 'Please review the highlighted fields and try again.'
  return 'The request could not be completed. Please try again.'
}
export function inventoryFieldErrors(error: unknown): Record<string, string> {
  if (
    !axios.isAxiosError<InventoryApiError>(error) ||
    error.response?.status !== 400
  )
    return {}
  return Object.fromEntries(
    Object.entries(error.response.data?.errors ?? {}).map(([key, value]) => [
      key,
      Array.isArray(value) ? value.join(' ') : String(value),
    ]),
  )
}

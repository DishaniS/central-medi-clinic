import { useContext } from 'react'
import { ExpirySummaryContext } from '../ExpirySummaryContext'
export function useExpirySummary() {
  const resource = useContext(ExpirySummaryContext)
  if (!resource)
    throw new Error(
      'Expiry summary requires the authenticated application shell.',
    )
  return resource
}

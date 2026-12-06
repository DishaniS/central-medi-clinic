import { createContext } from 'react'
import type { ExpirySummary } from './types/inventory'
export interface SummaryResource {
  data?: ExpirySummary
  pending: boolean
  lastSuccess?: number
  stale?: boolean
  offline?: boolean
  error?: unknown
  refresh: () => void
}
export const ExpirySummaryContext = createContext<SummaryResource | null>(null)

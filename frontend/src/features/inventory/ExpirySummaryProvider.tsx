import type { ReactNode } from 'react'
import { ExpirySummaryContext } from './ExpirySummaryContext'
import { useResource } from './hooks/useResource'
import { InventoryRefreshProvider } from './InventoryRefreshProvider'
import { inventoryApi } from './services/inventoryApi'

// Mounted once per authenticated shell/session, never cached across users.
export function ExpirySummaryProvider({ children }: { children: ReactNode }) {
  return (
    <InventoryRefreshProvider>
      <SummaryResource>{children}</SummaryResource>
    </InventoryRefreshProvider>
  )
}
function SummaryResource({ children }: { children: ReactNode }) {
  const resource = useResource(
    'expiry-summary',
    inventoryApi.getExpirySummary,
    true,
    true,
  )
  return (
    <ExpirySummaryContext.Provider value={resource}>
      {children}
    </ExpirySummaryContext.Provider>
  )
}

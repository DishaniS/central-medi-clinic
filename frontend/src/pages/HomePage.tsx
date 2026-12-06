import { Link } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/States'
import { PageHeader } from '../components/ui/Page'
import { useAuth } from '../features/auth/hooks/useAuth'
import { useExpirySummary } from '../features/inventory/hooks/useExpirySummary'
import { ExpiryOverview } from '../features/inventory/components/ExpiryOverview'
import { PriorityExpiryPreview } from '../features/inventory/components/PriorityExpiryPreview'
import { useExpiryPreview } from '../features/inventory/hooks/useExpiryPreview'

export function HomePage() {
  const { state } = useAuth()
  const summary = useExpirySummary()
  const soon = useExpiryPreview('soon')
  const expired = useExpiryPreview('expired')
  return (
    <>
      <div className="inventory-page-heading">
        <PageHeader
          eyebrow="Clinic workspace"
          title="Dashboard"
          description="An overview of active inventory and records needing expiry attention."
        />
        <Button
          variant="secondary"
          disabled={summary.pending && soon.pending && expired.pending}
          onClick={() => {
            summary.refresh()
            soon.refresh()
            expired.refresh()
          }}
        >
          Refresh Dashboard
        </Button>
      </div>
      <p className="dashboard-welcome">
        Welcome, <strong>{state.user?.username}</strong>
      </p>
      <ExpiryOverview dashboard />
      <nav className="dashboard-actions" aria-label="Dashboard quick actions">
        <Link className="ui-button ui-button--primary" to="/items/new">
          Add New Item
        </Link>
        <Link className="ui-button ui-button--secondary" to="/items">
          View All Items
        </Link>
        <Link
          className="ui-button ui-button--secondary"
          to="/expiry-alerts?view=soon"
        >
          View Expiry Alerts
        </Link>
      </nav>
      {summary.data?.total_items === 0 && (
        <div className="ui-card">
          <EmptyState
            title="No inventory items yet"
            description="Add your first pharmaceutical item to start expiry monitoring."
            action={
              <Link className="ui-button ui-button--primary" to="/items/new">
                Add your first item
              </Link>
            }
          />
        </div>
      )}
      <div className="dashboard-previews">
        <PriorityExpiryPreview mode="soon" resource={soon} />
        <PriorityExpiryPreview mode="expired" resource={expired} />
      </div>
    </>
  )
}

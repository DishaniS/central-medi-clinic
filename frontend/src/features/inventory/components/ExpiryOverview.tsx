import { DataFreshness } from './DataFreshness'
import { Link } from 'react-router-dom'
import { LoadingState, ErrorState } from '../../../components/ui/States'
import { useExpirySummary } from '../hooks/useExpirySummary'
import { inventoryError } from '../utils/inventoryErrors'
import { formatDateOnly } from '../utils/dateFormatting'
import { ExpirySummaryCards } from './ExpirySummaryCards'
import { ExpiryTodayNotice } from './ExpiryTodayNotice'
export function ExpiryOverview({ dashboard = false }: { dashboard?: boolean }) {
  const resource = useExpirySummary()
  const { data, pending, error, refresh, stale } = resource
  return (
    <section className="expiry-overview" aria-label="Expiry overview">
      <DataFreshness
        lastSuccess={resource.lastSuccess}
        stale={resource.stale}
        offline={resource.offline}
        pending={resource.pending}
      />
      {Boolean(error) && (
        <ErrorState
          title={
            data
              ? 'Overview refresh failed — showing previously loaded counts'
              : 'Unable to load expiry overview'
          }
          description={inventoryError(error)}
          onRetry={refresh}
        />
      )}
      {pending && !data && (
        <LoadingState
          label={
            data ? 'Refreshing expiry overview…' : 'Loading expiry overview…'
          }
        />
      )}
      {data && (
        <>
          <p className="overview-reference">
            {stale ? 'Previously loaded overview' : 'Overview'} as of{' '}
            <time dateTime={data.as_of_date}>
              {formatDateOnly(data.as_of_date)}
            </time>{' '}
            · Active pharmaceutical records; archived items excluded.
          </p>
          {dashboard ? (
            <ExpirySummaryCards summary={data} />
          ) : (
            <div className="alert-totals" aria-label="Global expiry totals">
              <Link to="/expiry-alerts?view=soon">
                <span>Expiring Soon</span>
                <strong>{data.expiring_soon_items}</strong>
              </Link>
              <Link to="/expiry-alerts?view=expired">
                <span>Expired</span>
                <strong>{data.expired_items}</strong>
              </Link>
              <Link to="/expiry-alerts?view=soon">
                <span>Expiring Today</span>
                <strong>{data.expiring_today_items}</strong>
              </Link>
              <p>
                Active inventory totals. List filters below do not change these
                counts. Today is included in Expiring Soon.
              </p>
            </div>
          )}
          <ExpiryTodayNotice count={data.expiring_today_items} />
        </>
      )}
    </section>
  )
}

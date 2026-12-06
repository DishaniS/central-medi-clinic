import { DataFreshness } from './DataFreshness'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../../components/ui/States'
import { useExpiryPreview } from '../hooks/useExpiryPreview'
import { inventoryError } from '../utils/inventoryErrors'
import { getExpiryPresentation } from '../utils/expiryPresentation'
import { formatDateOnly } from '../utils/dateFormatting'
import { ExpiryStatusBadge } from './ExpiryStatusBadge'
export function PriorityExpiryPreview({
  mode,
  resource,
}: {
  mode: 'soon' | 'expired'
  resource: ReturnType<typeof useExpiryPreview>
}) {
  const { data, pending, error, refresh, stale } = resource
  const title =
    mode === 'soon'
      ? 'Near-expiry priority'
      : 'Expired items — attention required'
  const destination = `/expiry-alerts?view=${mode}`
  return (
    <section className="priority-section" aria-label={title}>
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          <p>
            {mode === 'soon'
              ? 'Today first, then later near-expiry dates. Earliest expiry first.'
              : 'Already expired records, shown separately from approaching expiries.'}
          </p>
        </div>
        <Button
          variant="ghost"
          onClick={refresh}
          disabled={pending}
          aria-label={`Refresh ${mode === 'soon' ? 'near-expiry preview' : 'expired preview'}`}
        >
          Refresh
        </Button>
      </div>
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
              ? `${title}: refresh failed — previously loaded records`
              : `Unable to load ${mode === 'soon' ? 'near-expiry preview' : 'expired preview'}`
          }
          description={inventoryError(error)}
          onRetry={refresh}
        />
      )}
      {pending && !data && (
        <LoadingState
          label={`${data ? 'Refreshing' : 'Loading'} ${mode === 'soon' ? 'near-expiry preview' : 'expired preview'}…`}
        />
      )}
      {data && (
        <>
          <p className="preview-count">
            {stale ? 'Previously loaded: ' : ''}Showing{' '}
            {Math.min(5, data.results.length)} of {data.count} records · Preview
            only
          </p>
          {data.results.length ? (
            <div className="priority-records">
              {data.results.slice(0, 5).map((item) => {
                const presentation = getExpiryPresentation(
                  item.expiry_status,
                  item.remaining_days,
                )
                return (
                  <article
                    key={item.id}
                    className="priority-record"
                    style={{
                      backgroundColor: presentation.rowBackground,
                      color: presentation.textColor,
                    }}
                    data-expiry-status={item.expiry_status}
                    aria-label={item.brand_name}
                  >
                    <div>
                      <p className="priority-category">{item.category_name}</p>
                      <h3>{item.brand_name}</h3>
                      <p>{item.generic_name}</p>
                    </div>
                    <ExpiryStatusBadge
                      expiry_status={item.expiry_status}
                      remaining_days={item.remaining_days}
                    />
                    <dl>
                      <div>
                        <dt>Expiry Date</dt>
                        <dd>
                          <time dateTime={item.expiry_date}>
                            {formatDateOnly(item.expiry_date)}
                          </time>
                        </dd>
                      </div>
                      <div>
                        <dt>Remaining Expiry Units</dt>
                        <dd>{item.remaining_expiry_units}</dd>
                      </div>
                    </dl>
                    <Link
                      className="record-action"
                      to={`/items/${item.id}/edit`}
                      state={{ returnTo: destination }}
                      aria-label={`Edit ${item.brand_name}`}
                    >
                      Edit
                    </Link>
                  </article>
                )
              })}
            </div>
          ) : (
            <EmptyState
              title={
                mode === 'soon' ? 'No near-expiry items' : 'No expired items'
              }
              description={
                mode === 'soon'
                  ? 'No active records are currently in their warning window.'
                  : 'No active pharmaceutical records are currently expired.'
              }
            />
          )}
        </>
      )}
      <Link
        className="ui-button ui-button--secondary preview-view-all"
        to={destination}
      >
        {mode === 'soon' ? 'View All Expiry Alerts' : 'View Expired Items'}
      </Link>
    </section>
  )
}

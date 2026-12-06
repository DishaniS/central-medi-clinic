import { DataFreshness } from './DataFreshness'
import { useEffect, useRef, useState } from 'react'
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { PageHeader } from '../../../components/ui/Page'
import {
  Alert,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../../components/ui/States'
import { Feedback } from '../../../components/ui/Feedback'
import { useCategories } from '../hooks/useCategories'
import { useInventoryItems } from '../hooks/useInventoryItems'
import { inventoryError } from '../utils/inventoryErrors'
import { listQuery, readListState } from '../utils/listState'
import {
  expiryQuery,
  expiryView,
  readExpiryListState,
} from '../utils/expiryViewState'
import { ExpiryOverview } from './ExpiryOverview'
import { useExpirySummary } from '../hooks/useExpirySummary'
import { InventoryFilters } from './InventoryFilters'
import { InventoryPagination } from './InventoryPagination'
import { InventoryCards, InventoryTable } from './InventoryRecords'
import { ItemActionDialog } from './ItemActionDialog'
import type { PharmaceuticalItem } from '../types/inventory'

export function InventoryList({
  archived = false,
  expiryAlerts = false,
}: {
  archived?: boolean
  expiryAlerts?: boolean
}) {
  const [query, setQuery] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const mode = expiryView(query)
  const params = expiryAlerts
    ? readExpiryListState(query)
    : readListState(query)
  const toQuery = (values: typeof params | Parameters<typeof listQuery>[0]) =>
    expiryAlerts ? expiryQuery(values, mode) : listQuery(values)
  const canonical = toQuery(params).toString()
  const queryRef = useRef(canonical)
  useEffect(() => {
    queryRef.current = canonical
  }, [canonical])
  const queryString = query.toString()
  const categories = useCategories()
  const items = useInventoryItems(expiryAlerts ? mode : archived, params)
  const summary = useExpirySummary()
  const response = items.data?.response
  const [selected, setSelected] = useState<PharmaceuticalItem | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const notices = {
    created: 'Pharmaceutical item added successfully.',
    updated: 'Pharmaceutical item updated successfully.',
  }
  const [feedback, setFeedback] = useState(
    () => notices[location.state?.notice as keyof typeof notices] ?? '',
  )
  useEffect(() => {
    if (canonical !== queryString) setQuery(canonical, { replace: true })
  }, [canonical, queryString, setQuery])
  useEffect(() => {
    if (items.data && items.data.page !== params.page) {
      const next = new URLSearchParams(canonical)
      if (items.data.page === 1) next.delete('page')
      else next.set('page', String(items.data.page))
      setQuery(next, { replace: true })
    }
  }, [items.data, params.page, canonical, setQuery])
  // Consume navigation feedback once, so browser Back does not replay a success notice.
  useEffect(() => {
    if (location.state?.notice)
      navigate(location.pathname + location.search, {
        replace: true,
        state: null,
      })
  }, [location.state, location.pathname, location.search, navigate])
  function change(field: string, value: string) {
    // Compose rapid interactions before the router has committed its next render.
    const next = new URLSearchParams(queryRef.current)
    if (field !== 'page') next.delete('page')
    if (value) next.set(field, value)
    else next.delete(field)
    const normalized = expiryAlerts
      ? expiryQuery(readExpiryListState(next), mode)
      : listQuery(readListState(next))
    queryRef.current = normalized.toString()
    setQuery(normalized, { replace: field === 'search' })
  }
  function clearFilters() {
    const next = toQuery({ page_size: params.page_size })
    // Subsequent controls can fire before the router commits the cleared URL.
    queryRef.current = next.toString()
    setQuery(next)
  }
  const filtered = Boolean(
    params.search || params.category || params.expiry_status,
  )
  const returnTo = location.pathname + (canonical ? `?${canonical}` : '')
  return (
    <>
      <div className="inventory-page-heading">
        <PageHeader
          eyebrow="Clinic inventory"
          title={
            expiryAlerts
              ? 'Expiry Alerts'
              : archived
                ? 'Archived Items'
                : 'All Items'
          }
          description={
            expiryAlerts
              ? 'Monitor the three-calendar-month warning window and already-expired records. Expiring Soon includes today and later near-expiry dates.'
              : archived
                ? 'Archived records are excluded from active inventory and expiry alerts. Restore them when needed.'
                : 'Browse and manage the clinic’s pharmaceutical inventory.'
          }
        />
        <div className="page-actions">
          {!archived && (
            <Link
              className="ui-button ui-button--primary"
              to="/items/new"
              state={{ returnTo }}
            >
              Add New Item
            </Link>
          )}
          <Button
            variant="secondary"
            disabled={items.pending}
            onClick={() => {
              items.refresh()
              if (expiryAlerts) summary.refresh()
            }}
          >
            {items.pending && response ? 'Refreshing…' : 'Refresh'}
          </Button>
        </div>
      </div>
      {expiryAlerts && (
        <>
          <ExpiryOverview />
          <nav
            className="expiry-view-navigation"
            aria-label="Expiry alert views"
          >
            {(['soon', 'expired'] as const).map((view) => (
              <Link
                key={view}
                className={`ui-button ${mode === view ? 'ui-button--primary' : 'ui-button--secondary'}`}
                aria-current={mode === view ? 'page' : undefined}
                to={`?${expiryQuery({ ...params, page: 1 }, view)}`}
              >
                {view === 'soon' ? 'Expiring Soon' : 'Expired'}
              </Link>
            ))}
          </nav>
        </>
      )}
      {feedback && (
        <Feedback message={feedback} onDismiss={() => setFeedback('')} />
      )}
      {categories.error && (
        <Alert>
          <p>
            Categories could not be loaded. {inventoryError(categories.error)}
          </p>
          <Button variant="secondary" onClick={categories.refresh}>
            Retry categories
          </Button>
        </Alert>
      )}
      <InventoryFilters
        params={params}
        categories={categories.data ?? []}
        categoriesLoading={!categories.data}
        onChange={change}
        fixedStatus={expiryAlerts}
        onClear={clearFilters}
      />
      <DataFreshness
        lastSuccess={items.lastSuccess}
        stale={items.stale}
        offline={items.offline}
        pending={items.pending}
      />
      {items.error && (
        <ErrorState
          title={
            response
              ? 'Refresh failed — showing previously loaded records'
              : 'Unable to load inventory'
          }
          description={inventoryError(items.error)}
          onRetry={items.refresh}
        />
      )}
      {items.pending && !response && (
        <LoadingState
          label={response ? 'Refreshing inventory…' : 'Loading inventory…'}
        />
      )}
      {response && (
        <>
          <p className="inventory-count" role="status">
            {response.count} matching{' '}
            {response.count === 1 ? 'record' : 'records'}
            {items.error
              ? ' · Refresh failed; these records may be out of date.'
              : ''}
          </p>
          {response.results.length ? (
            <div className="inventory-results" aria-busy={items.pending}>
              <InventoryTable
                items={response.results}
                returnTo={returnTo}
                onSelect={setSelected}
                actionRef={trigger}
              />
              <InventoryCards
                items={response.results}
                returnTo={returnTo}
                onSelect={setSelected}
                actionRef={trigger}
              />
            </div>
          ) : (
            <Card>
              <EmptyState
                title={
                  filtered
                    ? 'No matching items'
                    : expiryAlerts
                      ? mode === 'soon'
                        ? 'No near-expiry items'
                        : 'No expired items'
                      : archived
                        ? 'No archived items'
                        : 'No inventory items yet'
                }
                description={
                  filtered
                    ? 'Try another search or clear your filters.'
                    : expiryAlerts
                      ? 'No active records match this expiry monitoring mode.'
                      : archived
                        ? 'Archived pharmaceutical records will appear here.'
                        : 'Add your first pharmaceutical item to start managing inventory.'
                }
                action={
                  filtered ? (
                    <Button variant="secondary" onClick={clearFilters}>
                      Clear Filters
                    </Button>
                  ) : !archived ? (
                    <Link
                      className="ui-button ui-button--primary"
                      to="/items/new"
                      state={{ returnTo }}
                    >
                      Add your first item
                    </Link>
                  ) : undefined
                }
              />
            </Card>
          )}
          <InventoryPagination
            response={response}
            page={items.data?.page ?? params.page}
            size={params.page_size}
            pending={items.pending}
            onChange={change}
          />
        </>
      )}
      {selected && (
        <ItemActionDialog
          key={selected.id}
          item={selected}
          triggerRef={trigger}
          onClose={() => setSelected(null)}
          onSuccess={() => {
            setFeedback(
              `Pharmaceutical item ${archived ? 'restored' : 'archived'} successfully.`,
            )
            setSelected(null)
          }}
        />
      )}
    </>
  )
}

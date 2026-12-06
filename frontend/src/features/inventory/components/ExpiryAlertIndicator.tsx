import { useExpirySummary } from '../hooks/useExpirySummary'
export function ExpiryAlertIndicator({ id }: { id: string }) {
  const { data, pending, error, stale } = useExpirySummary()
  const count = data ? data.expiring_soon_items + data.expired_items : undefined
  const previous = Boolean(data && (stale || pending || error))
  const description =
    count === undefined
      ? error
        ? 'Expiry attention count unavailable.'
        : 'Loading expiry attention count.'
      : `${previous ? 'Previously loaded: ' : ''}${count} expiry attention ${count === 1 ? 'record' : 'records'}.${error ? ' Refresh failed.' : pending ? ' Refreshing.' : ''}`
  const display =
    count === undefined
      ? error
        ? '!'
        : '…'
      : count > 0
        ? count > 99
          ? '99+'
          : String(count)
        : ''
  return (
    <>
      {display && (
        <span
          className={`expiry-nav-count ${previous || error ? 'expiry-nav-count--stale' : ''}`}
          aria-hidden="true"
          title={description}
        >
          {display}
          {previous ? '*' : ''}
        </span>
      )}
      <span id={id} hidden>
        {description}
      </span>
    </>
  )
}

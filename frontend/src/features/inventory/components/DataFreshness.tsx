export function DataFreshness({
  lastSuccess,
  stale,
  offline,
  pending,
}: {
  lastSuccess?: number
  stale?: boolean
  offline?: boolean
  pending: boolean
}) {
  if (lastSuccess === undefined && !offline) return null
  return (
    <p className="data-freshness">
      {offline
        ? 'Connection appears offline. Expiry information may be outdated. '
        : stale
          ? 'Previously loaded data; expiry information may be outdated. '
          : ''}
      {pending && lastSuccess !== undefined ? 'Refreshing… ' : ''}
      {lastSuccess !== undefined && (
        <>
          Last retrieved{' '}
          <time dateTime={new Date(lastSuccess).toISOString()}>
            {new Intl.DateTimeFormat('en-GB', {
              timeZone: 'Asia/Colombo',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }).format(lastSuccess)}{' '}
            (Asia/Colombo)
          </time>
          . Retrieval time, not record modification time.
        </>
      )}
    </p>
  )
}

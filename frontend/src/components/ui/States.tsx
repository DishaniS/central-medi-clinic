import type { ReactNode } from 'react'
import { Button } from './Button'
import { Icon } from './Icon'
import type { IconName } from './Icon'

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="loading-state" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

export function EmptyState({
  title,
  description,
  action,
  icon = 'items',
}: {
  title: string
  description: string
  action?: ReactNode
  icon?: IconName
}) {
  return (
    <section className="empty-state">
      <span className="empty-state-icon">
        <Icon name={icon} width="28" height="28" />
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      {action && <div className="empty-state-action">{action}</div>}
    </section>
  )
}

export function Alert({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="ui-alert">
      <Icon name="info" />
      <div>{children}</div>
    </div>
  )
}

export function ErrorState({
  title = 'Unable to load this page',
  description,
  onRetry,
}: {
  title?: string
  description: string
  onRetry?: () => void
}) {
  return (
    <section className="error-state">
      <Alert>
        <h2>{title}</h2>
        <p>{description}</p>
      </Alert>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </section>
  )
}

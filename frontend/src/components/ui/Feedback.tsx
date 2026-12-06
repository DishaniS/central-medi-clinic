import { Button } from './Button'
export function Feedback({
  message,
  onDismiss,
}: {
  message: string
  onDismiss: () => void
}) {
  return (
    <div className="feedback">
      <p role="status">{message}</p>
      <Button
        variant="ghost"
        onClick={onDismiss}
        aria-label="Dismiss success message"
      >
        Dismiss
      </Button>
    </div>
  )
}

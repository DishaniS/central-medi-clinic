import type { ExpiryStatus } from '../types/inventory'

interface StatusPresentation {
  label: string
  rowBackground: string
  textColor: string
  icon: string
}

// Static styling data for future components; backend status is authoritative.
// Keep the label visible; icons/colors alone must not communicate the state.
export const expiryStatusPresentation: Record<
  ExpiryStatus,
  Readonly<StatusPresentation>
> = {
  normal: {
    label: 'Normal',
    rowBackground: '#FFFFFF',
    textColor: '#111827',
    icon: '✓',
  },
  expiring_soon: {
    label: 'Expiring Soon',
    rowBackground: '#FECACA',
    textColor: '#991B1B',
    icon: '!',
  },
  expired: {
    label: 'Expired',
    rowBackground: '#B91C1C',
    textColor: '#FFFFFF',
    icon: '×',
  },
}

export function getExpiryPresentation(
  status: ExpiryStatus,
  remainingDays: number,
): StatusPresentation {
  const presentation = expiryStatusPresentation[status]
  return {
    ...presentation,
    label:
      status === 'expiring_soon' && remainingDays === 0
        ? 'Expires Today'
        : presentation.label,
  }
}

export function formatRemainingDays(remainingDays: number): string {
  if (remainingDays === 0) return 'Expires today'
  const days = Math.abs(remainingDays)
  const unit = days === 1 ? 'day' : 'days'
  return remainingDays < 0
    ? `Expired ${days} ${unit} ago`
    : `${days} ${unit} remaining`
}

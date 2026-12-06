import { describe, expect, it } from 'vitest'
import {
  expiryStatusPresentation,
  formatRemainingDays,
  getExpiryPresentation,
} from './expiryPresentation'

describe('presentation uses backend status and remaining calendar days', () => {
  it.each([
    ['normal', 91, 'Normal', '#FFFFFF', '#111827'],
    ['expiring_soon', 31, 'Expiring Soon', '#FECACA', '#991B1B'],
    ['expired', -6, 'Expired', '#B91C1C', '#FFFFFF'],
  ] as const)(
    'maps %s to readable labels, icons, and requested colors',
    (status, days, label, background, color) => {
      const value = getExpiryPresentation(status, days)
      expect(value.label).toBe(label)
      expect(value.rowBackground).toBe(background)
      expect(value.textColor).toBe(color)
      expect(value.icon.length).toBeGreaterThan(0)
    },
  )

  it('labels zero days Expires Today while retaining warning styling', () => {
    const value = getExpiryPresentation('expiring_soon', 0)
    expect(value).toEqual({
      ...expiryStatusPresentation.expiring_soon,
      label: 'Expires Today',
    })
    expect(expiryStatusPresentation.expiring_soon.label).toBe('Expiring Soon')
  })

  it.each([
    [1, '1 day remaining'],
    [31, '31 days remaining'],
    [0, 'Expires today'],
    [-1, 'Expired 1 day ago'],
    [-6, 'Expired 6 days ago'],
  ])('formats backend remaining_days=%s', (days, expected) => {
    expect(formatRemainingDays(days)).toBe(expected)
  })
})

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Button, IconButton } from './Button'
import { Input, Select } from './Fields'
import { EmptyState, ErrorState, LoadingState } from './States'
import { ExpiryStatusBadge } from '../../features/inventory/components/ExpiryStatusBadge'
import { expiryStatusPresentation } from '../../features/inventory/utils/expiryPresentation'

describe('shared UI foundation', () => {
  it.each(['primary', 'secondary', 'destructive', 'ghost'] as const)(
    'provides a native %s button that does not submit by default',
    async (variant) => {
      const click = vi.fn()
      const submit = vi.fn((event) => event.preventDefault())
      render(
        <form onSubmit={submit}>
          <Button variant={variant} onClick={click}>
            Action
          </Button>
        </form>,
      )
      await userEvent.click(screen.getByRole('button', { name: 'Action' }))
      expect(click).toHaveBeenCalledTimes(1)
      expect(submit).not.toHaveBeenCalled()
      expect(screen.getByRole('button')).toHaveAttribute('type', 'button')
    },
  )
  it('allows explicit submit buttons', async () => {
    const submit = vi.fn((event) => event.preventDefault())
    render(
      <form onSubmit={submit}>
        <Button type="submit">Save</Button>
      </form>,
    )
    await userEvent.click(screen.getByRole('button'))
    expect(submit).toHaveBeenCalledTimes(1)
  })
  it('disables pending and disabled actions and announces pending work', async () => {
    const click = vi.fn()
    render(
      <>
        <Button loading onClick={click}>
          Working
        </Button>
        <Button disabled onClick={click}>
          Unavailable
        </Button>
      </>,
    )
    const pending = screen.getByRole('button', { name: 'Working' })
    expect(pending).toBeDisabled()
    expect(pending).toHaveAttribute('aria-busy', 'true')
    await userEvent.click(pending)
    await userEvent.click(screen.getByRole('button', { name: 'Unavailable' }))
    expect(click).not.toHaveBeenCalled()
  })
  it('names icon-only buttons', () => {
    render(
      <IconButton label="Close panel">
        <span aria-hidden="true">×</span>
      </IconButton>,
    )
    expect(screen.getByRole('button', { name: 'Close panel' })).toHaveAttribute(
      'type',
      'button',
    )
  })
  it('associates native input labels, requirements, hints and errors', () => {
    render(
      <Input
        label="Item name"
        required
        hint="Use the label on the pack."
        error="Enter a name."
      />,
    )
    const input = screen.getByRole('textbox', {
      name: /Item name\s*\(required\)/,
    })
    expect(input).toBeRequired()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription(
      'Use the label on the pack. Enter a name.',
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name.')
  })
  it('preserves select semantics, disabled state and external descriptions', () => {
    render(
      <>
        <p id="external">Provided externally.</p>
        <Select
          label="Category"
          disabled
          aria-describedby="external"
          hint="Choose one."
          error="Choose a category."
        >
          <option>Tablets</option>
        </Select>
      </>,
    )
    const select = screen.getByRole('combobox', { name: 'Category' })
    expect(select).toBeDisabled()
    expect(select).toHaveAccessibleDescription(
      'Provided externally. Choose one. Choose a category.',
    )
    expect(select).toHaveAttribute('aria-invalid', 'true')
  })
  it('renders an empty state with a real optional action', async () => {
    const action = vi.fn()
    render(
      <EmptyState
        title="No items"
        description="Add an item when ready."
        action={<Button onClick={action}>Add item</Button>}
      />,
    )
    expect(screen.getByRole('heading', { name: 'No items' })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }))
    expect(action).toHaveBeenCalledOnce()
  })
  it('only offers retry when a callback exists', async () => {
    const retry = vi.fn()
    const { rerender } = render(<ErrorState description="Please try later." />)
    expect(screen.getByRole('alert')).toHaveTextContent('Please try later.')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    rerender(<ErrorState description="Please try later." onRetry={retry} />)
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledOnce()
  })
  it('announces actual loading work', () => {
    render(<LoadingState label="Loading inventory…" />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading inventory…')
  })
  it.each([
    ['normal', 31, 'Normal', '31 days remaining'],
    ['expiring_soon', 1, 'Expiring Soon', '1 day remaining'],
    ['expired', -6, 'Expired', 'Expired 6 days ago'],
    ['expiring_soon', 0, 'Expires Today', 'Expires today'],
  ] as const)(
    'presents backend %s/%i without consulting the browser clock',
    (status, days, label, remaining) => {
      const now = vi.spyOn(Date, 'now').mockImplementation(() => {
        throw new Error('Do not calculate dates in the badge')
      })
      try {
        render(
          <ExpiryStatusBadge expiry_status={status} remaining_days={days} />,
        )
        expect(screen.getByText(label)).toHaveStyle({
          backgroundColor: expiryStatusPresentation[status].rowBackground,
          color: expiryStatusPresentation[status].textColor,
        })
        expect(screen.getByText(remaining, { exact: true })).toBeVisible()
      } finally {
        now.mockRestore()
      }
    },
  )
})

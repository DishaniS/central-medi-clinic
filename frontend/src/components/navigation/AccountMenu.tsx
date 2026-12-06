import { useRef, useState } from 'react'
import { Alert } from '../ui/States'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Icon } from '../ui/Icon'

export interface AccountActions {
  username: string
  pending: boolean
  error: string
  onSignOut: () => Promise<void>
}

export function AccountMenu({
  username,
  pending,
  error,
  onSignOut,
}: AccountActions) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="account-trigger"
        aria-label="Open account menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={pending}
        onClick={() => setOpen(true)}
      >
        <span className="account-avatar">
          <Icon name="account" />
        </span>
        <span className="account-name" title={username}>
          @{username}
        </span>
        <Icon name="chevron" />
      </button>
      {open && (
        <Dialog
          title="Account"
          className="account-dialog"
          triggerRef={trigger}
          onClose={() => setOpen(false)}
        >
          <p className="account-identity">Signed in as {username}</p>
          {error && <Alert>{error}</Alert>}
          <Button
            variant="secondary"
            loading={pending}
            onClick={onSignOut}
            className="account-signout"
          >
            <Icon name="logout" />
            {pending ? 'Signing out…' : 'Sign out'}
          </Button>
        </Dialog>
      )}
    </>
  )
}

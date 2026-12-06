import { useEffect, useId, useRef, useState } from 'react'
import { ExpiryAlertIndicator } from '../../features/inventory/components/ExpiryAlertIndicator'
import { NavLink, useLocation } from 'react-router-dom'
import { Alert } from '../ui/States'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Icon } from '../ui/Icon'
import type { AccountActions } from './AccountMenu'
import { isNavigationActive, navigation } from './navigation'

export function MobileNavigation({
  username,
  pending,
  error,
  onSignOut,
}: AccountActions) {
  const { pathname } = useLocation()
  const alertDescription = useId()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open || !window.matchMedia) return
    const desktop = window.matchMedia('(min-width: 1024px)')
    const close = () => {
      if (desktop.matches) setOpen(false)
    }
    desktop.addEventListener('change', close)
    return () => desktop.removeEventListener('change', close)
  }, [open])
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <>
      <nav className="mobile-navigation" aria-label="Mobile navigation">
        {navigation.slice(0, 4).map((item) => {
          const active = isNavigationActive(item.to, pathname)
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to !== '/items'}
              aria-current={active ? 'page' : false}
              aria-describedby={
                item.to === '/expiry-alerts' ? alertDescription : undefined
              }
              className={`mobile-link ${active ? 'is-active' : ''}`}
            >
              <span className="mobile-nav-icon">
                <Icon name={item.icon} />
                {item.to === '/expiry-alerts' && (
                  <ExpiryAlertIndicator id={alertDescription} />
                )}
              </span>
              <span>{item.shortLabel}</span>
            </NavLink>
          )
        })}
        <button
          ref={trigger}
          type="button"
          className={`mobile-link ${pathname === '/items/archived' ? 'is-active' : ''}`}
          aria-label="More navigation"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-current={pathname === '/items/archived' ? 'page' : undefined}
          onClick={() => setOpen(true)}
        >
          <Icon name="more" />
          <span>More</span>
        </button>
      </nav>
      {open && (
        <Dialog
          title="More"
          className="more-dialog"
          triggerRef={trigger}
          onClose={() => setOpen(false)}
        >
          <p className="account-identity">Signed in as {username}</p>
          <nav aria-label="More navigation options">
            <NavLink
              to="/items/archived"
              onClick={() => setOpen(false)}
              className="more-nav-link"
            >
              <Icon name="archive" />
              Archived Items
            </NavLink>
          </nav>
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

import { NavLink, useLocation } from 'react-router-dom'
import { useId } from 'react'
import { ExpiryAlertIndicator } from '../../features/inventory/components/ExpiryAlertIndicator'
import logo from '../../assets/clinic-logo.png'
import { Icon } from '../ui/Icon'
import { Button } from '../ui/Button'
import type { AccountActions } from './AccountMenu'
import { isNavigationActive, navigation } from './navigation'

export function Sidebar({
  pending,
  error,
  onSignOut,
}: Pick<AccountActions, 'pending' | 'error' | 'onSignOut'>) {
  const { pathname } = useLocation()
  const alertDescription = useId()
  return (
    <aside className="app-sidebar">
      <div className="sidebar-brand">
        <img src={logo} alt="Central Medi Clinic logo" />
        <p className="clinic-name">Central Medi Clinic</p>
        <p>
          Pharmaceutical Store &amp;
          <br />
          Expiry Management System
        </p>
      </div>
      <nav className="sidebar-navigation" aria-label="Primary navigation">
        <p className="navigation-caption">Workspace</p>
        {navigation.map((item) => {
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
              className={`sidebar-link ${active ? 'is-active' : ''}`}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.to === '/expiry-alerts' && (
                <ExpiryAlertIndicator id={alertDescription} />
              )}
            </NavLink>
          )
        })}
      </nav>
      <div className="sidebar-account">
        <Button
          variant="ghost"
          aria-label="Sign out of clinic"
          loading={pending}
          onClick={onSignOut}
        >
          <Icon name="logout" />
          {pending ? 'Signing out…' : 'Sign out'}
        </Button>
        {error && (
          <p className="field-error" aria-live="polite">
            {error}
          </p>
        )}
      </div>
      <div className="sidebar-footer">
        <Icon name="shield" />
        <div>
          <p>Private clinic workspace</p>
          <span>Secure session access</span>
        </div>
      </div>
    </aside>
  )
}

import logo from '../../assets/clinic-logo.png'
import { AccountMenu } from './AccountMenu'
import type { AccountActions } from './AccountMenu'

export function AppHeader({
  title,
  ...account
}: AccountActions & { title: string }) {
  return (
    <header className="app-header">
      <div className="header-inner">
        <div className="header-page">
          <img
            className="mobile-logo"
            src={logo}
            alt="Central Medi Clinic logo"
          />
          <div className="header-titles">
            <p className="header-clinic">Central Medi Clinic</p>
            <p className="header-title">{title}</p>
          </div>
        </div>
        <AccountMenu {...account} />
      </div>
    </header>
  )
}

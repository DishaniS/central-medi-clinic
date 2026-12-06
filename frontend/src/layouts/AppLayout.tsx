import { useLayoutEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from '../components/navigation/Sidebar'
import { AppHeader } from '../components/navigation/AppHeader'
import { MobileNavigation } from '../components/navigation/MobileNavigation'
import { pageTitle } from '../components/navigation/navigation'
import { PageContainer } from '../components/ui/Page'
import { useAuth } from '../features/auth/hooks/useAuth'
import { useSignOut } from '../features/auth/hooks/useSignOut'
import { ExpirySummaryProvider } from '../features/inventory/ExpirySummaryProvider'
import { BackendConnection } from '../components/BackendConnection'

export function AppLayout() {
  const { state } = useAuth()
  const { pending, error, signOut } = useSignOut()
  const location = useLocation()
  const main = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    main.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [location.pathname])
  const actions = {
    username: state.user?.username ?? '',
    pending,
    error,
    onSignOut: signOut,
  }
  return (
    <ExpirySummaryProvider key={`${state.user?.id}:${state.user?.username}`}>
      <div className="app-shell">
        <a className="skip-link" href="#main-content">
          Skip to main content
        </a>
        <Sidebar {...actions} />
        <div className="app-workspace">
          <AppHeader
            key={location.key}
            title={pageTitle(location.pathname)}
            {...actions}
          />
          <main ref={main} id="main-content" tabIndex={-1}>
            <PageContainer>
              <Outlet />
            </PageContainer>
          </main>
          <footer className="app-footer">
            Central Medi Clinic · Private clinic workspace
            <BackendConnection />
          </footer>
        </div>
        <MobileNavigation key={location.key} {...actions} />
      </div>
    </ExpirySummaryProvider>
  )
}

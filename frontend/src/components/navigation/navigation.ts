import type { IconName } from '../ui/Icon'

export const navigation = [
  { to: '/', label: 'Dashboard', shortLabel: 'Home', icon: 'home' },
  { to: '/items', label: 'All Items', shortLabel: 'Items', icon: 'items' },
  { to: '/items/new', label: 'Add New Item', shortLabel: 'Add', icon: 'add' },
  {
    to: '/expiry-alerts',
    label: 'Expiry Alerts',
    shortLabel: 'Alerts',
    icon: 'alerts',
  },
  {
    to: '/items/archived',
    label: 'Archived Items',
    shortLabel: 'More',
    icon: 'archive',
  },
] satisfies { to: string; label: string; shortLabel: string; icon: IconName }[]

export function isNavigationActive(to: string, pathname: string) {
  pathname = pathname.replace(/\/$/, '') || '/'
  return (
    pathname === to ||
    (to === '/items' && /^\/items\/[^/]+\/edit\/?$/.test(pathname))
  )
}

export function pageTitle(pathname: string) {
  if (/^\/items\/[^/]+\/edit\/?$/.test(pathname)) return 'Edit Item'
  return (
    navigation.find((item) => isNavigationActive(item.to, pathname))?.label ??
    'Page not found'
  )
}

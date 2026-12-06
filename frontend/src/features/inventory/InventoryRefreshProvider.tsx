import { useEffect, useState, type ReactNode } from 'react'
import { RefreshContext } from './RefreshContext'
import {
  onInventoryMutation,
  refreshInventory,
} from './services/inventoryEvents'
import { colomboDate } from './utils/colomboDate'

export const INVENTORY_REFRESH_INTERVAL_MS = 60_000
// Mounted inside the existing authenticated shell; authentication has its own checks.
export function InventoryRefreshProvider({
  children,
}: {
  children: ReactNode
}) {
  const [connection, setConnection] = useState(() => ({
    offline: !navigator.onLine,
    recoveryAt: 0,
  }))
  useEffect(() => {
    let offline = !navigator.onLine
    let date = colomboDate()
    let lastSignal = -Infinity
    let requiredOnResume = false
    const signal = (required = false) => {
      if (required) requiredOnResume = true
      if (document.visibilityState !== 'visible' || offline) return
      const now = Date.now()
      const next = colomboDate(new Date(now))
      const rollover = next !== date
      date = next
      if (
        !requiredOnResume &&
        !rollover &&
        now >= lastSignal &&
        now - lastSignal < 1000
      )
        return
      lastSignal = now
      const mustRefresh = requiredOnResume || rollover
      requiredOnResume = false
      refreshInventory(mustRefresh)
    }
    const disconnected = () => {
      offline = true
      setConnection((previous) => ({ ...previous, offline: true }))
    }
    const connected = () => {
      const recovering = offline
      if (offline) {
        offline = false
        setConnection({ offline: false, recoveryAt: Date.now() })
        lastSignal = -Infinity
      }
      signal(recovering)
    }
    const unsubscribeMutation = onInventoryMutation(() => {
      lastSignal = Date.now()
    })
    const resume = () => signal()
    const timer = window.setInterval(resume, INVENTORY_REFRESH_INTERVAL_MS)
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('offline', disconnected)
    window.addEventListener('online', connected)
    return () => {
      unsubscribeMutation()
      window.clearInterval(timer)
      window.removeEventListener('focus', resume)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('offline', disconnected)
      window.removeEventListener('online', connected)
    }
  }, [])
  return (
    <RefreshContext.Provider value={{ coordinated: true, ...connection }}>
      {children}
    </RefreshContext.Provider>
  )
}

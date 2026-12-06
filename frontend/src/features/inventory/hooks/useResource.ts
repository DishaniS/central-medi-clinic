import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { RefreshContext } from '../RefreshContext'
import {
  onInventoryMutation,
  onInventoryRefresh,
} from '../services/inventoryEvents'

interface Resource<T> {
  key: string
  data?: T
  pending: boolean
  error?: unknown
  lastSuccess?: number
}
// Per-mounted-view resources: obsolete responses cannot update a newer key or unmounted view.
// Focus events share the current in-flight read. Unsafe writes never use this hook.
export function useResource<T>(
  key: string,
  load: () => Promise<T>,
  revalidateOnFocus = false,
  revalidateOnMutation = false,
) {
  const { coordinated, offline, recoveryAt } = useContext(RefreshContext)
  const [state, setState] = useState<Resource<T>>({ key, pending: true })
  const refreshRef = useRef<() => void>(() => {})
  useEffect(() => {
    let active = true
    let inFlight = false
    let refreshQueued = false
    let lastFocus = 0
    let invalidation = 0
    const run = async () => {
      if (!active || inFlight) return
      inFlight = true
      const version = invalidation
      setState((previous) => ({
        key,
        data: previous.key === key ? previous.data : undefined,
        pending: true,
        lastSuccess: previous.key === key ? previous.lastSuccess : undefined,
      }))
      try {
        const data = await load()
        if (active && version === invalidation)
          setState({ key, data, pending: false, lastSuccess: Date.now() })
      } catch (error: unknown) {
        if (active && version === invalidation)
          setState((previous) => ({ ...previous, key, pending: false, error }))
      } finally {
        inFlight = false
        if (active && refreshQueued) {
          refreshQueued = false
          void run()
        }
      }
    }
    refreshRef.current = () => {
      // A mutation needs a read after completion, even if focus started an older
      // read. Focus events themselves still share the current in-flight read.
      if (inFlight) refreshQueued = true
      else void run()
    }
    const unsubscribe = revalidateOnMutation
      ? onInventoryMutation(() => {
          invalidation++
          refreshRef.current()
        })
      : () => {}
    // Routine signals coalesce; confirmed mutations and explicit retries queue one read.
    const unsubscribeRefresh = revalidateOnMutation
      ? onInventoryRefresh((required) => {
          if (required) {
            invalidation++
            refreshRef.current()
          } else void run()
        })
      : () => {}
    void Promise.resolve().then(run)
    const focus = () => {
      if (
        document.visibilityState !== 'visible' ||
        Date.now() - lastFocus < 1000
      )
        return
      lastFocus = Date.now()
      void run()
    }
    if (revalidateOnFocus && !coordinated) {
      window.addEventListener('focus', focus)
      document.addEventListener('visibilitychange', focus)
    }
    return () => {
      active = false
      unsubscribe()
      unsubscribeRefresh()
      refreshRef.current = () => {}
      window.removeEventListener('focus', focus)
      document.removeEventListener('visibilitychange', focus)
    }
  }, [key, load, revalidateOnFocus, revalidateOnMutation, coordinated])
  const refresh = useCallback(() => refreshRef.current(), [])
  const current = state.key === key ? state : { key, pending: true }
  const stale = Boolean(
    current.data !== undefined &&
    (current.pending ||
      current.error ||
      offline ||
      current.lastSuccess === undefined ||
      current.lastSuccess < recoveryAt),
  )
  return { ...current, refresh, stale, offline }
}

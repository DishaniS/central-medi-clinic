import { useEffect, useState } from 'react'
import { api } from '../services/api'
import type { ConnectionStatus, HealthResponse } from '../types/health'

export function useHealthCheck() {
  const [status, setStatus] = useState<ConnectionStatus>('Loading')

  useEffect(() => {
    const controller = new AbortController()
    api
      .get<HealthResponse>('health/', { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          setStatus(
            data.status === 'ok' && data.service === 'Central Medi Clinic API'
              ? 'Connected'
              : 'Disconnected',
          )
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('Disconnected')
      })
    return () => controller.abort()
  }, [])

  return status
}

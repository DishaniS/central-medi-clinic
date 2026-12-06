import { createContext } from 'react'
export const RefreshContext = createContext({
  coordinated: false,
  offline: false,
  recoveryAt: 0,
})

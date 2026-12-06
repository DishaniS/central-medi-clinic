import { useHealthCheck } from '../hooks/useHealthCheck'
export function BackendConnection() {
  const status = useHealthCheck()
  return (
    <span className="backend-connection">
      Backend: <span>{status}</span>
    </span>
  )
}

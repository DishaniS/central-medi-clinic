import axios from 'axios'
import type { ApiError } from '../types/auth'

export function isAuthenticationRequired(error: unknown) {
  return (
    axios.isAxiosError<ApiError>(error) &&
    (error.response?.status === 401 ||
      error.response?.data?.code === 'authentication_required')
  )
}

export function authErrorMessage(error: unknown) {
  if (!axios.isAxiosError<ApiError>(error) || !error.response) {
    return 'Unable to connect. Check your connection and try again.'
  }
  if (error.response.status === 429) {
    const seconds = Number(error.response.headers['retry-after'])
    const minutes = Math.ceil(
      (Number.isFinite(seconds) && seconds > 0 ? seconds : 900) / 60,
    )
    return `Too many login attempts. Please wait ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} before trying again.`
  }
  if (error.response.data?.code === 'csrf_failed') {
    return 'Your security token changed. Please try again.'
  }
  return (
    error.response.data?.detail ??
    'The request could not be completed. Please try again.'
  )
}

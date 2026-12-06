export interface User {
  id: number
  username: string
}
export interface Credentials {
  username: string
  password: string
}
export interface LoginResponse {
  message: string
  user: User
}
export interface ApiError {
  detail?: string
  code?: string
  errors?: Record<string, string[]>
}
export type AuthState =
  | { status: 'loading'; user: null }
  | { status: 'authenticated'; user: User }
  | { status: 'anonymous'; user: null }
  | { status: 'error'; user: null }

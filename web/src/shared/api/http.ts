import axios from 'axios'
import type { User } from './types'

export interface ApiEnvelope<T> {
  code: number
  message: string
  data: T
}

export class ApiError extends Error {
  readonly status?: number
  readonly code?: number

  constructor(message: string, status?: number, code?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

/** 后端对重复投递或已被并发处理的意向统一返回业务码 40900。 */
export function isConflictError(error: unknown): error is Error & { code: number } {
  return error instanceof Error && (error as { code?: unknown }).code === 40900
}

const TOKEN_KEY = 'sjm_token'
const USER_KEY = 'sjm_user'
export const sessionExpired = 'sjm:session-expired'

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

export const userStore = {
  get: <T>(): T | null => {
    const raw = localStorage.getItem(USER_KEY)
    if (!raw) return null
    try {
      return JSON.parse(raw) as T
    } catch {
      return null
    }
  },
  // updateProfile also returns the phone, bio and resume. Keep only the account summary.
  set: ({ id, name, email, role, createdAt, disabled }: User) =>
    localStorage.setItem(USER_KEY, JSON.stringify({ id, name, email, role, createdAt, disabled })),
  clear: () => localStorage.removeItem(USER_KEY),
}

export const http = axios.create({ baseURL: '', timeout: 20000 })

http.interceptors.request.use((config) => {
  const token = tokenStore.get()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

http.interceptors.response.use(
  (resp) => resp,
  (error) => {
    const token = tokenStore.get()
    const code = error?.response?.data?.code
    if (
      token &&
      error?.config?.headers?.Authorization === `Bearer ${token}` &&
      (code === 40100 || code === 40102 || (code === 40301 && error.config.url !== '/api/auth/login'))
    ) {
      tokenStore.clear()
      userStore.clear()
      window.dispatchEvent(new Event(sessionExpired))
    }
    const msg = error?.response?.data?.message || error.message || '请求失败'
    const status = typeof error?.response?.status === 'number' ? error.response.status : undefined
    const businessCode = typeof code === 'number' ? code : undefined
    return Promise.reject(new ApiError(msg, status, businessCode))
  },
)

export function unwrap<T>(payload: ApiEnvelope<T>): T {
  return payload.data
}

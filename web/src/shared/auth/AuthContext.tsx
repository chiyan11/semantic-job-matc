import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { sessionExpired, tokenStore, userStore } from '../api/http'
import type { User } from '../api/types'

interface AuthState {
  user: User | null
  signIn: (token: string, user: User) => void
  updateUser: (user: User) => void
  signOut: () => void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<User | null>(() => (tokenStore.get() ? userStore.get<User>() : null))

  useEffect(() => {
    const sync = () => {
      queryClient.clear()
      setUser(tokenStore.get() ? userStore.get<User>() : null)
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === 'sjm_token' || event.key === 'sjm_user') sync()
    }
    window.addEventListener(sessionExpired, sync)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(sessionExpired, sync)
      window.removeEventListener('storage', onStorage)
    }
  }, [queryClient])

  const value = useMemo<AuthState>(
    () => ({
      user,
      signIn: (token, nextUser) => {
        queryClient.clear()
        tokenStore.set(token)
        userStore.set(nextUser)
        setUser(nextUser)
      },
      updateUser: (nextUser) => {
        if (user?.id !== nextUser.id || userStore.get<User>()?.id !== nextUser.id) return
        userStore.set(nextUser)
        setUser(nextUser)
      },
      signOut: () => {
        queryClient.clear()
        tokenStore.clear()
        userStore.clear()
        setUser(null)
      },
    }),
    [user, queryClient],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return ctx
}

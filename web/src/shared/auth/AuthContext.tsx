import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { tokenStore, userStore } from '../api/http'
import type { User } from '../api/types'

interface AuthState {
  user: User | null
  signIn: (token: string, user: User) => void
  updateUser: (user: User) => void
  signOut: () => void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => userStore.get<User>())

  const value = useMemo<AuthState>(
    () => ({
      user,
      signIn: (token, nextUser) => {
        tokenStore.set(token)
        userStore.set(nextUser)
        setUser(nextUser)
      },
      updateUser: (nextUser) => {
        userStore.set(nextUser)
        setUser(nextUser)
      },
      signOut: () => {
        tokenStore.clear()
        userStore.clear()
        setUser(null)
      },
    }),
    [user],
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

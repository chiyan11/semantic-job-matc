import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { http, tokenStore } from '../api/http'
import type { User } from '../api/types'
import { AuthProvider, useAuth } from './AuthContext'

const seeker: User = {
  id: 1,
  email: 'example@test.local',
  role: 'seeker',
  name: '测试用户',
  disabled: false,
  createdAt: '2026-01-01',
}

function fixture() {
  const client = new QueryClient()
  const { result } = renderHook(useAuth, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    ),
  })
  return { client, result }
}

afterEach(() => {
  cleanup()
  localStorage.clear()
})

it('切换账号或退出时清除查询缓存，不持久化简历或电话', () => {
  const { client, result } = fixture()
  expect(result.current.user).toBeNull()
  act(() => result.current.signIn('first', seeker))
  const profile = { ...seeker, resumeText: '保密的简历内容', phone: '12345' }
  act(() => result.current.updateUser(profile))
  expect(localStorage.getItem('sjm_user')).not.toMatch(/resumeText|phone/)
  client.setQueryData(['profile'], profile)
  client.setQueryData(['preference'], { targetTitle: '后端开发工程师', city: '上海', visibility: 'employers' })
  act(() => result.current.signIn('second', { ...seeker, id: 2, role: 'employer' }))
  expect(client.getQueryData(['profile'])).toBeUndefined()
  expect(client.getQueryData(['preference'])).toBeUndefined()
  client.setQueryData(['talents'], ['sample'])
  client.setQueryData(['preference'], { targetTitle: '前端开发工程师', city: '', visibility: 'private' })
  act(() => result.current.signOut())
  expect(result.current.user).toBeNull()
  expect(client.getQueryData(['talents'])).toBeUndefined()
  expect(client.getQueryData(['preference'])).toBeUndefined()
  expect(tokenStore.get()).toBeNull()
})

it('停用时同步退出，旧请求的错误不能清空新会话', async () => {
  const { result } = fixture()
  act(() => result.current.signIn('current', seeker))
  async function denied(token: string) {
    await act(async () => {
      await expect(
        http.get('/api/auth/me', {
          adapter: (config) =>
            Promise.reject({
              config: { ...config, headers: { Authorization: `Bearer ${token}` } },
              response: { status: 403, data: { code: 40301, message: '已停用' } },
            }),
        }),
      ).rejects.toThrow('已停用')
    })
  }
  await denied('old')
  expect(result.current.user?.id).toBe(1)
  await denied('current')
  expect(result.current.user).toBeNull()
  expect(tokenStore.get()).toBeNull()
})

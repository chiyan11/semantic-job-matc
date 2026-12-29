import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MyStats, Profile, Role } from '../../shared/api/types'
import { ProfilePage } from './ProfilePage'

const profileApi = vi.hoisted(() => ({
  fetchProfile: vi.fn(),
  updateProfile: vi.fn(),
  uploadResume: vi.fn(),
  fetchPreference: vi.fn(),
  savePreference: vi.fn(),
  deletePreference: vi.fn(),
}))
const statsApi = vi.hoisted(() => ({ fetchMyStats: vi.fn() }))
const favoritesApi = vi.hoisted(() => ({ fetchFavorites: vi.fn(), removeFavorite: vi.fn() }))
const auth = vi.hoisted(() => ({
  user: null as { id: number; email: string; name: string; role: Role; disabled: boolean; createdAt: string } | null,
  updateUser: vi.fn(),
}))

vi.mock('../auth/api', () => profileApi)
vi.mock('./api', () => statsApi)
vi.mock('../favorites/api', () => favoritesApi)
vi.mock('../../shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: auth.user, updateUser: auth.updateUser, signIn: vi.fn(), signOut: vi.fn() }),
}))

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 })

const oldProfile: Profile = {
  id: 2,
  email: 'seeker@demo.local',
  name: '张三',
  phone: '13800000000',
  bio: '后端开发',
  resumeText: '旧简历文本：了解 Go 与 PostgreSQL',
  role: 'seeker',
  disabled: false,
  createdAt: '2026-01-01',
}
const updatedProfile: Profile = { ...oldProfile, resumeText: '新简历文本：熟悉 Go、PostgreSQL 与向量检索' }
const oldStats: MyStats = { intentsSent: 1, favorites: 0, jobsPublished: 0, intentsReceived: 0, resumeChars: 20 }
const updatedStats: MyStats = { ...oldStats, resumeChars: 26 }

beforeAll(() => {
  const computedStyle = window.getComputedStyle.bind(window)
  window.getComputedStyle = (elt: Element) => computedStyle(elt)
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  })
})

beforeEach(() => {
  auth.user = {
    id: 2,
    email: 'seeker@demo.local',
    name: '张三',
    role: 'seeker',
    disabled: false,
    createdAt: '2026-01-01',
  }
  profileApi.fetchProfile.mockResolvedValueOnce(oldProfile).mockResolvedValue(updatedProfile)
  profileApi.fetchPreference.mockResolvedValue(null)
  statsApi.fetchMyStats.mockResolvedValueOnce(oldStats).mockResolvedValue(updatedStats)
  profileApi.uploadResume.mockResolvedValue({
    filename: 'resume.txt',
    resumeText: updatedProfile.resumeText,
    chars: 26,
  })
  favoritesApi.fetchFavorites.mockResolvedValue({ items: [], total: 0 })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('个人简历附件上传', () => {
  it('解析成功后立即回填并刷新资料与统计，提示附件已保存', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { container } = render(
      <ConfigProvider locale={zhCN}>
        <QueryClientProvider client={client}>
          <MemoryRouter>
            <ProfilePage />
          </MemoryRouter>
        </QueryClientProvider>
      </ConfigProvider>,
    )
    const textarea = await screen.findByLabelText('简历文本')
    await waitFor(() => expect(textarea).toHaveValue(oldProfile.resumeText))

    const input = container.querySelector('input[type="file"]')
    expect(input).not.toBeNull()
    const file = new File(['新简历文本'], 'resume.txt', { type: 'text/plain' })
    fireEvent.change(input as HTMLInputElement, { target: { files: [file] } })

    await waitFor(() => expect(profileApi.uploadResume).toHaveBeenCalledTimes(1))
    expect((profileApi.uploadResume.mock.calls[0][0] as File).name).toBe('resume.txt')
    await waitFor(() => expect(textarea).toHaveValue(updatedProfile.resumeText))
    expect(await screen.findByText('简历附件 resume.txt 已解析并保存（26 字）')).toBeInTheDocument()
    await waitFor(() => expect(profileApi.fetchProfile).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(statsApi.fetchMyStats).toHaveBeenCalledTimes(2))
    expect(client.getQueryData<Profile>(['profile'])?.resumeText).toBe(updatedProfile.resumeText)
  })
})

describe('求职偏好入口角色边界', () => {
  it.each(['employer', 'admin'] as const)('%s 不请求也不显示求职偏好', async (role) => {
    auth.user = { ...auth.user!, role }
    render(
      <ConfigProvider locale={zhCN}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter>
            <ProfilePage />
          </MemoryRouter>
        </QueryClientProvider>
      </ConfigProvider>,
    )

    expect(await screen.findByDisplayValue(oldProfile.name)).toBeInTheDocument()
    expect(screen.queryByText('求职偏好')).not.toBeInTheDocument()
    expect(profileApi.fetchPreference).not.toHaveBeenCalled()
  })
})

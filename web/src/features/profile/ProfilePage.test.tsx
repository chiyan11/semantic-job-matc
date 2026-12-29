import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ConfigProvider, message } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MyStats, Profile, Role, SeekerProfile } from '../../shared/api/types'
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
  message.destroy()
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

async function expectStatistic(title: string, value: string) {
  await waitFor(() => {
    const titleNode = screen.getByText(title)
    const statistic = titleNode.closest('.ant-statistic')
    expect(statistic).not.toBeNull()
    expect(within(statistic as HTMLElement).getByText(value)).toBeInTheDocument()
  })
}

describe('按当前身份展示统计', () => {
  it('求职者看到收到的招聘邀请，同时保留申请、简历和其他统计', async () => {
    statsApi.fetchMyStats.mockReset().mockResolvedValue({
      intentsSent: 2,
      favorites: 4,
      jobsPublished: 9,
      intentsReceived: 8,
      invitationsSent: 7,
      invitationsReceived: 3,
      resumeChars: 38,
    })

    render(
      <ConfigProvider locale={zhCN}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter>
            <ProfilePage />
          </MemoryRouter>
        </QueryClientProvider>
      </ConfigProvider>,
    )

    expect(await screen.findByText('收到的招聘邀请')).toBeInTheDocument()
    await expectStatistic('收到的招聘邀请', '3')
    await expectStatistic('已发送求职意向', '2')
    await expectStatistic('简历文本字数', '38')
    await expectStatistic('我的收藏', '4')
    expect(screen.queryByText('发出的招聘邀请')).toBeNull()
    expect(screen.queryByText('已发布职位')).toBeNull()
    expect(screen.queryByText('收到求职意向')).toBeNull()
  })

  it('企业看到发出的招聘邀请，不显示求职者的收到统计或简历统计', async () => {
    auth.user = { ...auth.user!, id: 1, name: '星云科技', email: 'employer@demo.local', role: 'employer' }
    profileApi.fetchProfile.mockReset().mockResolvedValue({ ...oldProfile, ...auth.user })
    statsApi.fetchMyStats.mockReset().mockResolvedValue({
      intentsSent: 9,
      favorites: 6,
      jobsPublished: 2,
      intentsReceived: 4,
      invitationsSent: 5,
      invitationsReceived: 8,
      resumeChars: 77,
    })

    render(
      <ConfigProvider locale={zhCN}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter>
            <ProfilePage />
          </MemoryRouter>
        </QueryClientProvider>
      </ConfigProvider>,
    )

    expect(await screen.findByText('发出的招聘邀请')).toBeInTheDocument()
    await expectStatistic('已发布职位', '2')
    await expectStatistic('收到求职意向', '4')
    await expectStatistic('发出的招聘邀请', '5')
    await expectStatistic('我的收藏', '6')
    expect(screen.queryByText('收到的招聘邀请')).toBeNull()
    expect(screen.queryByText('已发送求职意向')).toBeNull()
    expect(screen.queryByText('简历文本字数')).toBeNull()
    expect(profileApi.fetchPreference).not.toHaveBeenCalled()
  })
})

describe('收藏的人才展示求职偏好', () => {
  const favoriteTalent: SeekerProfile = {
    id: 9,
    email: 'talent@demo.local',
    name: '李四',
    phone: '13800000000',
    bio: '两年 Go 后端开发',
    resumeText: '熟悉 PostgreSQL 与向量检索',
    createdAt: '2026-01-02T00:00:00Z',
    preference: { targetTitle: '后端开发', city: '杭州', visibility: 'employers' },
  }

  function renderEmployer() {
    auth.user = { ...auth.user!, id: 1, name: '星云科技', email: 'employer@demo.local', role: 'employer' }
    profileApi.fetchProfile.mockReset().mockResolvedValue({ ...oldProfile, ...auth.user })
    statsApi.fetchMyStats.mockReset().mockResolvedValue({
      intentsSent: 0,
      favorites: 1,
      jobsPublished: 1,
      intentsReceived: 0,
      invitationsSent: 0,
      invitationsReceived: 0,
      resumeChars: 0,
    })
    return render(
      <ConfigProvider locale={zhCN}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter>
            <ProfilePage />
          </MemoryRouter>
        </QueryClientProvider>
      </ConfigProvider>,
    )
  }

  it('企业收藏人才列表展示公开的岗位、城市与可见范围', async () => {
    favoritesApi.fetchFavorites.mockResolvedValue({ items: [favoriteTalent], total: 1 })
    renderEmployer()
    expect(await screen.findByText('收藏的人才')).toBeInTheDocument()
    expect(await screen.findByText('目标职位：后端开发')).toBeInTheDocument()
    expect(screen.getByText('期望城市：杭州')).toBeInTheDocument()
    expect(screen.getByText('可见范围：向认证企业公开')).toBeInTheDocument()
    expect(profileApi.fetchPreference).not.toHaveBeenCalled()
  })

  it('城市留空显示不限；缺少偏好或私有偏好时不展示偏好', async () => {
    favoritesApi.fetchFavorites.mockResolvedValue({
      items: [{ ...favoriteTalent, preference: { targetTitle: '后端开发', city: '', visibility: 'employers' } }],
      total: 1,
    })
    const { unmount } = renderEmployer()
    expect(await screen.findByText('期望城市：不限')).toBeInTheDocument()
    unmount()

    favoritesApi.fetchFavorites.mockResolvedValue({ items: [{ ...favoriteTalent, preference: undefined }], total: 1 })
    const missing = renderEmployer()
    expect(await screen.findByText('李四')).toBeInTheDocument()
    expect(screen.queryByTestId('talent-preference')).toBeNull()
    missing.unmount()

    favoritesApi.fetchFavorites.mockResolvedValue({
      items: [{ ...favoriteTalent, preference: { targetTitle: '后端开发', city: '杭州', visibility: 'private' } }],
      total: 1,
    })
    renderEmployer()
    expect(await screen.findByText('李四')).toBeInTheDocument()
    expect(screen.queryByTestId('talent-preference')).toBeNull()
  })
})

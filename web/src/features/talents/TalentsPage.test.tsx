import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { TalentsPage } from './TalentsPage'
import type { ManagedJob, Role, SeekerProfile } from '../../shared/api/types'

const talentsApi = vi.hoisted(() => ({ fetchTalents: vi.fn() }))
const favoritesApi = vi.hoisted(() => ({ fetchFavorites: vi.fn(), addFavorite: vi.fn(), removeFavorite: vi.fn() }))
const jobsApi = vi.hoisted(() => ({ fetchMyJobs: vi.fn() }))
const intentsApi = vi.hoisted(() => ({ createInvitation: vi.fn() }))
const auth = vi.hoisted(() => ({
  user: null as { id: number; email: string; name: string; role: Role; disabled: boolean; createdAt: string } | null,
}))

vi.mock('./api', () => talentsApi)
vi.mock('../favorites/api', () => favoritesApi)
vi.mock('../jobs/api', () => jobsApi)
vi.mock('../intents/api', () => intentsApi)
vi.mock('../../shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: auth.user, signIn: vi.fn(), updateUser: vi.fn(), signOut: vi.fn() }),
}))

// antd 列表与弹窗在 jsdom 下首次渲染较慢，单独放宽超时。
vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 })

const employer = {
  id: 1,
  email: 'employer@demo.local',
  name: '示例单位',
  role: 'employer' as Role,
  disabled: false,
  createdAt: '2026-01-01',
}
const admin = {
  id: 3,
  email: 'admin@demo.local',
  name: '管理员',
  role: 'admin' as Role,
  disabled: false,
  createdAt: '2026-01-01',
}
const seeker = {
  id: 2,
  email: 'seeker@demo.local',
  name: '张三',
  role: 'seeker' as Role,
  disabled: false,
  createdAt: '2026-01-01',
}

const talent: SeekerProfile = {
  id: 9,
  email: 'talent@demo.local',
  name: '李四',
  phone: '13800000000',
  bio: '两年 Go 后端开发',
  resumeText: '熟悉 PostgreSQL 与向量检索',
  createdAt: '2026-01-02T00:00:00Z',
}

const openJob: ManagedJob = {
  id: 12,
  employerId: 1,
  title: '算法工程师',
  company: '示例单位',
  city: '北京',
  description: '熟悉协同过滤、Embedding 召回，负责推荐排序策略优化。',
  status: 'open',
  indexed: true,
  createdAt: '2026-01-03T00:00:00Z',
}

const closedJob: ManagedJob = { ...openJob, id: 13, title: '已关闭岗位', status: 'closed' }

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
  auth.user = employer
  talentsApi.fetchTalents.mockResolvedValue({ items: [talent], total: 1 })
  favoritesApi.fetchFavorites.mockResolvedValue({ items: [], total: 0 })
  favoritesApi.addFavorite.mockResolvedValue({ targetType: 'talent', targetId: 9 })
  favoritesApi.removeFavorite.mockResolvedValue({ removed: 1 })
  jobsApi.fetchMyJobs.mockResolvedValue({ items: [openJob, closedJob], total: 2 })
  intentsApi.createInvitation.mockResolvedValue({ id: 5, status: 'pending' })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <ConfigProvider locale={zhCN}>
      <QueryClientProvider client={client}>
        <TalentsPage />
      </QueryClientProvider>
    </ConfigProvider>,
  )
}

describe('人才查询页面', () => {
  it('企业邀请人才时只提供本单位开放中的职位，提交后调用邀请接口', async () => {
    renderPage()
    expect(await screen.findByText('李四')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /邀\s*请/ }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('邀请人才：李四')).toBeInTheDocument()
    // 只有一个开放职位时自动选中，已关闭职位不会出现
    await waitFor(() => expect(within(dialog).getByText('算法工程师（北京）')).toBeInTheDocument())
    expect(within(dialog).queryByText('已关闭岗位')).toBeNull()

    fireEvent.change(within(dialog).getByPlaceholderText('例如：方便本周三下午面试吗？'), {
      target: { value: ' 方便本周三下午面试吗？ ' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: '发送邀请' }))

    await waitFor(() => expect(intentsApi.createInvitation).toHaveBeenCalledWith(12, 9, '方便本周三下午面试吗？'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('没有开放职位时提示先发布或重开职位，且不能提交邀请', async () => {
    jobsApi.fetchMyJobs.mockResolvedValue({ items: [closedJob], total: 1 })
    renderPage()
    await screen.findByText('李四')
    fireEvent.click(screen.getByRole('button', { name: /邀\s*请/ }))

    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('当前没有开放中的职位')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '发送邀请' })).toBeDisabled()
    expect(intentsApi.createInvitation).not.toHaveBeenCalled()
  })

  it('管理员看不到邀请入口，求职者被拒绝访问', async () => {
    auth.user = admin
    renderPage()
    await screen.findByText('李四')
    expect(screen.queryByRole('button', { name: /邀\s*请/ })).toBeNull()
    expect(jobsApi.fetchMyJobs).not.toHaveBeenCalled()
    cleanup()

    auth.user = seeker
    renderPage()
    expect(await screen.findByText('人才查询与收藏仅对招聘企业和管理员开放。')).toBeInTheDocument()
  })
})

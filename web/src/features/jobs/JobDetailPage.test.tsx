import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Employer, Job, Role } from '../../shared/api/types'
import { JobDetailPage } from './JobDetailPage'

const jobsApi = vi.hoisted(() => ({ fetchJob: vi.fn(), fetchEmployer: vi.fn() }))
const favoritesApi = vi.hoisted(() => ({ fetchFavorites: vi.fn(), addFavorite: vi.fn(), removeFavorite: vi.fn() }))
const intentsApi = vi.hoisted(() => ({ createIntent: vi.fn() }))
const auth = vi.hoisted(() => ({
  user: null as { id: number; email: string; name: string; role: Role; disabled: boolean; createdAt: string } | null,
}))

vi.mock('./api', () => jobsApi)
vi.mock('../favorites/api', () => favoritesApi)
vi.mock('../intents/api', () => intentsApi)
vi.mock('../../shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: auth.user, signIn: vi.fn(), updateUser: vi.fn(), signOut: vi.fn() }),
}))

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 })

const seeker = { id: 2, email: 'seeker@demo.local', name: '张三', role: 'seeker' as Role, disabled: false, createdAt: '2026-01-01' }
const job: Job = {
  id: 12,
  employerId: 1,
  title: '推荐算法工程师',
  company: '星云科技',
  city: '北京',
  description: '熟悉协同过滤、Embedding 召回，负责推荐排序策略优化。',
  createdAt: '2026-01-03T00:00:00Z',
}
const employer: Employer = { id: 1, name: '星云科技', bio: '专注企业级智能招聘服务。' }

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
  auth.user = seeker
  jobsApi.fetchJob.mockResolvedValue(job)
  jobsApi.fetchEmployer.mockResolvedValue(employer)
  favoritesApi.fetchFavorites.mockResolvedValue({ items: [], total: 0 })
  favoritesApi.addFavorite.mockResolvedValue({ targetType: 'job', targetId: 12 })
  favoritesApi.removeFavorite.mockResolvedValue({ removed: 1 })
  intentsApi.createIntent.mockResolvedValue({ id: 8, status: 'pending' })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderPage(entry = '/jobs/12') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <ConfigProvider locale={zhCN}>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/jobs/:id" element={<JobDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ConfigProvider>,
  )
}

describe('职位详情页', () => {
  it('求职者可查看单位信息、收藏职位并通过带附言弹窗发送申请', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: '推荐算法工程师' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: '查看单位主页' })).toHaveAttribute('href', '/employers/1')
    expect(screen.getByText('专注企业级智能招聘服务。')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '收藏职位' }))
    await waitFor(() => expect(favoritesApi.addFavorite).toHaveBeenCalledWith('job', 12))
    await waitFor(() => expect(favoritesApi.fetchFavorites).toHaveBeenCalledWith('job'))

    fireEvent.click(screen.getByRole('button', { name: '发送求职意向' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('发送求职意向：推荐算法工程师')).toBeInTheDocument()
    const textarea = within(dialog).getByPlaceholderText('例如：我有相关项目经历，期待进一步沟通。')
    expect(textarea).toHaveValue('希望应聘该职位')
    fireEvent.change(textarea, { target: { value: '  熟悉 Go 与向量检索，期待进一步沟通  ' } })
    fireEvent.click(within(dialog).getByRole('button', { name: '确认发送' }))
    await waitFor(() =>
      expect(intentsApi.createIntent).toHaveBeenCalledWith(12, '熟悉 Go 与向量检索，期待进一步沟通'),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('未登录访客可看公开职位，但不请求收藏且不提供求职操作', async () => {
    auth.user = null
    renderPage()
    expect(await screen.findByRole('heading', { name: '推荐算法工程师' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '发送求职意向' })).toBeNull()
    expect(screen.queryByRole('button', { name: '收藏职位' })).toBeNull()
    expect(screen.getByRole('link', { name: '前往登录' })).toHaveAttribute('href', '/login')
    expect(favoritesApi.fetchFavorites).not.toHaveBeenCalled()
  })

  it('无效职位编号不发起请求，已关闭或不存在的职位显示不可用提示', async () => {
    const invalid = renderPage('/jobs/not-a-number')
    expect(await screen.findByText('职位链接无效')).toBeInTheDocument()
    expect(jobsApi.fetchJob).not.toHaveBeenCalled()
    invalid.unmount()

    jobsApi.fetchJob.mockRejectedValue(new Error('该职位已关闭或不存在。'))
    renderPage('/jobs/404')
    expect(await screen.findByText('职位暂不可用')).toBeInTheDocument()
    expect(screen.getByText('该职位已关闭或不存在。')).toBeInTheDocument()
  })

  it('管理员发布职位没有可用单位主体时仍正常展示职位内容', async () => {
    jobsApi.fetchEmployer.mockRejectedValue(new Error('招聘单位不存在'))
    renderPage()
    expect(await screen.findByRole('heading', { name: '推荐算法工程师' })).toBeInTheDocument()
    await waitFor(() => expect(jobsApi.fetchEmployer).toHaveBeenCalledWith(1))
    expect(screen.queryByText('招聘单位')).toBeNull()
    expect(screen.getByText(job.description)).toBeInTheDocument()
  })
})

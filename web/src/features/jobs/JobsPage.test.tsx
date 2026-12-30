import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ConfigProvider, message } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FavoriteJob, Job, Role } from '../../shared/api/types'
import { JobsPage } from './JobsPage'

const jobsApi = vi.hoisted(() => ({
  fetchJobs: vi.fn(),
  fetchEmployer: vi.fn(),
  createJob: vi.fn(),
  updateJob: vi.fn(),
}))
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
const secondJob: Job = {
  id: 13,
  employerId: 2,
  title: '数据分析师',
  company: '远山数据',
  city: '上海',
  description: '负责业务数据分析、指标建设和可视化报表。',
  createdAt: '2026-01-04T00:00:00Z',
}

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
  jobsApi.fetchJobs.mockResolvedValue({ items: [job], total: 1 })
  jobsApi.fetchEmployer.mockImplementation((id: number) =>
    Promise.resolve(
      id === 2
        ? { id: 2, name: '远山数据', bio: '专注企业数据智能。' }
        : { id: 1, name: '星云科技', bio: '专注智能招聘与推荐技术。' },
    ),
  )
  favoritesApi.fetchFavorites.mockResolvedValue({ items: [], total: 0 })
  favoritesApi.addFavorite.mockResolvedValue({ targetType: 'job', targetId: 12 })
  favoritesApi.removeFavorite.mockResolvedValue({ removed: 1 })
  intentsApi.createIntent.mockResolvedValue({ id: 8, status: 'pending' })
})

afterEach(() => {
  cleanup()
  message.destroy()
  vi.clearAllMocks()
})

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <ConfigProvider locale={zhCN}>
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <JobsPage />
        </MemoryRouter>
      </QueryClientProvider>
    </ConfigProvider>,
  )
}

describe('职位查询页', () => {
  it('按去除首尾空白的关键词查询，展示职位详情入口并可收藏和发送申请', async () => {
    const { container } = renderPage()
    expect(await screen.findByRole('link', { name: '推荐算法工程师' })).toHaveAttribute('href', '/jobs/12')
    expect(screen.getByRole('heading', { level: 2, name: job.title })).toBeInTheDocument()
    expect(screen.getByText(job.description)).toBeInTheDocument()
    expect(screen.getByText('专注智能招聘与推荐技术。')).toBeInTheDocument()
    await waitFor(() => expect(favoritesApi.fetchFavorites).toHaveBeenCalledWith('job'))

    const search = screen.getByPlaceholderText('搜索职位、公司或城市')
    fireEvent.change(search, { target: { value: '  推荐  ' } })
    fireEvent.click(container.querySelector('.ant-input-search-button') as HTMLButtonElement)
    await waitFor(() => expect(jobsApi.fetchJobs).toHaveBeenCalledWith('推荐'))
    expect(jobsApi.fetchJobs).not.toHaveBeenCalledWith('  推荐  ')

    fireEvent.click(await screen.findByRole('button', { name: '收藏职位' }))
    await waitFor(() => expect(favoritesApi.addFavorite).toHaveBeenCalledWith('job', 12))
    expect(await screen.findByText('已收藏职位')).toBeInTheDocument()
    await waitFor(() => expect(favoritesApi.fetchFavorites).toHaveBeenCalledTimes(2))

    fireEvent.click(screen.getByRole('button', { name: '发送求职意向' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('发送求职意向：推荐算法工程师')).toBeInTheDocument()
  })

  it('点击列表中的预览按钮时，右侧详情严格切换到同一职位', async () => {
    jobsApi.fetchJobs.mockResolvedValue({ items: [job, secondJob], total: 2 })
    renderPage()

    expect(await screen.findByRole('heading', { level: 2, name: job.title })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: `预览职位：${secondJob.title}` }))

    expect(screen.getByRole('heading', { level: 2, name: secondJob.title })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /完整详情/ })).toHaveAttribute('href', '/jobs/13')
    await waitFor(() => expect(jobsApi.fetchEmployer).toHaveBeenCalledWith(2))
    expect(screen.getByText('专注企业数据智能。')).toBeInTheDocument()
  })

  it('搜索条件变化后原职位不在结果中时，预览回退到新结果首项', async () => {
    jobsApi.fetchJobs.mockImplementation((q = '') =>
      Promise.resolve({ items: q ? [job] : [job, secondJob], total: q ? 1 : 2 }),
    )
    const { container } = renderPage()
    await screen.findByRole('heading', { level: 2, name: job.title })
    fireEvent.click(screen.getByRole('button', { name: `预览职位：${secondJob.title}` }))
    expect(screen.getByRole('heading', { level: 2, name: secondJob.title })).toBeInTheDocument()

    fireEvent.change(container.querySelector('input[type="search"]') as HTMLInputElement, {
      target: { value: '推荐' },
    })
    fireEvent.click(container.querySelector('.ant-input-search-button') as HTMLButtonElement)

    await waitFor(() => expect(jobsApi.fetchJobs).toHaveBeenCalledWith('推荐'))
    expect(await screen.findByRole('heading', { level: 2, name: job.title })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: secondJob.title })).not.toBeInTheDocument()
  })

  it('无匹配职位时展示空状态，清空搜索后重新读取全部职位', async () => {
    jobsApi.fetchJobs.mockImplementation((q = '') =>
      Promise.resolve(q ? { items: [], total: 0 } : { items: [job], total: 1 }),
    )
    const { container } = renderPage()
    await screen.findByRole('heading', { level: 2, name: job.title })

    fireEvent.change(container.querySelector('input[type="search"]') as HTMLInputElement, {
      target: { value: '不存在的职位' },
    })
    fireEvent.click(container.querySelector('.ant-input-search-button') as HTMLButtonElement)

    expect(await screen.findByText('未找到符合条件的职位')).toBeInTheDocument()
    expect(container.querySelector('.jm-jobs-total strong')).toHaveTextContent('0')
    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }))

    await waitFor(() => expect(jobsApi.fetchJobs).toHaveBeenLastCalledWith(''))
    expect(await screen.findByRole('heading', { level: 2, name: job.title })).toBeInTheDocument()
    expect((container.querySelector('input[type="search"]') as HTMLInputElement).value).toBe('')
  })

  it('列表加载失败时展示错误并允许原地重试', async () => {
    jobsApi.fetchJobs.mockRejectedValueOnce(new Error('网络不可用')).mockResolvedValue({ items: [job], total: 1 })
    renderPage()

    expect(await screen.findByText('职位列表加载失败')).toBeInTheDocument()
    expect(screen.getByText('网络不可用')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /重新加载/ }))
    expect(await screen.findByRole('heading', { level: 2, name: job.title })).toBeInTheDocument()
    expect(jobsApi.fetchJobs).toHaveBeenCalledTimes(2)
  })

  it('游客仅浏览并可前往登录，不请求收藏或显示投递按钮', async () => {
    auth.user = null
    renderPage()
    await screen.findByRole('heading', { level: 2, name: job.title })
    expect(screen.getByRole('link', { name: /登录后体验语义推荐/ })).toHaveAttribute('href', '/login')
    expect(screen.queryByRole('button', { name: '发送求职意向' })).not.toBeInTheDocument()
    expect(favoritesApi.fetchFavorites).not.toHaveBeenCalled()
  })

  it('已收藏职位显示取消收藏，点击后调用移除接口', async () => {
    const favorite = { ...job } as FavoriteJob
    favoritesApi.fetchFavorites.mockResolvedValue({ items: [favorite], total: 1 })
    renderPage()
    const cancel = await screen.findByRole('button', { name: '取消收藏' })
    fireEvent.click(cancel)
    await waitFor(() => expect(favoritesApi.removeFavorite).toHaveBeenCalledWith('job', 12))
    expect(await screen.findByText('已取消收藏')).toBeInTheDocument()
    expect(favoritesApi.addFavorite).not.toHaveBeenCalled()
  })
})

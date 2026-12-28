import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ConfigProvider, message } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FavoriteJob, Job, Role } from '../../shared/api/types'
import { JobsPage } from './JobsPage'

const jobsApi = vi.hoisted(() => ({ fetchJobs: vi.fn(), createJob: vi.fn(), updateJob: vi.fn() }))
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
    expect(screen.getByText(job.description)).toBeInTheDocument()
    await waitFor(() => expect(favoritesApi.fetchFavorites).toHaveBeenCalledWith('job'))

    const search = screen.getByPlaceholderText('搜索职位、公司、城市')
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

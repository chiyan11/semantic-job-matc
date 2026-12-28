import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Profile, Recommendation, Role } from '../../shared/api/types'
import { RecommendPage } from './RecommendPage'

const recommendApi = vi.hoisted(() => ({ recommendJobs: vi.fn() }))
const authApi = vi.hoisted(() => ({ fetchProfile: vi.fn() }))
const auth = vi.hoisted(() => ({
  user: null as { id: number; email: string; name: string; role: Role; disabled: boolean; createdAt: string } | null,
}))

vi.mock('./api', () => recommendApi)
vi.mock('../auth/api', () => authApi)
vi.mock('../../shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: auth.user, signIn: vi.fn(), updateUser: vi.fn(), signOut: vi.fn() }),
}))

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 })

const profile: Profile = {
  id: 2,
  email: 'seeker@demo.local',
  name: '张三',
  phone: '',
  bio: '',
  resumeText: '  熟悉 Go 与 PostgreSQL  ',
  role: 'seeker',
  disabled: false,
  createdAt: '2026-01-01',
}
const recommendation: Recommendation = {
  id: 12,
  employerId: 1,
  title: '推荐算法工程师',
  company: '星云科技',
  city: '北京',
  description: '负责语义召回和排序策略优化。',
  createdAt: '2026-01-03T00:00:00Z',
  score: 0.935,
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
  auth.user = { id: 2, email: 'seeker@demo.local', name: '张三', role: 'seeker', disabled: false, createdAt: '2026-01-01' }
  authApi.fetchProfile.mockResolvedValue(profile)
  recommendApi.recommendJobs.mockResolvedValue({
    items: [recommendation],
    total: 1,
    modelVersion: 'hash-v1',
    topK: 5,
  })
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
        <MemoryRouter>
          <RecommendPage />
        </MemoryRouter>
      </QueryClientProvider>
    </ConfigProvider>,
  )
}

describe('实时语义职位推荐', () => {
  it('占位模型明确提示仅供联调，并支持从推荐定位到职位详情', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: '开始语义推荐' }))

    await waitFor(() =>
      expect(recommendApi.recommendJobs).toHaveBeenCalledWith({
        resumeText: '做过推荐系统，熟悉协同过滤、Embedding 召回与向量检索',
        topK: 5,
      }),
    )
    expect(await screen.findByText('hash 占位联调')).toBeInTheDocument()
    expect(
      screen.getByText('当前使用 hash 占位向量联调，分数和排序仅用于验证流程，不代表真实语义匹配效果。'),
    ).toBeInTheDocument()
    expect(screen.getByText('相似度 93.5%')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '推荐算法工程师' })).toHaveAttribute('href', '/jobs/12')
  })

  it('可选用本人已保存简历，真实模型不显示占位警告', async () => {
    recommendApi.recommendJobs.mockResolvedValue({
      items: [recommendation],
      total: 1,
      modelVersion: 'bge-m3',
      topK: 5,
    })
    renderPage()
    const useResume = await screen.findByRole('button', { name: /使用我的简历/ })
    await waitFor(() => expect(useResume).not.toHaveClass('ant-btn-loading'))
    fireEvent.click(useResume)
    const textarea = screen.getByPlaceholderText('例如：做过推荐系统，熟悉协同过滤、Embedding 召回')
    await waitFor(() => expect(textarea).toHaveValue('熟悉 Go 与 PostgreSQL'))

    fireEvent.click(screen.getByRole('button', { name: '开始语义推荐' }))
    await waitFor(() =>
      expect(recommendApi.recommendJobs).toHaveBeenCalledWith({ resumeText: '熟悉 Go 与 PostgreSQL', topK: 5 }),
    )
    expect(await screen.findByText('模型：bge-m3')).toBeInTheDocument()
    expect(screen.queryByText('hash 占位联调')).toBeNull()
    expect(screen.queryByText(/当前使用 hash 占位向量联调/)).toBeNull()
  })
})

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { NewsPage } from './NewsPage'
import type { NewsItem } from '../../shared/api/types'

const api = vi.hoisted(() => ({
  fetchNews: vi.fn(),
  createNews: vi.fn(),
  updateNews: vi.fn(),
  deleteNews: vi.fn(),
}))

vi.mock('./api', () => api)

vi.mock('../../shared/auth/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, email: 'admin@demo.local', name: '管理员', role: 'admin', disabled: false, createdAt: '2026-01-01' },
    signIn: vi.fn(),
    updateUser: vi.fn(),
    signOut: vi.fn(),
  }),
}))

// antd 列表与弹窗在 jsdom 下首次渲染较慢，单独放宽超时。
vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 })

const news: NewsItem = {
  id: 21,
  title: '面试经验分享',
  category: '职场资讯',
  content: '准备一个完整的项目案例，并说明个人分工与技术取舍。',
  authorId: 1,
  author: '管理员',
  createdAt: '2026-01-04T10:00:00Z',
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
  api.fetchNews.mockResolvedValue({ items: [news], total: 1 })
  api.updateNews.mockResolvedValue({ ...news, title: '面试经验分享（修订）' })
  api.createNews.mockResolvedValue({ ...news, id: 22 })
  api.deleteNews.mockResolvedValue({ deleted: 21 })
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
        <NewsPage />
      </QueryClientProvider>
    </ConfigProvider>,
  )
}

describe('就业指南页面', () => {
  it('管理员编辑资讯时表单带出原内容，保存后提交 PUT 并刷新列表', async () => {
    renderPage()
    expect(await screen.findByText('面试经验分享')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /编\s*辑/ }))

    const titleInput = await screen.findByDisplayValue('面试经验分享')
    expect(screen.getByDisplayValue(news.content)).toBeInTheDocument()

    fireEvent.change(titleInput, { target: { value: ' 面试经验分享（修订） ' } })
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() =>
      expect(api.updateNews).toHaveBeenCalledWith(21, {
        title: '面试经验分享（修订）',
        category: '职场资讯',
        content: news.content,
      }),
    )
    await waitFor(() => expect(api.fetchNews).toHaveBeenCalledTimes(2))
    expect(api.createNews).not.toHaveBeenCalled()
  })

  it('发布资讯仍走创建接口', async () => {
    renderPage()
    await screen.findByText('面试经验分享')
    fireEvent.click(screen.getByRole('button', { name: /发布资讯/ }))

    fireEvent.change(await screen.findByLabelText('标题'), { target: { value: '秋招时间线' } })
    fireEvent.change(screen.getByLabelText('正文'), { target: { value: '九月投递，十月面试，十一月签约。' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /发\s*布/ }))

    await waitFor(() =>
      expect(api.createNews).toHaveBeenCalledWith({
        title: '秋招时间线',
        category: '职场资讯',
        content: '九月投递，十月面试，十一月签约。',
      }),
    )
    expect(api.updateNews).not.toHaveBeenCalled()
  })
})

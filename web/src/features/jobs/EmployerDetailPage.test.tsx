import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Employer } from '../../shared/api/types'
import { EmployerDetailPage } from './EmployerDetailPage'

const jobsApi = vi.hoisted(() => ({ fetchEmployer: vi.fn() }))
vi.mock('./api', () => jobsApi)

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
  jobsApi.fetchEmployer.mockResolvedValue({
    id: 1,
    name: '星云科技',
    bio: '专注企业级智能招聘服务。',
    phone: '不应展示的电话',
    email: 'private@example.test',
  } as Employer)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderPage(entry = '/employers/1') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <ConfigProvider locale={zhCN}>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/employers/:id" element={<EmployerDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ConfigProvider>,
  )
}

describe('招聘单位公开主页', () => {
  it('展示单位名称和简介，不泄露电话或邮箱等非公开字段', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: '星云科技' })).toBeInTheDocument()
    expect(screen.getByText('专注企业级智能招聘服务。')).toBeInTheDocument()
    expect(screen.getByText('招聘单位')).toBeInTheDocument()
    expect(screen.queryByText('不应展示的电话')).toBeNull()
    expect(screen.queryByText('private@example.test')).toBeNull()
    expect(screen.getByRole('link', { name: '← 返回职位列表' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: '浏览公开职位' })).toHaveAttribute('href', '/')
    expect(jobsApi.fetchEmployer).toHaveBeenCalledWith(1)
  })

  it('无效编号不发请求，停用或不存在的单位给出可恢复提示', async () => {
    const invalid = renderPage('/employers/not-a-number')
    expect(await screen.findByText('单位链接无效')).toBeInTheDocument()
    expect(jobsApi.fetchEmployer).not.toHaveBeenCalled()
    invalid.unmount()

    jobsApi.fetchEmployer.mockRejectedValue(new Error('该单位已停用或不存在。'))
    renderPage('/employers/404')
    expect(await screen.findByText('招聘单位暂不可用')).toBeInTheDocument()
    expect(screen.getByText('该单位已停用或不存在。')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '返回职位列表' })).toHaveAttribute('href', '/')
  })
})

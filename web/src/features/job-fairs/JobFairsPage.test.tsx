import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { JobFairsPage } from './JobFairsPage'
import type { JobFair, PartTimeJob, Role } from '../../shared/api/types'

const api = vi.hoisted(() => ({
  fetchJobFairs: vi.fn(),
  createJobFair: vi.fn(),
  updateJobFair: vi.fn(),
  deleteJobFair: vi.fn(),
  fetchPartTimeJobs: vi.fn(),
  createPartTimeJob: vi.fn(),
  updatePartTimeJob: vi.fn(),
  deletePartTimeJob: vi.fn(),
}))

vi.mock('./api', () => api)

const auth = vi.hoisted(() => ({
  user: null as { id: number; email: string; name: string; role: Role; disabled: boolean; createdAt: string } | null,
}))

vi.mock('../../shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: auth.user, signIn: vi.fn(), updateUser: vi.fn(), signOut: vi.fn() }),
}))

// antd 列表与弹窗在 jsdom 下首次渲染较慢，单独放宽超时。
vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 })

const admin = {
  id: 1,
  email: 'admin@demo.local',
  name: '管理员',
  role: 'admin' as Role,
  disabled: false,
  createdAt: '2026-01-01',
}
const seeker = {
  id: 5,
  email: 'seeker@demo.local',
  name: '求职者',
  role: 'seeker' as Role,
  disabled: false,
  createdAt: '2026-01-02',
}

const fair: JobFair = {
  id: 31,
  title: '春季双选会',
  city: '天津',
  venue: '一号厅',
  eventDate: '2027-03-01',
  description: '校招专场',
  createdAt: '2026-01-04T10:00:00Z',
}

const partTime: PartTimeJob = {
  id: 41,
  title: '会务助理',
  company: '示例单位',
  city: '天津',
  salary: '150 元/天',
  description: '整理报名资料并引导参会',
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
  auth.user = admin
  api.fetchJobFairs.mockResolvedValue({ items: [fair], total: 1 })
  api.fetchPartTimeJobs.mockResolvedValue({ items: [partTime], total: 1 })
  api.updateJobFair.mockResolvedValue(fair)
  api.updatePartTimeJob.mockResolvedValue(partTime)
  api.createJobFair.mockResolvedValue({ ...fair, id: 32 })
  api.createPartTimeJob.mockResolvedValue({ ...partTime, id: 42 })
  api.deleteJobFair.mockResolvedValue({ deleted: 31 })
  api.deletePartTimeJob.mockResolvedValue({ deleted: 41 })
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
        <JobFairsPage />
      </QueryClientProvider>
    </ConfigProvider>,
  )
}

async function rowOf(text: string) {
  const cell = await screen.findByText(text, undefined, { timeout: 5000 })
  const row = cell.closest('li')
  if (!row) throw new Error(`未找到列表项：${text}`)
  return row
}

describe('招聘会与兼职页面', () => {
  it('编辑招聘会：带出原值、拒绝不存在的日期，改正后提交 PUT 并刷新列表', async () => {
    renderPage()
    const row = await rowOf('春季双选会')
    fireEvent.click(within(row).getByRole('button', { name: /编\s*辑/ }))

    const dateInput = await screen.findByDisplayValue('2027-03-01', undefined, { timeout: 5000 })
    expect(screen.getByDisplayValue('春季双选会')).toBeInTheDocument()
    expect(screen.getByDisplayValue('一号厅')).toBeInTheDocument()

    fireEvent.change(dateInput, { target: { value: '2026-02-31' } })
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))
    expect(await screen.findByText('请输入有效日期，格式 YYYY-MM-DD', undefined, { timeout: 5000 })).toBeInTheDocument()
    expect(api.updateJobFair).not.toHaveBeenCalled()

    fireEvent.change(dateInput, { target: { value: '2027-04-10' } })
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() =>
      expect(api.updateJobFair).toHaveBeenCalledWith(31, {
        title: '春季双选会',
        city: '天津',
        venue: '一号厅',
        eventDate: '2027-04-10',
        description: '校招专场',
      }),
    )
    await waitFor(() => expect(api.fetchJobFairs).toHaveBeenCalledTimes(2))
    expect(api.createJobFair).not.toHaveBeenCalled()
  })

  it('编辑兼职信息：提交 PUT 到对应条目', async () => {
    renderPage()
    const row = await rowOf('会务助理')
    fireEvent.click(within(row).getByRole('button', { name: /编\s*辑/ }))

    const salaryInput = await screen.findByDisplayValue('150 元/天', undefined, { timeout: 5000 })
    fireEvent.change(salaryInput, { target: { value: '200 元/天' } })
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() =>
      expect(api.updatePartTimeJob).toHaveBeenCalledWith(41, {
        title: '会务助理',
        company: '示例单位',
        city: '天津',
        salary: '200 元/天',
        description: '整理报名资料并引导参会',
      }),
    )
    expect(api.createPartTimeJob).not.toHaveBeenCalled()
  })

  it('普通求职者看不到发布、编辑与删除入口', async () => {
    auth.user = seeker
    renderPage()
    await screen.findByText('春季双选会', undefined, { timeout: 5000 })
    expect(screen.queryByRole('button', { name: /发布/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /编\s*辑/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /删\s*除/ })).toBeNull()
  })
})

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ManagedJob, Role } from '../../shared/api/types'
import { ManagedJobsPage } from './ManagedJobsPage'

const jobsApi = vi.hoisted(() => ({
  fetchMyJobs: vi.fn(),
  createJob: vi.fn(),
  updateJob: vi.fn(),
  setJobStatus: vi.fn(),
}))
const auth = vi.hoisted(() => ({
  user: null as { id: number; email: string; name: string; role: Role; disabled: boolean; createdAt: string } | null,
}))
const statsApi = vi.hoisted(() => ({ fetchMyStats: vi.fn() }))

vi.mock('./api', () => jobsApi)
vi.mock('../profile/api', () => statsApi)
vi.mock('../../shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: auth.user, signIn: vi.fn(), updateUser: vi.fn(), signOut: vi.fn() }),
}))

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 })

const employer = { id: 1, email: 'employer@demo.local', name: '示例单位', role: 'employer' as Role, disabled: false, createdAt: '2026-01-01' }
const openJob: ManagedJob = {
  id: 12,
  employerId: 1,
  title: '推荐算法工程师',
  company: '星云科技',
  city: '北京',
  description: '熟悉协同过滤、Embedding 召回，负责推荐排序策略优化。',
  status: 'open',
  indexed: true,
  createdAt: '2026-01-03T00:00:00Z',
}
const unindexedClosedJob: ManagedJob = {
  ...openJob,
  id: 13,
  title: '已关闭的数据工程师岗位',
  status: 'closed',
  indexed: false,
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
  auth.user = employer
  jobsApi.fetchMyJobs.mockResolvedValue({ items: [openJob, unindexedClosedJob], total: 2 })
  jobsApi.setJobStatus.mockImplementation((id: number, status: ManagedJob['status']) => Promise.resolve({ id, status }))
  statsApi.fetchMyStats.mockResolvedValue({
    jobsPublished: 2,
    intentsReceived: 3,
    invitationsSent: 4,
    favorites: 5,
    intentsSent: 0,
    resumeChars: 0,
  })
  jobsApi.createJob.mockResolvedValue({
    ...openJob,
    id: 20,
    title: '大模型应用工程师',
    city: '上海',
    description: '负责大模型应用工程化与语义检索能力建设。',
    indexed: false,
  })
  jobsApi.updateJob.mockResolvedValue({ ...openJob, title: '高级推荐算法工程师', indexed: false })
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
          <ManagedJobsPage />
        </MemoryRouter>
      </QueryClientProvider>
    </ConfigProvider>,
  )
}

describe('企业职位管理', () => {
  it('按岗位状态展示索引告警，并分别调用关闭与重新开放接口', async () => {
    renderPage()
    expect(await screen.findByRole('link', { name: '推荐算法工程师' })).toHaveAttribute('href', '/jobs/12')
    expect(screen.getByText('已关闭的数据工程师岗位')).toBeInTheDocument()
    expect(screen.getByText('有职位尚未生成当前模型的向量索引')).toBeInTheDocument()
    expect(screen.getByText('当前模型向量索引未生成')).toBeInTheDocument()
    expect(screen.getByText('当前模型向量索引已就绪')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: '招聘工作台' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /打开求职意向/ })).toHaveAttribute('href', '/intents')
    const statsRegion = screen.getByRole('region', { name: '招聘数据概览' })
    expect(within(statsRegion).getByText('已发布职位')).toBeInTheDocument()
    expect(within(statsRegion).getByText('3')).toBeInTheDocument()
    expect(within(statsRegion).getByText('4')).toBeInTheDocument()
    expect(within(statsRegion).getByText('5')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '关闭职位' }))
    await waitFor(() => expect(jobsApi.setJobStatus).toHaveBeenCalledWith(12, 'closed'))
    await waitFor(() => expect(jobsApi.fetchMyJobs).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(statsApi.fetchMyStats).toHaveBeenCalledTimes(2))
    fireEvent.click(screen.getByRole('button', { name: '重新开放' }))
    await waitFor(() => expect(jobsApi.setJobStatus).toHaveBeenCalledWith(13, 'open'))
  })

  it('发布时提交规范化表单并按 indexed 提示，编辑时回填原值再保存', async () => {
    renderPage()
    await screen.findByRole('link', { name: '推荐算法工程师' })

    fireEvent.click(screen.getByRole('button', { name: '发布职位' }))
    const createDialog = await screen.findByRole('dialog')
    fireEvent.change(within(createDialog).getByLabelText('职位名称'), { target: { value: '  大模型应用工程师  ' } })
    fireEvent.change(within(createDialog).getByLabelText('公司名称'), { target: { value: ' 星云科技 ' } })
    fireEvent.change(within(createDialog).getByLabelText('城市'), { target: { value: ' 上海 ' } })
    fireEvent.change(within(createDialog).getByLabelText('职位描述'), {
      target: { value: ' 负责大模型应用工程化与语义检索能力建设。 ' },
    })
    fireEvent.click(within(createDialog).getByRole('button', { name: '发布职位' }))
    await waitFor(() =>
      expect(jobsApi.createJob).toHaveBeenCalledWith({
        title: '大模型应用工程师',
        company: '星云科技',
        city: '上海',
        description: '负责大模型应用工程化与语义检索能力建设。',
      }),
    )
    expect(
      await screen.findByText('职位已发布，但当前模型向量索引未生成；可稍后在职位管理中重新保存或联系管理员重建索引'),
    ).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(statsApi.fetchMyStats).toHaveBeenCalledTimes(2))

    fireEvent.click(screen.getAllByRole('button', { name: /编\s*辑/ })[0])
    const editDialog = await screen.findByRole('dialog')
    expect(within(editDialog).getByText('编辑职位')).toBeInTheDocument()
    expect(within(editDialog).getByLabelText('职位名称')).toHaveValue(openJob.title)
    expect(within(editDialog).getByLabelText('公司名称')).toHaveValue(openJob.company)
    expect(within(editDialog).getByLabelText('城市')).toHaveValue(openJob.city)
    expect(within(editDialog).getByLabelText('职位描述')).toHaveValue(openJob.description)
    fireEvent.change(within(editDialog).getByLabelText('职位名称'), { target: { value: '高级推荐算法工程师' } })
    fireEvent.click(within(editDialog).getByRole('button', { name: '保存修改' }))
    await waitFor(() =>
      expect(jobsApi.updateJob).toHaveBeenCalledWith(12, {
        title: '高级推荐算法工程师',
        company: openJob.company,
        city: openJob.city,
        description: openJob.description,
      }),
    )
    expect(
      await screen.findByText('职位已保存，但当前模型向量索引未生成；可重新保存重试或联系管理员重建索引'),
    ).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(statsApi.fetchMyStats).toHaveBeenCalledTimes(3))
  })

  it('统计接口失败时显示占位和重试入口，但不阻断职位列表', async () => {
    statsApi.fetchMyStats.mockRejectedValueOnce(new Error('统计服务不可用'))
    renderPage()

    expect(await screen.findByRole('link', { name: '推荐算法工程师' })).toBeInTheDocument()
    expect(await screen.findByText('统计数据暂未加载，职位管理仍可正常使用。')).toBeInTheDocument()
    const statsRegion = screen.getByRole('region', { name: '招聘数据概览' })
    expect(within(statsRegion).getAllByText('—')).toHaveLength(4)
    expect(screen.getByRole('button', { name: '关闭职位' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }))
    await waitFor(() => expect(statsApi.fetchMyStats).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(within(statsRegion).queryByText('统计数据暂未加载，职位管理仍可正常使用。')).not.toBeInTheDocument(),
    )
  })

  it('求职者不能访问职位管理，也不请求企业管理接口', async () => {
    auth.user = { ...employer, id: 2, role: 'seeker', email: 'seeker@demo.local' }
    renderPage()
    expect(screen.getByText('职位管理仅对招聘企业和管理员开放。')).toBeInTheDocument()
    expect(jobsApi.fetchMyJobs).not.toHaveBeenCalled()
    expect(statsApi.fetchMyStats).not.toHaveBeenCalled()
  })
})

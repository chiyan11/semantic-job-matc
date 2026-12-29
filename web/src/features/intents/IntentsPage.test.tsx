import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ConfigProvider, message } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Role } from '../../shared/api/types'
import type { Intent } from '../../shared/api/types'
import { ApiError } from '../../shared/api/http'
import { IntentsPage } from './IntentsPage'

const intentsApi = vi.hoisted(() => ({
  fetchIntents: vi.fn(),
  fetchInvitations: vi.fn(),
  setIntentStatus: vi.fn(),
}))
const auth = vi.hoisted(() => ({
  user: null as { id: number; email: string; name: string; role: Role; disabled: boolean; createdAt: string } | null,
}))

vi.mock('./api', () => intentsApi)
vi.mock('../../shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: auth.user, signIn: vi.fn(), updateUser: vi.fn(), signOut: vi.fn() }),
}))

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 })

const users = {
  seeker: { id: 2, email: 'seeker@demo.local', name: '张三', role: 'seeker' as Role, disabled: false, createdAt: '2026-01-01' },
  employer: { id: 1, email: 'employer@demo.local', name: '示例单位', role: 'employer' as Role, disabled: false, createdAt: '2026-01-01' },
  admin: { id: 3, email: 'admin@demo.local', name: '管理员', role: 'admin' as Role, disabled: false, createdAt: '2026-01-01' },
}

function intent(overrides: Partial<Intent>): Intent {
  return {
    id: 100,
    jobId: 12,
    jobTitle: 'Go 后端工程师',
    company: '星云科技',
    seekerId: 2,
    seekerName: '张三',
    message: '希望应聘该职位',
    status: 'pending',
    createdAt: '2026-12-01T08:00:00Z',
    ...overrides,
  }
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
  auth.user = users.seeker
  intentsApi.fetchIntents.mockResolvedValue({ items: [], total: 0 })
  intentsApi.fetchInvitations.mockResolvedValue({ items: [], total: 0 })
  intentsApi.setIntentStatus.mockImplementation((_box: string, id: number, status: Intent['status']) =>
    Promise.resolve({ id, status }),
  )
})

afterEach(() => {
  message.destroy()
  cleanup()
  vi.clearAllMocks()
})

function renderPage(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  const view = render(
    <ConfigProvider locale={zhCN}>
      <QueryClientProvider client={client}>
        <IntentsPage />
      </QueryClientProvider>
    </ConfigProvider>,
  )
  return { client, ...view }
}

describe('求职意向与招聘邀请收发箱', () => {
  it('求职者只能撤回自己的待处理申请，并可接受或拒绝收到的邀请', async () => {
    intentsApi.fetchIntents.mockResolvedValue({
      items: [intent({ id: 101, jobTitle: 'Go 后端工程师' })],
      total: 1,
    })
    intentsApi.fetchInvitations.mockResolvedValue({
      items: [intent({ id: 201, jobTitle: '数据平台工程师', company: '星河数据', status: 'pending' })],
      total: 1,
    })
    renderPage()

    expect(await screen.findByText('Go 后端工程师')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '撤回申请' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '接受申请' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '撤回申请' }))
    await waitFor(() => expect(intentsApi.setIntentStatus).toHaveBeenCalledWith('intents', 101, 'withdrawn'))

    fireEvent.click(screen.getByRole('tab', { name: /收到的邀请/ }))
    expect(await screen.findByText('数据平台工程师')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '接受邀请' }))
    await waitFor(() => expect(intentsApi.setIntentStatus).toHaveBeenCalledWith('invitations', 201, 'accepted'))
    expect(screen.getByRole('button', { name: '拒绝邀请' })).toBeInTheDocument()
  })

  it('企业可处理收到的申请，但只能撤回自己发出的邀请', async () => {
    auth.user = users.employer
    intentsApi.fetchIntents.mockResolvedValue({
      items: [intent({ id: 301, jobTitle: '推荐算法工程师', seekerName: '李四', message: '熟悉向量召回' })],
      total: 1,
    })
    intentsApi.fetchInvitations.mockResolvedValue({
      items: [
        intent({ id: 401, jobTitle: '前端开发工程师', seekerName: '王五', company: '示例单位', message: '邀请面试' }),
      ],
      total: 1,
    })
    renderPage()

    expect(await screen.findByText('推荐算法工程师')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '接受申请' }))
    await waitFor(() => expect(intentsApi.setIntentStatus).toHaveBeenCalledWith('intents', 301, 'accepted'))
    expect(screen.getByRole('button', { name: '拒绝申请' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /发出的邀请/ }))
    expect(await screen.findByText('前端开发工程师')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '接受邀请' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '撤回邀请' }))
    await waitFor(() => expect(intentsApi.setIntentStatus).toHaveBeenCalledWith('invitations', 401, 'withdrawn'))
  })

  it('管理员只读查看申请，不请求邀请箱也不显示任何处理按钮', async () => {
    auth.user = users.admin
    intentsApi.fetchIntents.mockResolvedValue({
      items: [intent({ id: 501, jobTitle: '数据分析师', status: 'accepted' })],
      total: 1,
    })
    renderPage()

    expect(await screen.findByText('数据分析师')).toBeInTheDocument()
    expect(screen.getByText('管理员仅可查看最近的求职申请，不参与接受、拒绝或撤回。')).toBeInTheDocument()
    for (const label of ['撤回申请', '接受申请', '拒绝申请', '撤回邀请', '接受邀请', '拒绝邀请']) {
      expect(screen.queryByRole('button', { name: label })).toBeNull()
    }
    expect(intentsApi.fetchInvitations).not.toHaveBeenCalled()
  })

  it('并发处理邀请返回 40900 后回显服务端终态，移除过期按钮并刷新统计', async () => {
    const conflict = new ApiError('该邀请已处理，请刷新后查看', 409, 40900)
    const invitation = intent({ id: 201, jobTitle: '数据平台工程师', company: '星河数据', status: 'pending' })
    intentsApi.fetchInvitations
      .mockResolvedValueOnce({ items: [invitation], total: 1 })
      .mockResolvedValue({ items: [{ ...invitation, status: 'accepted' }], total: 1 })
    intentsApi.setIntentStatus.mockRejectedValueOnce(conflict)
    const { client } = renderPage()
    const invalidate = vi.spyOn(client, 'invalidateQueries')

    fireEvent.click(await screen.findByRole('tab', { name: /收到的邀请/ }))
    expect(await screen.findByText('数据平台工程师')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '拒绝邀请' }))

    await waitFor(() => expect(intentsApi.setIntentStatus).toHaveBeenCalledWith('invitations', 201, 'rejected'))
    expect(await screen.findByText(conflict.message)).toBeInTheDocument()
    await waitFor(() => expect(intentsApi.fetchInvitations).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('button', { name: '拒绝邀请' })).toBeNull())
    expect(screen.queryByRole('button', { name: '接受邀请' })).toBeNull()
    expect(screen.getByText('已接受')).toBeInTheDocument()
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['invitations'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['my-stats'] })
    expect(intentsApi.setIntentStatus).toHaveBeenCalledTimes(1)
  })
})

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminPage } from './AdminPage'
import type { AuditLog, ManagedProfile, User } from '../../shared/api/types'

const api = vi.hoisted(() => ({
  fetchAdminStats: vi.fn(),
  fetchAdminUsers: vi.fn(),
  fetchAuditLogs: vi.fn(),
  fetchManagedProfile: vi.fn(),
  updateManagedProfile: vi.fn(),
  setUserDisabled: vi.fn(),
  reindexJobs: vi.fn(),
}))

vi.mock('./api', () => api)

// antd 表格与弹窗在 jsdom 下首次渲染较慢，单独放宽超时。
vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 })

vi.mock('../../shared/auth/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, email: 'admin@demo.local', name: '管理员', role: 'admin', disabled: false, createdAt: '2026-01-01' },
    signIn: vi.fn(),
    updateUser: vi.fn(),
    signOut: vi.fn(),
  }),
}))

const adminUser: User = {
  id: 1,
  email: 'admin@demo.local',
  name: '管理员',
  role: 'admin',
  disabled: false,
  createdAt: '2026-01-01',
}
const activeSeeker: User = {
  id: 2,
  email: 'seeker@demo.local',
  name: '张三',
  role: 'seeker',
  disabled: false,
  createdAt: '2026-01-02',
}
const disabledEmployer: User = {
  id: 3,
  email: 'employer@demo.local',
  name: '示例单位',
  role: 'employer',
  disabled: true,
  createdAt: '2026-01-03',
}

const profile: ManagedProfile = {
  id: 2,
  email: 'seeker@demo.local',
  name: '张三',
  role: 'seeker',
  disabled: false,
  createdAt: '2026-01-02',
  phone: '13800000000',
  bio: '三年后端开发经验',
}

const auditLogs: AuditLog[] = [
  {
    id: 10,
    userId: 1,
    userName: '管理员',
    action: 'admin.user.profile.read',
    detail: 'user_id=2',
    createdAt: '2026-01-04T10:00:00Z',
  },
]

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
  api.fetchAdminStats.mockResolvedValue({
    users: 3,
    seekers: 1,
    employers: 1,
    jobs: 4,
    embeddings: 4,
    intents: 2,
    news: 2,
    jobFairs: 1,
    partTimeJobs: 1,
    favorites: 0,
  })
  api.fetchAdminUsers.mockResolvedValue({ items: [adminUser, activeSeeker, disabledEmployer], total: 3 })
  api.fetchAuditLogs.mockResolvedValue({ items: auditLogs, total: 1 })
  api.fetchManagedProfile.mockResolvedValue(profile)
  api.updateManagedProfile.mockResolvedValue({ ...profile, name: '张三丰' })
  api.setUserDisabled.mockImplementation((id: number, disabled: boolean) => Promise.resolve({ id, disabled }))
  api.reindexJobs.mockResolvedValue({ reindexed: 4, total: 4, modelVersion: 'hash-v1' })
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
        <AdminPage />
      </QueryClientProvider>
    </ConfigProvider>,
  )
}

async function userRow(name: string) {
  const cell = await screen.findByText(name)
  const row = cell.closest('tr')
  if (!row) throw new Error(`未找到用户行：${name}`)
  return row
}

describe('后台管理页面', () => {
  it('显示账号状态，管理员账号不提供启停与资料编辑', async () => {
    renderPage()
    const seekerRow = await userRow('张三')
    expect(within(seekerRow).getByText('正常')).toBeInTheDocument()
    expect(within(seekerRow).getByRole('button', { name: /停\s*用/ })).toBeInTheDocument()
    expect(within(seekerRow).getByRole('button', { name: '编辑资料' })).toBeInTheDocument()

    const employerRow = await userRow('示例单位')
    expect(within(employerRow).getByText('已停用')).toBeInTheDocument()
    expect(within(employerRow).getByRole('button', { name: /恢\s*复/ })).toBeInTheDocument()

    const adminRow = await userRow('admin@demo.local')
    expect(within(adminRow).getByText('管理员账号不在管理范围')).toBeInTheDocument()
    expect(within(adminRow).queryByRole('button')).toBeNull()
  })

  it('恢复账号时显式发送 disabled=false，并刷新用户列表、统计与审计日志', async () => {
    renderPage()
    const employerRow = await userRow('示例单位')
    fireEvent.click(within(employerRow).getByRole('button', { name: /恢\s*复/ }))
    const confirm = await screen.findByRole('button', { name: /确\s*定/ })
    fireEvent.click(confirm)

    await waitFor(() => expect(api.setUserDisabled).toHaveBeenCalledWith(3, false))
    await waitFor(() => expect(api.fetchAdminUsers).toHaveBeenCalledTimes(2))
    expect(api.fetchAdminStats).toHaveBeenCalledTimes(2)
    expect(api.fetchAuditLogs).toHaveBeenCalledTimes(2)
  })

  it('编辑基本资料时先读取资料，再仅提交 name、phone、bio', async () => {
    renderPage()
    const seekerRow = await userRow('张三')
    fireEvent.click(within(seekerRow).getByRole('button', { name: '编辑资料' }))

    await waitFor(() => expect(api.fetchManagedProfile).toHaveBeenCalledWith(2))
    const nameInput = await screen.findByDisplayValue('张三')
    expect(screen.getByDisplayValue('13800000000')).toBeInTheDocument()
    expect(screen.getByDisplayValue('三年后端开发经验')).toBeInTheDocument()

    fireEvent.change(nameInput, { target: { value: '张三丰' } })
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() =>
      expect(api.updateManagedProfile).toHaveBeenCalledWith(2, {
        name: '张三丰',
        phone: '13800000000',
        bio: '三年后端开发经验',
      }),
    )
    await waitFor(() => expect(api.fetchAdminUsers).toHaveBeenCalledTimes(2))
    expect(api.fetchAdminStats).toHaveBeenCalledTimes(2)
    expect(api.fetchAuditLogs).toHaveBeenCalledTimes(2)
  })
})

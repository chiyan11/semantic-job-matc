import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ConfigProvider, message } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../shared/api/http'
import { ApplyIntentModal } from './ApplyIntentModal'

const intentsApi = vi.hoisted(() => ({ createIntent: vi.fn() }))
vi.mock('./api', () => intentsApi)

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 })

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
  intentsApi.createIntent.mockReset()
})

afterEach(() => {
  message.destroy()
  cleanup()
  vi.clearAllMocks()
})

function renderModal() {
  const onClose = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const result = render(
    <ConfigProvider locale={zhCN}>
      <QueryClientProvider client={client}>
        <ApplyIntentModal job={{ id: 12, title: 'Go 后端工程师' }} onClose={onClose} />
      </QueryClientProvider>
    </ConfigProvider>,
  )
  return { client, onClose, ...result }
}

describe('发送求职意向的冲突恢复', () => {
  it('重复投递返回 40900 时提示并标记申请与统计过期，不关闭也不自动重试', async () => {
    const conflict = new ApiError('该职位已有求职申请，不能重复投递', 409, 40900)
    intentsApi.createIntent.mockRejectedValueOnce(conflict)
    const { client, onClose } = renderModal()
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    client.setQueryData(['intents'], { items: [{ id: 1 }], total: 1 })
    client.setQueryData(['my-stats'], { intentsSent: 0, favorites: 0 })

    fireEvent.click(await screen.findByRole('button', { name: '确认发送' }))

    await waitFor(() => expect(intentsApi.createIntent).toHaveBeenCalledWith(12, '希望应聘该职位'))
    expect(await screen.findByText(conflict.message)).toBeInTheDocument()
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['intents'] }))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['my-stats'] })
    expect(client.getQueryState(['intents'])?.isInvalidated).toBe(true)
    expect(client.getQueryState(['my-stats'])?.isInvalidated).toBe(true)
    expect(onClose).not.toHaveBeenCalled()
    expect(intentsApi.createIntent).toHaveBeenCalledTimes(1)
  })

  it('非冲突失败只展示服务端原因，不刷新列表与统计', async () => {
    const failure = new ApiError('服务暂时不可用，请稍后重试', 500, 50000)
    intentsApi.createIntent.mockRejectedValueOnce(failure)
    const { client, onClose } = renderModal()
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    client.setQueryData(['intents'], { items: [], total: 0 })
    client.setQueryData(['my-stats'], { intentsSent: 0, favorites: 0 })

    fireEvent.click(await screen.findByRole('button', { name: '确认发送' }))

    expect(await screen.findByText(failure.message)).toBeInTheDocument()
    expect(client.getQueryState(['intents'])?.isInvalidated).toBe(false)
    expect(client.getQueryState(['my-stats'])?.isInvalidated).toBe(false)
    expect(invalidate).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(intentsApi.createIntent).toHaveBeenCalledTimes(1)
  })

  it('首次发送成功后关闭弹窗并刷新申请与统计', async () => {
    intentsApi.createIntent.mockResolvedValueOnce({ id: 9, status: 'pending' })
    const { client, onClose } = renderModal()
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    client.setQueryData(['intents'], { items: [], total: 0 })
    client.setQueryData(['my-stats'], { intentsSent: 0, favorites: 0 })

    fireEvent.click(await screen.findByRole('button', { name: '确认发送' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('求职意向已发送')).toBeInTheDocument()
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['intents'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['my-stats'] })
    expect(intentsApi.createIntent).toHaveBeenCalledTimes(1)
  })
})

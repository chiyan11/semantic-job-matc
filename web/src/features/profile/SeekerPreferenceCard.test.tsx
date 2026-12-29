import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ConfigProvider, message } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SeekerPreference } from '../../shared/api/types'
import { SeekerPreferenceCard } from './SeekerPreferenceCard'

const profileApi = vi.hoisted(() => ({
  fetchPreference: vi.fn(),
  savePreference: vi.fn(),
  deletePreference: vi.fn(),
}))

vi.mock('../auth/api', () => profileApi)

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 })

const savedPreference: SeekerPreference = {
  targetTitle: '后端开发工程师',
  city: '上海',
  visibility: 'employers',
}

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <ConfigProvider locale={zhCN}>
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <SeekerPreferenceCard />
        </MemoryRouter>
      </QueryClientProvider>
    </ConfigProvider>,
  )
  return { client, ...view }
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
  profileApi.fetchPreference.mockResolvedValue(null)
  profileApi.savePreference.mockResolvedValue(savedPreference)
  profileApi.deletePreference.mockResolvedValue({ deleted: true })
})

afterEach(() => {
  cleanup()
  message.destroy()
  vi.clearAllMocks()
})

describe('求职偏好表单', () => {
  it('没有已保存偏好时显示空表单和默认隐私范围，清除按钮不可用', async () => {
    renderCard()

    expect(await screen.findByLabelText('目标职位')).toHaveValue('')
    expect(screen.getByLabelText('期望城市')).toHaveValue('')
    expect(screen.getByRole('radio', { name: '仅自己可见' })).toBeChecked()
    expect(screen.getByRole('radio', { name: '向认证企业公开' })).not.toBeChecked()
    expect(screen.getByRole('button', { name: '清除已保存偏好' })).toBeDisabled()
    expect(profileApi.fetchPreference).toHaveBeenCalledTimes(1)
  })

  it('保存时裁剪首尾空白，使用服务端返回值回填并失效企业和收藏缓存', async () => {
    const { client } = renderCard()
    const targetTitle = await screen.findByLabelText('目标职位')
    const city = screen.getByLabelText('期望城市')
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')

    fireEvent.change(targetTitle, { target: { value: '  后端开发工程师  ' } })
    fireEvent.change(city, { target: { value: '  上海  ' } })
    fireEvent.click(screen.getByRole('radio', { name: '向认证企业公开' }))
    fireEvent.click(screen.getByRole('button', { name: '保存偏好' }))

    await waitFor(() => expect(profileApi.savePreference).toHaveBeenCalledTimes(1))
    expect(profileApi.savePreference).toHaveBeenCalledWith({
      targetTitle: '后端开发工程师',
      city: '上海',
      visibility: 'employers',
    })
    expect(await screen.findByText('求职偏好已保存')).toBeInTheDocument()
    await waitFor(() => expect(targetTitle).toHaveValue('后端开发工程师'))
    expect(city).toHaveValue('上海')
    expect(screen.getByRole('radio', { name: '向认证企业公开' })).toBeChecked()
    expect(client.getQueryData<SeekerPreference>(['preference'])).toEqual(savedPreference)
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['talents'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['favorites', 'talent'] })
    expect(screen.getByRole('button', { name: '清除已保存偏好' })).toBeEnabled()
  })

  it('校验去除首尾空白后的目标职位和城市长度，不提交无效数据', async () => {
    renderCard()
    const targetTitle = await screen.findByLabelText('目标职位')
    const city = screen.getByLabelText('期望城市')

    fireEvent.change(targetTitle, { target: { value: ' a ' } })
    fireEvent.change(city, { target: { value: '城'.repeat(51) } })
    fireEvent.click(screen.getByRole('button', { name: '保存偏好' }))

    expect(await screen.findByText('目标职位须为 2–100 个字符')).toBeInTheDocument()
    expect(await screen.findByText('期望城市最多 50 个字符')).toBeInTheDocument()
    expect(profileApi.savePreference).not.toHaveBeenCalled()
  })

  it('保存失败时展示服务端信息，保留填写内容且不失效缓存', async () => {
    profileApi.fetchPreference.mockResolvedValue(savedPreference)
    profileApi.savePreference.mockRejectedValueOnce(new Error('保存失败：服务暂不可用'))
    const { client } = renderCard()
    const targetTitle = await screen.findByLabelText('目标职位')
    await waitFor(() => expect(targetTitle).toHaveValue(savedPreference.targetTitle))
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')

    fireEvent.change(targetTitle, { target: { value: '前端开发工程师' } })
    fireEvent.click(screen.getByRole('button', { name: '保存偏好' }))

    expect(await screen.findByText('保存失败：服务暂不可用')).toBeInTheDocument()
    expect(targetTitle).toHaveValue('前端开发工程师')
    expect(client.getQueryData<SeekerPreference>(['preference'])).toEqual(savedPreference)
    expect(invalidateSpy).not.toHaveBeenCalled()
  })

  it('确认清除后清空本人偏好并失效企业和收藏缓存', async () => {
    profileApi.fetchPreference.mockResolvedValue(savedPreference)
    const { client } = renderCard()
    const targetTitle = await screen.findByLabelText('目标职位')
    await waitFor(() => expect(targetTitle).toHaveValue(savedPreference.targetTitle))
    expect(screen.getByLabelText('期望城市')).toHaveValue(savedPreference.city)
    expect(screen.getByRole('radio', { name: '向认证企业公开' })).toBeChecked()
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')

    fireEvent.click(screen.getByRole('button', { name: '清除已保存偏好' }))
    fireEvent.click(await screen.findByRole('button', { name: '确认清除' }))

    await waitFor(() => expect(profileApi.deletePreference).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('求职偏好已清除')).toBeInTheDocument()
    await waitFor(() => expect(targetTitle).toHaveValue(''))
    expect(screen.getByLabelText('期望城市')).toHaveValue('')
    expect(screen.getByRole('radio', { name: '仅自己可见' })).toBeChecked()
    expect(client.getQueryData(['preference'])).toBeNull()
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['talents'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['favorites', 'talent'] })
  })

  it('加载失败可重试，恢复后展示可编辑表单', async () => {
    profileApi.fetchPreference.mockRejectedValueOnce(new Error('网络不可用')).mockResolvedValueOnce(null)
    renderCard()

    expect(await screen.findByText('求职偏好加载失败')).toBeInTheDocument()
    expect(screen.getByText('网络不可用')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '重新加载' }))

    expect(await screen.findByLabelText('目标职位')).toHaveValue('')
    expect(profileApi.fetchPreference).toHaveBeenCalledTimes(2)
  })
})

import { afterEach, describe, expect, it } from 'vitest'
import { ApiError, http, isConflictError, tokenStore } from './http'

afterEach(() => {
  localStorage.clear()
})

describe('统一请求错误', () => {
  it('HTTP 409 的业务码 40900 保留状态和消息，并可明确识别为冲突', async () => {
    const error = await http
      .post(
        '/api/intents',
        { jobId: 12 },
        {
          adapter: (config) =>
            Promise.reject({
              config,
              message: '原始错误消息',
              response: { status: 409, data: { code: 40900, message: '该职位已有求职申请，不能重复投递' } },
            }),
        },
      )
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      name: 'ApiError',
      status: 409,
      code: 40900,
      message: '该职位已有求职申请，不能重复投递',
    })
    expect(isConflictError(error)).toBe(true)
    expect(isConflictError(new Error('同文案但不是后端冲突'))).toBe(false)
  })

  it('网络错误不伪造冲突状态码，仍保留可展示的失败原因', async () => {
    const error = await http
      .get('/api/jobs', {
        adapter: (config) => Promise.reject({ config, message: 'Network Error' }),
      })
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: undefined, code: undefined, message: 'Network Error' })
    expect(isConflictError(error)).toBe(false)
  })

  it('已有会话收到业务码 40100 时仍会清理认证信息', async () => {
    tokenStore.set('stale-token')
    await expect(
      http.get('/api/auth/me', {
        adapter: (config) =>
          Promise.reject({
            config: { ...config, headers: { Authorization: 'Bearer stale-token' } },
            response: { status: 401, data: { code: 40100, message: '登录已失效' } },
          }),
      }),
    ).rejects.toMatchObject({ status: 401, code: 40100, message: '登录已失效' })
    expect(tokenStore.get()).toBeNull()
  })
})

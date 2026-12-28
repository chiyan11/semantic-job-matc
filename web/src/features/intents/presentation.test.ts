import { describe, expect, it } from 'vitest'
import { intentActionSuccessLabel, intentActions, intentStatusMeta } from './presentation'
import type { Intent, Role } from '../../shared/api/types'

describe('求职申请与招聘邀请的界面权限规则', () => {
  it.each([
    ['seeker', 'intents', ['withdrawn']],
    ['seeker', 'invitations', ['accepted', 'rejected']],
    ['employer', 'intents', ['accepted', 'rejected']],
    ['employer', 'invitations', ['withdrawn']],
    ['admin', 'intents', []],
    ['admin', 'invitations', []],
  ] as const)('%s 在 %s 中只能看到 %j', (role: Role, box, expected) => {
    expect(intentActions(role, box, 'pending').map((action) => action.status)).toEqual(expected)
  })

  it.each(['accepted', 'rejected', 'withdrawn'] as const)('已处理的历史记录（%s）不显示操作按钮', (status) => {
    for (const role of ['seeker', 'employer', 'admin'] as const) {
      for (const box of ['intents', 'invitations'] as const) {
        expect(intentActions(role, box, status)).toEqual([])
      }
    }
  })

  it('操作文案区分申请与邀请，处理按钮带明确的主次和危险语义', () => {
    expect(intentActions('employer', 'intents', 'pending')).toMatchObject([
      { label: '接受申请', primary: true },
      { label: '拒绝申请', danger: true },
    ])
    expect(intentActions('seeker', 'invitations', 'pending')).toMatchObject([
      { label: '接受邀请', primary: true },
      { label: '拒绝邀请', danger: true },
    ])
    expect(intentActionSuccessLabel('intents', 'accepted')).toBe('已接受申请')
    expect(intentActionSuccessLabel('intents', 'rejected')).toBe('已拒绝申请')
    expect(intentActionSuccessLabel('intents', 'withdrawn')).toBe('已撤回申请')
    expect(intentActionSuccessLabel('invitations', 'accepted')).toBe('已接受邀请')
    expect(intentActionSuccessLabel('invitations', 'rejected')).toBe('已拒绝邀请')
    expect(intentActionSuccessLabel('invitations', 'withdrawn')).toBe('已撤回邀请')
  })

  it('四种状态都有中文展示且不把终态误标为待处理', () => {
    const statuses: Intent['status'][] = ['pending', 'accepted', 'rejected', 'withdrawn']
    expect(statuses.map((status) => intentStatusMeta[status].label)).toEqual(['待处理', '已接受', '已拒绝', '已撤回'])
  })
})

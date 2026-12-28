import type { Intent, Role } from '../../shared/api/types'

export type IntentBox = 'intents' | 'invitations'
export type IntentActionStatus = Exclude<Intent['status'], 'pending'>

export interface IntentAction {
  status: IntentActionStatus
  label: string
  primary?: boolean
  danger?: boolean
}

export const intentStatusMeta: Record<Intent['status'], { label: string; color: string }> = {
  pending: { label: '待处理', color: 'orange' },
  accepted: { label: '已接受', color: 'green' },
  rejected: { label: '已拒绝', color: 'red' },
  withdrawn: { label: '已撤回', color: 'default' },
}

/**
 * 收发箱按钮矩阵：
 * - 申请(intents)：求职者撤回；企业接受 / 拒绝；管理员只读。
 * - 邀请(invitations)：企业撤回；求职者接受 / 拒绝；管理员不可访问。
 * - 只有待处理记录可操作，其余终态无按钮。
 */
export function intentActions(role: Role, box: IntentBox, status: Intent['status']): IntentAction[] {
  if (status !== 'pending' || role === 'admin') return []
  if (box === 'intents') {
    if (role === 'seeker') return [{ status: 'withdrawn', label: '撤回申请' }]
    if (role === 'employer') {
      return [
        { status: 'accepted', label: '接受申请', primary: true },
        { status: 'rejected', label: '拒绝申请', danger: true },
      ]
    }
    return []
  }
  if (role === 'employer') return [{ status: 'withdrawn', label: '撤回邀请' }]
  if (role === 'seeker') {
    return [
      { status: 'accepted', label: '接受邀请', primary: true },
      { status: 'rejected', label: '拒绝邀请', danger: true },
    ]
  }
  return []
}

export function intentActionSuccessLabel(box: IntentBox, status: IntentActionStatus) {
  if (status === 'withdrawn') return box === 'intents' ? '已撤回申请' : '已撤回邀请'
  if (status === 'accepted') return box === 'intents' ? '已接受申请' : '已接受邀请'
  return box === 'intents' ? '已拒绝申请' : '已拒绝邀请'
}

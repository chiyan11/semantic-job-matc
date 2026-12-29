import { Space, Tag, Typography } from 'antd'
import type { SeekerPreference } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

const { Text } = Typography

/**
 * 企业端查看求职者主动公开的求职偏好。
 * 只在启用状态的企业账号收到 visibility=employers 的偏好时展示；其他情况整段隐藏，
 * 不读取简历或联系方式推断，也不请求求职者本人的偏好接口。
 */
export function TalentPreferenceDisplay({ preference }: { preference?: SeekerPreference }) {
  const { user } = useAuth()
  if (!user || user.role !== 'employer' || user.disabled) return null
  if (!preference || preference.visibility !== 'employers') return null
  const city = preference.city.trim() || '不限'
  return (
    <Space wrap size={[6, 4]} data-testid="talent-preference">
      <Text type="secondary">求职偏好</Text>
      <Tag color="green">目标职位：{preference.targetTitle}</Tag>
      <Tag>期望城市：{city}</Tag>
      <Tag>可见范围：向认证企业公开</Tag>
    </Space>
  )
}

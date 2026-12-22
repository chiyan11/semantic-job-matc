import { useQuery } from '@tanstack/react-query'
import { Alert, Card, List, Space, Tag, Typography } from 'antd'
import { fetchIntents } from './api'
import { useAuth } from '../../shared/auth/AuthContext'

const { Text } = Typography

export function IntentsPage() {
  const { user } = useAuth()
  const intentsQuery = useQuery({
    queryKey: ['intents'],
    queryFn: fetchIntents,
    enabled: Boolean(user),
  })

  if (!user) {
    return <Alert type="warning" showIcon message="请先登录后查看求职 / 招聘意向。" />
  }

  return (
    <Card
      title={`${user.role === 'employer' ? '收到的求职意向' : '我的意向记录'}（${intentsQuery.data?.total ?? 0}）`}
      loading={intentsQuery.isLoading}
    >
      <List
        dataSource={intentsQuery.data?.items ?? []}
        locale={{ emptyText: '暂无意向记录' }}
        renderItem={(item) => (
          <List.Item>
            <List.Item.Meta
              title={
                <Space wrap>
                  <Text strong>{item.jobTitle}</Text>
                  <Tag color="blue">{item.company}</Tag>
                  <Tag color={item.status === 'pending' ? 'orange' : 'green'}>{item.status}</Tag>
                </Space>
              }
              description={
                <Space direction="vertical" size={2}>
                  <Text>求职者：{item.seekerName}</Text>
                  <Text type="secondary">{item.message || '（无附言）'}</Text>
                </Space>
              }
            />
          </List.Item>
        )}
      />
    </Card>
  )
}

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Input, List, Space, Tag, Typography, message } from 'antd'
import { fetchTalents } from './api'
import { fetchFavorites, addFavorite, removeFavorite } from '../favorites/api'
import { type SeekerProfile } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

const { Title, Paragraph, Text } = Typography

export function TalentsPage() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [q, setQ] = useState('')

  const talentsQuery = useQuery({
    queryKey: ['talents', q],
    queryFn: () => fetchTalents(q),
    enabled: user?.role === 'employer' || user?.role === 'admin',
  })
  const favoritesQuery = useQuery({
    queryKey: ['favorites', 'talent'],
    queryFn: () => fetchFavorites('talent'),
    enabled: user?.role === 'employer' || user?.role === 'admin',
  })
  const addMutation = useMutation({
    mutationFn: (id: number) => addFavorite('talent', id),
    onSuccess: () => {
      message.success('已收藏人才')
      qc.invalidateQueries({ queryKey: ['favorites', 'talent'] })
    },
    onError: (err: Error) => message.error(err.message),
  })
  const removeMutation = useMutation({
    mutationFn: (id: number) => removeFavorite('talent', id),
    onSuccess: () => {
      message.success('已取消收藏')
      qc.invalidateQueries({ queryKey: ['favorites', 'talent'] })
    },
    onError: (err: Error) => message.error(err.message),
  })

  if (!user || (user.role !== 'employer' && user.role !== 'admin')) {
    return <Alert type="warning" showIcon message="人才查询与收藏仅对招聘企业和管理员开放。" />
  }

  const favoriteIds = new Set(((favoritesQuery.data?.items ?? []) as SeekerProfile[]).map((s) => s.id))

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card>
        <Space style={{ width: '100%', justifyContent: 'space-between' }} wrap>
          <div>
            <Title level={4} style={{ margin: 0 }}>
              人才查询
            </Title>
            <Text type="secondary">按姓名、简介或简历文本检索求职者，并收藏合适人才</Text>
          </div>
          <Input.Search placeholder="搜索人才" allowClear onSearch={(v) => setQ(v.trim())} style={{ width: 280 }} />
        </Space>
      </Card>
      <Card loading={talentsQuery.isLoading}>
        <List<SeekerProfile>
          dataSource={talentsQuery.data?.items ?? []}
          locale={{ emptyText: '暂无人才' }}
          renderItem={(seeker) => {
            const faved = favoriteIds.has(seeker.id)
            return (
              <List.Item
                actions={[
                  faved ? (
                    <Button key="unfav" size="small" onClick={() => removeMutation.mutate(seeker.id)}>
                      取消收藏
                    </Button>
                  ) : (
                    <Button key="fav" size="small" type="primary" onClick={() => addMutation.mutate(seeker.id)}>
                      收藏人才
                    </Button>
                  ),
                ]}
              >
                <List.Item.Meta
                  title={
                    <Space wrap>
                      <Text strong>{seeker.name}</Text>
                      <Tag>{seeker.email}</Tag>
                      {seeker.phone && <Tag color="blue">{seeker.phone}</Tag>}
                    </Space>
                  }
                  description={
                    <Space direction="vertical" size={2}>
                      {seeker.bio && <Text>{seeker.bio}</Text>}
                      <Paragraph ellipsis={{ rows: 3, expandable: true, symbol: '展开' }} style={{ marginBottom: 0 }}>
                        {seeker.resumeText || '暂无简历文本'}
                      </Paragraph>
                    </Space>
                  }
                />
              </List.Item>
            )
          }}
        />
      </Card>
    </Space>
  )
}

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Input, List, Space, Tag, Typography, message } from 'antd'
import { Link } from 'react-router-dom'
import { fetchJobs } from './api'
import { JobFormModal } from './JobFormModal'
import { ApplyIntentModal } from '../intents/ApplyIntentModal'
import { fetchFavorites, addFavorite, removeFavorite } from '../favorites/api'
import { type FavoriteJob, type Job } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

const { Title, Text } = Typography

export function JobsPage() {
  const { user } = useAuth()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [intentJob, setIntentJob] = useState<Job | null>(null)
  const qc = useQueryClient()

  const jobsQuery = useQuery({ queryKey: ['jobs', q], queryFn: () => fetchJobs(q) })

  const favoritesQuery = useQuery({
    queryKey: ['favorites', 'job'],
    queryFn: () => fetchFavorites('job'),
    enabled: user?.role === 'seeker',
  })
  const favoriteIds = new Set(((favoritesQuery.data?.items ?? []) as FavoriteJob[]).map((j) => j.id))
  const favoriteMutation = useMutation({
    mutationFn: async ({ jobId, favorited }: { jobId: number; favorited: boolean }) => {
      if (favorited) {
        await removeFavorite('job', jobId)
      } else {
        await addFavorite('job', jobId)
      }
    },
    onSuccess: (_data, variables) => {
      message.success(variables.favorited ? '已取消收藏' : '已收藏职位')
      qc.invalidateQueries({ queryKey: ['favorites', 'job'] })
      qc.invalidateQueries({ queryKey: ['my-stats'] })
    },
    onError: (err: Error) => message.error(err.message),
  })

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card>
        <Space style={{ width: '100%', justifyContent: 'space-between' }} wrap>
          <div>
            <Title level={4} style={{ margin: 0 }}>
              职位查询
            </Title>
            <Text type="secondary">按关键词检索职位，或进入“语义推荐”体验功能 6</Text>
          </div>
          <Space>
            <Input.Search
              placeholder="搜索职位、公司、城市"
              allowClear
              onSearch={(v) => setQ(v.trim())}
              style={{ width: 280 }}
            />
            {(user?.role === 'employer' || user?.role === 'admin') && (
              <Button type="primary" onClick={() => setOpen(true)}>
                发布职位
              </Button>
            )}
          </Space>
        </Space>
      </Card>

      {!user && <Alert type="info" showIcon message="登录后可发送求职意向；企业账号可发布职位。演示账号见“登录”页。" />}

      <Card title={`职位列表（${jobsQuery.data?.total ?? 0}）`} loading={jobsQuery.isLoading}>
        <List
          dataSource={jobsQuery.data?.items ?? []}
          locale={{ emptyText: '暂无职位' }}
          renderItem={(job) => (
            <List.Item
              actions={
                user?.role === 'seeker'
                  ? [
                      <Button
                        key="favorite"
                        size="small"
                        onClick={() => favoriteMutation.mutate({ jobId: job.id, favorited: favoriteIds.has(job.id) })}
                      >
                        {favoriteIds.has(job.id) ? '取消收藏' : '收藏职位'}
                      </Button>,
                      <Button
                        key="intent"
                        size="small"
                        type="primary"
                        onClick={() => setIntentJob(job)}
                      >
                        发送求职意向
                      </Button>,
                    ]
                  : undefined
              }
            >
              <List.Item.Meta
                title={
                  <Space wrap>
                    <Link to={`/jobs/${job.id}`}>
                      <Text strong>{job.title}</Text>
                    </Link>
                    <Tag color="blue">{job.company}</Tag>
                    {job.city && <Tag>{job.city}</Tag>}
                  </Space>
                }
                description={job.description}
              />
            </List.Item>
          )}
        />
      </Card>

      {open && <JobFormModal onClose={() => setOpen(false)} />}
      {intentJob && <ApplyIntentModal job={intentJob} onClose={() => setIntentJob(null)} />}
    </Space>
  )
}

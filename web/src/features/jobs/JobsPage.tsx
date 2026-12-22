import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Form, Input, List, Modal, Space, Tag, Typography, message } from 'antd'
import { fetchJobs, createJob } from './api'
import { createIntent } from '../intents/api'
import { fetchFavorites, addFavorite, removeFavorite } from '../favorites/api'
import { type FavoriteJob } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

const { Title, Text } = Typography

export function JobsPage() {
  const { user } = useAuth()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [form] = Form.useForm<{ title: string; company: string; city: string; description: string }>()
  const qc = useQueryClient()

  const jobsQuery = useQuery({ queryKey: ['jobs', q], queryFn: () => fetchJobs(q) })

  const createJobMutation = useMutation({
    mutationFn: createJob,
    onSuccess: () => {
      message.success('职位发布成功，已生成向量索引')
      setOpen(false)
      form.resetFields()
      qc.invalidateQueries({ queryKey: ['jobs'] })
    },
    onError: (err: Error) => message.error(err.message),
  })

  const intentMutation = useMutation({
    mutationFn: (jobId: number) => createIntent(jobId, '希望应聘该职位'),
    onSuccess: () => message.success('求职意向已发送'),
    onError: (err: Error) => message.error(err.message),
  })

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
                        loading={intentMutation.isPending}
                        onClick={() => intentMutation.mutate(job.id)}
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
                    <Text strong>{job.title}</Text>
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

      <Modal
        title="发布职位"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={createJobMutation.isPending}
        destroyOnClose
      >
        <Form form={form} layout="vertical" onFinish={(values) => createJobMutation.mutate(values)}>
          <Form.Item name="title" label="职位名称" rules={[{ required: true, min: 2, message: '请输入职位名称' }]}>
            <Input placeholder="例如：推荐算法工程师" />
          </Form.Item>
          <Form.Item name="company" label="公司名称" rules={[{ required: true, min: 2, message: '请输入公司名称' }]}>
            <Input placeholder="例如：星云科技" />
          </Form.Item>
          <Form.Item name="city" label="城市">
            <Input placeholder="例如：北京" />
          </Form.Item>
          <Form.Item
            name="description"
            label="职位描述"
            rules={[{ required: true, min: 10, message: '职位描述至少 10 个字符' }]}
          >
            <Input.TextArea rows={4} placeholder="描述岗位职责、技能要求等，将用于生成语义向量" />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  )
}

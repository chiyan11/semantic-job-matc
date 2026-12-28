import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Divider, Space, Tag, Typography, message } from 'antd'
import { Link, useParams } from 'react-router-dom'
import { fetchEmployer, fetchJob } from './api'
import { ApplyIntentModal } from '../intents/ApplyIntentModal'
import { addFavorite, fetchFavorites, removeFavorite } from '../favorites/api'
import type { FavoriteJob } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

const { Title, Paragraph, Text } = Typography

function parsePositiveId(raw: string | undefined) {
  const value = Number(raw)
  return Number.isInteger(value) && value > 0 ? value : null
}

export function JobDetailPage() {
  const { id: rawId } = useParams()
  const id = parsePositiveId(rawId)
  const { user } = useAuth()
  const qc = useQueryClient()
  const [applyOpen, setApplyOpen] = useState(false)

  const jobQuery = useQuery({
    queryKey: ['job', id],
    queryFn: () => fetchJob(id as number),
    enabled: id !== null,
    retry: false,
  })
  const job = jobQuery.data
  const employerQuery = useQuery({
    queryKey: ['employer', job?.employerId],
    queryFn: async () => {
      try {
        return await fetchEmployer(job?.employerId as number)
      } catch {
        // 管理员发布的职位没有单位主体，单位查询失败时仍展示职位本身。
        return null
      }
    },
    enabled: Boolean(job?.employerId),
    retry: false,
  })
  const isSeeker = user?.role === 'seeker'
  const favoritesQuery = useQuery({
    queryKey: ['favorites', 'job'],
    queryFn: () => fetchFavorites('job'),
    enabled: isSeeker && id !== null,
  })
  const favoriteIds = new Set(((favoritesQuery.data?.items ?? []) as FavoriteJob[]).map((item) => item.id))
  const favoriteMutation = useMutation({
    mutationFn: async ({ favorited }: { jobId: number; favorited: boolean }) => {
      if (favorited) {
        await removeFavorite('job', id as number)
      } else {
        await addFavorite('job', id as number)
      }
    },
    onSuccess: (_data, variables) => {
      message.success(variables.favorited ? '已取消收藏' : '已收藏职位')
      qc.invalidateQueries({ queryKey: ['favorites', 'job'] })
      qc.invalidateQueries({ queryKey: ['my-stats'] })
    },
    onError: (err: Error) => message.error(err.message),
  })

  if (id === null) {
    return (
      <Alert
        type="warning"
        showIcon
        message="职位链接无效"
        description="请从职位列表或推荐结果进入职位详情。"
        action={<Link to="/">返回职位列表</Link>}
      />
    )
  }
  if (jobQuery.isLoading) {
    return <Card loading />
  }
  if (jobQuery.isError || !job) {
    return (
      <Alert
        type="warning"
        showIcon
        message="职位暂不可用"
        description={(jobQuery.error as Error | null)?.message ?? '该职位可能已关闭或不存在。'}
        action={<Link to="/">返回职位列表</Link>}
      />
    )
  }

  const employer = employerQuery.data
  const favorited = favoriteIds.has(job.id)

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Link to="/">← 返回职位列表</Link>
      </div>
      <Card>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Space wrap>
            <Title level={3} style={{ margin: 0 }}>
              {job.title}
            </Title>
            <Tag color="blue">{job.company}</Tag>
            {job.city && <Tag>{job.city}</Tag>}
          </Space>
          <Text type="secondary">发布时间：{new Date(job.createdAt).toLocaleString()}</Text>
          <Divider style={{ margin: '4px 0' }} />
          <div>
            <Title level={5}>职位描述</Title>
            <Paragraph style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}>{job.description}</Paragraph>
          </div>
          {isSeeker && (
            <>
              <Divider style={{ margin: '4px 0' }} />
              <Space wrap>
                <Button
                  onClick={() => favoriteMutation.mutate({ jobId: job.id, favorited })}
                  loading={favoriteMutation.isPending}
                >
                  {favorited ? '取消收藏' : '收藏职位'}
                </Button>
                <Button type="primary" onClick={() => setApplyOpen(true)}>
                  发送求职意向
                </Button>
              </Space>
            </>
          )}
          {!user && (
            <Alert
              type="info"
              showIcon
              message={
                <span>
                  登录求职者账号后可收藏职位并发送求职意向。<Link to="/login">前往登录</Link>
                </span>
              }
            />
          )}
        </Space>
      </Card>

      {employer && (
        <Card
          type="inner"
          title="招聘单位"
          extra={<Link to={`/employers/${employer.id}`}>查看单位主页</Link>}
        >
          <Title level={5} style={{ marginTop: 0 }}>
            {employer.name}
          </Title>
          <Paragraph style={{ whiteSpace: 'pre-wrap', marginBottom: 0, color: 'rgba(0, 0, 0, 0.65)' }}>
            {employer.bio || '该单位暂未填写简介。'}
          </Paragraph>
        </Card>
      )}

      {applyOpen && <ApplyIntentModal job={job} onClose={() => setApplyOpen(false)} />}
    </Space>
  )
}

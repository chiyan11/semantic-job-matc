import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, List, Space, Tag, Typography, message } from 'antd'
import { Link } from 'react-router-dom'
import { fetchMyJobs, setJobStatus } from './api'
import { JobFormModal } from './JobFormModal'
import type { ManagedJob } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

const { Title, Text } = Typography

type ModalState = { job: ManagedJob | null } | null

/** 企业 / 管理员本人发布的职位：包含已关闭记录，可编辑并切换开放状态。 */
export function ManagedJobsPage() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [modal, setModal] = useState<ModalState>(null)
  const canManage = user?.role === 'employer' || user?.role === 'admin'

  const jobsQuery = useQuery({
    queryKey: ['my-jobs'],
    queryFn: fetchMyJobs,
    enabled: canManage,
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: ManagedJob['status'] }) => setJobStatus(id, status),
    onSuccess: (_result, variables) => {
      if (variables.status === 'closed') {
        message.success('职位已关闭，已从公开列表和推荐中隐藏')
      } else {
        message.success('职位已重新开放，请确认当前模型的向量索引状态')
      }
      qc.invalidateQueries({ queryKey: ['my-jobs'] })
      qc.invalidateQueries({ queryKey: ['jobs'] })
    },
    onError: (err: Error) => message.error(err.message),
  })

  if (!canManage || !user) {
    return <Alert type="warning" showIcon message="职位管理仅对招聘企业和管理员开放。" />
  }

  const jobs = jobsQuery.data?.items ?? []

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card>
        <Space style={{ width: '100%', justifyContent: 'space-between' }} wrap>
          <div>
            <Title level={4} style={{ margin: 0 }}>
              企业职位管理
            </Title>
            <Text type="secondary">
              管理当前账号发布的职位；只有开放且已生成当前模型向量的职位会进入公开查询和语义推荐。
            </Text>
          </div>
          <Button type="primary" onClick={() => setModal({ job: null })}>
            发布职位
          </Button>
        </Space>
      </Card>

      {jobs.some((job) => !job.indexed) && (
        <Alert
          type="warning"
          showIcon
          message="有职位尚未生成当前模型的向量索引"
          description="这类职位不会进入语义推荐。请编辑并重新保存以重试生成；若仍失败，请联系管理员重建索引。重新开放职位不会自动重试索引，请以列表中的最新状态为准。"
        />
      )}

      {jobsQuery.isError && (
        <Alert type="error" showIcon message="职位列表加载失败" description={(jobsQuery.error as Error).message} />
      )}

      <Card title={`我发布的职位（${jobsQuery.data?.total ?? 0}）`} loading={jobsQuery.isLoading}>
        <List<ManagedJob>
          dataSource={jobs}
          locale={{ emptyText: '暂未发布职位，点击“发布职位”开始。' }}
          renderItem={(job) => {
            const closing = job.status === 'open'
            const changingStatus = statusMutation.isPending && statusMutation.variables?.id === job.id
            return (
              <List.Item
                actions={[
                  <Button key="edit" size="small" onClick={() => setModal({ job })}>
                    编辑
                  </Button>,
                  <Button
                    key="status"
                    size="small"
                    danger={closing}
                    loading={changingStatus}
                    onClick={() => statusMutation.mutate({ id: job.id, status: closing ? 'closed' : 'open' })}
                  >
                    {closing ? '关闭职位' : '重新开放'}
                  </Button>,
                ]}
              >
                <List.Item.Meta
                  title={
                    <Space wrap>
                      {job.status === 'open' ? (
                        <Link to={`/jobs/${job.id}`}>
                          <Text strong>{job.title}</Text>
                        </Link>
                      ) : (
                        <Text strong>{job.title}</Text>
                      )}
                      <Tag color="blue">{job.company}</Tag>
                      {job.city && <Tag>{job.city}</Tag>}
                      <Tag color={closing ? 'green' : 'default'}>{closing ? '开放中' : '已关闭'}</Tag>
                      {job.indexed ? (
                        <Tag color="green">当前模型向量索引已就绪</Tag>
                      ) : (
                        <Tag color="orange">当前模型向量索引未生成</Tag>
                      )}
                    </Space>
                  }
                  description={
                    <Space direction="vertical" size={2} style={{ width: '100%' }}>
                      <Text>{job.description}</Text>
                      <Text type="secondary">发布时间：{new Date(job.createdAt).toLocaleString()}</Text>
                    </Space>
                  }
                />
              </List.Item>
            )
          }}
        />
      </Card>

      {modal && <JobFormModal job={modal.job ?? undefined} onClose={() => setModal(null)} />}
    </Space>
  )
}

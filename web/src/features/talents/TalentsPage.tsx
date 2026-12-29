import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Form, Input, List, Modal, Select, Space, Tag, Typography, message } from 'antd'
import { fetchTalents } from './api'
import { fetchFavorites, addFavorite, removeFavorite } from '../favorites/api'
import { fetchMyJobs } from '../jobs/api'
import { createInvitation } from '../intents/api'
import { isConflictError } from '../../shared/api/http'
import { type ManagedJob, type SeekerProfile } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'
import { TalentPreferenceDisplay } from './TalentPreferenceDisplay'

const { Title, Paragraph, Text } = Typography

interface InviteFormValues {
  jobId: number
  message?: string
}

/** 企业向人才发送面试邀请：只能选择本单位开放中的职位，附言选填且最多 500 字。 */
function InviteModal({ target, jobs, onClose }: { target: SeekerProfile; jobs: ManagedJob[]; onClose: () => void }) {
  const qc = useQueryClient()
  const [form] = Form.useForm<InviteFormValues>()
  const hasJobs = jobs.length > 0
  const inviteMutation = useMutation({
    mutationFn: (values: InviteFormValues) => createInvitation(values.jobId, target.id, (values.message ?? '').trim()),
    onSuccess: () => {
      message.success(`已向 ${target.name} 发送邀请`)
      qc.invalidateQueries({ queryKey: ['invitations'] })
      qc.invalidateQueries({ queryKey: ['my-stats'] })
      onClose()
    },
    onError: (err: Error) => {
      message.error(err.message)
      if (isConflictError(err)) {
        // 重复邀请返回 40900 时重查邀请记录与个人统计，不自动重发，保留弹窗与已填附言。
        qc.invalidateQueries({ queryKey: ['invitations'] })
        qc.invalidateQueries({ queryKey: ['my-stats'] })
      }
    },
  })

  return (
    <Modal
      title={`邀请人才：${target.name}`}
      open
      onCancel={onClose}
      onOk={() => form.submit()}
      okText="发送邀请"
      cancelText="取消"
      confirmLoading={inviteMutation.isPending}
      okButtonProps={{ disabled: !hasJobs }}
      destroyOnClose
    >
      <Space direction="vertical" size="small" style={{ width: '100%' }}>
        {hasJobs ? (
          <Text type="secondary">
            只能从本单位开放中的职位发起邀请；同一职位对同一求职者只能邀请一次，已处理或已撤回的记录不能重发。
          </Text>
        ) : (
          <Alert
            type="warning"
            showIcon
            message="当前没有开放中的职位"
            description="请先在“职位查询”发布职位或重新开放已关闭的职位，再来邀请人才。"
          />
        )}
        <Form
          form={form}
          layout="vertical"
          initialValues={{ jobId: jobs.length === 1 ? jobs[0].id : undefined, message: '' }}
          onFinish={(values) => inviteMutation.mutate(values)}
        >
          <Form.Item name="jobId" label="邀请岗位" rules={[{ required: true, message: '请选择邀请岗位' }]}>
            <Select
              placeholder="从本单位开放中的职位选择"
              disabled={!hasJobs}
              options={jobs.map((job) => ({
                value: job.id,
                label: job.city ? `${job.title}（${job.city}）` : job.title,
              }))}
            />
          </Form.Item>
          <Form.Item name="message" label="附言" rules={[{ max: 500, message: '附言最多 500 字' }]}>
            <Input.TextArea rows={3} maxLength={500} showCount placeholder="例如：方便本周三下午面试吗？" />
          </Form.Item>
        </Form>
      </Space>
    </Modal>
  )
}

export function TalentsPage() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [q, setQ] = useState('')
  const [inviteTarget, setInviteTarget] = useState<SeekerProfile | null>(null)
  const isEmployer = user?.role === 'employer'
  const canBrowse = user?.role === 'employer' || user?.role === 'admin'

  const talentsQuery = useQuery({
    queryKey: ['talents', q],
    queryFn: () => fetchTalents(q),
    enabled: canBrowse,
  })
  const favoritesQuery = useQuery({
    queryKey: ['favorites', 'talent'],
    queryFn: () => fetchFavorites('talent'),
    enabled: canBrowse,
  })
  const myJobsQuery = useQuery({
    queryKey: ['my-jobs'],
    queryFn: fetchMyJobs,
    enabled: isEmployer,
  })
  const openJobs = (myJobsQuery.data?.items ?? []).filter((job) => job.status === 'open')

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

  if (!canBrowse || !user) {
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
            <Text type="secondary">按姓名、简介或简历文本检索求职者，收藏合适人才，并从本单位开放职位发出邀请</Text>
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
                  ...(isEmployer
                    ? [
                        <Button key="invite" size="small" onClick={() => setInviteTarget(seeker)}>
                          邀请
                        </Button>,
                      ]
                    : []),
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
                    <Space direction="vertical" size={4}>
                      <TalentPreferenceDisplay preference={seeker.preference} />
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

      {inviteTarget && <InviteModal target={inviteTarget} jobs={openJobs} onClose={() => setInviteTarget(null)} />}
    </Space>
  )
}

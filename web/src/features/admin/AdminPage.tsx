import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Col, Row, Space, Statistic, Table, Tag, message } from 'antd'
import { fetchAdminStats, fetchAdminUsers, fetchAuditLogs, setUserDisabled, reindexJobs } from './api'
import { type User, type AuditLog } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

export function AdminPage() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const isAdmin = user?.role === 'admin'

  const statsQuery = useQuery({ queryKey: ['admin-stats'], queryFn: fetchAdminStats, enabled: isAdmin })
  const usersQuery = useQuery({ queryKey: ['admin-users'], queryFn: fetchAdminUsers, enabled: isAdmin })
  const auditQuery = useQuery({ queryKey: ['admin-audit'], queryFn: fetchAuditLogs, enabled: isAdmin })

  const disableMutation = useMutation({
    mutationFn: ({ id, disabled }: { id: number; disabled: boolean }) => setUserDisabled(id, disabled),
    onSuccess: () => {
      message.success('用户状态已更新')
      qc.invalidateQueries({ queryKey: ['admin-users'] })
      qc.invalidateQueries({ queryKey: ['admin-audit'] })
    },
    onError: (err: Error) => message.error(err.message),
  })
  const reindexMutation = useMutation({
    mutationFn: reindexJobs,
    onSuccess: (data) => {
      message.success(`已重建 ${data.reindexed}/${data.total} 条职位向量（模型：${data.modelVersion}）`)
      qc.invalidateQueries({ queryKey: ['admin-stats'] })
      qc.invalidateQueries({ queryKey: ['admin-audit'] })
    },
    onError: (err: Error) => message.error(err.message),
  })

  if (!isAdmin) {
    return <Alert type="warning" showIcon message="后台管理仅对管理员开放。" />
  }

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card
        title="平台统计"
        loading={statsQuery.isLoading}
        extra={
          <Button type="primary" loading={reindexMutation.isPending} onClick={() => reindexMutation.mutate()}>
            重建职位向量索引
          </Button>
        }
      >
        <Row gutter={[16, 16]}>
          <Col span={6}>
            <Statistic title="用户总数" value={statsQuery.data?.users ?? 0} />
          </Col>
          <Col span={6}>
            <Statistic title="职位数" value={statsQuery.data?.jobs ?? 0} />
          </Col>
          <Col span={6}>
            <Statistic title="已生成向量" value={statsQuery.data?.embeddings ?? 0} />
          </Col>
          <Col span={6}>
            <Statistic title="求职意向" value={statsQuery.data?.intents ?? 0} />
          </Col>
          <Col span={6}>
            <Statistic title="求职者" value={statsQuery.data?.seekers ?? 0} />
          </Col>
          <Col span={6}>
            <Statistic title="招聘企业" value={statsQuery.data?.employers ?? 0} />
          </Col>
          <Col span={6}>
            <Statistic
              title="资讯 / 招聘会"
              value={`${statsQuery.data?.news ?? 0} / ${statsQuery.data?.jobFairs ?? 0}`}
            />
          </Col>
          <Col span={6}>
            <Statistic
              title="兼职 / 收藏"
              value={`${statsQuery.data?.partTimeJobs ?? 0} / ${statsQuery.data?.favorites ?? 0}`}
            />
          </Col>
        </Row>
      </Card>

      <Card title="用户管理" loading={usersQuery.isLoading}>
        <Table<User>
          rowKey="id"
          dataSource={usersQuery.data?.items ?? []}
          pagination={{ pageSize: 8 }}
          columns={[
            { title: 'ID', dataIndex: 'id', width: 70 },
            { title: '姓名 / 企业', dataIndex: 'name' },
            { title: '邮箱', dataIndex: 'email' },
            {
              title: '角色',
              dataIndex: 'role',
              render: (role: string) => (
                <Tag color={role === 'admin' ? 'red' : role === 'employer' ? 'blue' : 'green'}>{role}</Tag>
              ),
            },
            {
              title: '操作',
              width: 120,
              render: (_, record) => (
                <Button
                  size="small"
                  danger
                  disabled={record.id === user?.id}
                  loading={disableMutation.isPending}
                  onClick={() => disableMutation.mutate({ id: record.id, disabled: true })}
                >
                  停用
                </Button>
              ),
            },
          ]}
        />
      </Card>

      <Card title="审计日志" loading={auditQuery.isLoading}>
        <Table<AuditLog>
          rowKey="id"
          dataSource={auditQuery.data?.items ?? []}
          pagination={{ pageSize: 8 }}
          columns={[
            { title: '时间', dataIndex: 'createdAt', render: (v: string) => new Date(v).toLocaleString() },
            { title: '操作人', dataIndex: 'userName' },
            { title: '动作', dataIndex: 'action', render: (v: string) => <Tag>{v}</Tag> },
            { title: '详情', dataIndex: 'detail' },
          ]}
        />
      </Card>
    </Space>
  )
}

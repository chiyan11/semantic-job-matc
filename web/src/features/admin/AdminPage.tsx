import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
  message,
} from 'antd'
import {
  fetchAdminStats,
  fetchAdminUsers,
  fetchAuditLogs,
  fetchManagedProfile,
  setUserDisabled,
  updateManagedProfile,
  reindexJobs,
} from './api'
import { type User, type AuditLog, type ManagedProfile } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

const { Text } = Typography

type ManagedProfileForm = Pick<ManagedProfile, 'name' | 'phone' | 'bio'>

function invalidateAdminQueries(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ['admin-users'] })
  qc.invalidateQueries({ queryKey: ['admin-stats'] })
  qc.invalidateQueries({ queryKey: ['admin-audit'] })
}

/** 管理员编辑单位或个人基本资料：PUT 全量替换 name / phone / bio，不能携带其他字段。 */
function ManagedProfileModal({ target, onClose }: { target: User; onClose: () => void }) {
  const qc = useQueryClient()
  const [form] = Form.useForm<ManagedProfileForm>()
  const profileQuery = useQuery({
    queryKey: ['admin-user-profile', target.id],
    queryFn: () => fetchManagedProfile(target.id),
  })

  useEffect(() => {
    const profile = profileQuery.data
    if (profile) {
      form.setFieldsValue({ name: profile.name, phone: profile.phone, bio: profile.bio })
    }
  }, [profileQuery.data, form])

  const saveMutation = useMutation({
    mutationFn: (values: ManagedProfileForm) => updateManagedProfile(target.id, values),
    onSuccess: () => {
      message.success('用户资料已保存')
      invalidateAdminQueries(qc)
      onClose()
    },
    onError: (err: Error) => message.error(err.message),
  })

  return (
    <Modal
      title={`编辑资料：${target.name}`}
      open
      onCancel={onClose}
      onOk={() => form.submit()}
      okText="保存"
      cancelText="取消"
      confirmLoading={saveMutation.isPending}
      okButtonProps={{ disabled: profileQuery.isLoading || profileQuery.isError }}
      destroyOnClose
    >
      <Space direction="vertical" size="small" style={{ width: '100%' }}>
        <Text type="secondary">
          姓名、电话和简介会整体替换；电话或简介留空将被清空。账号、角色、启停状态和简历保持不变。
        </Text>
        {profileQuery.isError && (
          <Alert type="error" showIcon message={`读取资料失败：${(profileQuery.error as Error).message}`} />
        )}
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) =>
            saveMutation.mutate({
              name: values.name?.trim() ?? '',
              phone: values.phone?.trim() ?? '',
              bio: values.bio?.trim() ?? '',
            })
          }
        >
          <Form.Item
            name="name"
            label="姓名 / 单位名称"
            rules={[
              { required: true, whitespace: true, message: '请输入姓名或单位名称' },
              { max: 50, message: '最多 50 个字符' },
            ]}
          >
            <Input maxLength={50} />
          </Form.Item>
          <Form.Item name="phone" label="电话" rules={[{ max: 30, message: '最多 30 个字符' }]}>
            <Input maxLength={30} />
          </Form.Item>
          <Form.Item name="bio" label="简介" rules={[{ max: 2000, message: '最多 2000 个字符' }]}>
            <Input.TextArea rows={4} maxLength={2000} showCount />
          </Form.Item>
        </Form>
      </Space>
    </Modal>
  )
}

export function AdminPage() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const isAdmin = user?.role === 'admin'
  const [editUser, setEditUser] = useState<User | null>(null)

  const statsQuery = useQuery({ queryKey: ['admin-stats'], queryFn: fetchAdminStats, enabled: isAdmin })
  const usersQuery = useQuery({ queryKey: ['admin-users'], queryFn: fetchAdminUsers, enabled: isAdmin })
  const auditQuery = useQuery({ queryKey: ['admin-audit'], queryFn: fetchAuditLogs, enabled: isAdmin })

  const disableMutation = useMutation({
    mutationFn: ({ id, disabled }: { id: number; disabled: boolean }) => setUserDisabled(id, disabled),
    onSuccess: (_data, variables) => {
      message.success(variables.disabled ? '用户已停用' : '用户已恢复')
      invalidateAdminQueries(qc)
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
              title: '状态',
              dataIndex: 'disabled',
              width: 100,
              render: (disabled: boolean) => (disabled ? <Tag color="red">已停用</Tag> : <Tag color="green">正常</Tag>),
            },
            {
              title: '操作',
              width: 220,
              render: (_, record) => {
                if (record.role === 'admin') {
                  return <Text type="secondary">管理员账号不在管理范围</Text>
                }
                const pending = disableMutation.isPending && disableMutation.variables?.id === record.id
                return (
                  <Space>
                    <Button size="small" onClick={() => setEditUser(record)}>
                      编辑资料
                    </Button>
                    {record.disabled ? (
                      <Popconfirm
                        title="确认恢复该用户？"
                        description="恢复后该用户需重新登录才能继续操作。"
                        onConfirm={() => disableMutation.mutate({ id: record.id, disabled: false })}
                      >
                        <Button size="small" loading={pending}>
                          恢复
                        </Button>
                      </Popconfirm>
                    ) : (
                      <Popconfirm
                        title="确认停用该用户？"
                        description="停用后其现有会话立即失效。"
                        onConfirm={() => disableMutation.mutate({ id: record.id, disabled: true })}
                      >
                        <Button size="small" danger loading={pending}>
                          停用
                        </Button>
                      </Popconfirm>
                    )}
                  </Space>
                )
              },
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

      {editUser && <ManagedProfileModal target={editUser} onClose={() => setEditUser(null)} />}
    </Space>
  )
}

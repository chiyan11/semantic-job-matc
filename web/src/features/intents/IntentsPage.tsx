import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, List, Space, Tabs, Tag, Typography, message } from 'antd'
import { fetchIntents, fetchInvitations, setIntentStatus } from './api'
import {
  intentActions,
  intentActionSuccessLabel,
  intentStatusMeta,
  type IntentActionStatus,
  type IntentBox,
} from './presentation'
import type { Intent, Role } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'
import { isConflictError } from '../../shared/api/http'

const { Title, Paragraph, Text } = Typography

interface StatusChange {
  box: IntentBox
  id: number
  status: IntentActionStatus
}

const boxDescription: Record<Role, Record<IntentBox, string>> = {
  seeker: {
    intents: '你发出的求职申请，可在企业处理前撤回。',
    invitations: '企业向你发出的招聘邀请，你可以接受或拒绝。',
  },
  employer: {
    intents: '求职者向本单位职位提交的申请，你可以接受或拒绝。',
    invitations: '本单位向求职者发出的招聘邀请，可在对方处理前撤回。',
  },
  admin: {
    intents: '管理员仅可查看最近的求职申请，不参与接受、拒绝或撤回。',
    invitations: '',
  },
}

export function IntentsPage() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const canHaveInvitations = user?.role === 'seeker' || user?.role === 'employer'
  const intentsQuery = useQuery({
    queryKey: ['intents'],
    queryFn: fetchIntents,
    enabled: Boolean(user),
  })
  const invitationsQuery = useQuery({
    queryKey: ['invitations'],
    queryFn: fetchInvitations,
    enabled: Boolean(user) && canHaveInvitations,
  })
  const statusMutation = useMutation({
    mutationFn: ({ box, id, status }: StatusChange) => setIntentStatus(box, id, status),
    onSuccess: (_result, variables) => {
      message.success(intentActionSuccessLabel(variables.box, variables.status))
      qc.invalidateQueries({ queryKey: [variables.box] })
      qc.invalidateQueries({ queryKey: ['my-stats'] })
    },
    onError: (err: Error, variables) => {
      message.error(err.message)
      // 409 已处理或 404 非本人：刷新当前收发箱，避免继续展示过期按钮。
      qc.invalidateQueries({ queryKey: [variables.box] })
      if (isConflictError(err)) {
        // 并发处理返回 40900 时同时刷新个人统计；只重查，不自动重发状态变更。
        qc.invalidateQueries({ queryKey: ['my-stats'] })
      }
    },
  })

  if (!user) {
    return <Alert type="warning" showIcon message="请先登录后查看求职 / 招聘意向。" />
  }

  const renderBox = (
    box: IntentBox,
    query: { data?: { items: Intent[]; total: number }; isLoading: boolean; isError: boolean; error: unknown },
    emptyText: string,
  ) => (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Text type="secondary">{boxDescription[user.role][box]}</Text>
      {query.isError && <Alert type="error" showIcon message="记录加载失败" description={(query.error as Error).message} />}
      <List<Intent>
        loading={query.isLoading}
        dataSource={query.data?.items ?? []}
        locale={{ emptyText }}
        renderItem={(item) => {
          const actions = intentActions(user.role, box, item.status)
          const statusMeta = intentStatusMeta[item.status]
          return (
            <List.Item
              actions={
                actions.length > 0
                  ? actions.map((action) => {
                      const changing =
                        statusMutation.isPending &&
                        statusMutation.variables?.box === box &&
                        statusMutation.variables.id === item.id &&
                        statusMutation.variables.status === action.status
                      return (
                        <Button
                          key={action.status}
                          size="small"
                          type={action.primary ? 'primary' : 'default'}
                          danger={action.danger}
                          loading={changing}
                          disabled={statusMutation.isPending}
                          onClick={() => statusMutation.mutate({ box, id: item.id, status: action.status })}
                        >
                          {action.label}
                        </Button>
                      )
                    })
                  : undefined
              }
            >
              <List.Item.Meta
                title={
                  <Space wrap>
                    <Text strong>{item.jobTitle}</Text>
                    <Tag color="blue">{item.company}</Tag>
                    <Tag color={statusMeta.color}>{statusMeta.label}</Tag>
                  </Space>
                }
                description={
                  <Space direction="vertical" size={2}>
                    <Text>
                      {box === 'intents' && user.role === 'seeker' ? '申请人' : '求职者'}：{item.seekerName}
                    </Text>
                    <Text type="secondary">附言：{item.message || '（无附言）'}</Text>
                    <Text type="secondary">时间：{new Date(item.createdAt).toLocaleString()}</Text>
                  </Space>
                }
              />
            </List.Item>
          )
        }}
      />
    </Space>
  )

  const tabs = [
    {
      key: 'intents',
      label: `${user.role === 'seeker' ? '我的申请' : user.role === 'employer' ? '收到的申请' : '求职申请'}（${intentsQuery.data?.total ?? 0}）`,
      children: renderBox('intents', intentsQuery, user.role === 'employer' ? '暂未收到求职申请' : '暂无求职申请记录'),
    },
  ]
  if (canHaveInvitations) {
    tabs.push({
      key: 'invitations',
      label: `${user.role === 'seeker' ? '收到的邀请' : '发出的邀请'}（${invitationsQuery.data?.total ?? 0}）`,
      children: renderBox(
        'invitations',
        invitationsQuery,
        user.role === 'seeker' ? '暂未收到招聘邀请' : '暂未发出招聘邀请',
      ),
    })
  }

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card>
        <Title level={4} style={{ marginTop: 0 }}>
          求职意向与招聘邀请
        </Title>
        <Paragraph type="secondary" style={{ marginBottom: 0 }}>
          求职申请由求职者发送、企业处理；招聘邀请由企业发送、求职者处理。只有发送方可以撤回待处理记录，只有接收方可以接受或拒绝；已处理及历史记录继续保留。
        </Paragraph>
      </Card>
      <Card>
        <Tabs defaultActiveKey="intents" items={tabs} />
      </Card>
    </Space>
  )
}

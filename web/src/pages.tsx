import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  List,
  Modal,
  Select,
  Space,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd'
import { useNavigate } from 'react-router-dom'
import {
  addFavorite,
  createIntent,
  createJob,
  fetchFavorites,
  fetchIntents,
  fetchJobs,
  fetchProfile,
  login,
  recommendJobs,
  register,
  removeFavorite,
  roleLabel,
  type FavoriteJob,
  type Recommendation,
  type Role,
} from './api'
import { useAuth } from './auth'
import { formatScore } from './utils'

const { Title, Paragraph, Text } = Typography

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

export function RecommendPage() {
  const { user } = useAuth()
  const [form] = Form.useForm<{ resumeText: string; topK: number }>()

  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: fetchProfile, enabled: Boolean(user) })
  const recommendMutation = useMutation({
    mutationFn: recommendJobs,
  })

  if (!user) {
    return <Alert type="warning" showIcon message="请先登录后再使用语义职位推荐。" />
  }

  const useMyResume = () => {
    const text = profileQuery.data?.resumeText?.trim()
    if (!text) {
      message.warning('个人中心尚未保存简历文本，请先前往“个人中心”填写或上传简历附件')
      return
    }
    form.setFieldValue('resumeText', text)
    message.success('已填入个人中心保存的简历文本')
  }

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card>
        <Title level={4} style={{ marginTop: 0 }}>
          实时语义职位推荐（功能 6）
        </Title>
        <Paragraph type="secondary">
          输入简历文本或项目经历，系统将其与职位描述映射到同一向量空间，并通过 pgvector 余弦距离召回最相近的职位。
        </Paragraph>
        <Form
          form={form}
          layout="vertical"
          initialValues={{ resumeText: '做过推荐系统，熟悉协同过滤、Embedding 召回与向量检索', topK: 5 }}
          onFinish={(values) => recommendMutation.mutate(values)}
        >
          <Form.Item
            name="resumeText"
            label="简历文本 / 项目经历"
            rules={[{ required: true, min: 2, message: '请输入简历文本' }]}
          >
            <Input.TextArea rows={4} placeholder="例如：做过推荐系统，熟悉协同过滤、Embedding 召回" />
          </Form.Item>
          <Space>
            <Form.Item name="topK" label="返回条数">
              <InputNumber min={1} max={50} />
            </Form.Item>
            <Form.Item label=" ">
              <Space>
                <Button type="primary" htmlType="submit" loading={recommendMutation.isPending}>
                  开始语义推荐
                </Button>
                <Button onClick={useMyResume} loading={profileQuery.isLoading}>
                  使用我的简历
                </Button>
              </Space>
            </Form.Item>
          </Space>
        </Form>
        {recommendMutation.isError && (
          <Alert type="error" showIcon message={(recommendMutation.error as Error).message} />
        )}
      </Card>

      {recommendMutation.data && (
        <Card
          title={`推荐结果（${recommendMutation.data.total}）`}
          extra={<Tag>模型：{recommendMutation.data.modelVersion}</Tag>}
        >
          <List<Recommendation>
            dataSource={recommendMutation.data.items}
            locale={{ emptyText: '暂无推荐结果，请确认职位向量已生成' }}
            renderItem={(item) => (
              <List.Item>
                <List.Item.Meta
                  title={
                    <Space wrap>
                      <Text strong>{item.title}</Text>
                      <Tag color="blue">{item.company}</Tag>
                      {item.city && <Tag>{item.city}</Tag>}
                      <Tag color="green">相似度 {formatScore(item.score)}</Tag>
                    </Space>
                  }
                  description={item.description}
                />
              </List.Item>
            )}
          />
        </Card>
      )}
    </Space>
  )
}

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

export function LoginPage() {
  const { signIn } = useAuth()
  const navigate = useNavigate()

  const loginMutation = useMutation({
    mutationFn: (values: { email: string; password: string }) => login(values.email, values.password),
    onSuccess: (data) => {
      signIn(data.token, data.user)
      message.success('登录成功')
      navigate('/')
    },
    onError: (err: Error) => message.error(err.message),
  })

  const registerMutation = useMutation({
    mutationFn: (values: { email: string; password: string; name: string; role: 'seeker' | 'employer' }) =>
      register(values),
    onSuccess: (data) => {
      signIn(data.token, data.user)
      message.success('注册成功，已自动登录')
      navigate('/')
    },
    onError: (err: Error) => message.error(err.message),
  })

  return (
    <Space direction="vertical" size="large" style={{ width: '100%', maxWidth: 520, margin: '0 auto' }}>
      <Alert
        type="info"
        showIcon
        message="演示账号（密码均为 demo1234）"
        description={
          <div>
            <div>求职者：seeker@demo.local</div>
            <div>招聘企业：employer@demo.local</div>
            <div>管理员：admin@demo.local</div>
          </div>
        }
      />
      <Card>
        <Tabs
          items={[
            {
              key: 'login',
              label: '登录',
              children: (
                <Form
                  layout="vertical"
                  onFinish={(values: { email: string; password: string }) => loginMutation.mutate(values)}
                >
                  <Form.Item
                    name="email"
                    label="邮箱"
                    rules={[{ required: true, type: 'email', message: '请输入合法邮箱' }]}
                  >
                    <Input placeholder="seeker@demo.local" />
                  </Form.Item>
                  <Form.Item name="password" label="密码" rules={[{ required: true, message: '请输入密码' }]}>
                    <Input.Password placeholder="demo1234" />
                  </Form.Item>
                  <Button type="primary" htmlType="submit" block loading={loginMutation.isPending}>
                    登录
                  </Button>
                </Form>
              ),
            },
            {
              key: 'register',
              label: '注册',
              children: (
                <Form
                  layout="vertical"
                  onFinish={(values: { email: string; password: string; name: string; role: 'seeker' | 'employer' }) =>
                    registerMutation.mutate(values)
                  }
                >
                  <Form.Item name="role" label="角色" initialValue="seeker" rules={[{ required: true }]}>
                    <Select
                      options={(Object.keys(roleLabel) as Role[])
                        .filter((r) => r !== 'admin')
                        .map((r) => ({ value: r, label: roleLabel[r] }))}
                    />
                  </Form.Item>
                  <Form.Item name="name" label="姓名 / 企业名称" rules={[{ required: true, message: '请输入名称' }]}>
                    <Input />
                  </Form.Item>
                  <Form.Item
                    name="email"
                    label="邮箱"
                    rules={[{ required: true, type: 'email', message: '请输入合法邮箱' }]}
                  >
                    <Input />
                  </Form.Item>
                  <Form.Item
                    name="password"
                    label="密码"
                    rules={[{ required: true, min: 6, message: '密码至少 6 位' }]}
                  >
                    <Input.Password />
                  </Form.Item>
                  <Button type="primary" htmlType="submit" block loading={registerMutation.isPending}>
                    注册并登录
                  </Button>
                </Form>
              ),
            },
          ]}
        />
      </Card>
    </Space>
  )
}

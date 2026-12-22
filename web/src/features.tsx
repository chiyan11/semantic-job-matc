import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Input,
  List,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
  Upload,
  message,
} from 'antd'
import type { UploadProps } from 'antd'
import {
  addFavorite,
  createJobFair,
  createNews,
  createPartTimeJob,
  deleteJobFair,
  deleteNews,
  deletePartTimeJob,
  fetchAdminStats,
  fetchAdminUsers,
  fetchAuditLogs,
  fetchFavorites,
  fetchJobFairs,
  fetchMyStats,
  fetchNews,
  fetchPartTimeJobs,
  fetchProfile,
  fetchTalents,
  reindexJobs,
  removeFavorite,
  setUserDisabled,
  updateProfile,
  uploadResume,
  type AuditLog,
  type FavoriteJob,
  type JobFair,
  type NewsItem,
  type PartTimeJob,
  type SeekerProfile,
  type User,
} from './api'
import { useAuth } from './auth'

const { Title, Paragraph, Text } = Typography

export function ProfilePage() {
  const { user, updateUser } = useAuth()
  const qc = useQueryClient()
  const [form] = Form.useForm<{ name: string; phone: string; bio: string; resumeText: string }>()

  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: fetchProfile, enabled: Boolean(user) })
  const statsQuery = useQuery({ queryKey: ['my-stats'], queryFn: fetchMyStats, enabled: Boolean(user) })
  const favoriteType = user?.role === 'employer' ? 'talent' : 'job'
  const favoritesQuery = useQuery({
    queryKey: ['favorites', favoriteType],
    queryFn: () => fetchFavorites(favoriteType),
    enabled: Boolean(user) && user?.role !== 'admin',
  })

  useEffect(() => {
    if (profileQuery.data) {
      form.setFieldsValue({
        name: profileQuery.data.name,
        phone: profileQuery.data.phone,
        bio: profileQuery.data.bio,
        resumeText: profileQuery.data.resumeText,
      })
    }
  }, [profileQuery.data, form])

  const saveMutation = useMutation({
    mutationFn: updateProfile,
    onSuccess: (profile) => {
      updateUser(profile)
      message.success('资料已保存')
      qc.invalidateQueries({ queryKey: ['profile'] })
      qc.invalidateQueries({ queryKey: ['my-stats'] })
    },
    onError: (err: Error) => message.error(err.message),
  })

  const uploadMutation = useMutation({
    mutationFn: uploadResume,
    onSuccess: (data) => {
      form.setFieldValue('resumeText', data.resumeText)
      message.success(`已解析 ${data.filename}（${data.chars} 字），请点击“保存资料”`)
    },
    onError: (err: Error) => message.error(err.message),
  })

  const removeFavoriteMutation = useMutation({
    mutationFn: (id: number) => removeFavorite(favoriteType, id),
    onSuccess: () => {
      message.success('已取消收藏')
      qc.invalidateQueries({ queryKey: ['favorites', favoriteType] })
      qc.invalidateQueries({ queryKey: ['my-stats'] })
    },
    onError: (err: Error) => message.error(err.message),
  })

  if (!user) {
    return <Alert type="warning" showIcon message="请先登录后查看个人中心。" />
  }

  const uploadProps: UploadProps = {
    accept: '.txt,.md,.pdf',
    showUploadList: false,
    beforeUpload: (file) => {
      uploadMutation.mutate(file as unknown as File)
      return false
    },
  }

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Row gutter={[16, 16]}>
        <Col span={8}>
          <Card>
            <Statistic
              title={user.role === 'employer' ? '已发布职位' : '已发送求职意向'}
              value={
                user.role === 'employer' ? (statsQuery.data?.jobsPublished ?? 0) : (statsQuery.data?.intentsSent ?? 0)
              }
            />
          </Card>
        </Col>
        <Col span={8}>
          <Card>
            <Statistic
              title={user.role === 'employer' ? '收到求职意向' : '简历文本字数'}
              value={
                user.role === 'employer' ? (statsQuery.data?.intentsReceived ?? 0) : (statsQuery.data?.resumeChars ?? 0)
              }
            />
          </Card>
        </Col>
        <Col span={8}>
          <Card>
            <Statistic title="我的收藏" value={statsQuery.data?.favorites ?? 0} />
          </Card>
        </Col>
      </Row>

      <Card title="个人 / 企业资料" loading={profileQuery.isLoading}>
        <Form form={form} layout="vertical" onFinish={(values) => saveMutation.mutate(values)}>
          <Form.Item
            name="name"
            label={user.role === 'employer' ? '企业名称' : '姓名'}
            rules={[{ required: true, message: '请输入名称' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="phone" label="联系电话">
            <Input placeholder="例如：13800000000" />
          </Form.Item>
          <Form.Item name="bio" label={user.role === 'employer' ? '企业简介' : '个人简介'}>
            <Input.TextArea rows={3} />
          </Form.Item>
          {user.role === 'seeker' && (
            <>
              <Form.Item
                name="resumeText"
                label="简历文本"
                rules={[{ required: true, min: 5, message: '请输入简历文本（至少 5 个字符）' }]}
                extra="可粘贴文本，或上传 .txt / .md / .pdf 附件自动解析（最大 5MB）"
              >
                <Input.TextArea rows={6} placeholder="描述项目经历、技能与求职意向，将用于语义职位推荐" />
              </Form.Item>
              <Space style={{ marginBottom: 16 }}>
                <Upload {...uploadProps}>
                  <Button loading={uploadMutation.isPending}>上传简历附件并解析</Button>
                </Upload>
              </Space>
            </>
          )}
          <div>
            <Button type="primary" htmlType="submit" loading={saveMutation.isPending}>
              保存资料
            </Button>
          </div>
        </Form>
      </Card>

      {user.role !== 'admin' && (
        <Card title={favoriteType === 'job' ? '收藏的职位' : '收藏的人才'} loading={favoritesQuery.isLoading}>
          <List<FavoriteJob | SeekerProfile>
            dataSource={favoritesQuery.data?.items ?? []}
            locale={{ emptyText: '暂无收藏' }}
            renderItem={(item) => {
              if (favoriteType === 'job') {
                const job = item as FavoriteJob
                return (
                  <List.Item
                    actions={[
                      <Button key="remove" size="small" danger onClick={() => removeFavoriteMutation.mutate(job.id)}>
                        取消收藏
                      </Button>,
                    ]}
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
                )
              }
              const seeker = item as SeekerProfile
              return (
                <List.Item
                  actions={[
                    <Button key="remove" size="small" danger onClick={() => removeFavoriteMutation.mutate(seeker.id)}>
                      取消收藏
                    </Button>,
                  ]}
                >
                  <List.Item.Meta
                    title={
                      <Space wrap>
                        <Text strong>{seeker.name}</Text>
                        <Tag>{seeker.email}</Tag>
                      </Space>
                    }
                    description={seeker.resumeText || seeker.bio || '暂无简历信息'}
                  />
                </List.Item>
              )
            }}
          />
        </Card>
      )}
    </Space>
  )
}

export function NewsPage() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [category, setCategory] = useState('')
  const [open, setOpen] = useState(false)
  const [form] = Form.useForm<{ title: string; category: string; content: string }>()
  const isAdmin = user?.role === 'admin'

  const newsQuery = useQuery({ queryKey: ['news', category], queryFn: () => fetchNews(category) })
  const createMutation = useMutation({
    mutationFn: createNews,
    onSuccess: () => {
      message.success('资讯已发布')
      setOpen(false)
      form.resetFields()
      qc.invalidateQueries({ queryKey: ['news'] })
    },
    onError: (err: Error) => message.error(err.message),
  })
  const deleteMutation = useMutation({
    mutationFn: deleteNews,
    onSuccess: () => {
      message.success('已删除')
      qc.invalidateQueries({ queryKey: ['news'] })
    },
    onError: (err: Error) => message.error(err.message),
  })

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card>
        <Space style={{ width: '100%', justifyContent: 'space-between' }} wrap>
          <div>
            <Title level={4} style={{ margin: 0 }}>
              就业指南
            </Title>
            <Text type="secondary">职场资讯与热点资讯</Text>
          </div>
          {isAdmin && (
            <Button type="primary" onClick={() => setOpen(true)}>
              发布资讯
            </Button>
          )}
        </Space>
        <Tabs
          style={{ marginTop: 12 }}
          activeKey={category || 'all'}
          onChange={(key) => setCategory(key === 'all' ? '' : key)}
          items={[
            { key: 'all', label: '全部' },
            { key: '职场资讯', label: '职场资讯' },
            { key: '热点资讯', label: '热点资讯' },
          ]}
        />
      </Card>

      <Card loading={newsQuery.isLoading}>
        <List<NewsItem>
          dataSource={newsQuery.data?.items ?? []}
          locale={{ emptyText: '暂无资讯' }}
          renderItem={(item) => (
            <List.Item
              actions={
                isAdmin
                  ? [
                      <Popconfirm key="del" title="确认删除该资讯？" onConfirm={() => deleteMutation.mutate(item.id)}>
                        <Button size="small" danger>
                          删除
                        </Button>
                      </Popconfirm>,
                    ]
                  : undefined
              }
            >
              <List.Item.Meta
                title={
                  <Space wrap>
                    <Text strong>{item.title}</Text>
                    <Tag color={item.category === '热点资讯' ? 'red' : 'blue'}>{item.category}</Tag>
                  </Space>
                }
                description={
                  <Space direction="vertical" size={4}>
                    <Text>{item.content}</Text>
                    <Text type="secondary">
                      发布人：{item.author} · {new Date(item.createdAt).toLocaleString()}
                    </Text>
                  </Space>
                }
              />
            </List.Item>
          )}
        />
      </Card>

      <Modal
        title="发布资讯"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={createMutation.isPending}
        destroyOnClose
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) => createMutation.mutate(values)}
          initialValues={{ category: '职场资讯' }}
        >
          <Form.Item name="title" label="标题" rules={[{ required: true, min: 2, message: '请输入标题' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="category" label="分类" rules={[{ required: true }]}>
            <Select
              options={[
                { value: '职场资讯', label: '职场资讯' },
                { value: '热点资讯', label: '热点资讯' },
              ]}
            />
          </Form.Item>
          <Form.Item name="content" label="正文" rules={[{ required: true, min: 10, message: '正文至少 10 个字符' }]}>
            <Input.TextArea rows={5} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  )
}

export function JobFairsPage() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const isAdmin = user?.role === 'admin'
  const [fairOpen, setFairOpen] = useState(false)
  const [partOpen, setPartOpen] = useState(false)
  const [fairForm] = Form.useForm<{
    title: string
    city: string
    venue: string
    eventDate: string
    description: string
  }>()
  const [partForm] = Form.useForm<{
    title: string
    company: string
    city: string
    salary: string
    description: string
  }>()

  const fairsQuery = useQuery({ queryKey: ['job-fairs'], queryFn: fetchJobFairs })
  const partsQuery = useQuery({ queryKey: ['part-time-jobs'], queryFn: fetchPartTimeJobs })

  const createFairMutation = useMutation({
    mutationFn: createJobFair,
    onSuccess: () => {
      message.success('招聘会已发布')
      setFairOpen(false)
      fairForm.resetFields()
      qc.invalidateQueries({ queryKey: ['job-fairs'] })
    },
    onError: (err: Error) => message.error(err.message),
  })
  const deleteFairMutation = useMutation({
    mutationFn: deleteJobFair,
    onSuccess: () => {
      message.success('已删除')
      qc.invalidateQueries({ queryKey: ['job-fairs'] })
    },
    onError: (err: Error) => message.error(err.message),
  })
  const createPartMutation = useMutation({
    mutationFn: createPartTimeJob,
    onSuccess: () => {
      message.success('兼职信息已发布')
      setPartOpen(false)
      partForm.resetFields()
      qc.invalidateQueries({ queryKey: ['part-time-jobs'] })
    },
    onError: (err: Error) => message.error(err.message),
  })
  const deletePartMutation = useMutation({
    mutationFn: deletePartTimeJob,
    onSuccess: () => {
      message.success('已删除')
      qc.invalidateQueries({ queryKey: ['part-time-jobs'] })
    },
    onError: (err: Error) => message.error(err.message),
  })

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card
        title={`招聘会（${fairsQuery.data?.total ?? 0}）`}
        loading={fairsQuery.isLoading}
        extra={
          isAdmin && (
            <Button type="primary" onClick={() => setFairOpen(true)}>
              发布招聘会
            </Button>
          )
        }
      >
        <List<JobFair>
          dataSource={fairsQuery.data?.items ?? []}
          locale={{ emptyText: '暂无招聘会信息' }}
          renderItem={(fair) => (
            <List.Item
              actions={
                isAdmin
                  ? [
                      <Popconfirm
                        key="del"
                        title="确认删除该招聘会？"
                        onConfirm={() => deleteFairMutation.mutate(fair.id)}
                      >
                        <Button size="small" danger>
                          删除
                        </Button>
                      </Popconfirm>,
                    ]
                  : undefined
              }
            >
              <List.Item.Meta
                title={
                  <Space wrap>
                    <Text strong>{fair.title}</Text>
                    <Tag color="purple">{fair.eventDate}</Tag>
                    {fair.city && <Tag>{fair.city}</Tag>}
                  </Space>
                }
                description={
                  <Space direction="vertical" size={2}>
                    {fair.venue && <Text>地点：{fair.venue}</Text>}
                    {fair.description && <Text type="secondary">{fair.description}</Text>}
                  </Space>
                }
              />
            </List.Item>
          )}
        />
      </Card>

      <Card
        title={`兼职信息（${partsQuery.data?.total ?? 0}）`}
        loading={partsQuery.isLoading}
        extra={
          isAdmin && (
            <Button type="primary" onClick={() => setPartOpen(true)}>
              发布兼职
            </Button>
          )
        }
      >
        <List<PartTimeJob>
          dataSource={partsQuery.data?.items ?? []}
          locale={{ emptyText: '暂无兼职信息' }}
          renderItem={(item) => (
            <List.Item
              actions={
                isAdmin
                  ? [
                      <Popconfirm
                        key="del"
                        title="确认删除该兼职？"
                        onConfirm={() => deletePartMutation.mutate(item.id)}
                      >
                        <Button size="small" danger>
                          删除
                        </Button>
                      </Popconfirm>,
                    ]
                  : undefined
              }
            >
              <List.Item.Meta
                title={
                  <Space wrap>
                    <Text strong>{item.title}</Text>
                    {item.company && <Tag color="blue">{item.company}</Tag>}
                    {item.city && <Tag>{item.city}</Tag>}
                    {item.salary && <Tag color="green">{item.salary}</Tag>}
                  </Space>
                }
                description={item.description}
              />
            </List.Item>
          )}
        />
      </Card>

      <Modal
        title="发布招聘会"
        open={fairOpen}
        onCancel={() => setFairOpen(false)}
        onOk={() => fairForm.submit()}
        confirmLoading={createFairMutation.isPending}
        destroyOnClose
      >
        <Form form={fairForm} layout="vertical" onFinish={(values) => createFairMutation.mutate(values)}>
          <Form.Item name="title" label="招聘会名称" rules={[{ required: true, min: 2, message: '请输入名称' }]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="eventDate"
            label="举办日期"
            rules={[
              { required: true, message: '请输入日期' },
              { pattern: /^\d{4}-\d{2}-\d{2}$/, message: '格式为 YYYY-MM-DD' },
            ]}
          >
            <Input placeholder="2026-12-20" />
          </Form.Item>
          <Form.Item name="city" label="城市">
            <Input />
          </Form.Item>
          <Form.Item name="venue" label="地点">
            <Input />
          </Form.Item>
          <Form.Item name="description" label="说明">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="发布兼职信息"
        open={partOpen}
        onCancel={() => setPartOpen(false)}
        onOk={() => partForm.submit()}
        confirmLoading={createPartMutation.isPending}
        destroyOnClose
      >
        <Form form={partForm} layout="vertical" onFinish={(values) => createPartMutation.mutate(values)}>
          <Form.Item name="title" label="兼职名称" rules={[{ required: true, min: 2, message: '请输入名称' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="company" label="公司">
            <Input />
          </Form.Item>
          <Form.Item name="city" label="城市">
            <Input />
          </Form.Item>
          <Form.Item name="salary" label="薪资">
            <Input placeholder="例如：150 元/天" />
          </Form.Item>
          <Form.Item name="description" label="描述" rules={[{ required: true, min: 5, message: '请输入描述' }]}>
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  )
}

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

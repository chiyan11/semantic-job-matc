import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Input,
  List,
  Row,
  Space,
  Statistic,
  Tag,
  Typography,
  Upload,
  type UploadProps,
  message,
} from 'antd'
import { Link } from 'react-router-dom'
import { fetchMyStats } from './api'
import { fetchProfile, updateProfile, uploadResume } from '../auth/api'
import { fetchFavorites, removeFavorite } from '../favorites/api'
import { type Profile, type SeekerProfile, type FavoriteJob } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'
import { SeekerPreferenceCard } from './SeekerPreferenceCard'
import { TalentPreferenceDisplay } from '../talents/TalentPreferenceDisplay'

const { Text } = Typography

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
      // 上传接口解析成功后已立即写入简历文本，先同步当前查询缓存，再刷新统计。
      qc.setQueryData<Profile>(['profile'], (current) =>
        current ? { ...current, resumeText: data.resumeText } : current,
      )
      qc.invalidateQueries({ queryKey: ['profile'] })
      qc.invalidateQueries({ queryKey: ['my-stats'] })
      message.success(`简历附件 ${data.filename} 已解析并保存（${data.chars} 字）`)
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

  const stats =
    user.role === 'employer'
      ? [
          { title: '已发布职位', value: statsQuery.data?.jobsPublished ?? 0 },
          { title: '收到求职意向', value: statsQuery.data?.intentsReceived ?? 0 },
          { title: '发出的招聘邀请', value: statsQuery.data?.invitationsSent ?? 0 },
          { title: '我的收藏', value: statsQuery.data?.favorites ?? 0 },
        ]
      : [
          { title: '已发送求职意向', value: statsQuery.data?.intentsSent ?? 0 },
          { title: '简历文本字数', value: statsQuery.data?.resumeChars ?? 0 },
          ...(user.role === 'seeker'
            ? [{ title: '收到的招聘邀请', value: statsQuery.data?.invitationsReceived ?? 0 }]
            : []),
          { title: '我的收藏', value: statsQuery.data?.favorites ?? 0 },
        ]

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
        {stats.map((item) => (
          <Col key={item.title} xs={24} sm={12} xl={stats.length === 4 ? 6 : 8}>
            <Card>
              <Statistic title={item.title} value={item.value} />
            </Card>
          </Col>
        ))}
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

      {user.role === 'seeker' && <SeekerPreferenceCard />}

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
                    description={
                      <Space direction="vertical" size={4}>
                        <TalentPreferenceDisplay preference={seeker.preference} />
                        <Text>{seeker.resumeText || seeker.bio || '暂无简历信息'}</Text>
                      </Space>
                    }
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

import { useMutation, useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Form, Input, InputNumber, List, Space, Tag, Typography, message } from 'antd'
import { recommendJobs } from './api'
import { fetchProfile } from '../auth/api'
import { type Recommendation } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'
import { formatScore } from '../../shared/utils'

const { Title, Paragraph, Text } = Typography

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

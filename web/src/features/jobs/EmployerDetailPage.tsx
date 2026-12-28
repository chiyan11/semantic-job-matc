import { useQuery } from '@tanstack/react-query'
import { Alert, Card, Divider, Space, Tag, Typography } from 'antd'
import { Link, useParams } from 'react-router-dom'
import { fetchEmployer } from './api'

const { Title, Paragraph, Text } = Typography

function parseEmployerId(raw: string | undefined) {
  const value = Number(raw)
  return Number.isInteger(value) && value > 0 ? value : null
}

/** 单位公开主页：只展示名称和简介，不展示电话、邮箱或其他非公开资料。 */
export function EmployerDetailPage() {
  const { id: rawId } = useParams()
  const id = parseEmployerId(rawId)
  const employerQuery = useQuery({
    queryKey: ['employer', id],
    queryFn: () => fetchEmployer(id as number),
    enabled: id !== null,
    retry: false,
  })

  if (id === null) {
    return (
      <Alert
        type="warning"
        showIcon
        message="单位链接无效"
        action={<Link to="/">返回职位列表</Link>}
      />
    )
  }
  if (employerQuery.isLoading) {
    return <Card loading />
  }
  if (employerQuery.isError || !employerQuery.data) {
    return (
      <Alert
        type="warning"
        showIcon
        message="招聘单位暂不可用"
        description={(employerQuery.error as Error | null)?.message ?? '该单位可能已停用或不存在。'}
        action={<Link to="/">返回职位列表</Link>}
      />
    )
  }

  const employer = employerQuery.data
  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Link to="/">← 返回职位列表</Link>
      </div>
      <Card>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Space wrap>
            <Title level={3} style={{ margin: 0 }}>
              {employer.name}
            </Title>
            <Tag color="blue">招聘单位</Tag>
          </Space>
          <Divider style={{ margin: '4px 0' }} />
          <div>
            <Title level={5}>单位简介</Title>
            <Paragraph style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}>
              {employer.bio || '该单位暂未填写简介。'}
            </Paragraph>
          </div>
          <Divider style={{ margin: '4px 0' }} />
          <Text type="secondary">在职位查询中输入单位名称，可查找当前公开招聘的岗位。</Text>
          <div>
            <Link to="/">浏览公开职位</Link>
          </div>
        </Space>
      </Card>
    </Space>
  )
}

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Card, Form, Input, List, Modal, Popconfirm, Select, Space, Tabs, Tag, Typography, message } from 'antd'
import { fetchNews, createNews, deleteNews } from './api'
import { type NewsItem } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

const { Title, Text } = Typography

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

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Card, Form, Input, List, Modal, Popconfirm, Select, Space, Tabs, Tag, Typography, message } from 'antd'
import { fetchNews, createNews, updateNews, deleteNews } from './api'
import { type NewsItem } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

const { Title, Text } = Typography

type NewsForm = Pick<NewsItem, 'title' | 'category' | 'content'>

export function NewsPage() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [category, setCategory] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<NewsItem | null>(null)
  const [form] = Form.useForm<NewsForm>()
  const isAdmin = user?.role === 'admin'

  const newsQuery = useQuery({ queryKey: ['news', category], queryFn: () => fetchNews(category) })

  const refreshNews = () => {
    qc.invalidateQueries({ queryKey: ['news'] })
    qc.invalidateQueries({ queryKey: ['admin-stats'] })
    qc.invalidateQueries({ queryKey: ['admin-audit'] })
  }

  const saveMutation = useMutation({
    mutationFn: ({ id, values }: { id?: number; values: NewsForm }) =>
      id === undefined ? createNews(values) : updateNews(id, values),
    onSuccess: (_data, variables) => {
      message.success(variables.id === undefined ? '资讯已发布' : '资讯已更新')
      setOpen(false)
      setEditing(null)
      form.resetFields()
      refreshNews()
    },
    onError: (err: Error) => message.error(err.message),
  })
  const deleteMutation = useMutation({
    mutationFn: deleteNews,
    onSuccess: () => {
      message.success('已删除')
      refreshNews()
    },
    onError: (err: Error) => message.error(err.message),
  })

  const openCreate = () => {
    setEditing(null)
    form.setFieldsValue({ title: '', category: '职场资讯', content: '' })
    setOpen(true)
  }
  const openEdit = (item: NewsItem) => {
    setEditing(item)
    form.setFieldsValue({ title: item.title, category: item.category, content: item.content })
    setOpen(true)
  }
  const closeModal = () => {
    setOpen(false)
    setEditing(null)
  }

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
            <Button type="primary" onClick={openCreate}>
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
                      <Button key="edit" size="small" onClick={() => openEdit(item)}>
                        编辑
                      </Button>,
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
                  <Space direction="vertical" size={4} style={{ width: '100%' }}>
                    <Text style={{ whiteSpace: 'pre-wrap' }}>{item.content}</Text>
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
        title={editing ? '编辑资讯' : '发布资讯'}
        open={open}
        onCancel={closeModal}
        onOk={() => form.submit()}
        confirmLoading={saveMutation.isPending}
        okText={editing ? '保存' : '发布'}
        destroyOnClose
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) =>
            saveMutation.mutate({
              id: editing?.id,
              values: {
                title: values.title.trim(),
                category: values.category,
                content: values.content.trim(),
              },
            })
          }
        >
          <Form.Item
            name="title"
            label="标题"
            rules={[
              { required: true, whitespace: true, message: '请输入标题' },
              { min: 2, message: '标题至少 2 个字符' },
              { max: 120, message: '标题最多 120 个字符' },
            ]}
          >
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item name="category" label="分类" rules={[{ required: true, message: '请选择分类' }]}>
            <Select
              options={[
                { value: '职场资讯', label: '职场资讯' },
                { value: '热点资讯', label: '热点资讯' },
              ]}
            />
          </Form.Item>
          <Form.Item
            name="content"
            label="正文"
            rules={[
              { required: true, whitespace: true, message: '请输入正文' },
              { min: 10, message: '正文至少 10 个字符' },
              { max: 10000, message: '正文最多 10000 个字符' },
            ]}
          >
            <Input.TextArea rows={8} maxLength={10000} showCount />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  )
}

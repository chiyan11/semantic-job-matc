import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Card, Form, Input, List, Modal, Popconfirm, Space, Tag, Typography, message } from 'antd'
import {
  fetchJobFairs,
  createJobFair,
  deleteJobFair,
  fetchPartTimeJobs,
  createPartTimeJob,
  deletePartTimeJob,
} from './api'
import { type JobFair, type PartTimeJob } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

const { Text } = Typography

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

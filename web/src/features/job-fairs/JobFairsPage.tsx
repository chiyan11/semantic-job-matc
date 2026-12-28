import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Card, Form, Input, List, Modal, Popconfirm, Space, Tag, Typography, message } from 'antd'
import dayjs from 'dayjs'
import customParseFormat from 'dayjs/plugin/customParseFormat'
import {
  fetchJobFairs,
  createJobFair,
  updateJobFair,
  deleteJobFair,
  fetchPartTimeJobs,
  createPartTimeJob,
  updatePartTimeJob,
  deletePartTimeJob,
} from './api'
import { type JobFair, type PartTimeJob } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

dayjs.extend(customParseFormat)

const { Text } = Typography

type JobFairForm = Pick<JobFair, 'title' | 'city' | 'venue' | 'eventDate' | 'description'>
type PartTimeForm = Pick<PartTimeJob, 'title' | 'company' | 'city' | 'salary' | 'description'>

const clean = (value: string | undefined) => (value ?? '').trim()

export function JobFairsPage() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const isAdmin = user?.role === 'admin'
  const [fairOpen, setFairOpen] = useState(false)
  const [partOpen, setPartOpen] = useState(false)
  const [editingFair, setEditingFair] = useState<JobFair | null>(null)
  const [editingPart, setEditingPart] = useState<PartTimeJob | null>(null)
  const [fairForm] = Form.useForm<JobFairForm>()
  const [partForm] = Form.useForm<PartTimeForm>()

  const fairsQuery = useQuery({ queryKey: ['job-fairs'], queryFn: fetchJobFairs })
  const partsQuery = useQuery({ queryKey: ['part-time-jobs'], queryFn: fetchPartTimeJobs })

  const refreshContent = () => {
    qc.invalidateQueries({ queryKey: ['job-fairs'] })
    qc.invalidateQueries({ queryKey: ['part-time-jobs'] })
    qc.invalidateQueries({ queryKey: ['admin-stats'] })
    qc.invalidateQueries({ queryKey: ['admin-audit'] })
  }

  const saveFairMutation = useMutation({
    mutationFn: ({ id, values }: { id?: number; values: JobFairForm }) =>
      id === undefined ? createJobFair(values) : updateJobFair(id, values),
    onSuccess: (_data, variables) => {
      message.success(variables.id === undefined ? '招聘会已发布' : '招聘会已更新')
      setFairOpen(false)
      setEditingFair(null)
      fairForm.resetFields()
      refreshContent()
    },
    onError: (err: Error) => message.error(err.message),
  })
  const deleteFairMutation = useMutation({
    mutationFn: deleteJobFair,
    onSuccess: () => {
      message.success('已删除')
      refreshContent()
    },
    onError: (err: Error) => message.error(err.message),
  })
  const savePartMutation = useMutation({
    mutationFn: ({ id, values }: { id?: number; values: PartTimeForm }) =>
      id === undefined ? createPartTimeJob(values) : updatePartTimeJob(id, values),
    onSuccess: (_data, variables) => {
      message.success(variables.id === undefined ? '兼职信息已发布' : '兼职信息已更新')
      setPartOpen(false)
      setEditingPart(null)
      partForm.resetFields()
      refreshContent()
    },
    onError: (err: Error) => message.error(err.message),
  })
  const deletePartMutation = useMutation({
    mutationFn: deletePartTimeJob,
    onSuccess: () => {
      message.success('已删除')
      refreshContent()
    },
    onError: (err: Error) => message.error(err.message),
  })

  const openCreateFair = () => {
    setEditingFair(null)
    fairForm.setFieldsValue({ title: '', city: '', venue: '', eventDate: '', description: '' })
    setFairOpen(true)
  }
  const openEditFair = (fair: JobFair) => {
    setEditingFair(fair)
    fairForm.setFieldsValue({
      title: fair.title,
      city: fair.city,
      venue: fair.venue,
      eventDate: fair.eventDate,
      description: fair.description,
    })
    setFairOpen(true)
  }
  const openCreatePart = () => {
    setEditingPart(null)
    partForm.setFieldsValue({ title: '', company: '', city: '', salary: '', description: '' })
    setPartOpen(true)
  }
  const openEditPart = (item: PartTimeJob) => {
    setEditingPart(item)
    partForm.setFieldsValue({
      title: item.title,
      company: item.company,
      city: item.city,
      salary: item.salary,
      description: item.description,
    })
    setPartOpen(true)
  }

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card
        title={`招聘会（${fairsQuery.data?.total ?? 0}）`}
        loading={fairsQuery.isLoading}
        extra={
          isAdmin && (
            <Button type="primary" onClick={openCreateFair}>
              发布招聘会
            </Button>
          )
        }
      >
        <List<JobFair>
          dataSource={fairsQuery.data?.items ?? []}
          locale={{ emptyText: '暂无招聘会信息' }}
          renderItem={(fair) => {
            const past =
              dayjs(fair.eventDate, 'YYYY-MM-DD', true).isValid() && dayjs(fair.eventDate).isBefore(dayjs(), 'day')
            return (
              <List.Item
                actions={
                  isAdmin
                    ? [
                        <Button key="edit" size="small" onClick={() => openEditFair(fair)}>
                          编辑
                        </Button>,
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
                      {past && <Tag>已结束</Tag>}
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
            )
          }}
        />
      </Card>

      <Card
        title={`兼职信息（${partsQuery.data?.total ?? 0}）`}
        loading={partsQuery.isLoading}
        extra={
          isAdmin && (
            <Button type="primary" onClick={openCreatePart}>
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
                      <Button key="edit" size="small" onClick={() => openEditPart(item)}>
                        编辑
                      </Button>,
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
        title={editingFair ? '编辑招聘会' : '发布招聘会'}
        open={fairOpen}
        onCancel={() => {
          setFairOpen(false)
          setEditingFair(null)
        }}
        onOk={() => fairForm.submit()}
        confirmLoading={saveFairMutation.isPending}
        okText={editingFair ? '保存' : '发布'}
        destroyOnClose
      >
        <Form
          form={fairForm}
          layout="vertical"
          onFinish={(values) =>
            saveFairMutation.mutate({
              id: editingFair?.id,
              values: {
                title: clean(values.title),
                city: clean(values.city),
                venue: clean(values.venue),
                eventDate: clean(values.eventDate),
                description: clean(values.description),
              },
            })
          }
        >
          <Form.Item
            name="title"
            label="招聘会名称"
            rules={[
              { required: true, whitespace: true, message: '请输入名称' },
              { min: 2, message: '名称至少 2 个字符' },
              { max: 120, message: '名称最多 120 个字符' },
            ]}
          >
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item
            name="eventDate"
            label="举办日期"
            extra="格式 YYYY-MM-DD，需为真实存在的日期"
            rules={[
              { required: true, message: '请输入日期' },
              {
                validator: (_, value: string | undefined) =>
                  !value || dayjs(value.trim(), 'YYYY-MM-DD', true).isValid()
                    ? Promise.resolve()
                    : Promise.reject(new Error('请输入有效日期，格式 YYYY-MM-DD')),
              },
            ]}
          >
            <Input placeholder="2026-12-20" />
          </Form.Item>
          <Form.Item name="city" label="城市" rules={[{ max: 50, message: '城市最多 50 个字符' }]}>
            <Input maxLength={50} />
          </Form.Item>
          <Form.Item name="venue" label="地点" rules={[{ max: 120, message: '地点最多 120 个字符' }]}>
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item name="description" label="说明" rules={[{ max: 2000, message: '说明最多 2000 个字符' }]}>
            <Input.TextArea rows={3} maxLength={2000} showCount />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={editingPart ? '编辑兼职信息' : '发布兼职信息'}
        open={partOpen}
        onCancel={() => {
          setPartOpen(false)
          setEditingPart(null)
        }}
        onOk={() => partForm.submit()}
        confirmLoading={savePartMutation.isPending}
        okText={editingPart ? '保存' : '发布'}
        destroyOnClose
      >
        <Form
          form={partForm}
          layout="vertical"
          onFinish={(values) =>
            savePartMutation.mutate({
              id: editingPart?.id,
              values: {
                title: clean(values.title),
                company: clean(values.company),
                city: clean(values.city),
                salary: clean(values.salary),
                description: clean(values.description),
              },
            })
          }
        >
          <Form.Item
            name="title"
            label="兼职名称"
            rules={[
              { required: true, whitespace: true, message: '请输入名称' },
              { min: 2, message: '名称至少 2 个字符' },
              { max: 120, message: '名称最多 120 个字符' },
            ]}
          >
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item name="company" label="公司" rules={[{ max: 100, message: '公司最多 100 个字符' }]}>
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item name="city" label="城市" rules={[{ max: 50, message: '城市最多 50 个字符' }]}>
            <Input maxLength={50} />
          </Form.Item>
          <Form.Item name="salary" label="薪资" rules={[{ max: 50, message: '薪资最多 50 个字符' }]}>
            <Input maxLength={50} placeholder="例如：150 元/天" />
          </Form.Item>
          <Form.Item
            name="description"
            label="描述"
            rules={[
              { required: true, whitespace: true, message: '请输入描述' },
              { min: 5, message: '描述至少 5 个字符' },
              { max: 2000, message: '描述最多 2000 个字符' },
            ]}
          >
            <Input.TextArea rows={3} maxLength={2000} showCount />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  )
}

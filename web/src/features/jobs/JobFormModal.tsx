import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Form, Input, Modal, message } from 'antd'
import { createJob, updateJob } from './api'
import type { Job, ManagedJob } from '../../shared/api/types'

type JobFormValues = Pick<Job, 'title' | 'company' | 'city' | 'description'>

interface JobFormModalProps {
  /** 传入职位表示编辑；不传表示发布新职位。 */
  job?: ManagedJob
  onClose: () => void
}

function normalizeJob(values: JobFormValues): JobFormValues {
  return {
    title: values.title.trim(),
    company: values.company.trim(),
    city: (values.city ?? '').trim(),
    description: values.description.trim(),
  }
}

function jobSavedNotice(job: ManagedJob, isEdit: boolean) {
  if (job.indexed) {
    return {
      type: 'success' as const,
      text: isEdit ? '职位已更新，当前模型向量索引已就绪' : '职位发布成功，当前模型向量索引已就绪',
    }
  }
  return {
    type: 'warning' as const,
    text: isEdit
      ? '职位已保存，但当前模型向量索引未生成；可重新保存重试或联系管理员重建索引'
      : '职位已发布，但当前模型向量索引未生成；可稍后在职位管理中重新保存或联系管理员重建索引',
  }
}

/** 发布和编辑共用表单：提交成功后严格按后端返回的 indexed 提示索引状态。 */
export function JobFormModal({ job, onClose }: JobFormModalProps) {
  const [form] = Form.useForm<JobFormValues>()
  const qc = useQueryClient()
  const isEdit = Boolean(job)

  const saveMutation = useMutation({
    mutationFn: (values: JobFormValues) => {
      const payload = normalizeJob(values)
      return job ? updateJob(job.id, payload) : createJob(payload)
    },
    onSuccess: (saved) => {
      const notice = jobSavedNotice(saved, isEdit)
      if (notice.type === 'success') {
        message.success(notice.text)
      } else {
        message.warning(notice.text)
      }
      qc.invalidateQueries({ queryKey: ['jobs'] })
      qc.invalidateQueries({ queryKey: ['my-jobs'] })
      qc.invalidateQueries({ queryKey: ['my-stats'] })
      onClose()
    },
    onError: (err: Error) => message.error(err.message),
  })

  return (
    <Modal
      title={isEdit ? '编辑职位' : '发布职位'}
      open
      onCancel={() => {
        if (!saveMutation.isPending) onClose()
      }}
      onOk={() => form.submit()}
      okText={isEdit ? '保存修改' : '发布职位'}
      cancelText="取消"
      confirmLoading={saveMutation.isPending}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={
          job
            ? { title: job.title, company: job.company, city: job.city, description: job.description }
            : { city: '' }
        }
        onFinish={(values) => saveMutation.mutate(values)}
      >
        <Form.Item
          name="title"
          label="职位名称"
          rules={[
            { required: true, whitespace: true, message: '请输入职位名称' },
            { min: 2, max: 100, message: '职位名称长度为 2–100 个字符' },
          ]}
        >
          <Input maxLength={100} placeholder="例如：推荐算法工程师" />
        </Form.Item>
        <Form.Item
          name="company"
          label="公司名称"
          rules={[
            { required: true, whitespace: true, message: '请输入公司名称' },
            { min: 2, max: 100, message: '公司名称长度为 2–100 个字符' },
          ]}
        >
          <Input maxLength={100} placeholder="例如：星云科技" />
        </Form.Item>
        <Form.Item name="city" label="城市" rules={[{ max: 50, message: '城市最多 50 个字符' }]}>
          <Input maxLength={50} placeholder="例如：北京（选填）" />
        </Form.Item>
        <Form.Item
          name="description"
          label="职位描述"
          rules={[
            { required: true, whitespace: true, message: '请输入职位描述' },
            { min: 10, max: 5000, message: '职位描述长度为 10–5000 个字符' },
          ]}
        >
          <Input.TextArea
            rows={5}
            maxLength={5000}
            showCount
            placeholder="描述岗位职责、技能要求等，将用于生成语义向量"
          />
        </Form.Item>
      </Form>
    </Modal>
  )
}

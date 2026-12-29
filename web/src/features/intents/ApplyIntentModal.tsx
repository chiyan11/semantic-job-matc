import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert, Form, Input, Modal, message } from 'antd'
import { createIntent } from './api'
import type { Job } from '../../shared/api/types'
import { isConflictError } from '../../shared/api/http'

interface ApplyIntentModalProps {
  job: Pick<Job, 'id' | 'title'>
  onClose: () => void
}

/** 求职者向公开职位发送申请，附言选填；成功后刷新收发箱和个人统计。 */
export function ApplyIntentModal({ job, onClose }: ApplyIntentModalProps) {
  const [form] = Form.useForm<{ message: string }>()
  const qc = useQueryClient()

  const applyMutation = useMutation({
    mutationFn: (values: { message?: string }) => createIntent(job.id, (values.message ?? '').trim()),
    onSuccess: () => {
      message.success('求职意向已发送')
      qc.invalidateQueries({ queryKey: ['intents'] })
      qc.invalidateQueries({ queryKey: ['my-stats'] })
      onClose()
    },
    onError: (err: Error) => {
      message.error(err.message)
      if (isConflictError(err)) {
        // 重复投递时记录已在服务端存在，重新读取列表与统计，不自动重试提交。
        qc.invalidateQueries({ queryKey: ['intents'] })
        qc.invalidateQueries({ queryKey: ['my-stats'] })
      }
    },
  })

  return (
    <Modal
      title={`发送求职意向：${job.title}`}
      open
      onCancel={() => {
        if (!applyMutation.isPending) onClose()
      }}
      onOk={() => form.submit()}
      okText="确认发送"
      cancelText="取消"
      confirmLoading={applyMutation.isPending}
      destroyOnHidden
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="同一职位只能提交一次申请，撤回后也不能重复发送，请确认后再提交。"
      />
      <Form
        form={form}
        layout="vertical"
        initialValues={{ message: '希望应聘该职位' }}
        onFinish={(values) => applyMutation.mutate(values)}
      >
        <Form.Item name="message" label="附言（选填）" rules={[{ max: 500, message: '附言最多 500 字' }]}>
          <Input.TextArea rows={4} maxLength={500} showCount placeholder="例如：我有相关项目经历，期待进一步沟通。" />
        </Form.Item>
      </Form>
    </Modal>
  )
}

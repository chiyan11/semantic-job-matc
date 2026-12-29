import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Form, Input, Popconfirm, Radio, Space, message } from 'antd'
import { deletePreference, fetchPreference, savePreference } from '../auth/api'
import type { SeekerPreference } from '../../shared/api/types'

interface PreferenceFormValues {
  targetTitle: string
  city?: string
  visibility: SeekerPreference['visibility']
}

const emptyPreference: PreferenceFormValues = { targetTitle: '', city: '', visibility: 'private' }

function validateTargetTitle(_: unknown, value?: string) {
  const normalized = (value ?? '').trim()
  if (!normalized) return Promise.reject(new Error('请输入目标职位'))
  if (normalized.includes('\0')) return Promise.reject(new Error('目标职位不能包含空字符'))
  const length = Array.from(normalized).length
  if (length < 2 || length > 100) return Promise.reject(new Error('目标职位须为 2–100 个字符'))
  return Promise.resolve()
}

function validateCity(_: unknown, value?: string) {
  const normalized = (value ?? '').trim()
  if (normalized.includes('\0')) return Promise.reject(new Error('期望城市不能包含空字符'))
  if (Array.from(normalized).length > 50) return Promise.reject(new Error('期望城市最多 50 个字符'))
  return Promise.resolve()
}

/**
 * 求职者个人偏好：独立于简历与投递记录。
 * 保存或清除后同步本人查询缓存，并使企业人才和收藏列表缓存失效，防止公开状态滞后。
 */
export function SeekerPreferenceCard() {
  const qc = useQueryClient()
  const [form] = Form.useForm<PreferenceFormValues>()
  const preferenceQuery = useQuery({ queryKey: ['preference'], queryFn: fetchPreference })

  useEffect(() => {
    if (preferenceQuery.isSuccess) {
      form.setFieldsValue(preferenceQuery.data ?? emptyPreference)
    }
  }, [form, preferenceQuery.data, preferenceQuery.isSuccess])

  const invalidatePublicPreferenceCaches = () => {
    qc.invalidateQueries({ queryKey: ['talents'] })
    qc.invalidateQueries({ queryKey: ['favorites', 'talent'] })
  }

  const saveMutation = useMutation({
    mutationFn: (values: PreferenceFormValues) =>
      savePreference({
        targetTitle: values.targetTitle.trim(),
        city: (values.city ?? '').trim(),
        visibility: values.visibility,
      }),
    onSuccess: (saved) => {
      form.setFieldsValue(saved)
      qc.setQueryData<SeekerPreference>(['preference'], saved)
      invalidatePublicPreferenceCaches()
      message.success('求职偏好已保存')
    },
    onError: (err: Error) => message.error(err.message),
  })

  const deleteMutation = useMutation({
    mutationFn: deletePreference,
    onSuccess: () => {
      form.setFieldsValue(emptyPreference)
      qc.setQueryData<SeekerPreference | null>(['preference'], null)
      invalidatePublicPreferenceCaches()
      message.success('求职偏好已清除')
    },
    onError: (err: Error) => message.error(err.message),
  })

  const hasSavedPreference = preferenceQuery.isSuccess && preferenceQuery.data !== null
  const busy = saveMutation.isPending || deleteMutation.isPending

  return (
    <Card title="求职偏好" loading={preferenceQuery.isLoading}>
      {preferenceQuery.isError ? (
        <Alert
          type="error"
          showIcon
          message="求职偏好加载失败"
          description={(preferenceQuery.error as Error).message}
          action={
            <Button size="small" onClick={() => preferenceQuery.refetch()}>
              重新加载
            </Button>
          }
        />
      ) : (
        <>
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message="偏好独立于简历与投递记录"
            description="选择“向认证企业公开”后，启用状态的企业可在人才列表和收藏人才中看到；管理员始终不可见，撤销后立即隐藏。"
          />
          <Form
            form={form}
            layout="vertical"
            initialValues={emptyPreference}
            disabled={busy}
            onFinish={(values) => saveMutation.mutate(values)}
          >
            <Form.Item name="targetTitle" label="目标职位" rules={[{ validator: validateTargetTitle }]}>
              <Input placeholder="例如：后端开发工程师（Go）" />
            </Form.Item>
            <Form.Item
              name="city"
              label="期望城市"
              extra="留空表示城市不限"
              rules={[{ validator: validateCity }]}
            >
              <Input placeholder="例如：上海" />
            </Form.Item>
            <Form.Item name="visibility" label="谁可以看到我的求职偏好" rules={[{ required: true }]}>
              <Radio.Group optionType="button" buttonStyle="solid">
                <Radio.Button value="private">仅自己可见</Radio.Button>
                <Radio.Button value="employers">向认证企业公开</Radio.Button>
              </Radio.Group>
            </Form.Item>
            <Space wrap>
              <Button type="primary" htmlType="submit" loading={saveMutation.isPending}>
                保存偏好
              </Button>
              <Popconfirm
                title="确认清除求职偏好？"
                description="清除后企业将立即无法看到，且无法恢复本次填写内容。"
                okText="确认清除"
                cancelText="取消"
                disabled={!hasSavedPreference || saveMutation.isPending}
                onConfirm={() => deleteMutation.mutate()}
              >
                <Button danger loading={deleteMutation.isPending} disabled={!hasSavedPreference || saveMutation.isPending}>
                  清除已保存偏好
                </Button>
              </Popconfirm>
            </Space>
          </Form>
        </>
      )}
    </Card>
  )
}

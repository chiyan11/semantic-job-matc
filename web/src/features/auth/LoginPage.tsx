import { useMutation } from '@tanstack/react-query'
import { Alert, Button, Card, Form, Input, Select, Space, Tabs, message } from 'antd'
import { useNavigate } from 'react-router-dom'
import { login, register } from './api'
import { type Role, roleLabel } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

export function LoginPage() {
  const { signIn } = useAuth()
  const navigate = useNavigate()

  const loginMutation = useMutation({
    mutationFn: (values: { email: string; password: string }) => login(values.email, values.password),
    onSuccess: (data) => {
      signIn(data.token, data.user)
      message.success('登录成功')
      navigate('/')
    },
    onError: (err: Error) => message.error(err.message),
  })

  const registerMutation = useMutation({
    mutationFn: (values: { email: string; password: string; name: string; role: 'seeker' | 'employer' }) =>
      register(values),
    onSuccess: (data) => {
      signIn(data.token, data.user)
      message.success('注册成功，已自动登录')
      navigate('/')
    },
    onError: (err: Error) => message.error(err.message),
  })

  return (
    <Space direction="vertical" size="large" style={{ width: '100%', maxWidth: 520, margin: '0 auto' }}>
      <Alert
        type="info"
        showIcon
        message="演示账号（密码均为 demo1234）"
        description={
          <div>
            <div>求职者：seeker@demo.local</div>
            <div>招聘企业：employer@demo.local</div>
            <div>管理员：admin@demo.local</div>
          </div>
        }
      />
      <Card>
        <Tabs
          items={[
            {
              key: 'login',
              label: '登录',
              children: (
                <Form
                  layout="vertical"
                  onFinish={(values: { email: string; password: string }) => loginMutation.mutate(values)}
                >
                  <Form.Item
                    name="email"
                    label="邮箱"
                    rules={[{ required: true, type: 'email', message: '请输入合法邮箱' }]}
                  >
                    <Input placeholder="seeker@demo.local" />
                  </Form.Item>
                  <Form.Item name="password" label="密码" rules={[{ required: true, message: '请输入密码' }]}>
                    <Input.Password placeholder="demo1234" />
                  </Form.Item>
                  <Button type="primary" htmlType="submit" block loading={loginMutation.isPending}>
                    登录
                  </Button>
                </Form>
              ),
            },
            {
              key: 'register',
              label: '注册',
              children: (
                <Form
                  layout="vertical"
                  onFinish={(values: { email: string; password: string; name: string; role: 'seeker' | 'employer' }) =>
                    registerMutation.mutate(values)
                  }
                >
                  <Form.Item name="role" label="角色" initialValue="seeker" rules={[{ required: true }]}>
                    <Select
                      options={(Object.keys(roleLabel) as Role[])
                        .filter((r) => r !== 'admin')
                        .map((r) => ({ value: r, label: roleLabel[r] }))}
                    />
                  </Form.Item>
                  <Form.Item name="name" label="姓名 / 企业名称" rules={[{ required: true, message: '请输入名称' }]}>
                    <Input />
                  </Form.Item>
                  <Form.Item
                    name="email"
                    label="邮箱"
                    rules={[{ required: true, type: 'email', message: '请输入合法邮箱' }]}
                  >
                    <Input />
                  </Form.Item>
                  <Form.Item
                    name="password"
                    label="密码"
                    rules={[{ required: true, min: 6, message: '密码至少 6 位' }]}
                  >
                    <Input.Password />
                  </Form.Item>
                  <Button type="primary" htmlType="submit" block loading={registerMutation.isPending}>
                    注册并登录
                  </Button>
                </Form>
              ),
            },
          ]}
        />
      </Card>
    </Space>
  )
}

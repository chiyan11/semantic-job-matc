import { Suspense } from 'react'
import { Button, Layout, Menu, Space, Spin, Tag, Typography } from 'antd'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { appRoutes, canVisit, visibleMenuRoutes } from './routes'
import { roleLabel } from '../shared/api/types'
import { useAuth } from '../shared/auth/AuthContext'

const { Header, Content, Footer } = Layout
const { Text } = Typography

export default function App() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, signOut } = useAuth()

  const menuItems = visibleMenuRoutes(user).map((route) => ({
    key: route.path,
    label: <Link to={route.path}>{route.label}</Link>,
  }))
  const isDetailPage =
    location.pathname.startsWith('/employers/') ||
    (location.pathname.startsWith('/jobs/') && location.pathname !== '/jobs/manage')
  const selectedKeys = [isDetailPage ? '/' : location.pathname]

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          background: '#fff',
          borderBottom: '1px solid #f0f0f0',
          paddingInline: 20,
        }}
      >
        <Text strong style={{ fontSize: 18, whiteSpace: 'nowrap' }}>
          semantic-job-matc
        </Text>
        <Menu
          mode="horizontal"
          selectedKeys={selectedKeys}
          items={menuItems}
          style={{ flex: 1, minWidth: 0, borderBottom: 'none' }}
        />
        <Space>
          {user ? (
            <>
              <Tag color="blue">
                {user.name}（{roleLabel[user.role]}）
              </Tag>
              <Button
                size="small"
                onClick={() => {
                  signOut()
                  navigate('/')
                }}
              >
                退出登录
              </Button>
            </>
          ) : (
            <Button type="primary" size="small" onClick={() => navigate('/login')}>
              登录 / 注册
            </Button>
          )}
        </Space>
      </Header>
      <Content style={{ padding: 24, maxWidth: 1160, width: '100%', margin: '0 auto' }}>
        <Suspense
          fallback={
            <div role="status" aria-live="polite" style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
              <Spin size="large" />
              <span style={{ marginLeft: 12 }}>页面加载中…</span>
            </div>
          }
        >
          <Routes key={user?.id ?? 'guest'}>
            {appRoutes.map((route) => (
              <Route
                key={route.path}
                path={route.path}
                element={canVisit(route, user) ? route.element : <Navigate to={user ? '/' : '/login'} replace />}
              />
            ))}
          </Routes>
        </Suspense>
      </Content>
      <Footer style={{ textAlign: 'center' }}>
        <Text type="secondary">软件设计与编程实践 · 在线求职招聘系统 · 实时语义职位推荐（功能 6）</Text>
      </Footer>
    </Layout>
  )
}

import { Button, Layout, Menu, Space, Tag, Typography } from 'antd'
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { IntentsPage, JobsPage, LoginPage, RecommendPage } from './pages'
import { AdminPage, JobFairsPage, NewsPage, ProfilePage, TalentsPage } from './features'
import { roleLabel } from './api'
import { useAuth } from './auth'

const { Header, Content, Footer } = Layout
const { Text } = Typography

export default function App() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, signOut } = useAuth()

  const menuItems = [
    { key: '/', label: <Link to="/">职位查询</Link> },
    { key: '/recommend', label: <Link to="/recommend">语义推荐</Link> },
    { key: '/intents', label: <Link to="/intents">求职意向</Link> },
    { key: '/news', label: <Link to="/news">就业指南</Link> },
    { key: '/job-fairs', label: <Link to="/job-fairs">招聘会</Link> },
    ...(user?.role === 'employer' || user?.role === 'admin'
      ? [{ key: '/talents', label: <Link to="/talents">人才查询</Link> }]
      : []),
    ...(user ? [{ key: '/profile', label: <Link to="/profile">个人中心</Link> }] : []),
    ...(user?.role === 'admin' ? [{ key: '/admin', label: <Link to="/admin">后台管理</Link> }] : []),
  ]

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
          selectedKeys={[location.pathname]}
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
        <Routes>
          <Route path="/" element={<JobsPage />} />
          <Route path="/recommend" element={<RecommendPage />} />
          <Route path="/intents" element={<IntentsPage />} />
          <Route path="/news" element={<NewsPage />} />
          <Route path="/job-fairs" element={<JobFairsPage />} />
          <Route path="/talents" element={<TalentsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </Content>
      <Footer style={{ textAlign: 'center' }}>
        <Text type="secondary">软件设计与编程实践 · 在线求职招聘系统 · 实时语义职位推荐（功能 6）</Text>
      </Footer>
    </Layout>
  )
}

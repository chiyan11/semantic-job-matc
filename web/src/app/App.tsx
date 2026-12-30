import { Suspense } from 'react'
import { Button, Dropdown, Layout, Menu, Spin, type MenuProps } from 'antd'
import { ChevronDown, LogOut } from 'lucide-react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { appRoutes, canVisit, visibleMenuRoutes } from './routes'
import { roleLabel } from '../shared/api/types'
import { useAuth } from '../shared/auth/AuthContext'
import { BrandLogo } from '../shared/components/BrandLogo'

const { Header, Content, Footer } = Layout

export default function App() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, signOut } = useAuth()

  const handleSignOut = () => {
    signOut()
    navigate('/')
  }

  const menuItems = visibleMenuRoutes(user).map((route) => ({
    key: route.path,
    label: <Link to={route.path}>{route.label}</Link>,
  }))
  const accountItems: MenuProps['items'] = user
    ? [
        {
          key: 'identity',
          disabled: true,
          label: (
            <span className="jm-account-role">
              {roleLabel[user.role]} · {user.email}
            </span>
          ),
        },
        { type: 'divider' },
        {
          key: 'logout',
          icon: <LogOut size={15} aria-hidden="true" />,
          label: '退出登录',
        },
      ]
    : []
  const isDetailPage =
    location.pathname.startsWith('/employers/') ||
    (location.pathname.startsWith('/jobs/') && location.pathname !== '/jobs/manage')
  const selectedKeys = [isDetailPage ? '/' : location.pathname]

  return (
    <Layout className="jm-shell">
      <Header className="jm-header">
        <div className="jm-header-inner">
          <BrandLogo />
          <Menu
            className="jm-nav"
            mode="horizontal"
            selectedKeys={selectedKeys}
            items={menuItems}
          />
          <div className="jm-header-actions">
            {user ? (
              <Dropdown
                trigger={['click']}
                placement="bottomRight"
                menu={{
                  items: accountItems,
                  onClick: ({ key }) => {
                    if (key === 'logout') handleSignOut()
                  },
                }}
              >
                <button
                  type="button"
                  className="jm-user-trigger"
                  aria-label={`账号菜单：${user.name}（${roleLabel[user.role]}）`}
                  title={`${user.name}（${roleLabel[user.role]}）`}
                >
                  <span className="jm-account-avatar" aria-hidden="true">
                    {user.name.slice(0, 1)}
                  </span>
                  <span className="jm-user-name">{user.name}</span>
                  <ChevronDown size={16} aria-hidden="true" className="jm-user-chevron" />
                </button>
              </Dropdown>
            ) : (
              <Button type="primary" className="jm-login-btn" onClick={() => navigate('/login')}>
                登录 / 注册
              </Button>
            )}
          </div>
        </div>
      </Header>
      <Content className="jm-main">
        <Suspense
          fallback={
            <div className="jm-page-loading" role="status" aria-live="polite">
              <Spin size="large" />
              <span>页面加载中…</span>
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
      <Footer className="jm-footer">
        <div className="jm-footer-inner">
          <div className="jm-footer-brand">
            <BrandLogo light />
            <p>连接能力与机会，让每一次选择更清晰。</p>
          </div>
          <div className="jm-footer-side">
            <div className="jm-footer-badges" aria-label="平台特点">
              <span>语义匹配</span>
              <span>双向选择</span>
              <span>透明可信</span>
            </div>
            <p className="jm-footer-meta">
              软件设计与编程实践 · 在线求职招聘系统 · 实时语义职位推荐（功能 6）
            </p>
          </div>
        </div>
      </Footer>
    </Layout>
  )
}

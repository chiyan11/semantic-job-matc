import { lazy, type ReactElement } from 'react'
import type { Role } from '../shared/api/types'

// 每个页面按路由懒加载，让首屏只下载职位查询和公共布局所需代码。
const JobsPage = lazy(() => import('../features/jobs/JobsPage').then((module) => ({ default: module.JobsPage })))
const JobDetailPage = lazy(() =>
  import('../features/jobs/JobDetailPage').then((module) => ({ default: module.JobDetailPage })),
)
const EmployerDetailPage = lazy(() =>
  import('../features/jobs/EmployerDetailPage').then((module) => ({ default: module.EmployerDetailPage })),
)
const ManagedJobsPage = lazy(() =>
  import('../features/jobs/ManagedJobsPage').then((module) => ({ default: module.ManagedJobsPage })),
)
const RecommendPage = lazy(() =>
  import('../features/recommend/RecommendPage').then((module) => ({ default: module.RecommendPage })),
)
const IntentsPage = lazy(() =>
  import('../features/intents/IntentsPage').then((module) => ({ default: module.IntentsPage })),
)
const NewsPage = lazy(() => import('../features/news/NewsPage').then((module) => ({ default: module.NewsPage })))
const JobFairsPage = lazy(() =>
  import('../features/job-fairs/JobFairsPage').then((module) => ({ default: module.JobFairsPage })),
)
const TalentsPage = lazy(() =>
  import('../features/talents/TalentsPage').then((module) => ({ default: module.TalentsPage })),
)
const ProfilePage = lazy(() =>
  import('../features/profile/ProfilePage').then((module) => ({ default: module.ProfilePage })),
)
const AdminPage = lazy(() => import('../features/admin/AdminPage').then((module) => ({ default: module.AdminPage })))
const LoginPage = lazy(() => import('../features/auth/LoginPage').then((module) => ({ default: module.LoginPage })))

/**
 * AppRoute is the single extension point for adding pages:
 * create `features/<name>/` (page + api) and append one entry to `appRoutes`.
 */
export interface AppRoute {
  path: string
  label: string
  element: ReactElement
  /** Roles allowed to access / see the menu entry; undefined means all roles. */
  roles?: Role[]
  /** Requires any authenticated user (used for menu visibility). */
  auth?: boolean
  showInMenu?: boolean
}

export const appRoutes: AppRoute[] = [
  { path: '/', label: '职位查询', element: <JobsPage />, showInMenu: true },
  { path: '/recommend', label: '语义推荐', element: <RecommendPage />, roles: ['seeker'], showInMenu: true },
  { path: '/intents', label: '求职意向', element: <IntentsPage />, auth: true, showInMenu: true },
  {
    path: '/jobs/manage',
    label: '职位管理',
    element: <ManagedJobsPage />,
    roles: ['employer', 'admin'],
    showInMenu: true,
  },
  { path: '/news', label: '就业指南', element: <NewsPage />, showInMenu: true },
  { path: '/job-fairs', label: '招聘会', element: <JobFairsPage />, showInMenu: true },
  { path: '/talents', label: '人才查询', element: <TalentsPage />, roles: ['employer', 'admin'], showInMenu: true },
  { path: '/profile', label: '个人中心', element: <ProfilePage />, auth: true, showInMenu: true },
  { path: '/admin', label: '后台管理', element: <AdminPage />, roles: ['admin'], showInMenu: true },
  { path: '/jobs/:id', label: '职位详情', element: <JobDetailPage /> },
  { path: '/employers/:id', label: '单位详情', element: <EmployerDetailPage /> },
  { path: '/login', label: '登录 / 注册', element: <LoginPage /> },
]

export function canVisit(route: AppRoute, user: { role: Role } | null) {
  if (route.roles) return Boolean(user && route.roles.includes(user.role))
  return !route.auth || Boolean(user)
}

export function visibleMenuRoutes(user: { role: Role } | null): AppRoute[] {
  return appRoutes.filter((route) => route.showInMenu && canVisit(route, user))
}

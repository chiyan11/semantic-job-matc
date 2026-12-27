import type { ReactElement } from 'react'
import type { Role } from '../shared/api/types'
import { JobsPage } from '../features/jobs/JobsPage'
import { RecommendPage } from '../features/recommend/RecommendPage'
import { IntentsPage } from '../features/intents/IntentsPage'
import { NewsPage } from '../features/news/NewsPage'
import { JobFairsPage } from '../features/job-fairs/JobFairsPage'
import { TalentsPage } from '../features/talents/TalentsPage'
import { ProfilePage } from '../features/profile/ProfilePage'
import { AdminPage } from '../features/admin/AdminPage'
import { LoginPage } from '../features/auth/LoginPage'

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
  { path: '/news', label: '就业指南', element: <NewsPage />, showInMenu: true },
  { path: '/job-fairs', label: '招聘会', element: <JobFairsPage />, showInMenu: true },
  { path: '/talents', label: '人才查询', element: <TalentsPage />, roles: ['employer', 'admin'], showInMenu: true },
  { path: '/profile', label: '个人中心', element: <ProfilePage />, auth: true, showInMenu: true },
  { path: '/admin', label: '后台管理', element: <AdminPage />, roles: ['admin'], showInMenu: true },
  { path: '/login', label: '登录 / 注册', element: <LoginPage /> },
]

export function canVisit(route: AppRoute, user: { role: Role } | null) {
  if (route.roles) return Boolean(user && route.roles.includes(user.role))
  return !route.auth || Boolean(user)
}

export function visibleMenuRoutes(user: { role: Role } | null): AppRoute[] {
  return appRoutes.filter((route) => route.showInMenu && canVisit(route, user))
}

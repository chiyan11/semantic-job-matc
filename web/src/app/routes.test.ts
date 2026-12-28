import { expect, it } from 'vitest'
import { appRoutes, canVisit, visibleMenuRoutes } from './routes'

it('直接访问和导航菜单采用相同的角色限制', () => {
  for (const role of [null, 'seeker', 'employer', 'admin'] as const) {
    const user = role ? { role } : null
    const visible = visibleMenuRoutes(user)
    const allowed = {
      '/recommend': role === 'seeker',
      '/intents': Boolean(role),
      '/jobs/manage': role === 'employer' || role === 'admin',
      '/talents': role === 'employer' || role === 'admin',
      '/admin': role === 'admin',
      '/profile': Boolean(role),
    }
    for (const [path, ok] of Object.entries(allowed)) {
      const route = appRoutes.find((r) => r.path === path)!
      expect(canVisit(route, user)).toBe(ok)
      expect(visible.includes(route)).toBe(ok)
    }
  }
})

it('职位详情与单位主页公开可访问且不占菜单，详情路由不与职位管理冲突', () => {
  for (const role of [null, 'seeker', 'employer', 'admin'] as const) {
    const user = role ? { role } : null
    for (const path of ['/jobs/:id', '/employers/:id']) {
      const route = appRoutes.find((candidate) => candidate.path === path)!
      expect(route.showInMenu).toBeFalsy()
      expect(canVisit(route, user)).toBe(true)
      expect(visibleMenuRoutes(user)).not.toContain(route)
    }
  }
  expect(appRoutes.filter((route) => route.path === '/jobs/:id')).toHaveLength(1)
  expect(appRoutes.find((route) => route.path === '/jobs/manage')?.showInMenu).toBe(true)
})

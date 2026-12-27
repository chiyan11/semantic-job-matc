import { expect, it } from 'vitest'
import { appRoutes, canVisit, visibleMenuRoutes } from './routes'

it('直接访问和导航菜单采用相同的角色限制', () => {
  for (const role of [null, 'seeker', 'employer', 'admin'] as const) {
    const user = role ? { role } : null
    const visible = visibleMenuRoutes(user)
    const allowed = {
      '/recommend': role === 'seeker',
      '/intents': Boolean(role),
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

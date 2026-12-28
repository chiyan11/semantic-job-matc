import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * 页面已按路由拆包；再将跨页面复用的基础依赖分组，避免公共依赖全部
 * 落入首屏入口，导致单个入口 chunk 超过 500 kB。
 */
function manualChunks(id: string) {
  const normalized = id.replaceAll('\\', '/')
  const nodeModulesAt = normalized.lastIndexOf('/node_modules/')
  if (nodeModulesAt < 0) return undefined

  const relative = normalized.slice(nodeModulesAt + '/node_modules/'.length)
  const segments = relative.split('/')
  const packageName = segments[0].startsWith('@') ? `${segments[0]}/${segments[1]}` : segments[0]

  if (
    packageName === 'react' ||
    packageName === 'react-dom' ||
    packageName === 'scheduler' ||
    packageName === 'react-router' ||
    packageName === 'react-router-dom' ||
    packageName === '@remix-run/router'
  ) {
    return 'react-vendor'
  }
  if (packageName.startsWith('@tanstack/') || packageName === 'axios' || packageName === 'dayjs') return 'data-vendor'
  return undefined
}

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: { manualChunks },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:18080', changeOrigin: true },
      '/healthz': { target: 'http://localhost:18080', changeOrigin: true },
    },
  },
})

import '@testing-library/jest-dom/vitest'
import { configure } from '@testing-library/react'

// CI 并行运行 16 个 jsdom 测试文件时，首次异步渲染可能超过 Testing Library 默认的 1 秒。
configure({ asyncUtilTimeout: 5000 })

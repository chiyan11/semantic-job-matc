import { expect, it } from 'vitest'
import { isPlaceholderEmbeddingModel } from './presentation'

it('仅将 hash 前缀模型识别为占位联调模型', () => {
  for (const model of ['hash-v1', 'hash', ' HASH-v2 ']) {
    expect(isPlaceholderEmbeddingModel(model)).toBe(true)
  }
  for (const model of ['bge-m3', 'embedding-v1', 'real-hash-model', '']) {
    expect(isPlaceholderEmbeddingModel(model)).toBe(false)
  }
})

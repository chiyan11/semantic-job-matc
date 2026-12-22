import { describe, expect, it } from 'vitest'
import { formatScore, truncateText } from '../utils'

describe('utils', () => {
  it('formats cosine similarity scores as percentages', () => {
    expect(formatScore(0.5087)).toBe('50.9%')
    expect(formatScore(Number.NaN)).toBe('0.0%')
  })

  it('truncates long text without splitting multi-byte characters', () => {
    expect(truncateText('推荐系统', 2)).toBe('推荐…')
    expect(truncateText('推荐系统', 10)).toBe('推荐系统')
  })
})

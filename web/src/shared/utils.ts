export function formatScore(score: number): string {
  if (!Number.isFinite(score)) return '0.0%'
  return `${(score * 100).toFixed(1)}%`
}

export function truncateText(text: string, max = 120): string {
  const runes = Array.from(text)
  if (runes.length <= max) return text
  return `${runes.slice(0, max).join('')}…`
}

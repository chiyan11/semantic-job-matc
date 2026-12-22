import { http, unwrap, type ApiEnvelope } from '../../shared/api/http'
import type { NewsItem } from '../../shared/api/types'

export async function fetchNews(category = '') {
  const { data } = await http.get<ApiEnvelope<{ items: NewsItem[]; total: number }>>('/api/news', {
    params: { category },
  })
  return unwrap(data)
}

export async function createNews(payload: { title: string; category: string; content: string }) {
  const { data } = await http.post<ApiEnvelope<NewsItem>>('/api/news', payload)
  return unwrap(data)
}

export async function deleteNews(id: number) {
  const { data } = await http.delete<ApiEnvelope<{ deleted: number }>>(`/api/news/${id}`)
  return unwrap(data)
}

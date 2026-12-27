import { http, unwrap, type ApiEnvelope } from '../../shared/api/http'
import type { NewsItem } from '../../shared/api/types'

type NewsInput = Pick<NewsItem, 'title' | 'category' | 'content'>

export async function fetchNews(category = '') {
  const { data } = await http.get<ApiEnvelope<{ items: NewsItem[]; total: number }>>('/api/news', {
    params: { category },
  })
  return unwrap(data)
}

export async function createNews(payload: NewsInput) {
  const { data } = await http.post<ApiEnvelope<NewsItem>>('/api/news', payload)
  return unwrap(data)
}

export async function updateNews(id: number, { title, category, content }: NewsInput) {
  const { data } = await http.put<ApiEnvelope<NewsItem>>(`/api/news/${id}`, { title, category, content })
  return unwrap(data)
}

export async function deleteNews(id: number) {
  const { data } = await http.delete<ApiEnvelope<{ deleted: number }>>(`/api/news/${id}`)
  return unwrap(data)
}

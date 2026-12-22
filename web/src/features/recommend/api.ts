import { http, unwrap, type ApiEnvelope } from '../../shared/api/http'
import type { Recommendation } from '../../shared/api/types'

export async function recommendJobs(payload: { resumeText: string; topK: number }) {
  const { data } = await http.post<
    ApiEnvelope<{ items: Recommendation[]; total: number; modelVersion: string; topK: number }>
  >('/api/recommend', payload)
  return unwrap(data)
}

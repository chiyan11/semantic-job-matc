import { http, unwrap, type ApiEnvelope } from '../../shared/api/http'
import type { Job } from '../../shared/api/types'

export async function fetchJobs(q = '') {
  const { data } = await http.get<ApiEnvelope<{ items: Job[]; total: number }>>('/api/jobs', { params: { q } })
  return unwrap(data)
}

export async function createJob(payload: { title: string; company: string; city: string; description: string }) {
  const { data } = await http.post<ApiEnvelope<Job>>('/api/jobs', payload)
  return unwrap(data)
}

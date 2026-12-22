import { http, unwrap, type ApiEnvelope } from '../../shared/api/http'
import type { Intent } from '../../shared/api/types'

export async function createIntent(jobId: number, message: string) {
  const { data } = await http.post<ApiEnvelope<Intent>>(`/api/jobs/${jobId}/intents`, { message })
  return unwrap(data)
}

export async function fetchIntents() {
  const { data } = await http.get<ApiEnvelope<{ items: Intent[]; total: number }>>('/api/intents')
  return unwrap(data)
}

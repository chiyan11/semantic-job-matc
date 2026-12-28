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

export async function createInvitation(jobId: number, seekerId: number, message = '') {
  const { data } = await http.post<ApiEnvelope<Intent>>(`/api/jobs/${jobId}/invitations`, { seekerId, message })
  return unwrap(data)
}

export async function fetchInvitations() {
  const { data } = await http.get<ApiEnvelope<{ items: Intent[]; total: number }>>('/api/invitations')
  return unwrap(data)
}

export async function setIntentStatus(
  box: 'intents' | 'invitations',
  id: number,
  status: Exclude<Intent['status'], 'pending'>,
) {
  const { data } = await http.put<ApiEnvelope<{ id: number; status: typeof status }>>(`/api/${box}/${id}/status`, {
    status,
  })
  return unwrap(data)
}

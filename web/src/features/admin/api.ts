import { http, unwrap, type ApiEnvelope } from '../../shared/api/http'
import type { AdminStats, AuditLog, ManagedProfile, User } from '../../shared/api/types'

export async function fetchAdminStats() {
  const { data } = await http.get<ApiEnvelope<AdminStats>>('/api/admin/stats')
  return unwrap(data)
}

export async function fetchAdminUsers() {
  const { data } = await http.get<ApiEnvelope<{ items: User[]; total: number }>>('/api/admin/users')
  return unwrap(data)
}

export async function fetchManagedProfile(id: number) {
  const { data } = await http.get<ApiEnvelope<ManagedProfile>>(`/api/admin/users/${id}/profile`)
  return unwrap(data)
}

export async function updateManagedProfile(
  id: number,
  { name, phone, bio }: Pick<ManagedProfile, 'name' | 'phone' | 'bio'>,
) {
  const { data } = await http.put<ApiEnvelope<ManagedProfile>>(`/api/admin/users/${id}/profile`, { name, phone, bio })
  return unwrap(data)
}

export async function setUserDisabled(id: number, disabled: boolean) {
  const { data } = await http.put<ApiEnvelope<{ id: number; disabled: boolean }>>(`/api/admin/users/${id}/disabled`, {
    disabled,
  })
  return unwrap(data)
}

export async function fetchAuditLogs() {
  const { data } = await http.get<ApiEnvelope<{ items: AuditLog[]; total: number }>>('/api/admin/audit-logs', {
    params: { limit: 50 },
  })
  return unwrap(data)
}

export async function reindexJobs() {
  const { data } =
    await http.post<ApiEnvelope<{ reindexed: number; total: number; modelVersion: string }>>('/api/admin/reindex')
  return unwrap(data)
}

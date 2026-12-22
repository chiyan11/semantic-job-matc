import { http, unwrap, type ApiEnvelope } from '../../shared/api/http'
import type { MyStats } from '../../shared/api/types'

export async function fetchMyStats() {
  const { data } = await http.get<ApiEnvelope<MyStats>>('/api/stats/me')
  return unwrap(data)
}

import { http, unwrap, type ApiEnvelope } from '../../shared/api/http'
import type { SeekerProfile } from '../../shared/api/types'

export async function fetchTalents(q = '') {
  const { data } = await http.get<ApiEnvelope<{ items: SeekerProfile[]; total: number }>>('/api/talents', {
    params: { q },
  })
  return unwrap(data)
}

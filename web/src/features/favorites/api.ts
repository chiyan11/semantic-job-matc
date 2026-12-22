import { http, unwrap, type ApiEnvelope } from '../../shared/api/http'
import type { FavoriteJob, SeekerProfile } from '../../shared/api/types'

export async function addFavorite(targetType: 'job' | 'talent', targetId: number) {
  const { data } = await http.post<ApiEnvelope<{ targetType: string; targetId: number }>>('/api/favorites', {
    targetType,
    targetId,
  })
  return unwrap(data)
}

export async function removeFavorite(targetType: 'job' | 'talent', targetId: number) {
  const { data } = await http.delete<ApiEnvelope<{ removed: number }>>(`/api/favorites/${targetType}/${targetId}`)
  return unwrap(data)
}

export async function fetchFavorites(type: 'job' | 'talent') {
  const { data } = await http.get<ApiEnvelope<{ items: FavoriteJob[] | SeekerProfile[]; total: number }>>(
    '/api/favorites',
    { params: { type } },
  )
  return unwrap(data)
}

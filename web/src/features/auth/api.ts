import { http, unwrap, type ApiEnvelope } from '../../shared/api/http'
import type { Profile, SeekerPreference, User } from '../../shared/api/types'

export async function login(email: string, password: string) {
  const { data } = await http.post<ApiEnvelope<{ token: string; user: User }>>('/api/auth/login', { email, password })
  return unwrap(data)
}

export async function register(payload: {
  email: string
  password: string
  name: string
  role: 'seeker' | 'employer'
}) {
  const { data } = await http.post<ApiEnvelope<{ token: string; user: User }>>('/api/auth/register', payload)
  return unwrap(data)
}

export async function fetchProfile() {
  const { data } = await http.get<ApiEnvelope<Profile>>('/api/auth/me')
  return unwrap(data)
}

export async function updateProfile(payload: { name: string; phone: string; bio: string; resumeText: string }) {
  const { data } = await http.put<ApiEnvelope<Profile>>('/api/auth/me', payload)
  return unwrap(data)
}

const preferencePath = '/api/auth/me/preference'

export async function fetchPreference() {
  const { data } = await http.get<ApiEnvelope<SeekerPreference | null>>(preferencePath)
  return unwrap(data)
}

export async function savePreference(payload: {
  targetTitle: string
  city?: string
  visibility?: SeekerPreference['visibility']
}) {
  const { data } = await http.put<ApiEnvelope<SeekerPreference>>(preferencePath, payload)
  return unwrap(data)
}

export async function deletePreference() {
  const { data } = await http.delete<ApiEnvelope<{ deleted: boolean }>>(preferencePath)
  return unwrap(data)
}

export async function uploadResume(file: File) {
  const fd = new FormData()
  fd.append('file', file)
  const { data } = await http.post<ApiEnvelope<{ filename: string; resumeText: string; chars: number }>>(
    '/api/auth/resume/upload',
    fd,
  )
  return unwrap(data)
}

import axios from 'axios'

export type Role = 'seeker' | 'employer' | 'admin'

export interface User {
  id: number
  email: string
  name: string
  role: Role
  createdAt: string
}

export interface Job {
  id: number
  employerId: number
  title: string
  company: string
  city: string
  description: string
  createdAt: string
}

export interface Recommendation extends Job {
  score: number
}

export interface Intent {
  id: number
  jobId: number
  jobTitle: string
  company: string
  seekerId: number
  seekerName: string
  message: string
  status: string
  createdAt: string
}

interface ApiEnvelope<T> {
  code: number
  message: string
  data: T
}

const TOKEN_KEY = 'sjm_token'
const USER_KEY = 'sjm_user'

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

export const userStore = {
  get: (): User | null => {
    const raw = localStorage.getItem(USER_KEY)
    if (!raw) return null
    try {
      return JSON.parse(raw) as User
    } catch {
      return null
    }
  },
  set: (user: User) => localStorage.setItem(USER_KEY, JSON.stringify(user)),
  clear: () => localStorage.removeItem(USER_KEY),
}

export const http = axios.create({ baseURL: '', timeout: 20000 })

http.interceptors.request.use((config) => {
  const token = tokenStore.get()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

http.interceptors.response.use(
  (resp) => resp,
  (error) => {
    if (error?.response?.status === 401) {
      tokenStore.clear()
      userStore.clear()
    }
    const msg = error?.response?.data?.message || error.message || '请求失败'
    return Promise.reject(new Error(msg))
  },
)

function unwrap<T>(payload: ApiEnvelope<T>): T {
  return payload.data
}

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

export async function fetchJobs(q = '') {
  const { data } = await http.get<ApiEnvelope<{ items: Job[]; total: number }>>('/api/jobs', { params: { q } })
  return unwrap(data)
}

export async function createJob(payload: { title: string; company: string; city: string; description: string }) {
  const { data } = await http.post<ApiEnvelope<Job>>('/api/jobs', payload)
  return unwrap(data)
}

export async function recommendJobs(payload: { resumeText: string; topK: number }) {
  const { data } = await http.post<
    ApiEnvelope<{ items: Recommendation[]; total: number; modelVersion: string; topK: number }>
  >('/api/recommend', payload)
  return unwrap(data)
}

export async function createIntent(jobId: number, message: string) {
  const { data } = await http.post<ApiEnvelope<Intent>>(`/api/jobs/${jobId}/intents`, { message })
  return unwrap(data)
}

export async function fetchIntents() {
  const { data } = await http.get<ApiEnvelope<{ items: Intent[]; total: number }>>('/api/intents')
  return unwrap(data)
}

export const roleLabel: Record<Role, string> = {
  seeker: '求职者',
  employer: '招聘企业',
  admin: '管理员',
}

export interface Profile extends User {
  phone: string
  bio: string
  resumeText: string
}

export interface NewsItem {
  id: number
  title: string
  category: string
  content: string
  author: string
  createdAt: string
}

export interface JobFair {
  id: number
  title: string
  city: string
  venue: string
  eventDate: string
  description: string
  createdAt: string
}

export interface PartTimeJob {
  id: number
  title: string
  company: string
  city: string
  salary: string
  description: string
  createdAt: string
}

export interface SeekerProfile {
  id: number
  email: string
  name: string
  phone: string
  bio: string
  resumeText: string
  createdAt: string
}

export interface FavoriteJob extends Job {
  favoritedAt: string
}

export interface AuditLog {
  id: number
  userName: string
  action: string
  detail: string
  createdAt: string
}

export interface MyStats {
  intentsSent?: number
  favorites?: number
  jobsPublished?: number
  intentsReceived?: number
  resumeChars?: number
}

export interface AdminStats {
  users: number
  seekers: number
  employers: number
  jobs: number
  embeddings: number
  intents: number
  news: number
  jobFairs: number
  partTimeJobs: number
  favorites: number
}

export async function fetchProfile() {
  const { data } = await http.get<ApiEnvelope<Profile>>('/api/auth/me')
  return unwrap(data)
}

export async function updateProfile(payload: { name: string; phone: string; bio: string; resumeText: string }) {
  const { data } = await http.put<ApiEnvelope<Profile>>('/api/auth/me', payload)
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

export async function fetchNews(category = '') {
  const { data } = await http.get<ApiEnvelope<{ items: NewsItem[]; total: number }>>('/api/news', {
    params: { category },
  })
  return unwrap(data)
}

export async function createNews(payload: { title: string; category: string; content: string }) {
  const { data } = await http.post<ApiEnvelope<NewsItem>>('/api/news', payload)
  return unwrap(data)
}

export async function deleteNews(id: number) {
  const { data } = await http.delete<ApiEnvelope<{ deleted: number }>>(`/api/news/${id}`)
  return unwrap(data)
}

export async function fetchJobFairs() {
  const { data } = await http.get<ApiEnvelope<{ items: JobFair[]; total: number }>>('/api/job-fairs')
  return unwrap(data)
}

export async function createJobFair(payload: {
  title: string
  city: string
  venue: string
  eventDate: string
  description: string
}) {
  const { data } = await http.post<ApiEnvelope<JobFair>>('/api/job-fairs', payload)
  return unwrap(data)
}

export async function deleteJobFair(id: number) {
  const { data } = await http.delete<ApiEnvelope<{ deleted: number }>>(`/api/job-fairs/${id}`)
  return unwrap(data)
}

export async function fetchPartTimeJobs() {
  const { data } = await http.get<ApiEnvelope<{ items: PartTimeJob[]; total: number }>>('/api/part-time-jobs')
  return unwrap(data)
}

export async function createPartTimeJob(payload: {
  title: string
  company: string
  city: string
  salary: string
  description: string
}) {
  const { data } = await http.post<ApiEnvelope<PartTimeJob>>('/api/part-time-jobs', payload)
  return unwrap(data)
}

export async function deletePartTimeJob(id: number) {
  const { data } = await http.delete<ApiEnvelope<{ deleted: number }>>(`/api/part-time-jobs/${id}`)
  return unwrap(data)
}

export async function fetchTalents(q = '') {
  const { data } = await http.get<ApiEnvelope<{ items: SeekerProfile[]; total: number }>>('/api/talents', {
    params: { q },
  })
  return unwrap(data)
}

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
    {
      params: { type },
    },
  )
  return unwrap(data)
}

export async function fetchMyStats() {
  const { data } = await http.get<ApiEnvelope<MyStats>>('/api/stats/me')
  return unwrap(data)
}

export async function fetchAdminStats() {
  const { data } = await http.get<ApiEnvelope<AdminStats>>('/api/admin/stats')
  return unwrap(data)
}

export async function fetchAdminUsers() {
  const { data } = await http.get<ApiEnvelope<{ items: User[]; total: number }>>('/api/admin/users')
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

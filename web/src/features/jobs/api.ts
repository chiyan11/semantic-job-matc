import { http, unwrap, type ApiEnvelope } from '../../shared/api/http'
import type { Employer, Job, ManagedJob } from '../../shared/api/types'

type JobInput = Pick<Job, 'title' | 'company' | 'city' | 'description'>

export async function fetchJobs(q = '') {
  const { data } = await http.get<ApiEnvelope<{ items: Job[]; total: number }>>('/api/jobs', { params: { q } })
  return unwrap(data)
}

export async function fetchJob(id: number) {
  const { data } = await http.get<ApiEnvelope<Job>>(`/api/jobs/${id}`)
  return unwrap(data)
}

export async function fetchEmployer(id: number) {
  const { data } = await http.get<ApiEnvelope<Employer>>(`/api/employers/${id}`)
  return unwrap(data)
}

export async function fetchMyJobs() {
  const { data } = await http.get<ApiEnvelope<{ items: ManagedJob[]; total: number }>>('/api/jobs/mine')
  return unwrap(data)
}

export async function createJob(payload: JobInput) {
  const { data } = await http.post<ApiEnvelope<ManagedJob>>('/api/jobs', payload)
  return unwrap(data)
}

export async function updateJob(id: number, { title, company, city, description }: JobInput) {
  const { data } = await http.put<ApiEnvelope<ManagedJob>>(`/api/jobs/${id}`, { title, company, city, description })
  return unwrap(data)
}

export async function setJobStatus(id: number, status: ManagedJob['status']) {
  const { data } = await http.put<ApiEnvelope<Pick<ManagedJob, 'id' | 'status'>>>(`/api/jobs/${id}/status`, { status })
  return unwrap(data)
}

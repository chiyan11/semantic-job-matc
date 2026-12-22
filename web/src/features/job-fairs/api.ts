import { http, unwrap, type ApiEnvelope } from '../../shared/api/http'
import type { JobFair, PartTimeJob } from '../../shared/api/types'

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

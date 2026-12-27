import { http, unwrap, type ApiEnvelope } from '../../shared/api/http'
import type { JobFair, PartTimeJob } from '../../shared/api/types'

type JobFairInput = Pick<JobFair, 'title' | 'city' | 'venue' | 'eventDate' | 'description'>
type PartTimeInput = Pick<PartTimeJob, 'title' | 'company' | 'city' | 'salary' | 'description'>

export async function fetchJobFairs() {
  const { data } = await http.get<ApiEnvelope<{ items: JobFair[]; total: number }>>('/api/job-fairs')
  return unwrap(data)
}

export async function createJobFair(payload: JobFairInput) {
  const { data } = await http.post<ApiEnvelope<JobFair>>('/api/job-fairs', payload)
  return unwrap(data)
}

export async function updateJobFair(id: number, { title, city, venue, eventDate, description }: JobFairInput) {
  const { data } = await http.put<ApiEnvelope<JobFair>>(`/api/job-fairs/${id}`, {
    title,
    city,
    venue,
    eventDate,
    description,
  })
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

export async function createPartTimeJob(payload: PartTimeInput) {
  const { data } = await http.post<ApiEnvelope<PartTimeJob>>('/api/part-time-jobs', payload)
  return unwrap(data)
}

export async function updatePartTimeJob(id: number, { title, company, city, salary, description }: PartTimeInput) {
  const { data } = await http.put<ApiEnvelope<PartTimeJob>>(`/api/part-time-jobs/${id}`, {
    title,
    company,
    city,
    salary,
    description,
  })
  return unwrap(data)
}

export async function deletePartTimeJob(id: number) {
  const { data } = await http.delete<ApiEnvelope<{ deleted: number }>>(`/api/part-time-jobs/${id}`)
  return unwrap(data)
}

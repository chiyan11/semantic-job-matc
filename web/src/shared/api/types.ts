export type Role = 'seeker' | 'employer' | 'admin'

export interface User {
  id: number
  email: string
  name: string
  role: Role
  disabled: boolean
  createdAt: string
}

export interface ManagedProfile extends User {
  phone: string
  bio: string
}

export interface Profile extends ManagedProfile {
  resumeText: string
}

export interface Employer {
  id: number
  name: string
  bio: string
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

export interface ManagedJob extends Job {
  status: 'open' | 'closed'
  indexed: boolean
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
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn'
  createdAt: string
}

export interface NewsItem {
  id: number
  title: string
  category: string
  content: string
  authorId?: number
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

export interface SeekerPreference {
  targetTitle: string
  city: string
  visibility: 'private' | 'employers'
}

export interface SeekerProfile {
  preference?: SeekerPreference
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
  userId?: number
  userName: string
  action: string
  detail: string
  createdAt: string
}

export interface MyStats {
  intentsSent: number
  favorites: number
  jobsPublished: number
  intentsReceived: number
  invitationsSent?: number
  invitationsReceived?: number
  resumeChars: number
}

export interface AdminStats {
  users: number
  seekers: number
  employers: number
  jobs: number
  embeddings: number
  intents: number
  invitations?: number
  news: number
  jobFairs: number
  partTimeJobs: number
  favorites: number
}

export const roleLabel: Record<Role, string> = {
  seeker: '求职者',
  employer: '招聘企业',
  admin: '管理员',
}

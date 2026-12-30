import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Input, Skeleton, message } from 'antd'
import {
  ArrowUpRight,
  BarChart3,
  Bookmark,
  BookmarkCheck,
  Box,
  Building2,
  ChevronRight,
  Cpu,
  Database,
  Layers,
  MapPin,
  Plus,
  Search,
  SearchX,
  Send,
  Sparkles,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { fetchEmployer, fetchJobs } from './api'
import { JobFormModal } from './JobFormModal'
import { ApplyIntentModal } from '../intents/ApplyIntentModal'
import { addFavorite, fetchFavorites, removeFavorite } from '../favorites/api'
import { type FavoriteJob, type Job } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

const JOB_GLYPHS = [
  { className: 'jm-job-glyph--blue', Icon: Layers },
  { className: 'jm-job-glyph--rose', Icon: Box },
  { className: 'jm-job-glyph--mint', Icon: Cpu },
  { className: 'jm-job-glyph--amber', Icon: BarChart3 },
  { className: 'jm-job-glyph--sky', Icon: Database },
] as const

function glyphFor(job: Job) {
  return JOB_GLYPHS[Math.abs(job.id - 1) % JOB_GLYPHS.length]
}

/**
 * 职位查询：桌面端左侧列表保留搜索上下文，右侧预览严格对应同一职位 ID。
 * 搜索时原选中仍存在则保留，否则回到新结果首项；窄屏由 CSS 收起预览并保留详情链接。
 */
export function JobsPage() {
  const { user } = useAuth()
  const [keyword, setKeyword] = useState('')
  const [q, setQ] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [open, setOpen] = useState(false)
  const [intentJob, setIntentJob] = useState<Job | null>(null)
  const qc = useQueryClient()

  const jobsQuery = useQuery({ queryKey: ['jobs', q], queryFn: () => fetchJobs(q) })
  const jobs = jobsQuery.data?.items ?? []
  const selectedJob = jobs.find((job) => job.id === selectedId) ?? jobs[0] ?? null
  const isSeeker = user?.role === 'seeker'
  const canPublish = user?.role === 'employer' || user?.role === 'admin'

  useEffect(() => {
    const data = jobsQuery.data
    if (!data) return
    setSelectedId((current) => {
      if (current !== null && data.items.some((job) => job.id === current)) return current
      return data.items[0]?.id ?? null
    })
  }, [jobsQuery.data])

  const favoritesQuery = useQuery({
    queryKey: ['favorites', 'job'],
    queryFn: () => fetchFavorites('job'),
    enabled: isSeeker,
  })
  const favoriteIds = new Set(((favoritesQuery.data?.items ?? []) as FavoriteJob[]).map((item) => item.id))
  const selectedFavorited = selectedJob ? favoriteIds.has(selectedJob.id) : false

  const favoriteMutation = useMutation({
    mutationFn: async ({ jobId, favorited }: { jobId: number; favorited: boolean }) => {
      if (favorited) {
        await removeFavorite('job', jobId)
      } else {
        await addFavorite('job', jobId)
      }
    },
    onSuccess: (_data, variables) => {
      message.success(variables.favorited ? '已取消收藏' : '已收藏职位')
      qc.invalidateQueries({ queryKey: ['favorites', 'job'] })
      qc.invalidateQueries({ queryKey: ['my-stats'] })
    },
    onError: (err: Error) => message.error(err.message),
  })

  const employerQuery = useQuery({
    queryKey: ['employer', selectedJob?.employerId],
    queryFn: async () => {
      if (!selectedJob?.employerId) return null
      try {
        return await fetchEmployer(selectedJob.employerId)
      } catch {
        // 单位简介是预览的增强信息，失败时仍保留职位内容和投递能力。
        return null
      }
    },
    enabled: Boolean(selectedJob?.employerId),
    retry: false,
  })

  const submitSearch = (value: string) => {
    const next = value.trim()
    setKeyword(next)
    setQ(next)
  }

  const clearSearch = () => {
    setKeyword('')
    setQ('')
  }

  const total = jobsQuery.data?.total
  const employerBio =
    (employerQuery.data?.name ? employerQuery.data.bio?.trim() : '') ||
    (employerQuery.isLoading ? '正在加载单位简介…' : '可前往单位主页了解该单位的详细介绍。')

  return (
    <div className="jm-jobs-page">
      <div className="jm-page-heading jm-jobs-heading">
        <div className="jm-jobs-heading-copy">
          <p className="jm-eyebrow">EXPLORE / 01</p>
          <h1 className="jm-page-title">职位查询</h1>
        </div>
        <div className="jm-jobs-search-actions">
          <Input.Search
            className="jm-search"
            size="large"
            value={keyword}
            prefix={<Search size={18} strokeWidth={1.9} aria-hidden="true" />}
            placeholder="搜索职位、公司或城市"
            allowClear
            enterButton="搜索"
            aria-label="搜索职位、公司或城市"
            onChange={(event) => {
              const value = event.target.value
              setKeyword(value)
              if (value === '') setQ('')
            }}
            onSearch={submitSearch}
          />
          {canPublish && (
            <Button
              type="primary"
              size="large"
              icon={<Plus size={17} strokeWidth={2.1} aria-hidden="true" />}
              onClick={() => setOpen(true)}
            >
              发布职位
            </Button>
          )}
        </div>
      </div>

      {!user && (
        <Alert
          className="jm-guest-tip"
          type="info"
          showIcon
          message="登录后可发送求职意向；企业账号可发布职位。演示账号见“登录”页。"
        />
      )}

      <div className="jm-jobs-toolbar">
        <div className="jm-jobs-total" aria-live="polite">
          全部职位 <strong>{total ?? '—'}</strong>
        </div>
        {(isSeeker || !user) && (
          <Link className="jm-recommend-link" to={isSeeker ? '/recommend' : '/login'}>
            <Sparkles size={16} strokeWidth={1.9} aria-hidden="true" />
            {isSeeker ? '根据简历推荐职位' : '登录后体验语义推荐'}
            <ArrowUpRight size={15} strokeWidth={2} aria-hidden="true" />
          </Link>
        )}
      </div>

      {jobsQuery.isLoading ? (
        <div className="jm-jobs-grid" aria-busy="true" aria-label="职位加载中">
          <div className="jm-job-list-panel jm-job-list-panel--padded">
            <Skeleton active title={{ width: '42%' }} paragraph={{ rows: 7 }} />
          </div>
          <div className="jm-job-preview jm-job-preview--skeleton">
            <Skeleton active title={{ width: '55%' }} paragraph={{ rows: 6 }} />
          </div>
        </div>
      ) : jobsQuery.isError ? (
        <div className="jm-job-list-panel jm-job-state-card">
          <Alert
            type="error"
            showIcon
            message="职位列表加载失败"
            description={(jobsQuery.error as Error).message || '暂时无法获取职位，请稍后重试。'}
            action={
              <Button size="small" loading={jobsQuery.isFetching} onClick={() => jobsQuery.refetch()}>
                重新加载
              </Button>
            }
          />
        </div>
      ) : !selectedJob ? (
        <div className="jm-job-list-panel jm-job-state-card">
          <div className="jm-empty-state">
            <span className="jm-empty-icon" aria-hidden="true">
              <SearchX size={27} strokeWidth={1.8} />
            </span>
            <h3>{q ? '未找到符合条件的职位' : '暂无在招职位'}</h3>
            <p>
              {q
                ? '换一个更简短的关键词试试，或清空搜索查看全部公开职位。'
                : '当前没有可浏览的公开职位，稍后再来看看。'}
            </p>
            {q && (
              <Button type="primary" onClick={clearSearch}>
                清空搜索
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="jm-jobs-grid">
          <section className="jm-job-list-panel" aria-label="职位列表">
            <ul className="jm-job-list">
              {jobs.map((job) => {
                const selected = job.id === selectedJob.id
                const glyph = glyphFor(job)
                const GlyphIcon = glyph.Icon
                return (
                  <li key={job.id}>
                    <div
                      className={`jm-job-row${selected ? ' jm-job-row--selected' : ''}`}
                      onClick={() => setSelectedId(job.id)}
                    >
                      <span className={`jm-job-glyph ${glyph.className}`} aria-hidden="true">
                        <GlyphIcon size={25} strokeWidth={1.75} />
                      </span>
                      <div className="jm-job-row-main">
                        <Link
                          className="jm-job-row-title"
                          to={`/jobs/${job.id}`}
                          onFocus={() => setSelectedId(job.id)}
                        >
                          {job.title}
                        </Link>
                        <p className="jm-job-row-meta">
                          <span>{job.company}</span>
                          {job.city && (
                            <>
                              <i aria-hidden="true" />
                              <span>{job.city}</span>
                            </>
                          )}
                        </p>
                        <Link
                          className="jm-job-mobile-link"
                          to={`/jobs/${job.id}`}
                          aria-label={`查看${job.title}详情`}
                        >
                          查看详情
                          <ArrowUpRight size={13} aria-hidden="true" />
                        </Link>
                      </div>
                      <button
                        type="button"
                        className="jm-job-row-preview"
                        aria-label={`预览职位：${job.title}`}
                        aria-pressed={selected}
                        onClick={(event) => {
                          event.stopPropagation()
                          setSelectedId(job.id)
                        }}
                      >
                        <ChevronRight size={20} strokeWidth={1.9} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>

          <article className="jm-job-preview" aria-label={`${selectedJob.title}职位预览`}>
            <div className="jm-preview-body">
              <div className="jm-preview-head">
                <div>
                  <h2 className="jm-preview-title">{selectedJob.title}</h2>
                  <div className="jm-preview-meta">
                    <span>
                      <Building2 size={16} strokeWidth={1.8} aria-hidden="true" />
                      {selectedJob.company}
                    </span>
                    {selectedJob.city && (
                      <span>
                        <MapPin size={16} strokeWidth={1.8} aria-hidden="true" />
                        {selectedJob.city}
                      </span>
                    )}
                  </div>
                </div>
                <Link className="jm-preview-detail-link" to={`/jobs/${selectedJob.id}`}>
                  完整详情
                  <ArrowUpRight size={15} strokeWidth={2} aria-hidden="true" />
                </Link>
              </div>

              <div className="jm-preview-rule" />
              <section aria-labelledby="jm-preview-description-title">
                <h3 id="jm-preview-description-title" className="jm-preview-section-title">
                  职位描述
                </h3>
                <p className="jm-preview-description">{selectedJob.description}</p>
              </section>

              {isSeeker && (
                <div className="jm-preview-actions">
                  <Button
                    type="primary"
                    icon={<Send size={17} strokeWidth={1.9} aria-hidden="true" />}
                    onClick={() => setIntentJob(selectedJob)}
                  >
                    发送求职意向
                  </Button>
                  <Button
                    icon={
                      selectedFavorited ? (
                        <BookmarkCheck size={17} strokeWidth={1.9} aria-hidden="true" />
                      ) : (
                        <Bookmark size={17} strokeWidth={1.9} aria-hidden="true" />
                      )
                    }
                    loading={favoriteMutation.isPending}
                    onClick={() =>
                      favoriteMutation.mutate({
                        jobId: selectedJob.id,
                        favorited: selectedFavorited,
                      })
                    }
                  >
                    {selectedFavorited ? '取消收藏' : '收藏职位'}
                  </Button>
                </div>
              )}
              {!user && (
                <p className="jm-preview-login" style={{ marginTop: 24, marginBottom: 24 }}>
                  登录求职者账号后可收藏职位并发送求职意向。<Link to="/login">前往登录</Link>
                </p>
              )}
            </div>

            <div className="jm-preview-employer">
              <div className="jm-preview-employer-copy">
                <h3 className="jm-preview-employer-title">{selectedJob.company}</h3>
                <p className="jm-preview-employer-bio">{employerBio}</p>
              </div>
              {selectedJob.employerId > 0 && (
                <Link className="jm-preview-employer-link" to={`/employers/${selectedJob.employerId}`}>
                  单位主页
                  <ArrowUpRight size={15} strokeWidth={2} aria-hidden="true" />
                </Link>
              )}
            </div>
          </article>
        </div>
      )}

      {open && <JobFormModal onClose={() => setOpen(false)} />}
      {intentJob && <ApplyIntentModal job={intentJob} onClose={() => setIntentJob(null)} />}
    </div>
  )
}

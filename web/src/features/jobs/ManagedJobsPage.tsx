import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Skeleton, message } from 'antd'
import {
  ArrowUpRight,
  Bookmark,
  BriefcaseBusiness,
  CircleCheck,
  Inbox,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Send,
  TriangleAlert,
  UserRoundSearch,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { fetchMyJobs, setJobStatus } from './api'
import { fetchMyStats } from '../profile/api'
import { JobFormModal } from './JobFormModal'
import type { ManagedJob } from '../../shared/api/types'
import { useAuth } from '../../shared/auth/AuthContext'

type ModalState = { job: ManagedJob | null } | null
type StatTone = 'jobs' | 'intents' | 'invites' | 'favorites'

/**
 * 招聘工作台：职位列表来自当前账号的真实数据，摘要区复用 /api/stats/me。
 * 两路请求独立容错；某一项失败时保留可用的职位管理能力。
 */
export function ManagedJobsPage() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [modal, setModal] = useState<ModalState>(null)
  const canManage = user?.role === 'employer' || user?.role === 'admin'

  const jobsQuery = useQuery({
    queryKey: ['my-jobs'],
    queryFn: fetchMyJobs,
    enabled: canManage,
  })

  const statsQuery = useQuery({
    queryKey: ['my-stats'],
    queryFn: fetchMyStats,
    enabled: canManage,
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: ManagedJob['status'] }) => setJobStatus(id, status),
    onSuccess: (_result, variables) => {
      if (variables.status === 'closed') {
        message.success('职位已关闭，已从公开列表和推荐中隐藏')
      } else {
        message.success('职位已重新开放，请确认当前模型的向量索引状态')
      }
      qc.invalidateQueries({ queryKey: ['my-jobs'] })
      qc.invalidateQueries({ queryKey: ['jobs'] })
      qc.invalidateQueries({ queryKey: ['my-stats'] })
    },
    onError: (err: Error) => message.error(err.message),
  })

  if (!canManage || !user) {
    return <Alert type="warning" showIcon message="职位管理仅对招聘企业和管理员开放。" />
  }

  const jobs = jobsQuery.data?.items ?? []
  const stats = statsQuery.data
  const statCards: Array<{
    key: StatTone
    label: string
    value: number | undefined
    Icon: typeof BriefcaseBusiness
  }> = [
    { key: 'jobs', label: '已发布职位', value: stats?.jobsPublished, Icon: BriefcaseBusiness },
    { key: 'intents', label: '收到的申请', value: stats?.intentsReceived, Icon: Inbox },
    { key: 'invites', label: '发出的邀请', value: stats?.invitationsSent ?? 0, Icon: Send },
    { key: 'favorites', label: '收藏的人才', value: stats?.favorites, Icon: Bookmark },
  ]
  if (statsQuery.isError) {
    // 请求失败时以占位符呈现，不让缺失值伪装成 0。
    for (const card of statCards) card.value = undefined
  }

  return (
    <div className="jm-workbench-page">
      <div className="jm-page-heading jm-workbench-heading">
        <div>
          <p className="jm-eyebrow">WORKSPACE / 02</p>
          <h1 className="jm-page-title">招聘工作台</h1>
        </div>
        <div className="jm-workbench-actions">
          <Button
            size="large"
            icon={<UserRoundSearch size={18} strokeWidth={1.9} aria-hidden="true" />}
            onClick={() => navigate('/talents')}
          >
            查询人才
          </Button>
          <Button
            type="primary"
            size="large"
            icon={<Plus size={18} strokeWidth={2.1} aria-hidden="true" />}
            onClick={() => setModal({ job: null })}
          >
            发布职位
          </Button>
        </div>
      </div>

      <section className="jm-stat-strip" aria-label="招聘数据概览">
        <div className="jm-stat-grid">
          {statCards.map(({ key, label, value, Icon }) => (
            <div className="jm-stat-item" key={key}>
              <div className="jm-stat-label">
                <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                {label}
              </div>
              {statsQuery.isLoading ? (
                <span className="jm-stat-loading" aria-label={`${label}加载中`} />
              ) : (
                <strong className={`jm-stat-value${value === undefined ? ' jm-stat-value--empty' : ''}`}>
                  {value ?? '—'}
                </strong>
              )}
            </div>
          ))}
        </div>
        {statsQuery.isError && (
          <div className="jm-stat-notice" role="status">
            <span>统计数据暂未加载，职位管理仍可正常使用。</span>
            <Button size="small" loading={statsQuery.isFetching} onClick={() => statsQuery.refetch()}>
              重试
            </Button>
          </div>
        )}
      </section>

      {jobs.some((job) => !job.indexed) && (
        <Alert
          className="jm-workbench-alert"
          type="warning"
          showIcon
          message="有职位尚未生成当前模型的向量索引"
          description="这类职位不会进入语义推荐。请编辑并重新保存以重试生成；若仍失败，请联系管理员重建索引。重新开放职位不会自动重试索引，请以列表中的最新状态为准。"
        />
      )}

      <section className="jm-workbench-card" aria-labelledby="jm-managed-jobs-title">
        <div className="jm-workbench-card-head">
          <h2 className="jm-workbench-card-title" id="jm-managed-jobs-title">
            我发布的职位
            <span className="jm-title-count">{jobsQuery.data?.total ?? 0}</span>
          </h2>
          <Link className="jm-workbench-intents-link" to="/intents">
            打开求职意向
            <ArrowUpRight size={15} strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>

        {jobsQuery.isLoading ? (
          <div className="jm-workbench-loading" aria-busy="true" aria-label="职位列表加载中">
            <Skeleton active title={{ width: '34%' }} paragraph={{ rows: 5 }} />
          </div>
        ) : jobsQuery.isError ? (
          <Alert
            className="jm-workbench-alert"
            style={{ margin: 20 }}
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
        ) : jobs.length === 0 ? (
          <div className="jm-empty-state jm-workbench-table-empty">
            <span className="jm-empty-icon" aria-hidden="true">
              <BriefcaseBusiness size={27} strokeWidth={1.8} />
            </span>
            <h3>暂未发布职位</h3>
            <p>点击上方的“发布职位”，让合适的候选人看见你的机会。</p>
          </div>
        ) : (
          <div className="jm-table-scroll">
            <table className="jm-workbench-table" aria-label="我发布的职位">
              <thead>
                <tr>
                  <th scope="col">职位名称</th>
                  <th scope="col">工作地点</th>
                  <th scope="col">招聘状态</th>
                  <th scope="col">推荐索引</th>
                  <th scope="col">操作</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => {
                  const open = job.status === 'open'
                  const closing = open
                  const changingStatus = statusMutation.isPending && statusMutation.variables?.id === job.id
                  return (
                    <tr key={job.id}>
                      <td>
                        {open ? (
                          <Link className="jm-table-job-title" to={`/jobs/${job.id}`}>
                            {job.title}
                          </Link>
                        ) : (
                          <span className="jm-table-job-title">{job.title}</span>
                        )}
                        <span className="jm-table-company">{job.company}</span>
                      </td>
                      <td>
                        <span className="jm-table-city">{job.city || '不限'}</span>
                      </td>
                      <td>
                        <span className="jm-workbench-status">
                          <span className={`jm-status-dot${open ? ' jm-status-dot--open' : ''}`} aria-hidden="true" />
                          {open ? '开放中' : '已关闭'}
                        </span>
                      </td>
                      <td>
                        {job.indexed ? (
                          <span className="jm-index-state jm-index-state--ready">
                            <CircleCheck size={16} strokeWidth={1.9} aria-hidden="true" />
                            当前模型向量索引已就绪
                          </span>
                        ) : (
                          <span className="jm-index-state jm-index-state--pending">
                            <TriangleAlert size={16} strokeWidth={1.9} aria-hidden="true" />
                            当前模型向量索引未生成
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="jm-table-actions">
                          <button type="button" className="jm-table-action" onClick={() => setModal({ job })}>
                            <Pencil size={15} strokeWidth={1.9} aria-hidden="true" />
                            编辑
                          </button>
                          <button
                            type="button"
                            className={`jm-table-action${closing ? ' jm-table-action--danger' : ''}`}
                            disabled={changingStatus}
                            aria-busy={changingStatus}
                            onClick={() =>
                              statusMutation.mutate({ id: job.id, status: closing ? 'closed' : 'open' })
                            }
                          >
                            {closing ? (
                              <Power size={15} strokeWidth={1.9} aria-hidden="true" />
                            ) : (
                              <RotateCcw size={15} strokeWidth={1.9} aria-hidden="true" />
                            )}
                            {changingStatus ? '处理中…' : closing ? '关闭职位' : '重新开放'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modal && <JobFormModal job={modal.job ?? undefined} onClose={() => setModal(null)} />}
    </div>
  )
}

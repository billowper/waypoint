import { useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { PRIORITIES_DESC, PRIORITY_LABEL, TASK_STATUSES, TASK_STATUS_LABEL, type Task, type TaskStatus } from '@shared/types'
import { useEffect } from 'react'
import { isForClaude } from '@shared/types'
import { claudeOn, useStore } from '../store'
import { showMenu, taskMenu } from '../menus'
import {
  DUE_FILTERS,
  DUE_FILTER_LABEL,
  NO_FILTERS,
  activeCount,
  labelsOf,
  liveFilters,
  milestoneOptions,
  matcher,
  parseFilters,
  toggled,
  type DueFilter,
  type TaskFilters
} from './taskFilter'

/** Pixels the pointer must move before a press on a card becomes a drag */
const DRAG_THRESHOLD = 5

interface Drag {
  task: Task
  /** Top-left of the floating card, following the pointer */
  x: number
  y: number
  width: number
}

function CardBody({ t }: { t: Task }) {
  return (
    <>
      <div className="task-title">{t.title}</div>
      <div className="task-meta">
        <span className="task-id">{t.id}</span>
        {t.priority !== 'medium' && <span className={`badge priority-${t.priority}`}>{PRIORITY_LABEL[t.priority]}</span>}
        {t.due && <span className={`due ${dueState(t)}`}>{formatDue(t.due)}</span>}
        {t.milestone && (
          <span className="task-milestone" title={`Milestone: ${t.milestone}`}>
            ◆ {t.milestone}
          </span>
        )}
        <Labels t={t} />
      </div>
    </>
  )
}

/** A task's labels as chips; the one that assigns it to Claude stands out */
function Labels({ t }: { t: Task }) {
  return (
    <>
      {isForClaude(t) && (
        <span className="label for-claude" title="Assigned to Claude">
          Claude
        </span>
      )}
      {t.labels
        .filter((l) => !isForClaude({ labels: [l] }))
        .map((l) => (
          <span key={l} className="label">
            {l}
          </span>
        ))}
    </>
  )
}
const PRIORITY_RANK: Record<Task['priority'], number> = { urgent: 0, high: 1, medium: 2, low: 3 }

const todayIso = () => new Date().toISOString().slice(0, 10)

/** "overdue" / "today" / "soon" (within 3 days) for colouring due dates */
export function dueState(t: Task): string {
  if (!t.due || t.status === 'done') return ''
  const today = todayIso()
  if (t.due < today) return 'overdue'
  if (t.due === today) return 'today'
  const soon = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
  return t.due <= soon ? 'soon' : ''
}

export function formatDue(due: string): string {
  if (!due) return ''
  const d = new Date(due + 'T00:00:00')
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

/** Default card order: most urgent first, then soonest due, then ID */
export const byUrgency = (a: Task, b: Task) =>
  PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
  (a.due || '9999').localeCompare(b.due || '9999') ||
  a.id.localeCompare(b.id, undefined, { numeric: true })

const SORT_KEYS = ['priority', 'due', 'id', 'title', 'status'] as const
type SortKey = (typeof SORT_KEYS)[number]
const SORT_LABEL: Record<SortKey, string> = { priority: 'Priority', due: 'Due date', id: 'ID', title: 'Title', status: 'Status' }
interface Sort {
  key: SortKey
  asc: boolean
}

/** One sort key; ascending means highest priority / soonest due / first status first */
const compareBy = (k: SortKey, a: Task, b: Task) =>
  k === 'priority'
    ? PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
    : k === 'status'
      ? TASK_STATUSES.indexOf(a.status) - TASK_STATUSES.indexOf(b.status)
      : k === 'due'
        ? (a.due || '9999').localeCompare(b.due || '9999')
        : a[k].localeCompare(b[k], undefined, { numeric: true, sensitivity: 'base' })

/** The chosen sort, with ties falling back to the default order */
const sorter = (s: Sort) => (a: Task, b: Task) => (s.asc ? 1 : -1) * compareBy(s.key, a, b) || byUrgency(a, b)

/** The sort is remembered per project; highest priority first until one is chosen */
function loadSort(slug: string): Sort {
  try {
    const s = JSON.parse(localStorage.getItem(`waypoint:boardSort:${slug}`) ?? 'null')
    if (s && SORT_KEYS.includes(s.key)) return { key: s.key, asc: s.asc !== false }
  } catch {
    /* ignore */
  }
  return { key: 'priority', asc: true }
}

/** The filters are remembered per project too, along with whether their row is showing */
function loadFilters(slug: string): { filters: TaskFilters; open: boolean } {
  try {
    const s = JSON.parse(localStorage.getItem(`waypoint:boardFilters:${slug}`) ?? 'null')
    const filters = parseFilters(s)
    return { filters, open: s?.open === true || activeCount(filters) > 0 }
  } catch {
    return { filters: NO_FILTERS, open: false }
  }
}

function loadMode(slug: string): 'board' | 'list' {
  try {
    return localStorage.getItem(`waypoint:boardMode:${slug}`) === 'list' ? 'list' : 'board'
  } catch {
    return 'board'
  }
}

export default function Board({ slug }: { slug: string }) {
  const { tasks, milestones, projects, openFile, openProject, openRoadmap, createTask, updateTask, archiveTasks } = useStore()
  const project = projects.find((p) => p.slug === slug)
  // The Archived chip swaps the board over to archived tasks (not remembered, like the Claude chip)
  const [showArchived, setShowArchived] = useState(false)
  const ofProject = tasks.filter((t) => t.project === slug)
  const archivedCount = ofProject.filter((t) => t.archived).length
  const viewingArchived = showArchived && archivedCount > 0
  const mine = ofProject.filter((t) => !!t.archived === viewingArchived)
  const [mode, setMode] = useState<'board' | 'list'>(() => loadMode(slug))
  const [filter, setFilter] = useState('')
  const [dropOn, setDropOn] = useState<TaskStatus | null>(null)
  const [adding, setAdding] = useState<TaskStatus | null>(null)
  const [draft, setDraft] = useState('')
  const [sort, setSortState] = useState<Sort>(() => loadSort(slug))
  const setSort = (next: Sort) => {
    setSortState(next)
    try {
      localStorage.setItem(`waypoint:boardSort:${slug}`, JSON.stringify(next))
    } catch {
      /* ignore */
    }
  }

  // Assigning tasks to Claude: offered when the project is set up for Claude Code (or some task already is assigned)
  const canAssign = useStore((s) => claudeOn(s, slug))
  const refreshClaude = useStore((s) => s.refreshClaude)
  useEffect(() => void refreshClaude(), [slug, refreshClaude])
  const [onlyClaude, setOnlyClaude] = useState(false)
  const forClaude = mine.filter(isForClaude)
  const claudeFilter = canAssign || forClaude.length > 0
  const pool = onlyClaude && claudeFilter ? forClaude : mine

  const [saved, setSaved] = useState(() => loadFilters(slug))
  const saveFilters = (next: { filters: TaskFilters; open: boolean }) => {
    setSaved(next)
    try {
      localStorage.setItem(`waypoint:boardFilters:${slug}`, JSON.stringify({ ...next.filters, open: next.open }))
    } catch {
      /* ignore */
    }
  }
  const labels = labelsOf(mine)
  const projectMilestones = milestones.filter((m) => m.project === slug)
  const milestoneChoices = milestoneOptions(mine, projectMilestones)
  const filters = liveFilters(saved.filters, mine, projectMilestones)
  const setFilters = (patch: Partial<TaskFilters>) => saveFilters({ ...saved, filters: { ...filters, ...patch } })
  const active = activeCount(filters)

  const q = filter.trim().toLowerCase()
  const matches = matcher(filters, todayIso())
  const shown = pool.filter(
    (t) => matches(t) && (!q || `${t.id} ${t.title} ${t.labels.join(' ')}`.toLowerCase().includes(q))
  )
  const narrowed = !!q || active > 0 || pool !== mine
  const clearAll = () => {
    setFilter('')
    setOnlyClaude(false)
    setShowArchived(false)
    saveFilters({ ...saved, filters: NO_FILTERS })
  }
  /** In board mode a status filter picks the columns */
  const columns = filters.status.length ? TASK_STATUSES.filter((s) => filters.status.includes(s)) : TASK_STATUSES

  const switchMode = (m: 'board' | 'list') => {
    setMode(m)
    try {
      localStorage.setItem(`waypoint:boardMode:${slug}`, m)
    } catch {
      /* ignore */
    }
  }

  const open = (t: Task) => (e: MouseEvent) => openFile(t.path, { newTab: e.ctrlKey })

  const add = async (status: TaskStatus) => {
    const title = draft.trim()
    setDraft('')
    setAdding(null)
    if (title) await createTask(slug, { title, status })
  }

  // Cards are dragged with pointer events rather than HTML drag-and-drop: the card follows the
  // pointer and lands on the column under it. Smoother, and no OS drag loop to get stuck in.
  const [drag, setDrag] = useState<Drag | null>(null)

  const columnAt = (x: number, y: number) =>
    (document.elementFromPoint(x, y)?.closest('[data-status]')?.getAttribute('data-status') as TaskStatus | null) ?? null

  const onCardPointerDown = (t: Task) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    const r = e.currentTarget.getBoundingClientRect()
    const start = { x: e.clientX, y: e.clientY }
    let started = false
    const move = (ev: globalThis.PointerEvent) => {
      if (!started && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_THRESHOLD) return
      started = true
      setDrag({ task: t, x: ev.clientX - (start.x - r.left), y: ev.clientY - (start.y - r.top), width: r.width })
      setDropOn(columnAt(ev.clientX, ev.clientY))
    }
    const up = (ev: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('keydown', cancel)
      if (!started) return // a plain click: onClick opens the task
      // Swallow the click that may follow this pointerup (only if it lands on the same card),
      // then stop swallowing, so the next real click still works
      suppressClick.current = true
      setTimeout(() => (suppressClick.current = false), 0)
      const target = columnAt(ev.clientX, ev.clientY)
      setDrag(null)
      setDropOn(null)
      if (target && target !== t.status) updateTask(t.path, { status: target })
    }
    const cancel = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return
      started = false
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('keydown', cancel)
      setDrag(null)
      setDropOn(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('keydown', cancel)
  }
  const suppressClick = useRef(false)

  if (!project) return <div className="board-page"><p className="empty">This project no longer exists.</p></div>

  const sorted = [...shown].sort(sorter(sort))
  const header = (key: SortKey, label: string) => (
    <th>
      <button onClick={() => setSort({ key, asc: sort.key === key ? !sort.asc : true })}>
        {label}
        {sort.key === key ? (sort.asc ? ' ▲' : ' ▼') : ''}
      </button>
    </th>
  )

  return (
    <div className="board-page">
      <header className="board-head">
        <button className="crumb-link" onClick={() => openProject(slug)}>
          {project.title}
        </button>
        <h1>Tasks</h1>
        <input className="board-filter" value={filter} placeholder="Filter…" onChange={(e) => setFilter(e.target.value)} />
        <button
          className={`filter-chip ${active ? 'on' : ''}`}
          aria-expanded={saved.open}
          title={saved.open ? 'Hide the filters (they stay on)' : 'Filter by status, priority, due date and label'}
          onClick={() => saveFilters({ ...saved, open: !saved.open })}
        >
          Filters {active > 0 && <span className="count">{active}</span>}
        </button>
        {claudeFilter && (
          <button
            className={`filter-chip ${onlyClaude ? 'on' : ''}`}
            aria-pressed={onlyClaude}
            title={onlyClaude ? 'Showing only tasks assigned to Claude. Click to show all' : 'Show only tasks assigned to Claude'}
            onClick={() => setOnlyClaude(!onlyClaude)}
          >
            Claude <span className="count">{forClaude.filter((t) => t.status !== 'done').length}</span>
          </button>
        )}
        {archivedCount > 0 && (
          <button
            className={`filter-chip ${viewingArchived ? 'on' : ''}`}
            aria-pressed={viewingArchived}
            title={viewingArchived ? 'Showing archived tasks. Click to go back to the board' : 'Show archived tasks'}
            onClick={() => setShowArchived(!viewingArchived)}
          >
            Archived <span className="count">{archivedCount}</span>
          </button>
        )}
        <label className="board-sort">
          Sort
          <select
            value={mode === 'board' && sort.key === 'status' ? 'priority' : sort.key}
            onChange={(e) => setSort({ key: e.target.value as SortKey, asc: true })}
          >
            {SORT_KEYS.filter((k) => mode === 'list' || k !== 'status').map((k) => (
              <option key={k} value={k}>
                {SORT_LABEL[k]}
              </option>
            ))}
          </select>
          <button
            title={sort.asc ? 'Ascending (highest priority, soonest due first). Click to reverse' : 'Descending. Click to reverse'}
            onClick={() => setSort({ ...sort, asc: !sort.asc })}
          >
            {sort.asc ? '▲' : '▼'}
          </button>
        </label>
        <div className="mode-switch">
          <button className={mode === 'board' ? 'on' : ''} onClick={() => switchMode('board')}>
            Board
          </button>
          <button className={mode === 'list' ? 'on' : ''} onClick={() => switchMode('list')}>
            List
          </button>
        </div>
        <button className="btn small primary" onClick={() => setAdding('todo')}>
          New task
        </button>
      </header>

      {saved.open && (
        <div className="board-filters">
          <div className="filter-group" role="group" aria-label="Status">
            <span>Status</span>
            {TASK_STATUSES.map((s) => (
              <button
                key={s}
                className={`filter-chip ${filters.status.includes(s) ? 'on' : ''}`}
                aria-pressed={filters.status.includes(s)}
                onClick={() => setFilters({ status: toggled(filters.status, s) })}
              >
                {TASK_STATUS_LABEL[s]}
              </button>
            ))}
          </div>
          <div className="filter-group" role="group" aria-label="Priority">
            <span>Priority</span>
            {PRIORITIES_DESC.map((p) => (
              <button
                key={p}
                className={`filter-chip ${filters.priority.includes(p) ? 'on' : ''}`}
                aria-pressed={filters.priority.includes(p)}
                onClick={() => setFilters({ priority: toggled(filters.priority, p) })}
              >
                {PRIORITY_LABEL[p]}
              </button>
            ))}
          </div>
          <label className="filter-group">
            <span>Due</span>
            <select
              className={filters.due ? 'on' : ''}
              value={filters.due}
              onChange={(e) => setFilters({ due: e.target.value as DueFilter })}
            >
              {DUE_FILTERS.map((d) => (
                <option key={d} value={d}>
                  {DUE_FILTER_LABEL[d]}
                </option>
              ))}
            </select>
          </label>
          {labels.length > 0 && (
            <div className="filter-group" role="group" aria-label="Labels">
              <span>Labels</span>
              {labels.map((l) => (
                <button
                  key={l}
                  className={`filter-chip ${filters.labels.includes(l) ? 'on' : ''}`}
                  aria-pressed={filters.labels.includes(l)}
                  onClick={() => setFilters({ labels: toggled(filters.labels, l) })}
                >
                  {l}
                </button>
              ))}
            </div>
          )}
          {milestoneChoices.length > 0 && (
            <div className="filter-group" role="group" aria-label="Milestones">
              <button className="filter-label-link" title="Open the roadmap" onClick={() => openRoadmap(slug)}>
                Milestone
              </button>
              {milestoneChoices.map((m) => (
                <button
                  key={m.key || '(none)'}
                  className={`filter-chip ${filters.milestones.includes(m.key) ? 'on' : ''}`}
                  aria-pressed={filters.milestones.includes(m.key)}
                  onClick={() => setFilters({ milestones: toggled(filters.milestones, m.key) })}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
          {narrowed && (
            <div className="filter-group">
              <span>
                {shown.length} of {mine.length}
              </span>
              <button className="btn small" onClick={clearAll}>
                Clear
              </button>
            </div>
          )}
        </div>
      )}

      {mode === 'board' ? (
        <div className="columns" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(200px, 1fr))` }}>
          {columns.map((status) => {
            const cards = shown.filter((t) => t.status === status).sort(sorter(sort))
            return (
              <section
                key={status}
                data-status={status}
                className={`column ${drag && dropOn === status && drag.task.status !== status ? 'drop-target' : ''}`}
              >
                <h2>
                  {TASK_STATUS_LABEL[status]} <span className="count">{cards.length}</span>
                  {status === 'done' && !viewingArchived && cards.length > 0 && (
                    <button
                      className="col-action"
                      title={`Archive the ${cards.length} task${cards.length > 1 ? 's' : ''} shown in Done`}
                      onClick={() => archiveTasks(cards.map((t) => t.path), true)}
                    >
                      Archive all
                    </button>
                  )}
                </h2>
                {cards.map((t) => (
                  <article
                    key={t.path}
                    className={`task-card priority-${t.priority} ${t.archived ? 'archived' : ''} ${drag?.task.path === t.path ? 'dragging' : ''}`}
                    onPointerDown={onCardPointerDown(t)}
                    onContextMenu={(e) => showMenu(e, taskMenu(t))}
                    onClick={(e) => {
                      if (suppressClick.current) return void (suppressClick.current = false)
                      open(t)(e)
                    }}
                    title="Click to open · drag to another column"
                  >
                    <CardBody t={t} />
                  </article>
                ))}
                {viewingArchived ? null : adding === status ? (
                  <input
                    className="quick-add"
                    autoFocus
                    value={draft}
                    placeholder="Task title, Enter to add"
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') add(status)
                      else if (e.key === 'Escape') setAdding(null)
                    }}
                    onBlur={() => add(status)}
                  />
                ) : (
                  <button className="add-card" onClick={() => setAdding(status)}>
                    + Add task
                  </button>
                )}
              </section>
            )
          })}
        </div>
      ) : (
        <>
          {adding && (
            <input
              className="quick-add list-add"
              autoFocus
              value={draft}
              placeholder="Task title, Enter to add"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') add(adding)
                else if (e.key === 'Escape') setAdding(null)
              }}
              onBlur={() => add(adding)}
            />
          )}
          <table className="task-table">
            <thead>
              <tr>
                {header('id', 'ID')}
                {header('title', 'Title')}
                {header('status', 'Status')}
                {header('priority', 'Priority')}
                {header('due', 'Due')}
                <th>Labels</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((t) => (
                <tr key={t.path}>
                  <td className="task-id">{t.id}</td>
                  <td>
                    <button className="row-title" onClick={open(t)} onContextMenu={(e) => showMenu(e, taskMenu(t))}>
                      {t.title}
                    </button>
                  </td>
                  <td>
                    <select value={t.status} onChange={(e) => updateTask(t.path, { status: e.target.value as TaskStatus })}>
                      {TASK_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {TASK_STATUS_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      value={t.priority}
                      onChange={(e) => updateTask(t.path, { priority: e.target.value as Task['priority'] })}
                    >
                      {PRIORITIES_DESC.map((p) => (
                        <option key={p} value={p}>
                          {PRIORITY_LABEL[p]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={`due ${dueState(t)}`}>{formatDue(t.due)}</td>
                  <td>
                    <div className="task-meta">
                      {t.milestone && <span className="task-milestone">◆ {t.milestone}</span>}
                      <Labels t={t} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {sorted.length === 0 && (
            <p className="empty">No {viewingArchived ? 'archived ' : ''}tasks{narrowed ? ' match the filter' : viewingArchived ? '' : ' yet'}.</p>
          )}
        </>
      )}
      {drag && (
        <article
          className={`task-card priority-${drag.task.priority} floating`}
          style={{ left: drag.x, top: drag.y, width: drag.width }}
        >
          <CardBody t={drag.task} />
        </article>
      )}
    </div>
  )
}

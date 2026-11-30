import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  MILESTONE_STATUSES,
  MILESTONE_STATUS_LABEL,
  TASK_STATUS_LABEL,
  type Milestone,
  type MilestoneStatus,
  type Task
} from '@shared/types'
import { useStore, type MenuItem } from '../store'
import { noteMenu, showMenu, taskMenu } from '../menus'

// A project's roadmap: its milestones (projects/<slug>/milestones/*.md, src/main/milestones.ts) on a timeline by month,
// with progress from the tasks that name them (`milestone:`). Undated milestones sit in "Someday" below.

const PX_PER_DAY = 5
const CARD_W = 210
const CARD_H = 84
const LANE_GAP = 10
const AXIS_H = 30
const DAY = 86400000

const todayIso = () => new Date().toISOString().slice(0, 10)
const dayNum = (iso: string) => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY)
const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function formatTarget(iso: string): string {
  if (!iso) return 'No date'
  const d = new Date(iso + 'T00:00:00')
  const thisYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(thisYear ? {} : { year: 'numeric' }) })
}

export const overdue = (m: Milestone) => !!m.target && m.status !== 'done' && m.target < todayIso()

const showDoneKey = (slug: string) => `waypoint:roadmapDone:${slug}`
function readShowDone(slug: string): boolean {
  try {
    return localStorage.getItem(showDoneKey(slug)) === '1'
  } catch {
    return false
  }
}

export interface Progress {
  done: number
  total: number
}

/** Right-click on a milestone: the note's own items, then its status */
function milestoneMenu(m: Milestone): MenuItem[] {
  const s = useStore.getState()
  return [
    ...noteMenu(m.path),
    'separator',
    ...MILESTONE_STATUSES.filter((st) => st !== m.status).map((st) => ({
      label: `Mark ${MILESTONE_STATUS_LABEL[st].toLowerCase()}`,
      run: () => s.updateMilestone(m.path, { status: st })
    }))
  ]
}

export function ProgressBar({ p }: { p: Progress }) {
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0
  return (
    <div className="roadmap-progress" title={p.total ? `${p.done} of ${p.total} tasks done` : 'No tasks yet'}>
      <div className="roadmap-bar">
        <div style={{ width: `${pct}%` }} />
      </div>
      <span>{p.total ? `${p.done}/${p.total}` : '–'}</span>
    </div>
  )
}

function MilestoneCard({
  m,
  p,
  selected,
  onSelect,
  style
}: {
  m: Milestone
  p: Progress
  selected: boolean
  onSelect: () => void
  style?: React.CSSProperties
}) {
  return (
    <button
      className={`roadmap-card status-${m.status} ${overdue(m) ? 'overdue' : ''} ${selected ? 'selected' : ''}`}
      style={style}
      onClick={onSelect}
      onDoubleClick={() => useStore.getState().openFile(m.path)}
      onContextMenu={(e) => showMenu(e, milestoneMenu(m))}
      title={`${m.name}\n${formatTarget(m.target)} · ${MILESTONE_STATUS_LABEL[m.status]}\nDouble-click to open the note`}
    >
      <span className="roadmap-card-name">{m.name}</span>
      <span className="roadmap-card-meta">
        <span className="roadmap-date">{formatTarget(m.target)}</span>
        <span className={`roadmap-status status-${m.status}`}>{overdue(m) ? 'Overdue' : MILESTONE_STATUS_LABEL[m.status]}</span>
      </span>
      <ProgressBar p={p} />
    </button>
  )
}

/** The selected milestone: its settings and its tasks, with a box to add one */
function Detail({ m, tasks, onClose }: { m: Milestone; tasks: Task[]; onClose: () => void }) {
  const openFile = useStore((s) => s.openFile)
  const updateMilestone = useStore((s) => s.updateMilestone)
  const createTask = useStore((s) => s.createTask)
  const [title, setTitle] = useState('')
  const order = (t: Task) => ['doing', 'todo', 'backlog', 'done'].indexOf(t.status)
  const sorted = [...tasks].sort((a, b) => order(a) - order(b) || a.id.localeCompare(b.id, undefined, { numeric: true }))

  const add = async () => {
    const t = title.trim()
    if (!t) return
    setTitle('')
    await createTask(m.project, { title: t, milestone: m.name })
  }

  const box = useRef<HTMLElement>(null)
  // Picking a milestone brings its panel into view (it sits under the timeline)
  useEffect(() => {
    // (newer Chromium returns a promise from scrollIntoView: it mustn't become the effect's cleanup)
    void box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [m.path])

  return (
    <section className="roadmap-detail" ref={box}>
      <header>
        <button className="roadmap-detail-name" title="Open the milestone's note" onClick={(e) => openFile(m.path, { newTab: e.ctrlKey })}>
          {m.name}
        </button>
        <select value={m.status} onChange={(e) => updateMilestone(m.path, { status: e.target.value as MilestoneStatus })}>
          {MILESTONE_STATUSES.map((st) => (
            <option key={st} value={st}>
              {MILESTONE_STATUS_LABEL[st]}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={m.target}
          title="Target date (empty = Someday)"
          onChange={(e) => updateMilestone(m.path, { target: e.target.value })}
        />
        <button className="btn small" title="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      <ul className="roadmap-tasks">
        {sorted.map((t) => (
          <li
            key={t.path}
            className={`status-${t.status} ${t.archived ? 'archived' : ''}`}
            onClick={(e) => openFile(t.path, { newTab: e.ctrlKey })}
            onContextMenu={(e) => showMenu(e, taskMenu(t))}
          >
            <span className={`roadmap-task-status status-${t.status}`}>{TASK_STATUS_LABEL[t.status]}</span>
            <span className="roadmap-task-id">{t.id}</span>
            <span className="roadmap-task-title">{t.title}</span>
          </li>
        ))}
        {!sorted.length && <li className="roadmap-none">No tasks in this milestone yet.</li>}
      </ul>
      <input
        className="quick-add"
        value={title}
        placeholder="Add a task to this milestone…"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void add()
          if (e.key === 'Escape') setTitle('')
        }}
      />
    </section>
  )
}

/** Done and total tasks naming each milestone */
export function progressOf(m: Milestone, tasks: Task[]): Progress {
  const ts = tasks.filter((t) => t.project === m.project && sameName(t.milestone, m.name))
  return { done: ts.filter((t) => t.status === 'done').length, total: ts.length }
}

/** Not done, soonest target first, undated last */
export const upcoming = (ms: Milestone[]) =>
  ms
    .filter((m) => m.status !== 'done')
    .sort((a, b) => (a.target || '9999').localeCompare(b.target || '9999') || a.name.localeCompare(b.name))

export default function Roadmap({ slug }: { slug: string }) {
  const project = useStore((s) => s.projects.find((p) => p.slug === slug))
  const allMilestones = useStore((s) => s.milestones)
  const allTasks = useStore((s) => s.tasks)
  const openProject = useStore((s) => s.openProject)
  const openBoard = useStore((s) => s.openBoard)
  const createMilestone = useStore((s) => s.createMilestone)
  const [showDone, setShowDone] = useState(() => readShowDone(slug))
  const [selected, setSelected] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [newTarget, setNewTarget] = useState('')
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      localStorage.setItem(showDoneKey(slug), showDone ? '1' : '0')
    } catch {
      /* not remembered */
    }
  }, [slug, showDone])

  const milestones = useMemo(() => allMilestones.filter((m) => m.project === slug), [allMilestones, slug])
  const tasks = useMemo(() => allTasks.filter((t) => t.project === slug), [allTasks, slug])
  const tasksOf = (m: Milestone) => tasks.filter((t) => sameName(t.milestone, m.name))
  const progress = (m: Milestone): Progress => {
    const ts = tasksOf(m)
    return { done: ts.filter((t) => t.status === 'done').length, total: ts.length }
  }

  const shown = milestones.filter((m) => showDone || m.status !== 'done')
  const dated = shown.filter((m) => m.target).sort((a, b) => a.target.localeCompare(b.target) || a.name.localeCompare(b.name))
  const someday = shown.filter((m) => !m.target).sort((a, b) => a.name.localeCompare(b.name))
  const hiddenDone = milestones.length - shown.length
  // Tasks naming a milestone that has no note (typed by hand, or the note was deleted)
  const missing = [...new Set(tasks.filter((t) => t.milestone && !milestones.some((m) => sameName(m.name, t.milestone))).map((t) => t.milestone))]

  // The timeline runs from the start of the month of the earliest date (or today) to a month past the last
  const today = dayNum(todayIso())
  const layout = useMemo(() => {
    const days = [today, ...dated.map((m) => dayNum(m.target))]
    const first = new Date(Math.min(...days) * DAY)
    const last = new Date(Math.max(...days) * DAY)
    const start = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1) / DAY
    const end = Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 2, 1) / DAY
    const months: { x: number; label: string }[] = []
    for (let d = new Date(start * DAY); d.getTime() / DAY < end; d.setUTCMonth(d.getUTCMonth() + 1)) {
      const label = d.toLocaleDateString(undefined, {
        month: 'short',
        timeZone: 'UTC',
        ...(d.getUTCMonth() === 0 || months.length === 0 ? { year: 'numeric' } : {})
      })
      months.push({ x: (d.getTime() / DAY - start) * PX_PER_DAY, label })
    }
    // Each card starts at its date; a card goes in the first lane where it doesn't overlap the one before
    const laneEnds: number[] = []
    const cards = dated.map((m) => {
      const x = (dayNum(m.target) - start) * PX_PER_DAY
      let lane = laneEnds.findIndex((endX) => endX + LANE_GAP <= x)
      if (lane < 0) lane = laneEnds.length
      laneEnds[lane] = x + CARD_W
      return { m, x, lane }
    })
    const width = Math.max((end - start) * PX_PER_DAY, ...cards.map((c) => c.x + CARD_W + 24))
    const height = AXIS_H + Math.max(1, laneEnds.length) * (CARD_H + LANE_GAP) + 8
    return { start, months, cards, width, height, todayX: (today - start) * PX_PER_DAY }
  }, [dated, today])

  // Open on today, a little in from the left
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = Math.max(0, layout.todayX - 60)
    // only when the roadmap opens or its start moves
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, layout.start])

  if (!project) return <div className="board-page">This project no longer exists.</div>

  const sel = milestones.find((m) => m.path === selected) ?? null

  const add = async () => {
    const name = newName.trim()
    if (!name) return
    const path = await createMilestone(slug, name, { target: newTarget })
    if (path) {
      setNewName('')
      setNewTarget('')
      setSelected(path)
    }
  }

  return (
    <div className="board-page roadmap-page">
      <header className="board-head roadmap-head">
        <button className="crumb-link" onClick={() => openProject(slug)}>
          {project.title}
        </button>
        <h1>Roadmap</h1>
        <button
          className={`filter-chip ${showDone ? 'on' : ''}`}
          title="Show milestones marked done"
          onClick={() => setShowDone((v) => !v)}
        >
          Show done{hiddenDone > 0 && !showDone ? <span className="count">{hiddenDone}</span> : null}
        </button>
        <button className="btn small" onClick={() => openBoard(slug)}>
          Task board
        </button>
        <span className="roadmap-new">
          <input
            className="board-filter"
            value={newName}
            placeholder="New milestone…"
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void add()
              if (e.key === 'Escape') setNewName('')
            }}
          />
          <input type="date" value={newTarget} title="Target date (optional)" onChange={(e) => setNewTarget(e.target.value)} />
          <button className="btn small" disabled={!newName.trim()} onClick={() => void add()}>
            Add
          </button>
        </span>
      </header>

      <div className="roadmap-scroll">
        {!milestones.length && (
          <p className="roadmap-empty">
            No milestones yet. Add one above: each is a note in <code>milestones/</code>, and tasks join it from the bar above a
            task or its right-click menu.
          </p>
        )}

        {missing.length > 0 && (
          <div className="gallery-warning">
            Some tasks name a milestone that has no note:{' '}
            {missing.map((name, i) => (
              <span key={name}>
                {i > 0 && ', '}
                <button className="link-btn" title="Make this milestone" onClick={() => void createMilestone(slug, name)}>
                  {name}
                </button>
              </span>
            ))}
          </div>
        )}

        {dated.length > 0 && (
          <div className="roadmap-timeline" ref={scroller}>
            <div className="roadmap-canvas" style={{ width: layout.width, height: layout.height }}>
              {layout.months.map((mo) => (
                <div key={mo.x} className="roadmap-month" style={{ left: mo.x }}>
                  <span>{mo.label}</span>
                </div>
              ))}
              <div className="roadmap-today" style={{ left: layout.todayX }} title={`Today, ${formatTarget(isoOf(today))}`} />
              {layout.cards.map(({ m, x, lane }) => (
                <MilestoneCard
                  key={m.path}
                  m={m}
                  p={progress(m)}
                  selected={m.path === selected}
                  onSelect={() => setSelected(m.path === selected ? null : m.path)}
                  style={{ left: x, top: AXIS_H + lane * (CARD_H + LANE_GAP), width: CARD_W, height: CARD_H }}
                />
              ))}
            </div>
          </div>
        )}

        {someday.length > 0 && (
          <section className="roadmap-someday">
            <h2>Someday</h2>
            <div className="roadmap-someday-cards">
              {someday.map((m) => (
                <MilestoneCard
                  key={m.path}
                  m={m}
                  p={progress(m)}
                  selected={m.path === selected}
                  onSelect={() => setSelected(m.path === selected ? null : m.path)}
                  style={{ width: CARD_W, height: CARD_H }}
                />
              ))}
            </div>
          </section>
        )}

        {sel && <Detail m={sel} tasks={tasksOf(sel)} onClose={() => setSelected(null)} />}
      </div>
    </div>
  )
}

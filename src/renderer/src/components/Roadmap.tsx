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

// Zoom is pixels per day: the buttons pick a preset, Ctrl+wheel goes in between. Remembered per project.
const ZOOMS = [
  { label: 'Weeks', ppd: 16 },
  { label: 'Months', ppd: 5 },
  { label: 'Quarters', ppd: 2 },
  { label: 'Years', ppd: 0.7 }
]
const MIN_PPD = 0.5
const MAX_PPD = 30
const clampPpd = (n: number) => Math.min(MAX_PPD, Math.max(MIN_PPD, n))
const zoomKey = (slug: string) => `waypoint:roadmapZoom:${slug}`
function readZoom(slug: string): number {
  try {
    const n = Number(localStorage.getItem(zoomKey(slug)))
    return n ? clampPpd(n) : 5
  } catch {
    return 5
  }
}

/** A card being dragged: where it was grabbed (inside the card) and where the pointer is now */
interface Drag {
  m: Milestone
  grabX: number
  grabY: number
  x0: number
  y0: number
  x: number
  y: number
  moved: boolean
}
type Drop = { kind: 'date'; iso: string; x: number } | { kind: 'someday' } | { kind: 'none' }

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
    })),
    'separator',
    { label: 'Delete', danger: true, run: () => s.remove(m.path) }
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
  onPointerDown,
  dateText,
  extraClass = '',
  style
}: {
  m: Milestone
  p: Progress
  selected: boolean
  onSelect?: () => void
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void
  /** Shown in place of the target date (the date a dragged card would get) */
  dateText?: string
  extraClass?: string
  style?: React.CSSProperties
}) {
  return (
    <button
      className={`roadmap-card status-${m.status} ${overdue(m) ? 'overdue' : ''} ${selected ? 'selected' : ''} ${extraClass}`}
      style={style}
      onClick={onSelect}
      onPointerDown={onPointerDown}
      onDoubleClick={() => useStore.getState().openFile(m.path)}
      onContextMenu={(e) => showMenu(e, milestoneMenu(m))}
      title={`${m.name}\n${formatTarget(m.target)} · ${MILESTONE_STATUS_LABEL[m.status]}\nDrag to change its date · double-click to open the note`}
    >
      <span className="roadmap-card-name">{m.name}</span>
      <span className="roadmap-card-meta">
        <span className="roadmap-date">{dateText ?? formatTarget(m.target)}</span>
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
  const [ppd, setPpd] = useState(() => readZoom(slug))
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const justDragged = useRef(false)
  const scroller = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const somedayBox = useRef<HTMLElement>(null)
  // The day to keep in place when the zoom changes, and where it sits in the view
  const zoomAnchor = useRef<{ day: number; offset: number } | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(showDoneKey(slug), showDone ? '1' : '0')
    } catch {
      /* not remembered */
    }
  }, [slug, showDone])

  useEffect(() => {
    try {
      localStorage.setItem(zoomKey(slug), String(ppd))
    } catch {
      /* not remembered */
    }
  }, [slug, ppd])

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

  // The timeline runs from a month before the earliest date (or today) to a few months past the last, leaving room to drag
  const today = dayNum(todayIso())
  const layout = useMemo(() => {
    const days = [today, ...dated.map((m) => dayNum(m.target))]
    const first = new Date(Math.min(...days) * DAY)
    const last = new Date(Math.max(...days) * DAY)
    const start = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() - 1, 1) / DAY
    const end = Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 4, 1) / DAY
    // Month lines; when months get narrow only quarters, then only years, keep a label
    const monthW = 30.4 * ppd
    const every = monthW >= 44 ? 1 : monthW * 3 >= 44 ? 3 : 12
    const months: { x: number; label: string; minor: boolean }[] = []
    for (let d = new Date(start * DAY); d.getTime() / DAY < end; d.setUTCMonth(d.getUTCMonth() + 1)) {
      const labelled = d.getUTCMonth() % every === 0
      const label = !labelled
        ? ''
        : every === 12
          ? String(d.getUTCFullYear())
          : d.toLocaleDateString(undefined, {
              month: 'short',
              timeZone: 'UTC',
              ...(d.getUTCMonth() === 0 || !months.some((x) => x.label) ? { year: 'numeric' } : {})
            })
      months.push({ x: (d.getTime() / DAY - start) * ppd, label, minor: !labelled })
    }
    // Close in, a faint line each Monday with its date
    const weeks: { x: number; label: string }[] = []
    if (ppd >= 10) {
      for (let n = start; n < end; n++) {
        const d = new Date(n * DAY)
        if (d.getUTCDay() !== 1) continue
        const x = (n - start) * ppd
        // no number where it would run into a month's label
        const clash = months.some((mo) => mo.label && x > mo.x - 26 && x < mo.x + 8 * mo.label.length + 20)
        weeks.push({ x, label: clash ? '' : String(d.getUTCDate()) })
      }
    }
    // Each card starts at its date; a card goes in the first lane where it doesn't overlap the one before
    const laneEnds: number[] = []
    const cards = dated.map((m) => {
      const x = (dayNum(m.target) - start) * ppd
      let lane = laneEnds.findIndex((endX) => endX + LANE_GAP <= x)
      if (lane < 0) lane = laneEnds.length
      laneEnds[lane] = x + CARD_W
      return { m, x, lane }
    })
    const width = Math.max((end - start) * ppd, ...cards.map((c) => c.x + CARD_W + 24))
    const height = AXIS_H + Math.max(1, laneEnds.length) * (CARD_H + LANE_GAP) + 8
    return { start, months, weeks, cards, width, height, todayX: (today - start) * ppd }
  }, [dated, today, ppd])

  // Open on today, a little in from the left
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = Math.max(0, layout.todayX - 60)
    // only when the roadmap opens or its start moves
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, layout.start])

  // After a zoom, put the anchored day back where it was
  useLayoutEffect(() => {
    const a = zoomAnchor.current
    if (a && scroller.current) scroller.current.scrollLeft = (a.day - layout.start) * ppd - a.offset
    zoomAnchor.current = null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ppd])

  /** Change the zoom, keeping the day at `offset` px into the view (default: the middle) where it is */
  const zoomTo = (next: number, offset?: number) => {
    next = clampPpd(next)
    const sc = scroller.current
    if (sc && next !== ppd) {
      // The buttons zoom around today when it's in view, otherwise around the middle
      const todayOff = layout.todayX - sc.scrollLeft
      const off = offset ?? (todayOff >= 0 && todayOff <= sc.clientWidth ? todayOff : sc.clientWidth / 2)
      zoomAnchor.current = { day: layout.start + (sc.scrollLeft + off) / ppd, offset: off }
    }
    setPpd(next)
  }
  const zoomRef = useRef(zoomTo)
  zoomRef.current = zoomTo

  const ppdNow = useRef(ppd)
  ppdNow.current = ppd

  // Ctrl+wheel zooms around the pointer (a non-passive listener, so the page itself doesn't zoom)
  const hasTimeline = shown.length > 0
  useEffect(() => {
    const sc = scroller.current
    if (!sc) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      zoomRef.current(ppdNow.current * Math.pow(1.0015, -e.deltaY), e.clientX - sc.getBoundingClientRect().left)
    }
    sc.addEventListener('wheel', onWheel, { passive: false })
    return () => sc.removeEventListener('wheel', onWheel)
  }, [hasTimeline])

  // ---- Dragging a card: its left edge is its date. Drop on the timeline to set the date, on Someday to clear it.
  const dropOf = (d: Drag): Drop => {
    const sd = somedayBox.current?.getBoundingClientRect()
    if (sd && d.x >= sd.left && d.x <= sd.right && d.y >= sd.top && d.y <= sd.bottom) return { kind: 'someday' }
    const tl = scroller.current?.getBoundingClientRect()
    const cv = canvas.current?.getBoundingClientRect()
    if (!tl || !cv || d.y < tl.top - 20 || d.y > tl.bottom + 20) return { kind: 'none' }
    const day = layout.start + Math.round((d.x - d.grabX - cv.left) / ppd)
    return { kind: 'date', iso: isoOf(day), x: (day - layout.start) * ppd }
  }
  const dropFn = useRef(dropOf)
  dropFn.current = dropOf

  const startDrag = (e: React.PointerEvent<HTMLButtonElement>, m: Milestone) => {
    if (e.button !== 0) return
    const r = e.currentTarget.getBoundingClientRect()
    const d: Drag = { m, grabX: e.clientX - r.left, grabY: e.clientY - r.top, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false }
    dragRef.current = d
  }

  useEffect(() => {
    let raf = 0
    // Near either end of the timeline, keep scrolling while a card is held there
    const edgeScroll = () => {
      const d = dragRef.current
      const sc = scroller.current
      if (d?.moved && sc) {
        const r = sc.getBoundingClientRect()
        if (d.y >= r.top - 20 && d.y <= r.bottom + 20) {
          if (d.x < r.left + 40) sc.scrollLeft -= 12
          else if (d.x > r.right - 40) sc.scrollLeft += 12
        }
        setDrag({ ...d })
      }
      raf = requestAnimationFrame(edgeScroll)
    }
    const move = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      d.x = e.clientX
      d.y = e.clientY
      if (!d.moved && Math.hypot(d.x - d.x0, d.y - d.y0) > 4) {
        d.moved = true
        raf = requestAnimationFrame(edgeScroll)
      }
      if (d.moved) setDrag({ ...d })
    }
    const end = (commit: boolean) => {
      const d = dragRef.current
      dragRef.current = null
      cancelAnimationFrame(raf)
      if (!d?.moved) return
      setDrag(null)
      justDragged.current = true
      setTimeout(() => (justDragged.current = false), 0)
      if (!commit) return
      const drop = dropFn.current(d)
      const target = drop.kind === 'date' ? drop.iso : drop.kind === 'someday' ? '' : null
      if (target !== null && target !== d.m.target) void useStore.getState().updateMilestone(d.m.path, { target })
    }
    // After Escape the button is still down: letting go over a card mustn't count as a click on it
    let cancelled = false
    const up = () => {
      if (cancelled) {
        cancelled = false
        justDragged.current = true
        setTimeout(() => (justDragged.current = false), 0)
      }
      end(true)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragRef.current?.moved) {
        end(false)
        cancelled = true
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('keydown', key)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('keydown', key)
    }
  }, [])

  if (!project) return <div className="board-page">This project no longer exists.</div>

  const drop = drag ? dropOf(drag) : null
  const select = (path: string) => {
    if (justDragged.current) return
    setSelected(path === selected ? null : path)
  }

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
        {hasTimeline && (
          <span className="segmented roadmap-zoom" title="Zoom (or Ctrl+scroll over the timeline)">
            {ZOOMS.map((z) => (
              <button key={z.label} className={Math.abs(ppd - z.ppd) < 0.01 ? 'on' : ''} onClick={() => zoomTo(z.ppd)}>
                {z.label}
              </button>
            ))}
          </span>
        )}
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

        {hasTimeline && (
          <div className={`roadmap-timeline ${drop?.kind === 'date' ? 'drop' : ''}`} ref={scroller}>
            <div className="roadmap-canvas" ref={canvas} style={{ width: layout.width, height: layout.height }}>
              {layout.weeks.map((w) => (
                <div key={'w' + w.x} className="roadmap-week" style={{ left: w.x }}>
                  {w.label && <span>{w.label}</span>}
                </div>
              ))}
              {layout.months.map((mo) => (
                <div key={mo.x} className={`roadmap-month ${mo.minor ? 'minor' : ''}`} style={{ left: mo.x }}>
                  {mo.label && <span>{mo.label}</span>}
                </div>
              ))}
              <div className="roadmap-today" style={{ left: layout.todayX }} title={`Today, ${formatTarget(isoOf(today))}`} />
              {drop?.kind === 'date' && (
                <div className="roadmap-drop-line" style={{ left: drop.x }}>
                  <span>{formatTarget(drop.iso)}</span>
                </div>
              )}
              {layout.cards.map(({ m, x, lane }) => (
                <MilestoneCard
                  key={m.path}
                  m={m}
                  p={progress(m)}
                  selected={m.path === selected}
                  onSelect={() => select(m.path)}
                  onPointerDown={(e) => startDrag(e, m)}
                  extraClass={drag?.m.path === m.path ? 'dragging' : ''}
                  style={{ left: x, top: AXIS_H + lane * (CARD_H + LANE_GAP), width: CARD_W, height: CARD_H }}
                />
              ))}
              {!dated.length && !drag && <div className="roadmap-hint">Drag a milestone up here to give it a date.</div>}
            </div>
          </div>
        )}

        {(someday.length > 0 || (drag && drag.m.target)) && (
          <section className={`roadmap-someday ${drop?.kind === 'someday' ? 'drop' : ''}`} ref={somedayBox}>
            <h2>Someday</h2>
            <div className="roadmap-someday-cards">
              {someday.map((m) => (
                <MilestoneCard
                  key={m.path}
                  m={m}
                  p={progress(m)}
                  selected={m.path === selected}
                  onSelect={() => select(m.path)}
                  onPointerDown={(e) => startDrag(e, m)}
                  extraClass={drag?.m.path === m.path ? 'dragging' : ''}
                  style={{ width: CARD_W, height: CARD_H }}
                />
              ))}
              {drag && drag.m.target && <div className="roadmap-someday-drop">Drop here for no date</div>}
            </div>
          </section>
        )}

        {drag && (
          <MilestoneCard
            m={drag.m}
            p={progress(drag.m)}
            selected={false}
            extraClass="ghost"
            dateText={drop?.kind === 'date' ? formatTarget(drop.iso) : drop?.kind === 'someday' ? 'No date' : formatTarget(drag.m.target)}
            style={{ left: drag.x - drag.grabX, top: drag.y - drag.grabY, width: CARD_W, height: CARD_H }}
          />
        )}

        {sel && <Detail m={sel} tasks={tasksOf(sel)} onClose={() => setSelected(null)} />}
      </div>
    </div>
  )
}

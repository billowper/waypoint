import type { Vault } from './vault'
import { isTaskPath, listTasks, readTask } from './tasks'
import { readChanges } from './claudeLog'
import { TASK_STATUS_LABEL, type AppCommand, type ChangeEvent, type TaskStatus } from '@shared/types'

/**
 * Notifications for tasks made or moved to another status anywhere but Waypoint's own UI: Claude (the connector),
 * plugins, hand edits, a git pull. Keeps a snapshot of every task's status, compared after each batch of file changes.
 * The UI's own writes are marked with `own()` just before they happen, and skipped. No Electron here.
 */

/** How long after the UI writes a task its file changes count as the UI's own */
const OWN_MS = 5000
/** Changes are gathered for this long, so a pull that makes 20 tasks is one notification */
const SETTLE_MS = 1500
/** A task that disappears and turns up at another path this soon after was moved, not created */
const MOVED_MS = 10_000

interface Seen {
  id: string
  status: TaskStatus
}

export interface TaskChange {
  path: string
  id: string
  title: string
  project: string
  /** Set for a status change; absent for a new task */
  from?: TaskStatus
  to: TaskStatus
  /** "Claude", a plugin's name, or '' (a file edit or git pull) */
  by: string
}

export interface TaskWatchDeps {
  vault(): Vault | null
  enabled(): boolean
  /** A plugin's display name from its id */
  pluginName(id: string): string
  show(title: string, body: string, open: AppCommand): void
}

export function createTaskWatch(deps: TaskWatchDeps) {
  let snapshot = new Map<string, Seen>()
  let primedFor: Vault | null = null
  const ownUntil = new Map<string, number>()
  /** id → when its file went away */
  const gone = new Map<string, number>()
  let pending = new Set<string>()
  let timer: NodeJS.Timeout | null = null

  /** Read every task's status (on opening a vault), so only later changes notify */
  async function prime(v: Vault | null) {
    snapshot = new Map()
    primedFor = v
    pending = new Set()
    if (!v) return
    for (const t of await listTasks(v).catch(() => [])) snapshot.set(t.path, { id: t.id, status: t.status })
  }

  /** The UI is about to write these task files */
  function own(...rels: string[]) {
    const until = Date.now() + OWN_MS
    for (const r of rels) if (isTaskPath(r)) ownUntil.set(r, until)
  }

  function changed(events: ChangeEvent[]) {
    for (const e of events) if (isTaskPath(e.path)) pending.add(e.path)
    if (pending.size && !timer) timer = setTimeout(() => void flush().catch((err) => console.error('[task notifications]', err)), SETTLE_MS)
  }

  async function flush() {
    timer = null
    const v = deps.vault()
    const paths = [...pending]
    pending = new Set()
    if (!v || v !== primedFor) return
    const now = Date.now()
    const found: Omit<TaskChange, 'by'>[] = []
    for (const path of paths) {
      const before = snapshot.get(path)
      const task = await readTask(v, path).catch(() => null)
      if (!task) {
        if (before) gone.set(before.id, now)
        snapshot.delete(path)
        continue
      }
      snapshot.set(path, { id: task.id, status: task.status })
      const mine = (ownUntil.get(path) ?? 0) > now
      if (mine) continue
      if (!before) {
        const movedHere = (gone.get(task.id) ?? 0) > now - MOVED_MS
        if (movedHere) continue
        found.push({ path, id: task.id, title: task.title, project: task.project, to: task.status })
      } else if (before.status !== task.status) {
        found.push({ path, id: task.id, title: task.title, project: task.project, from: before.status, to: task.status })
      }
    }
    for (const [p, until] of ownUntil) if (until <= now) ownUntil.delete(p)
    for (const [id, at] of gone) if (at <= now - MOVED_MS) gone.delete(id)
    if (!found.length || !deps.enabled()) return
    const by = await whoChanged(v, found.map((c) => c.path))
    const changes = found.map((c) => ({ ...c, by: by.get(c.path) ?? '' }))
    const n = describe(changes)
    deps.show(n.title, n.body, n.open)
  }

  /** Who made each change, from the connector/plugin change log (recent entries only); unlisted = a file edit */
  async function whoChanged(v: Vault, paths: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>()
    const since = Date.now() - 2 * 60_000
    for (const c of await readChanges(v).catch(() => [])) {
      if (Date.parse(c.at) < since) break // newest first
      if (!paths.includes(c.path) || out.has(c.path)) continue
      out.set(c.path, c.tool.startsWith('plugin:') ? deps.pluginName(c.tool.slice(7)) : 'Claude')
    }
    return out
  }

  return { prime, own, changed }
}

const label = (s: TaskStatus) => TASK_STATUS_LABEL[s] ?? s

/** One change: "Claude moved WAY-012 to Done". Several: a count and the first few. */
export function describe(changes: TaskChange[]): { title: string; body: string; open: AppCommand } {
  if (changes.length === 1) {
    const c = changes[0]
    const what = c.from ? `moved ${c.id} to ${label(c.to)}` : `created ${c.id}`
    return {
      // No name: a hand edit or a git pull
      title: c.by ? `${c.by} ${what}` : `${c.id} ${c.from ? `moved to ${label(c.to)}` : 'was created'}`,
      body: c.from ? `${c.title} (was ${label(c.from)})` : `${c.title} (${label(c.to)})`,
      open: { kind: 'open', path: c.path }
    }
  }
  const made = changes.filter((c) => !c.from).length
  const moved = changes.length - made
  const parts = [made && `${made} new task${made === 1 ? '' : 's'}`, moved && `${moved} moved`].filter(Boolean)
  const bys = [...new Set(changes.map((c) => c.by))]
  const by = bys.length === 1 && bys[0] ? ` by ${bys[0]}` : ''
  const lines = changes.slice(0, 4).map((c) => `${c.id} ${c.from ? `→ ${label(c.to)}` : '(new)'} · ${c.title}`)
  if (changes.length > 4) lines.push(`and ${changes.length - 4} more`)
  const projects = [...new Set(changes.map((c) => c.project))]
  return {
    title: parts.join(', ') + by,
    body: lines.join('\n'),
    open: projects.length === 1 ? { kind: 'open-board', slug: projects[0] } : { kind: 'home' }
  }
}

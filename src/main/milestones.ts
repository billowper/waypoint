// Milestones: one note per milestone in projects/<slug>/milestones/, target date and status in its frontmatter.
// Tasks join one with `milestone: <Name>` (see tasks.ts). No Electron imports: the connector (src/mcp) reuses this.
import { promises as fs } from 'fs'
import type { Vault } from './vault'
import { PROJECTS_DIR } from './projects'
import { listTasks, updateTask } from './tasks'
import { MILESTONE_STATUSES, type Milestone, type MilestoneFields, type MilestoneStatus } from '@shared/types'
import { joinFrontmatter, splitFrontmatter, str } from '@shared/frontmatter'
import { baseName, sanitize } from '@shared/names'

export const MILESTONES = 'milestones'
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)

export const isMilestonePath = (rel: string) => /^projects\/[^/]+\/milestones\/[^/]+\.md$/i.test(rel)

/** YAML reads an unquoted 2026-12-20 as a Date */
function dateStr(v: unknown): string {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10)
  const s = str(v).trim()
  return isDate(s) ? s : ''
}

function milestoneFrom(path: string, project: string, text: string): Milestone {
  const { data } = splitFrontmatter(text)
  const status = str(data.status).trim().toLowerCase() as MilestoneStatus
  return {
    path,
    project,
    name: baseName(path),
    target: dateStr(data.target),
    status: MILESTONE_STATUSES.includes(status) ? status : 'planned'
  }
}

/** Every milestone in every project (or one project) */
export async function listMilestones(vault: Vault, project?: string): Promise<Milestone[]> {
  const slugs = project
    ? [project]
    : (await fs.readdir(vault.abs(PROJECTS_DIR), { withFileTypes: true }).catch(() => []))
        .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
        .map((e) => e.name)
  const out: Milestone[] = []
  for (const slug of slugs) {
    const dir = `${PROJECTS_DIR}/${slug}/${MILESTONES}`
    for (const rel of await vault.notePaths(dir).catch(() => [])) {
      if (!isMilestonePath(rel)) continue // sub-pages of a milestone note aren't milestones
      const text = await vault.read(rel).catch(() => null)
      if (text !== null) out.push(milestoneFrom(rel, slug, text))
    }
  }
  return out
}

/** Frontmatter with target and status first; keeps any keys added by hand */
function writeFields(data: Record<string, unknown>, m: MilestoneFields): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (m.target) out.target = m.target
  out.status = m.status
  for (const [k, v] of Object.entries(data)) if (!(k in out) && k !== 'target') out[k] = v
  return out
}

/** A new milestone note "# Name"; throws if one with that name exists */
export async function createMilestone(
  vault: Vault,
  slug: string,
  name: string,
  fields: Partial<MilestoneFields> = {}
): Promise<string> {
  const clean = sanitize(name)
  if (!clean) throw new Error('A milestone needs a name')
  const dir = `${PROJECTS_DIR}/${slug}/${MILESTONES}`
  await fs.mkdir(vault.abs(dir), { recursive: true })
  const rel = `${dir}/${clean}.md`
  const data = writeFields({}, {
    target: fields.target && isDate(fields.target) ? fields.target : '',
    status: fields.status && MILESTONE_STATUSES.includes(fields.status) ? fields.status : 'planned'
  })
  try {
    await fs.writeFile(vault.abs(rel), joinFrontmatter(data, `# ${clean}\n\n`), { flag: 'wx' })
  } catch (e: any) {
    if (e.code === 'EEXIST') throw new Error(`There's already a milestone called "${clean}"`)
    throw e
  }
  return rel
}

export async function updateMilestone(vault: Vault, rel: string, patch: Partial<MilestoneFields>): Promise<Milestone> {
  if (!isMilestonePath(rel)) throw new Error('Not a milestone')
  const text = await vault.read(rel)
  const { data, body } = splitFrontmatter(text)
  const project = rel.split('/')[1]
  const cur = milestoneFrom(rel, project, text)
  const next: MilestoneFields = {
    target: patch.target === undefined ? cur.target : isDate(patch.target) ? patch.target : '',
    status: patch.status && MILESTONE_STATUSES.includes(patch.status) ? patch.status : cur.status
  }
  await vault.write(rel, joinFrontmatter(writeFields(data, next), body))
  return milestoneFrom(rel, project, await vault.read(rel))
}

/**
 * After a milestone note was renamed (or moved out of milestones/): point the project's tasks at the new name,
 * or clear it when it's no longer a milestone. Returns the task paths changed.
 */
export async function followMilestoneRename(vault: Vault, from: string, to: string): Promise<string[]> {
  if (!isMilestonePath(from)) return []
  const project = from.split('/')[1]
  const oldName = baseName(from).toLowerCase()
  const newName = isMilestonePath(to) && to.split('/')[1] === project ? baseName(to) : ''
  if (newName === baseName(from)) return []
  const changed: string[] = []
  for (const t of await listTasks(vault, project)) {
    if (t.milestone.trim().toLowerCase() !== oldName) continue
    await updateTask(vault, t.path, { milestone: newName })
    changed.push(t.path)
  }
  return changed
}

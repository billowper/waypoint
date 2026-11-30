import { create } from 'zustand'
import type { Suggestion } from './components/Prompt'
import type { AppCommand, ViewRef } from '@shared/types'
import type { GitStatus, NudgeInfo, Project, Milestone, MilestoneFields, Task, TaskFields, TreeNode, TreeOrder, VaultInfo, VaultSettings, VaultStats } from '@shared/types'
import { baseName, IDEAS_DIR, movedPath, pagesFolder } from '@shared/names'
import { arrange, findNode } from '@shared/nesting'
import type { Prefs } from '@shared/prefs'
import type { PluginInfo } from '@shared/pluginApi'

/** `docId` stays the same when the open file is renamed, so the editor isn't recreated. */
export type View =
  | { kind: 'home' }
  | { kind: 'file'; path: string; docId: number }
  | { kind: 'project'; slug: string }
  | { kind: 'board'; slug: string }
  /** The pictures and videos in a project's gallery folders */
  | { kind: 'gallery'; slug: string }
  /** A project's milestones on a timeline */
  | { kind: 'roadmap'; slug: string }
  /** Git history of one note, or of the whole vault when path is '' */
  | { kind: 'history'; path: string }
  | { kind: 'settings' }
  /** An Excalidraw board file (.excalidraw) */
  | { kind: 'canvas'; path: string }
  /** A page of a plugin; `state` is the page's own (waypoint.setState), saved with the tab */
  | { kind: 'plugin'; plugin: string; view: string; state?: unknown }

export interface Tab {
  id: number
  view: View
}

export type SaveState = 'saved' | 'saving' | 'unsaved' | 'error'

interface PromptState {
  title: string
  placeholder?: string
  initial?: string
  action?: string
  allowEmpty?: boolean
  suggest?: (text: string) => Suggestion[]
  resolve: (value: string | null) => void
}

export type MenuItem =
  | { label: string; run: () => unknown; kbd?: string; danger?: boolean; disabled?: boolean; checked?: boolean }
  | 'separator'

/** A right-click menu at a point (items built by menus.ts) */
export interface MenuState {
  x: number
  y: number
  items: MenuItem[]
  /** Called once when the menu goes away (after an item's run, or on dismissal); a plugin's menu answers its page with it */
  onClose?: () => void
}

/** A brief message shown in the app (a plugin command's {toast}) */
export interface Notice {
  id: number
  text: string
  error?: boolean
  /** A notification (task change, plugin): a bold first line, and clicking it runs `open` */
  title?: string
  open?: AppCommand
}

/** Ctrl+P note switcher, or the folder chooser for "Move to…" */
export type PickerState = { kind: 'notes' } | { kind: 'move'; path: string }

/** Where to put the cursor when a note opens (from search results or backlinks) */
export interface Reveal {
  path: string
  line: number
  query?: string
}

interface State {
  vault: VaultInfo | null
  tree: TreeNode[]
  treeOrder: TreeOrder
  /** Every .md note in the vault, for links, Ctrl+P and autocomplete */
  notes: string[]
  /** Every .excalidraw board in the vault */
  boards: string[]
  folders: string[]
  projects: Project[]
  tasks: Task[]
  milestones: Milestone[]
  stats: VaultStats
  recent: string[]
  tabs: Tab[]
  activeTab: number
  /** The active tab's view */
  view: View
  saveStates: Record<number, SaveState>
  /** Folder that "new note / new folder" targets */
  selectedDir: string
  expanded: Record<string, boolean>
  sidebarMode: 'files' | 'search' | 'git'
  /** Icons by vault path (emoji or "img:<file>"), from .app/icons.json */
  icons: Record<string, string>
  /** The icon chooser, when open: for which item, and where */
  iconPicker: { path: string; x: number; y: number } | null
  /** Where the last right-click menu was, so things it opens appear in the same place */
  lastMenuPos: { x: number; y: number }
  /** Which sidebar sections are open (remembered between launches) */
  sidebarOpen: SidebarOpen
  git: GitStatus | null
  gitBusy: string | null
  vaultSettings: VaultSettings | null
  prefs: Prefs | null
  /** Plugins found (docs/plugins.md): what Settings, the sidebar, project pages and plugin tabs show */
  plugins: PluginInfo[]
  /** The first look at the plugins has come back (before that, a plugin tab can't say whether its plugin is missing) */
  pluginsLoaded: boolean
  /** Slugs of the projects set up for Claude Code, where tasks can be assigned to Claude (see `claudeOn`) */
  claudeProjects: string[]
  /** The nudge Bill clicked through, shown as a banner until dismissed */
  nudge: NudgeInfo | null
  backlinksOpen: boolean
  /** The contents pane beside the note */
  tocOpen: boolean
  /** Notes shown as their markdown source rather than the live preview, by docId */
  rawDocs: Record<number, boolean>
  /** Where Back and Forward go in this window, nearest last */
  navBack: ViewRef[]
  navForward: ViewRef[]
  prompt: PromptState | null
  menu: MenuState | null
  notice: Notice | null
  picker: PickerState | null
  reveal: Reveal | null

  init(): Promise<void>
  openVault(): Promise<void>
  refresh(): Promise<void>
  /** Opens in the current tab, or a new one; switches to the tab if the note is already open. */
  openFile(path: string, opts?: { newTab?: boolean; reveal?: Omit<Reveal, 'path'>; force?: boolean }): Promise<void>
  goHome(): void
  openProject(slug: string, opts?: { newTab?: boolean }): void
  createProject(): Promise<void>
  openBoard(slug: string, opts?: { newTab?: boolean }): void
  openGallery(slug: string, opts?: { newTab?: boolean }): void
  openRoadmap(slug: string, opts?: { newTab?: boolean }): void
  /**
   * Show a plugin's view in a new tab, or switch to the tab that has the same view and state
   * (`anyState`: the view is enough, e.g. from the sidebar, whatever state its page has saved since)
   */
  openPlugin(plugin: string, view: string, state?: unknown, anyState?: boolean): void
  /** The page in a plugin tab saved its state (waypoint.setState); kept with the tab */
  setPluginState(tabId: number, state: unknown): void
  refreshPlugins(): Promise<void>
  createTask(project: string, fields: Partial<TaskFields>): Promise<string | null>
  updateTask(path: string, patch: Partial<TaskFields>): Promise<void>
  /** Archive (on) or bring back tasks; they keep their status */
  archiveTasks(paths: string[], on: boolean): Promise<void>
  /** Returns the new milestone's path, or null if it couldn't be made (the user was told why) */
  createMilestone(project: string, name: string, fields?: Partial<MilestoneFields>): Promise<string | null>
  updateMilestone(path: string, patch: Partial<MilestoneFields>): Promise<void>
  /** Re-check which projects are set up for Claude Code */
  refreshClaude(): Promise<void>
  refreshGit(): Promise<void>
  /** Run a git action with a busy label; errors are shown to the user */
  runGit(label: string, fn: () => Promise<unknown>): Promise<boolean>
  saveVaultSettings(settings: VaultSettings): Promise<void>
  openHistory(path: string, opts?: { newTab?: boolean }): void
  openSettings(): void
  openCanvas(path: string, opts?: { newTab?: boolean; force?: boolean }): Promise<void>
  createBoard(dir: string): Promise<void>
  savePrefs(prefs: Prefs): Promise<void>
  setNudge(nudge: NudgeInfo | null): void
  newTab(): void
  closeTab(id: number): void
  closeOtherTabs(id: number): void
  closeTabsToRight(id: number): void
  /** Pop a tab out into a window of its own (at a screen point when dragged out) */
  moveTabToWindow(id: number, atCursor?: boolean): Promise<void>
  openInNewWindow(ref: ViewRef): Promise<void>
  /** A tab dropped here from another window */
  receiveTab(ref: ViewRef): void
  activateTab(id: number): void
  cycleTab(step: 1 | -1): void
  toggle(dir: string): void
  selectDir(dir: string): void
  newNote(dir?: string, name?: string): Promise<string>
  /** Pick a file from the project's repo and make a doc in `dir` that shows it */
  linkFile(dir: string): Promise<void>
  newFolder(dir?: string): Promise<void>
  /** Ask for a new name, then rename. */
  rename(path: string): Promise<void>
  renameTo(path: string, name: string): Promise<string>
  /** Returns where it ended up, or null if it didn't move */
  move(path: string, destDir: string): Promise<string | null>
  /** Move (if need be) into `destDir` and put it right before or after the sibling called `anchor` */
  place(path: string, destDir: string, anchor: { name: string; after: boolean }): Promise<void>
  duplicate(path: string): Promise<void>
  remove(path: string): Promise<void>
  ask(
    title: string,
    opts?: { placeholder?: string; initial?: string; action?: string; allowEmpty?: boolean; suggest?: (text: string) => Suggestion[] }
  ): Promise<string | null>
  setSaveState(tabId: number, s: SaveState): void
  openMenu(menu: MenuState): void
  closeMenu(): void
  /** Show a brief message for a few seconds */
  showNotice(text: string, error?: boolean, extra?: { title?: string; open?: AppCommand }): void
  /** Jump list, tray, toast clicks, second launches and in-app notifications */
  runCommand(c: AppCommand): void
  openPicker(picker: PickerState): void
  closePicker(): void
  setSidebarMode(mode: State['sidebarMode']): void
  toggleSection(section: 'files' | 'notes' | 'ideas'): void
  /** Open the icon chooser for a path (at a point, or where the last menu was) */
  openIconPicker(path: string, at?: { x: number; y: number }): void
  closeIconPicker(): void
  setIcon(path: string, icon: string | null): Promise<void>
  /** Show a folder in the sidebar: open its section, expand down to it, scroll to it */
  revealFolder(path: string): void
  /** Open or close a project's tree in the sidebar */
  setProjectOpen(slug: string, open: boolean): void
  /** Set the projects' order (all slugs, first to last); saved for every window */
  reorderProjects(slugs: string[]): Promise<void>
  toggleBacklinks(): void
  toggleToc(): void
  /** Switch an open note between the live preview and its markdown source */
  toggleRaw(docId: number): void
  /** Back (-1) or forward (1) through the places visited in this window */
  navigate(step: -1 | 1): Promise<void>
  clearReveal(): void
}

const parentOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')

/** The vault root and the top-level projects/ folder are relied on by name */
export const canRename = (p: string) => p !== '' && p !== 'projects'

/** Tasks in this project can be assigned to Claude: the Claude Code controls are on and the project is set up for it */
export const claudeOn = (s: Pick<State, 'prefs' | 'claudeProjects'>, slug: string) =>
  !!s.prefs?.claudeCode && s.claudeProjects.includes(slug)

let nextId = 0
let prefsTimer: ReturnType<typeof setTimeout> | null = null

/** Sidebar sections: the file tree starts hidden; projects open while you're in them unless set */
export interface SidebarOpen {
  files: boolean
  notes: boolean
  ideas: boolean
  /** Explicit choice per project; missing = open only while that project is in focus */
  projects: Record<string, boolean>
}
const SIDEBAR_KEY = 'waypoint:sidebar'
function loadSidebar(): SidebarOpen {
  try {
    const s = JSON.parse(localStorage.getItem(SIDEBAR_KEY) ?? 'null')
    // Notes was saved as "inbox" before Ideas split off
    return { files: !!s?.files, notes: (s?.notes ?? s?.inbox) !== false, ideas: s?.ideas !== false, projects: s?.projects ?? {} }
  } catch {
    return { files: false, notes: true, ideas: true, projects: {} }
  }
}
function saveSidebar(s: SidebarOpen) {
  try {
    localStorage.setItem(SIDEBAR_KEY, JSON.stringify(s))
  } catch {
    /* ignore */
  }
}
const TOC_KEY = 'waypoint:toc'
function loadToc(): boolean {
  try {
    return localStorage.getItem(TOC_KEY) === '1'
  } catch {
    return false
  }
}
function saveToc(open: boolean) {
  try {
    localStorage.setItem(TOC_KEY, open ? '1' : '0')
  } catch {
    /* ignore */
  }
}
let noticeId = 0
const NAV_LIMIT = 100
// A plugin page changing its own state (setState) isn't going anywhere, so it doesn't count for Back/Forward
const navKey = (r: ViewRef) => JSON.stringify(r.kind === 'plugin' ? { kind: r.kind, plugin: r.plugin, view: r.view } : r)
/** Where a remembered place is now, after a rename or move */
function movedRef(r: ViewRef, from: string, to: string): ViewRef {
  if (r.kind === 'project' || r.kind === 'board' || r.kind === 'gallery' || r.kind === 'roadmap') {
    const moved = movedPath(`projects/${r.slug}`, from, to)
    if (!moved) return r
    return /^projects\/[^/]+$/.test(moved) ? { kind: r.kind, slug: moved.slice('projects/'.length) } : { kind: 'home' }
  }
  if (r.kind === 'file' || r.kind === 'canvas' || r.kind === 'history') {
    const moved = movedPath(r.path, from, to)
    return moved ? { ...r, path: moved } : r
  }
  return r
}
const homeTab = (): Tab => ({ id: ++nextId, view: { kind: 'home' } })

// Saves and file operations run one at a time, in order, so a save never lands on a path that
// a rename has just moved away from.
let io: Promise<unknown> = Promise.resolve()
export function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = io.then(fn, fn)
  io = run.catch(() => undefined)
  return run
}

// Editors register here so file operations can coordinate with what's open:
// flush unsaved text first, follow renames, and stop saving notes that were deleted.
interface EditorHooks {
  flush(): Promise<void>
  renamed(from: string, to: string): void
  removed(path: string): void
}
const editors = new Set<EditorHooks>()
export function registerEditor(hooks: EditorHooks): () => void {
  editors.add(hooks)
  return () => editors.delete(hooks)
}
export const flushEditors = () => Promise.all([...editors].map((e) => e.flush()))

function flatten(nodes: TreeNode[], notes: string[], folders: string[], boards: string[]) {
  for (const n of nodes) {
    if (n.type === 'dir') {
      folders.push(n.path)
      flatten(n.children ?? [], notes, folders, boards)
    } else if (n.name.toLowerCase().endsWith('.md')) {
      notes.push(n.path)
    } else if (n.name.toLowerCase().endsWith('.excalidraw')) {
      boards.push(n.path)
    }
  }
}

// Open tabs are remembered per vault between launches (best effort: storage may be unavailable)
/**
 * This window's role: the main window (sidebar, remembered tabs) or a content window opened for
 * a note/board/etc. (its first tabs arrive in the URL; the main process remembers it).
 */
const windowHash = location.hash.startsWith('#window=') ? location.hash.slice('#window='.length) : null
export const isContentWindow = windowHash !== null
const initialViews: ViewRef[] = (() => {
  try {
    return windowHash ? (JSON.parse(decodeURIComponent(windowHash)) as ViewRef[]) : []
  } catch {
    return []
  }
})()

export function toRef(v: View): ViewRef {
  return v.kind === 'file' ? { kind: 'file', path: v.path } : v
}
function fromRef(r: ViewRef): View {
  return r.kind === 'file' ? { kind: 'file', path: r.path, docId: ++nextId } : r
}
/** The note or board a view edits, if any (only one window may edit it at a time) */
export const viewPath = (v: View | ViewRef): string | null => (v.kind === 'file' || v.kind === 'canvas' ? v.path : null)

const tabsKey = (vault: string) => `waypoint:tabs:${vault}`
function saveTabs(vault: string | undefined, tabs: Tab[], activeTab: number) {
  if (!vault || isContentWindow) return // content windows are remembered by the main process
  try {
    const paths = tabs.map((t) =>
      t.view.kind === 'file'
        ? t.view.path
        : t.view.kind === 'project' || t.view.kind === 'board' || t.view.kind === 'gallery' || t.view.kind === 'roadmap'
          ? `${t.view.kind}:${t.view.slug}`
          : t.view.kind === 'plugin'
            ? `plugin:${JSON.stringify({ plugin: t.view.plugin, view: t.view.view, state: t.view.state })}`
            : t.view.kind === 'settings'
              ? 'settings'
              : t.view.kind === 'canvas'
                ? `canvas:${t.view.path}`
                : null
    )
    localStorage.setItem(tabsKey(vault), JSON.stringify({ paths, active: tabs.findIndex((t) => t.id === activeTab) }))
  } catch {
    /* ignore */
  }
}
function loadTabs(vault: string, notes: string[], projects: Project[]): { tabs: Tab[]; activeTab: number } | null {
  try {
    const saved = JSON.parse(localStorage.getItem(tabsKey(vault)) ?? 'null') as {
      paths: (string | null)[]
      active: number
    } | null
    if (!saved?.paths?.length) return null
    const tabs = saved.paths.map((p): Tab => {
      if (p === 'settings') return { id: ++nextId, view: { kind: 'settings' } }
      if (p?.startsWith('canvas:')) return { id: ++nextId, view: { kind: 'canvas', path: p.slice(7) } }
      if (p?.startsWith('plugin:')) {
        const r = JSON.parse(p.slice(7)) as { plugin: string; view: string; state?: unknown }
        if (typeof r.plugin === 'string' && typeof r.view === 'string') {
          return { id: ++nextId, view: { kind: 'plugin', plugin: r.plugin, view: r.view, ...(r.state === undefined ? {} : { state: r.state }) } }
        }
      }
      const [, kind, slug] = /^(project|board|gallery|roadmap):(.+)$/.exec(p ?? '') ?? []
      if (slug && projects.some((x) => x.slug === slug)) {
        return { id: ++nextId, view: { kind: kind as 'project' | 'board' | 'gallery' | 'roadmap', slug } }
      }
      return p && notes.includes(p) ? { id: ++nextId, view: { kind: 'file', path: p, docId: ++nextId } } : homeTab()
    })
    return { tabs, activeTab: (tabs[saved.active] ?? tabs[0]).id }
  } catch {
    return null
  }
}

export const useStore = create<State>((set, get) => {
  /** What's showing now, and whether Back/Forward (rather than you) is what's changing it */
  let navHere: ViewRef | null = null
  let navigating = false

  /** Set tabs and keep `view` in step with the active one. Going somewhere else is remembered for Back. */
  const setTabs = (tabs: Tab[], activeTab: number, extra: Partial<State> = {}) => {
    if (!tabs.length) tabs = [homeTab()]
    const active = tabs.find((t) => t.id === activeTab) ?? tabs[0]
    const here = toRef(active.view)
    const nav: Partial<State> =
      navHere && !navigating && navKey(navHere) !== navKey(here)
        ? { navBack: [...(extra.navBack ?? get().navBack), navHere].slice(-NAV_LIMIT), navForward: [] }
        : {}
    navHere = here
    set({ tabs, activeTab: active.id, view: active.view, ...extra, ...nav })
    saveTabs(get().vault?.path, tabs, active.id)
    window.api.reportWindowState({
      views: tabs.map((t) => toRef(t.view)),
      paths: tabs.map((t) => viewPath(t.view)).filter((p): p is string => !!p)
    })
  }

  /** Point every open tab (and tree state) at where things moved to. */
  const applyMove = (from: string, to: string) => {
    const s = get()
    const expanded: Record<string, boolean> = {}
    for (const [k, v] of Object.entries(s.expanded)) expanded[movedPath(k, from, to) ?? k] = v
    const tabs = s.tabs.map((t): Tab => {
      if (t.view.kind === 'project' || t.view.kind === 'board' || t.view.kind === 'gallery' || t.view.kind === 'roadmap') {
        const moved = movedPath(`projects/${t.view.slug}`, from, to)
        if (!moved) return t
        // Still a project folder → follow its new name; moved somewhere else → it's no longer a project
        return /^projects\/[^/]+$/.test(moved)
          ? { ...t, view: { kind: t.view.kind, slug: moved.slice('projects/'.length) } }
          : { ...t, view: { kind: 'home' } }
      }
      if (t.view.kind !== 'file' && t.view.kind !== 'canvas') return t
      const moved = movedPath(t.view.path, from, to)
      return moved ? { ...t, view: { ...t.view, path: moved } } : t
    })
    if (navHere) navHere = movedRef(navHere, from, to) // the same place under a new name isn't going anywhere
    setTabs(tabs, s.activeTab, {
      expanded,
      selectedDir: movedPath(s.selectedDir, from, to) ?? s.selectedDir,
      navBack: s.navBack.map((r) => movedRef(r, from, to)),
      navForward: s.navForward.map((r) => movedRef(r, from, to))
    })
  }

  const isOpen = (path: string) => get().tabs.some((t) => t.view.kind === 'file' && t.view.path === path)

  /** Follow renames, moves and deletes made in other windows; save when they ask */
  let listening = false
  const listenToOtherWindows = () => {
    if (listening) return
    listening = true
    window.api.onMoved((from, to) => {
      editors.forEach((e) => e.renamed(from, to))
      applyMove(from, to)
    })
    window.api.onRemoved((path) => {
      editors.forEach((e) => e.removed(path))
      const { tabs, activeTab } = get()
      const keep = tabs.filter((t) => {
        const p = viewPath(t.view)
        return !(p && movedPath(p, path, path))
      })
      if (!keep.length && isContentWindow) return window.api.closeWindow()
      setTabs(keep, keep.some((t) => t.id === activeTab) ? activeTab : (keep[0]?.id ?? 0))
    })
    window.api.onFlushRequest(async () => {
      await flushEditors()
    })
    window.api.onPrefsChanged((prefs) => set({ prefs }))
    window.api.onIconsChanged(async () => set({ icons: await window.api.icons().catch(() => get().icons) }))
    window.api.onPluginsChanged(() => void get().refreshPlugins())
  }

  /** Show a project page or board: switch to its tab if open, else replace the current tab or add one */
  const openView = (view: Extract<View, { slug: string }>, newTab?: boolean) => {
    const { tabs, activeTab } = get()
    const existing = tabs.find((t) => t.view.kind === view.kind && 'slug' in t.view && t.view.slug === view.slug)
    if (existing) return setTabs(tabs, existing.id)
    if (newTab || !tabs.length) {
      const tab = { id: ++nextId, view }
      const at = tabs.findIndex((t) => t.id === activeTab) + 1
      return setTabs([...tabs.slice(0, at), tab, ...tabs.slice(at)], tab.id)
    }
    setTabs(
      tabs.map((t) => (t.id === activeTab ? { ...t, view } : t)),
      activeTab
    )
  }

  return {
    vault: null,
    tree: [],
    treeOrder: {},
    notes: [],
    boards: [],
    folders: [],
    projects: [],
    tasks: [],
    milestones: [],
    stats: { notes: 0, projects: 0 },
    recent: [],
    tabs: [],
    activeTab: 0,
    view: { kind: 'home' },
    saveStates: {},
    selectedDir: 'notes',
    expanded: { notes: true },
    sidebarMode: 'files',
    sidebarOpen: loadSidebar(),
    icons: {},
    iconPicker: null,
    lastMenuPos: { x: 200, y: 120 },
    git: null,
    gitBusy: null,
    vaultSettings: null,
    prefs: null,
    plugins: [],
    pluginsLoaded: false,
    claudeProjects: [],
    nudge: null,
    backlinksOpen: true,
    tocOpen: loadToc(),
    rawDocs: {},
    navBack: [],
    navForward: [],
    prompt: null,
    menu: null,
    notice: null,
    picker: null,
    reveal: null,

    async init() {
      const [vault, prefs] = await Promise.all([window.api.getVault(), window.api.prefs()])
      set({ vault, prefs })
      if (!vault) return
      await get().refresh()
      void get().refreshClaude()
      void get().refreshPlugins()
      listenToOtherWindows()
      if (isContentWindow) {
        const tabs = initialViews.map((r) => ({ id: ++nextId, view: fromRef(r) }))
        return setTabs(tabs, tabs[0]?.id ?? 0)
      }
      const restored = loadTabs(vault.path, get().notes, get().projects)
      if (restored) setTabs(restored.tabs, restored.activeTab)
      else setTabs([homeTab()], 0)
    },

    async openVault() {
      const vault = await window.api.openVault()
      if (vault?.path === get().vault?.path) return
      set({ vault, tree: [], recent: [], navBack: [], navForward: [] })
      navHere = null
      if (!vault) return
      await get().refresh()
      void get().refreshClaude()
      void get().refreshPlugins()
      listenToOtherWindows()
      if (isContentWindow) {
        const tabs = initialViews.map((r) => ({ id: ++nextId, view: fromRef(r) }))
        return setTabs(tabs, tabs[0]?.id ?? 0)
      }
      const restored = loadTabs(vault.path, get().notes, get().projects)
      if (restored) setTabs(restored.tabs, restored.activeTab)
      else setTabs([homeTab()], 0)
    },

    async refresh() {
      if (!get().vault) return
      const [tree, treeOrder, stats, recent, projects, tasks, milestones, icons] = await Promise.all([
        window.api.tree(),
        window.api.treeOrder().catch(() => get().treeOrder),
        window.api.stats(),
        window.api.recent(),
        window.api.projects(),
        window.api.tasks(),
        window.api.milestones().catch(() => get().milestones),
        window.api.icons().catch(() => ({}))
      ])
      const notes: string[] = []
      const folders: string[] = []
      const boards: string[] = []
      flatten(tree, notes, folders, boards)
      set({ tree, treeOrder, stats, recent, notes, folders, boards, projects, tasks, milestones, icons })
      get().refreshGit()
    },

    async openFile(path, opts = {}) {
      // Expand the parent folders so the file is visible in the tree
      const expanded = { ...get().expanded }
      for (let dir = parentOf(path); dir; dir = parentOf(dir)) expanded[dir] = true
      const extra: Partial<State> = { selectedDir: parentOf(path), expanded }
      if (opts.reveal) extra.reveal = { path, ...opts.reveal }

      const { tabs, activeTab } = get()
      const existing = tabs.find((t) => t.view.kind === 'file' && t.view.path === path)
      if (existing) {
        setTabs(tabs, existing.id, extra)
      } else if (!opts.force && (await window.api.claimOpen(path))) {
        return // already open in another window, which has been brought forward
      } else {
        const view: View = { kind: 'file', path, docId: ++nextId }
        const current = tabs.find((t) => t.id === activeTab)
        if (opts.newTab || !current) {
          const tab = { id: ++nextId, view }
          const at = current ? tabs.indexOf(current) + 1 : tabs.length
          setTabs([...tabs.slice(0, at), tab, ...tabs.slice(at)], tab.id, extra)
        } else {
          setTabs(
            tabs.map((t) => (t.id === activeTab ? { ...t, view } : t)),
            activeTab,
            extra
          )
        }
      }
      set({ recent: await window.api.touchRecent(path) })
    },

    goHome() {
      const { tabs, activeTab } = get()
      setTabs(
        tabs.map((t) => (t.id === activeTab ? { ...t, view: { kind: 'home' } } : t)),
        activeTab
      )
    },

    openProject(slug, opts = {}) {
      openView({ kind: 'project', slug }, opts.newTab)
    },

    openBoard(slug, opts = {}) {
      openView({ kind: 'board', slug }, opts.newTab)
    },

    openGallery(slug, opts = {}) {
      openView({ kind: 'gallery', slug }, opts.newTab)
    },

    openRoadmap(slug, opts = {}) {
      openView({ kind: 'roadmap', slug }, opts.newTab)
    },

    openPlugin(plugin, view, state, anyState) {
      const { tabs, activeTab } = get()
      const same = (t: Tab) =>
        t.view.kind === 'plugin' &&
        t.view.plugin === plugin &&
        t.view.view === view &&
        (anyState || JSON.stringify(t.view.state ?? null) === JSON.stringify(state ?? null))
      const existing = tabs.find(same)
      if (existing) return setTabs(tabs, existing.id)
      // Always a tab of its own: a plugin page keeps running behind the others, so replacing one would throw its state away
      const tab: Tab = { id: ++nextId, view: { kind: 'plugin', plugin, view, ...(state === undefined ? {} : { state }) } }
      const at = tabs.findIndex((t) => t.id === activeTab) + 1
      setTabs([...tabs.slice(0, at), tab, ...tabs.slice(at)], tab.id)
    },

    setPluginState(tabId, state) {
      const { tabs, activeTab } = get()
      const tab = tabs.find((t) => t.id === tabId)
      if (!tab || tab.view.kind !== 'plugin') return
      const view: View = { ...tab.view, state }
      if (tabId === activeTab) navHere = toRef(view) // not a move: no Back entry
      setTabs(
        tabs.map((t) => (t.id === tabId ? { ...t, view } : t)),
        activeTab
      )
    },

    async refreshPlugins() {
      set({ plugins: await window.api.plugins().catch(() => get().plugins), pluginsLoaded: true })
    },

    async createTask(project, fields) {
      try {
        const path = await enqueue(() => window.api.createTask(project, fields))
        await get().refresh()
        return path
      } catch (e) {
        alert(`Couldn't create the task.

${(e as Error).message}`)
        return null
      }
    },

    async updateTask(path, patch) {
      // Optimistic, so dragging a card feels instant; the refresh confirms from disk
      set((s) => ({ tasks: s.tasks.map((t) => (t.path === path ? { ...t, ...patch } : t)) }))
      try {
        await flushEditors() // an open task note's unsaved text must not overwrite the change
        await enqueue(() => window.api.updateTask(path, patch))
      } catch (e) {
        alert(`Couldn't update the task.

${(e as Error).message}`)
      }
      await get().refresh()
    },

    async archiveTasks(paths, on) {
      if (!paths.length) return
      // Optimistic like updateTask; main stamps the real date
      const stamp = new Date().toISOString().slice(0, 10)
      set((s) => ({ tasks: s.tasks.map((t) => (paths.includes(t.path) ? { ...t, archived: on ? t.archived || stamp : '' } : t)) }))
      try {
        await flushEditors()
        await enqueue(() => window.api.archiveTasks(paths, on))
      } catch (e) {
        alert(`Couldn't ${on ? 'archive' : 'restore'} the task${paths.length > 1 ? 's' : ''}.

${(e as Error).message}`)
      }
      await get().refresh()
    },

    async createMilestone(project, name, fields) {
      try {
        const path = await enqueue(() => window.api.createMilestone(project, name, fields))
        await get().refresh()
        return path
      } catch (e) {
        alert(`Couldn't create the milestone.

${(e as Error).message}`)
        return null
      }
    },

    async updateMilestone(path, patch) {
      set((s) => ({ milestones: s.milestones.map((m) => (m.path === path ? { ...m, ...patch } : m)) }))
      try {
        await flushEditors() // the milestone note may be open with unsaved text
        await enqueue(() => window.api.updateMilestone(path, patch))
      } catch (e) {
        alert(`Couldn't update the milestone.

${(e as Error).message}`)
      }
      await get().refresh()
    },

    async refreshClaude() {
      const claudeProjects = await window.api.claudeProjects().catch(() => [])
      if (claudeProjects.join('\n') !== get().claudeProjects.join('\n')) set({ claudeProjects })
    },

    async refreshGit() {
      if (!get().vault) return
      const [git, vaultSettings] = await Promise.all([
        window.api.gitStatus().catch((e): GitStatus => ({
          isRepo: false, branch: '', files: [], conflicted: [], ahead: 0, behind: 0, hasRemote: false,
          lastCommit: null, error: (e as Error).message
        })),
        window.api.vaultSettings().catch(() => null)
      ])
      set({ git, vaultSettings })
    },

    async runGit(label, fn) {
      if (get().gitBusy) return false
      set({ gitBusy: label })
      try {
        await flushEditors() // commit what's on screen, and don't let a pull fight unsaved text
        await enqueue(fn)
        return true
      } catch (e) {
        alert(`${label} failed.

${(e as Error).message}`)
        return false
      } finally {
        set({ gitBusy: null })
        await get().refresh()
      }
    },

    async saveVaultSettings(settings) {
      set({ vaultSettings: settings })
      await window.api.saveVaultSettings(settings)
    },

    openHistory(path, opts = {}) {
      const { tabs, activeTab } = get()
      const existing = tabs.find((t) => t.view.kind === 'history' && t.view.path === path)
      if (existing) return setTabs(tabs, existing.id)
      const tab = { id: ++nextId, view: { kind: 'history', path } as View }
      if (!opts.newTab && tabs.find((t) => t.id === activeTab)?.view.kind === 'history') {
        return setTabs(tabs.map((t) => (t.id === activeTab ? { ...t, view: tab.view } : t)), activeTab)
      }
      const at = tabs.findIndex((t) => t.id === activeTab) + 1
      setTabs([...tabs.slice(0, at), tab, ...tabs.slice(at)], tab.id)
    },

    openSettings() {
      const { tabs, activeTab } = get()
      const existing = tabs.find((t) => t.view.kind === 'settings')
      if (existing) return setTabs(tabs, existing.id)
      const tab = { id: ++nextId, view: { kind: 'settings' } as View }
      const at = tabs.findIndex((t) => t.id === activeTab) + 1
      setTabs([...tabs.slice(0, at), tab, ...tabs.slice(at)], tab.id)
    },

    setNudge: (nudge) => set({ nudge }),

    async openCanvas(path, opts = {}) {
      const { tabs, activeTab } = get()
      const existing = tabs.find((t) => t.view.kind === 'canvas' && t.view.path === path)
      if (existing) return setTabs(tabs, existing.id)
      if (!opts.force && (await window.api.claimOpen(path))) return // open in another window
      const view: View = { kind: 'canvas', path }
      if (opts.newTab || !tabs.length) {
        const tab = { id: ++nextId, view }
        const at = tabs.findIndex((t) => t.id === activeTab) + 1
        return setTabs([...tabs.slice(0, at), tab, ...tabs.slice(at)], tab.id)
      }
      setTabs(
        tabs.map((t) => (t.id === activeTab ? { ...t, view } : t)),
        activeTab
      )
    },

    async createBoard(dir) {
      const name = await get().ask('New board', { placeholder: 'Board name', action: 'Create' })
      if (!name) return
      try {
        const path = await window.api.createBoard(dir, name)
        await get().refresh()
        get().openCanvas(path)
      } catch (e) {
        alert(`Couldn't create the board.

${(e as Error).message}`)
      }
    },

    async savePrefs(prefs) {
      // Show the change at once; write it once the colour picker / slider stops moving
      set({ prefs })
      if (prefsTimer) clearTimeout(prefsTimer)
      prefsTimer = setTimeout(async () => {
        const saved = await window.api.savePrefs(prefs)
        if (get().prefs === prefs) set({ prefs: saved })
      }, 300)
    },

    async createProject() {
      const name = await get().ask('New project', { placeholder: 'Project name', action: 'Create' })
      if (!name) return
      try {
        const slug = await window.api.createProject(name)
        set((s) => ({ expanded: { ...s.expanded, projects: true } }))
        await get().refresh()
        get().openProject(slug)
      } catch (e) {
        alert(`Couldn't create the project.

${(e as Error).message}`)
      }
    },

    newTab() {
      const { tabs, activeTab } = get()
      const tab = homeTab()
      const at = tabs.findIndex((t) => t.id === activeTab) + 1
      setTabs([...tabs.slice(0, at), tab, ...tabs.slice(at)], tab.id)
    },

    closeTab(id) {
      const { tabs, activeTab } = get()
      const i = tabs.findIndex((t) => t.id === id)
      if (i === -1) return
      const rest = tabs.filter((t) => t.id !== id)
      if (!rest.length && isContentWindow) {
        set({ tabs: [] })
        window.api.reportWindowState({ views: [], paths: [] })
        return window.api.closeWindow()
      }
      const next = id === activeTab ? (rest[i] ?? rest[i - 1])?.id : activeTab
      setTabs(rest, next ?? 0)
    },

    closeOtherTabs(id) {
      const keep = get().tabs.filter((t) => t.id === id)
      if (keep.length) setTabs(keep, id)
    },

    closeTabsToRight(id) {
      const { tabs, activeTab } = get()
      const i = tabs.findIndex((t) => t.id === id)
      const keep = tabs.slice(0, i + 1)
      setTabs(keep, keep.some((t) => t.id === activeTab) ? activeTab : id)
    },

    async moveTabToWindow(id, atCursor) {
      const tab = get().tabs.find((t) => t.id === id)
      if (!tab) return
      // A content window's only tab is already its own window
      if (isContentWindow && get().tabs.length === 1 && !atCursor) return
      const ref = toRef(tab.view)
      await flushEditors()
      get().closeTab(id) // its editor saves and lets go of the note first
      await window.api.openWindow([ref], atCursor)
    },

    async openInNewWindow(ref) {
      const p = viewPath(ref)
      const here = get().tabs.find((t) => p && viewPath(t.view) === p)
      if (here) return get().moveTabToWindow(here.id)
      if (p && (await window.api.claimOpen(p))) return // already in a window of its own
      await window.api.openWindow([ref])
    },

    receiveTab(ref) {
      // The window it came from closes its tab once the drop lands, so don't send it back there
      if (ref.kind === 'file') return get().openFile(ref.path, { newTab: true, force: true })
      if (ref.kind === 'canvas') return get().openCanvas(ref.path, { newTab: true, force: true })
      const { tabs, activeTab } = get()
      const tab = { id: ++nextId, view: fromRef(ref) }
      const at = tabs.findIndex((t) => t.id === activeTab) + 1
      setTabs([...tabs.slice(0, at), tab, ...tabs.slice(at)], tab.id)
    },

    activateTab: (id) => setTabs(get().tabs, id),

    cycleTab(step) {
      const { tabs, activeTab } = get()
      const i = tabs.findIndex((t) => t.id === activeTab)
      setTabs(tabs, tabs[(i + step + tabs.length) % tabs.length].id)
    },

    toggle: (dir) => set((s) => ({ expanded: { ...s.expanded, [dir]: !s.expanded[dir] } })),
    selectDir: (dir) => set({ selectedDir: dir }),

    async newNote(dir, name) {
      const target = dir ?? get().selectedDir
      // "New note" while in a project's tasks folder means a new task there
      const taskFolder = /^projects\/([^/]+)\/tasks(\/|$)/.exec(target)
      if (taskFolder && !name) {
        const task = await get().createTask(taskFolder[1], { title: 'New task' })
        if (task) await get().openFile(task)
        return task ?? ''
      }
      const path = await window.api.createNote(target, name)
      await get().refresh()
      await get().openFile(path)
      return path
    },

    async linkFile(dir) {
      try {
        const path = await window.api.linkFile(dir)
        if (!path) return
        await get().refresh()
        await get().openFile(path)
      } catch (e) {
        alert(`Couldn't link a file.

${(e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`)
      }
    },

    async newFolder(dir) {
      const target = dir ?? get().selectedDir
      const name = await get().ask('New folder', { placeholder: 'Folder name', action: 'Create' })
      if (!name) return
      const path = await window.api.createFolder(target, name)
      set((s) => ({ expanded: { ...s.expanded, [target]: true, [path]: true }, selectedDir: path }))
      await get().refresh()
    },

    async rename(path) {
      const name = await get().ask('Rename', { initial: baseName(path), action: 'Rename' })
      if (!name) return
      try {
        await get().renameTo(path, name)
      } catch (e) {
        alert(`Couldn't rename "${baseName(path)}".\n\n${(e as Error).message}`)
      }
    },

    async renameTo(path, name) {
      await flushEditors() // so link updates in other notes don't fight unsaved edits
      const to = await enqueue(async () => {
        // An open note's editor rewrites its own title; otherwise the main process does it
        const to = await window.api.rename(path, name, !isOpen(path))
        if (to === path) return to
        editors.forEach((e) => e.renamed(path, to))
        applyMove(path, to)
        return to
      })
      await get().refresh()
      return to
    },

    async move(path, destDir) {
      // Not into itself, nor into its own sub-pages
      const pages = pagesFolder(path)
      const inside = (dir: string) => destDir === dir || destDir.startsWith(dir + '/')
      if (parentOf(path) === destDir || inside(path) || (pages && inside(pages))) return null
      try {
        await flushEditors()
        const to = await enqueue(async () => {
          const to = await window.api.move(path, destDir)
          if (to === path) return to
          editors.forEach((e) => e.renamed(path, to))
          applyMove(path, to)
          set((s) => ({ expanded: { ...s.expanded, [destDir]: true } }))
          return to
        })
        await get().refresh()
        return to === path ? null : to
      } catch (e) {
        alert(`Couldn't move "${baseName(path)}".\n\n${(e as Error).message}`)
        return null
      }
    },

    async place(path, destDir, anchor) {
      const to = parentOf(path) === destDir ? path : await get().move(path, destDir)
      if (!to) return
      const name = to.slice(to.lastIndexOf('/') + 1)
      if (name === anchor.name) return
      const { tree, treeOrder } = get()
      const siblings = destDir ? (findNode(tree, destDir)?.children ?? []) : tree
      const names = arrange(siblings, treeOrder[destDir]).map((n) => n.name).filter((n) => n !== name)
      const at = names.indexOf(anchor.name)
      names.splice(at === -1 ? names.length : at + (anchor.after ? 1 : 0), 0, name)
      set({ treeOrder: { ...treeOrder, [destDir]: names } })
      await window.api.saveTreeOrder(destDir, names)
    },

    async duplicate(path) {
      try {
        await flushEditors()
        const to = await enqueue(() => window.api.duplicate(path))
        await get().refresh()
        if (to.toLowerCase().endsWith('.md')) await get().openFile(to)
      } catch (e) {
        alert(`Couldn't duplicate "${baseName(path)}".\n\n${(e as Error).message}`)
      }
    },

    async remove(path) {
      try {
        await flushEditors() // nothing left pending that could write the file back afterwards
        const done = await enqueue(() => window.api.trash(path))
        if (!done) return
        editors.forEach((e) => e.removed(path))
        const { tabs, activeTab } = get()
        const keep = tabs.filter((t) => !(t.view.kind === 'file' && movedPath(t.view.path, path, path)))
        setTabs(keep, keep.some((t) => t.id === activeTab) ? activeTab : (keep[0]?.id ?? 0))
        await get().refresh()
      } catch (e) {
        alert(`Couldn't delete "${baseName(path)}".\n\n${(e as Error).message}`)
      }
    },

    ask(title, opts = {}) {
      return new Promise((resolve) => {
        set({
          prompt: {
            title,
            ...opts,
            resolve: (v) => {
              set({ prompt: null })
              resolve(v)
            }
          }
        })
      })
    },

    setSaveState: (tabId, s) => set((st) => ({ saveStates: { ...st.saveStates, [tabId]: s } })),
    openMenu: (menu) => {
      get().menu?.onClose?.() // a menu replaced by another counts as dismissed
      set({ menu })
    },
    closeMenu: () => {
      const menu = get().menu
      set({ menu: null })
      menu?.onClose?.()
    },
    showNotice(text, error, extra) {
      const id = ++noticeId
      set({ notice: { id, text, error, ...extra } })
      setTimeout(() => get().notice?.id === id && set({ notice: null }), error || extra?.title ? 8000 : 5000)
    },
    runCommand(c) {
      const s = get()
      if ('nudge' in c && c.nudge) s.setNudge(c.nudge)
      if (c.kind === 'nudge') return
      if (c.kind === 'notice') s.showNotice(c.body, false, { title: c.title, open: c.open })
      else if (c.kind === 'new-note') s.newNote('notes') // from the jump list or tray: a plain note
      else if (c.kind === 'home') s.goHome()
      else if (c.kind === 'open') s.notes.includes(c.path) && s.openFile(c.path, { newTab: c.newTab, reveal: c.reveal })
      else if (c.kind === 'open-project') s.openProject(c.slug)
      else if (c.kind === 'open-board') s.openBoard(c.slug)
      else if (c.kind === 'open-plugin') s.openPlugin(c.plugin, c.view, c.state)
      else if (c.kind === 'reveal') s.revealFolder(c.path)
    },
    openPicker: (picker) => set({ picker, menu: null }),
    closePicker: () => set({ picker: null }),
    // Search and Git live in the Files section, so choosing them opens it
    setSidebarMode(sidebarMode) {
      const sidebarOpen = { ...get().sidebarOpen, files: true }
      saveSidebar(sidebarOpen)
      set({ sidebarMode, sidebarOpen })
    },

    revealFolder(path) {
      if (isContentWindow) return window.api.revealInMain(path) // no sidebar here
      const s = get()
      const expanded = { ...s.expanded }
      for (let dir = path; dir; dir = parentOf(dir)) expanded[dir] = true
      const sidebarOpen = { ...s.sidebarOpen, projects: { ...s.sidebarOpen.projects } }
      const project = /^projects\/([^/]+)/.exec(path)?.[1]
      let mode = s.sidebarMode
      if (project && path !== `projects/${project}`) sidebarOpen.projects[project] = true
      else if (path === 'notes' || path.startsWith('notes/')) sidebarOpen.notes = true
      else if (path === IDEAS_DIR || path.startsWith(`${IDEAS_DIR}/`)) sidebarOpen.ideas = true
      else {
        sidebarOpen.files = true
        mode = 'files'
      }
      saveSidebar(sidebarOpen)
      set({ expanded, sidebarOpen, sidebarMode: mode, selectedDir: path })
      // Once it's drawn: scroll to the folder's row and flash it
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const row =
            document.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`) ??
            document.querySelector<HTMLElement>(`[data-path="${CSS.escape(path + '.md')}"]`)
          if (!row) return
          row.scrollIntoView({ block: 'nearest' })
          row.classList.remove('flash')
          void row.offsetWidth // restart the animation
          row.classList.add('flash')
        })
      )
    },

    openIconPicker(path, at) {
      set({ iconPicker: { path, ...(at ?? get().lastMenuPos) }, menu: null })
    },

    closeIconPicker: () => set({ iconPicker: null }),

    async setIcon(path, icon) {
      // Show it at once; the main process writes .app/icons.json and tells every window
      set((s) => {
        const icons = { ...s.icons }
        if (icon) icons[path] = icon
        else delete icons[path]
        return { icons }
      })
      await window.api.setIcon(path, icon)
    },

    toggleSection(section) {
      const cur = get().sidebarOpen
      const sidebarOpen = { ...cur, [section]: !cur[section] }
      saveSidebar(sidebarOpen)
      set({ sidebarOpen })
    },

    async reorderProjects(slugs) {
      const rank = (slug: string) => (slugs.includes(slug) ? slugs.indexOf(slug) : slugs.length)
      set({ projects: [...get().projects].sort((a, b) => rank(a.slug) - rank(b.slug)) })
      await window.api.saveProjectOrder(slugs)
    },

    setProjectOpen(slug, open) {
      const cur = get().sidebarOpen
      const sidebarOpen = { ...cur, projects: { ...cur.projects, [slug]: open } }
      saveSidebar(sidebarOpen)
      set({ sidebarOpen })
    },
    toggleBacklinks: () => set((s) => ({ backlinksOpen: !s.backlinksOpen })),
    toggleToc() {
      const tocOpen = !get().tocOpen
      saveToc(tocOpen)
      set({ tocOpen })
    },

    toggleRaw(docId) {
      set((s) => ({ rawDocs: { ...s.rawDocs, [docId]: !s.rawDocs[docId] } }))
    },

    async navigate(step) {
      const s = get()
      // Skip anywhere that has since been deleted
      const exists = (r: ViewRef) =>
        r.kind === 'file'
          ? s.notes.includes(r.path)
          : r.kind === 'canvas'
            ? s.boards.includes(r.path)
            : r.kind === 'project' || r.kind === 'board' || r.kind === 'gallery' || r.kind === 'roadmap'
              ? s.projects.some((p) => p.slug === r.slug)
              : true
      const list = (step < 0 ? s.navBack : s.navForward).filter(exists)
      const target = list.pop()
      if (!target || !navHere) return set(step < 0 ? { navBack: [] } : { navForward: [] })
      const left = navHere
      const open = s.tabs.find((t) => navKey(toRef(t.view)) === navKey(target))
      navigating = true
      try {
        if (open) setTabs(s.tabs, open.id)
        else if (target.kind === 'file') await s.openFile(target.path)
        else if (target.kind === 'canvas') await s.openCanvas(target.path)
        else if (target.kind === 'project') s.openProject(target.slug)
        else if (target.kind === 'board') s.openBoard(target.slug)
        else if (target.kind === 'gallery') s.openGallery(target.slug)
        else if (target.kind === 'roadmap') s.openRoadmap(target.slug)
        else if (target.kind === 'plugin') s.openPlugin(target.plugin, target.view, target.state)
        else if (target.kind === 'history') s.openHistory(target.path)
        else if (target.kind === 'settings') s.openSettings()
        else s.goHome()
      } finally {
        navigating = false
      }
      // Open in another window, which came forward instead: nothing changed here
      const arrived = navKey(navHere) === navKey(target)
      const other = step < 0 ? s.navForward : s.navBack
      const opposite = arrived ? [...other, left].slice(-NAV_LIMIT) : other
      set(step < 0 ? { navBack: list, navForward: opposite } : { navForward: list, navBack: opposite })
    },
    clearReveal: () => set({ reveal: null })
  }
})

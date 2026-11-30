import type { Prefs } from './prefs'
import type { PluginInfo, PluginResult } from './pluginApi'

export interface TreeNode {
  name: string
  /** Vault-relative path using forward slashes */
  path: string
  type: 'file' | 'dir'
  children?: TreeNode[]
}

/** Folder path ('' = vault root) → the names in it, in the order chosen by dragging */
export type TreeOrder = Record<string, string[]>

export interface VaultInfo {
  path: string
  name: string
}

export interface VaultStats {
  notes: number
  projects: number
}

export interface ChangeEvent {
  event: 'add' | 'change' | 'unlink' | 'addDir' | 'unlinkDir'
  path: string
}

/** A note that links to another, with the lines the links are on */
export interface Backlink {
  path: string
  lines: { line: number; text: string }[]
}

export interface SearchHit {
  path: string
  /** Matching lines (1-based) with [start, end) ranges of the matched terms */
  lines: { line: number; text: string; ranges: [number, number][] }[]
}

export const PROJECT_STATUSES = ['idea', 'active', 'paused', 'done'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

/** What lives in a project's project.md frontmatter */
export interface ProjectSettings {
  title: string
  status: ProjectStatus
  /** Prefix for task IDs, e.g. "WEB" → WEB-001 */
  key: string
  tags: string[]
  created: string
  /** The project's own code repository (separate from the vault's git) */
  repo: { path: string; remote: string }
  links: { title: string; url: string }[]
  bookmarks: { title: string; path: string }[]
  /** Folders on this PC whose pictures and videos make up the project's gallery */
  galleries: { title: string; path: string }[]
  /** The project's own accent colour; null = use the app's */
  colors: { accent: string } | null
}

export interface Project extends ProjectSettings {
  /** Folder name under projects/ */
  slug: string
  /** Vault-relative folder, "projects/<slug>" */
  dir: string
  /** project.md body without its "# Title" line */
  overview: string
  /** Newest modification time of anything in the project (ms) */
  updated: number
  hasFile: boolean
}

/**
 * A linked doc: a doc whose frontmatter `source` names a file in the project's repo, shown read-only
 * in place of the doc's own text (see src/main/linkedDocs.ts)
 */
export interface LinkedDoc {
  /** As written in the doc's frontmatter */
  source: string
  /** Full path of the file it names ('' when that can't be worked out) */
  file: string
  /** Folder that pictures and links in the file may reach into: the repo, or the file's folder for a full-path source */
  root: string
  /** The file's text; null when there's nothing to show (see `problem`) */
  content: string | null
  /** When the file last changed (ms) */
  modified: number
  /** Why there's nothing to show: no repo folder, missing file… */
  problem?: string
  /** Text under the doc's own frontmatter, shown as a note above the file */
  note: string
}

/** What a gallery shows (what Chromium can draw and play) */
export const GALLERY_IMAGE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif', 'svg']
export const GALLERY_VIDEO_EXT = ['mp4', 'webm', 'mov', 'm4v', 'mkv', 'ogv']

export interface GalleryItem {
  /** Full path on this PC */
  path: string
  name: string
  kind: 'image' | 'video'
  /** Which of the project's gallery folders it's in (index into Gallery.folders) */
  folder: number
  /** Sub-folder inside that folder, forward slashes ('' = directly in it) */
  sub: string
  size: number
  /** When the file last changed (ms) */
  modified: number
}

export interface Gallery {
  folders: { title: string; path: string; missing: boolean }[]
  items: GalleryItem[]
  /** There were more files than the gallery shows */
  truncated: boolean
}

export const TASK_STATUSES = ['backlog', 'todo', 'doing', 'done'] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]
export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  backlog: 'Backlog',
  todo: 'To do',
  doing: 'Doing',
  done: 'Done'
}
export const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const
export type Priority = (typeof PRIORITIES)[number]
export const PRIORITY_LABEL: Record<Priority, string> = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' }
/** Highest first: the order for menus, dropdowns and sorting */
export const PRIORITIES_DESC: readonly Priority[] = [...PRIORITIES].reverse()

/**
 * A task with this label is assigned to Claude Code. It's an ordinary label, so it lives in the task's frontmatter,
 * shows wherever labels do, and the board's filter box finds it like any other.
 */
export const CLAUDE_LABEL = 'claude'
const isClaudeLabel = (l: string) => l.trim().toLowerCase() === CLAUDE_LABEL
export const isForClaude = (t: { labels: string[] }) => t.labels.some(isClaudeLabel)
/** The labels with the Claude one added (last) or taken out */
export const assignClaude = (labels: string[], on: boolean) => [...labels.filter((l) => !isClaudeLabel(l)), ...(on ? [CLAUDE_LABEL] : [])]

/** Editable task fields (frontmatter of projects/<slug>/tasks/<ID>.md) */
export interface TaskFields {
  title: string
  status: TaskStatus
  priority: Priority
  /** YYYY-MM-DD or '' */
  due: string
  labels: string[]
  /**
   * When the task was archived (YYYY-MM-DD), or '' if it isn't. Archived tasks keep their status but are hidden from
   * the board, Home, the project page and nudges until shown with the board's Archived chip.
   */
  archived: string
  /** Name of the project's milestone this task belongs to (its file name in milestones/), or '' */
  milestone: string
}

export const MILESTONE_STATUSES = ['planned', 'active', 'done'] as const
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number]
export const MILESTONE_STATUS_LABEL: Record<MilestoneStatus, string> = { planned: 'Planned', active: 'Active', done: 'Done' }

/** Editable milestone fields (frontmatter of projects/<slug>/milestones/<Name>.md) */
export interface MilestoneFields {
  /** Target date YYYY-MM-DD, or '' for "Someday" */
  target: string
  status: MilestoneStatus
}

export interface Milestone extends MilestoneFields {
  /** Vault-relative path of the milestone note */
  path: string
  project: string
  /** The file name without .md: what tasks put in their `milestone:` */
  name: string
}

export interface Task extends TaskFields {
  /** Vault-relative path of the task note */
  path: string
  /** e.g. WR-001 */
  id: string
  project: string
  created: string
  /** Set when the task moved to Done (YYYY-MM-DD) */
  completed: string
}

export interface GitStatus {
  isRepo: boolean
  branch: string
  /** Changed files (vault-relative) with git's two-letter code, e.g. "M", "A", "?" */
  files: { path: string; code: string }[]
  conflicted: string[]
  ahead: number
  behind: number
  hasRemote: boolean
  /** The remote pushes go to, with any password or token in the URL removed */
  remoteUrl?: string
  /** Why the last push failed, until one succeeds */
  pushError?: string
  /** When this session last pushed (ISO) */
  lastPush?: string
  lastCommit: { hash: string; date: string; message: string } | null
  /** Set when git itself isn't installed or failed */
  error?: string
}

export interface GitCommit {
  hash: string
  date: string
  message: string
  author: string
}

/** Per-vault settings in .app/settings.json (committed with the vault) */
export interface VaultSettings {
  version: number
  git: { autoCommit: boolean; autoPush: boolean; intervalMinutes: number }
  /** notes/Captures and inbox.md have been moved to ideas/ (done once, on opening the vault) */
  ideasMoved?: boolean
}

/** Things the main process asks the UI to do (jump list, tray, toasts, second launches) */
/** A tab's content in a form that can travel between windows (and be saved for next launch) */
export type ViewRef =
  | { kind: 'home' }
  | { kind: 'settings' }
  | { kind: 'file'; path: string }
  | { kind: 'canvas'; path: string }
  | { kind: 'history'; path: string }
  | { kind: 'project'; slug: string }
  | { kind: 'board'; slug: string }
  | { kind: 'gallery'; slug: string }
  | { kind: 'roadmap'; slug: string }
  /** A page of a plugin (docs/plugins.md); `state` is the tab's own, saved with it */
  | { kind: 'plugin'; plugin: string; view: string; state?: unknown }

/** Shown as a banner when Bill clicks a nudge, so he can mute or snooze it */
export interface NudgeInfo {
  key: string
  message: string
  /** Set for nudges shown inside the app (no toast was clicked yet) */
  title?: string
  open?: AppCommand
}

export type AppCommand =
  | { kind: 'new-note' }
  | { kind: 'home' }
  | { kind: 'capture' }
  | { kind: 'open'; path: string; nudge?: NudgeInfo; reveal?: { line: number; query?: string }; newTab?: boolean }
  | { kind: 'search' }
  | { kind: 'open-project'; slug: string; nudge?: NudgeInfo }
  | { kind: 'open-board'; slug: string }
  | { kind: 'snooze'; minutes: number }
  | { kind: 'reveal'; path: string }
  /** A plugin's toast, or host.openView, opens one of its views */
  | { kind: 'open-plugin'; plugin: string; view: string; state?: unknown }
  /** A notification shown in the app's corner (used when the window is in front); clicking it runs `open` */
  | { kind: 'notice'; title: string; body: string; open?: AppCommand }
  /** Show a nudge as a banner in the app (used when the window is in front) */
  | { kind: 'nudge'; nudge: NudgeInfo }

export interface DesktopInfo {
  packaged: boolean
  /** The quick-capture hotkey actually registered ('' if none or taken by another app) */
  hotkey: string
  searchHotkey: string
}

export interface Api {
  getVault(): Promise<VaultInfo | null>
  openVault(): Promise<VaultInfo | null>
  tree(): Promise<TreeNode[]>
  stats(): Promise<VaultStats>
  read(rel: string): Promise<string>
  write(rel: string, content: string): Promise<void>
  createNote(dirRel: string, name?: string): Promise<string>
  createFolder(dirRel: string, name: string): Promise<string>
  /**
   * Rename/move/duplicate return the new vault-relative path (unchanged if nothing happened).
   * Rename and move also update [[links]] in other notes that pointed at what moved.
   */
  rename(rel: string, newName: string, syncHeading: boolean): Promise<string>
  move(rel: string, destDirRel: string): Promise<string>
  duplicate(rel: string): Promise<string>
  /** Asks for confirmation, then moves to the Recycle Bin. Resolves false if cancelled. */
  trash(rel: string): Promise<boolean>
  search(query: string): Promise<SearchHit[]>
  backlinks(rel: string): Promise<Backlink[]>
  projects(): Promise<Project[]>
  /** Returns the new project's slug */
  createProject(name: string): Promise<string>
  saveProject(slug: string, settings: ProjectSettings): Promise<void>
  /** Sidebar order of projects, by slug (.app/project-order.json) */
  saveProjectOrder(slugs: string[]): Promise<void>
  /** Hand-made order of the sidebar tree: folder → names (.app/tree-order.json) */
  treeOrder(): Promise<TreeOrder>
  saveTreeOrder(dir: string, names: string[]): Promise<void>
  /** Outside-the-vault paths (repo folder, bookmarks); only paths a project lists are allowed */
  openPath(path: string): Promise<void>
  revealPath(path: string): Promise<void>
  openInCode(path: string): Promise<void>
  pickPath(kind: 'file' | 'folder'): Promise<string | null>
  /** The pictures and videos in a project's gallery folders (see src/main/gallery.ts) */
  gallery(slug: string): Promise<Gallery>
  /** Open a gallery file in its default app, or show it in Explorer */
  galleryAct(path: string, action: 'open' | 'reveal'): Promise<void>
  /** Copy a picture to the clipboard as an image; false when the page has to convert it first (see galleryCopyPng) */
  galleryCopy(path: string): Promise<boolean>
  galleryRead(path: string): Promise<Uint8Array>
  galleryCopyPng(png: Uint8Array): Promise<void>
  /** Start dragging a gallery file out of the window */
  galleryDrag(path: string): void
  /** What a doc links to; null for an ordinary doc. Also starts watching the file (see onLinkedChanged) */
  linkedDoc(rel: string): Promise<LinkedDoc | null>
  /** Open the linked file (default app or VS Code), show it in Explorer, or follow a relative link written in it */
  linkedAct(rel: string, action: 'open' | 'code' | 'reveal' | 'link', href?: string): Promise<void>
  /** Pick a markdown file from the project's repo and make a doc in `dir` that shows it; null if cancelled */
  linkFile(dir: string): Promise<string | null>
  /** A linked file changed on disk (its full path) */
  onLinkedChanged(cb: (file: string) => void): () => void
  /** Optional Claude Code integration (nothing else depends on it) */
  claudeStatus(slug?: string): Promise<ClaudeStatus>
  claudeConnect(): Promise<void>
  claudeDisconnect(): Promise<void>
  claudeInstructions(slug: string): Promise<void>
  /** Slugs of the projects set up for Claude Code (connector registered, instructions in the repo) */
  claudeProjects(): Promise<string[]>
  claudeOpen(slug: string, where: 'app' | 'terminal'): Promise<void>
  /** A new session in the task's project repo, starting on that task */
  claudeSendTask(rel: string, where: 'app' | 'terminal'): Promise<void>
  /** Changes made through the connector, newest first (one project, or all) */
  claudeChanges(slug?: string, limit?: number): Promise<ClaudeChange[]>
  /** Undo one; false if cancelled */
  claudeUndo(id: string): Promise<boolean>
  /** All tasks, or one project's */
  tasks(project?: string): Promise<Task[]>
  /** Returns the new task's path */
  createTask(project: string, fields: Partial<TaskFields>): Promise<string>
  updateTask(rel: string, patch: Partial<TaskFields>): Promise<Task>
  /** Archive (on) or un-archive several tasks; returns how many changed */
  archiveTasks(rels: string[], on: boolean): Promise<number>
  /** All milestones, or one project's (projects/<slug>/milestones/*.md) */
  milestones(project?: string): Promise<Milestone[]>
  /** Returns the new milestone's path */
  createMilestone(project: string, name: string, fields?: Partial<MilestoneFields>): Promise<string>
  updateMilestone(rel: string, patch: Partial<MilestoneFields>): Promise<Milestone>
  vaultSettings(): Promise<VaultSettings>
  saveVaultSettings(settings: VaultSettings): Promise<void>
  gitStatus(): Promise<GitStatus>
  gitInit(): Promise<void>
  /** Resolves false when there was nothing to commit */
  gitCommit(message: string): Promise<boolean>
  gitPull(): Promise<string>
  gitPush(): Promise<void>
  /** Point the vault at a remote, turn on auto-commit and auto-push, and push now */
  gitConnectRemote(url: string): Promise<void>
  gitLog(file?: string): Promise<GitCommit[]>
  /** Patch for a commit, or uncommitted changes when hash is "working" */
  gitDiff(hash: string, file?: string): Promise<string>
  recent(): Promise<string[]>
  touchRecent(rel: string): Promise<string[]>
  reveal(rel: string): Promise<void>
  onChanged(cb: (events: ChangeEvent[]) => void): () => void
  /** Fires after commits the app made by itself (auto-commit) */
  onGitChanged(cb: () => void): () => void
  onCommand(cb: (c: AppCommand) => void): () => void
  prefs(): Promise<Prefs>
  savePrefs(prefs: Prefs): Promise<Prefs>
  desktopInfo(): Promise<DesktopInfo>
  /** Quick capture window: save as a new note in ideas/, then close */
  captureAdd(text: string): Promise<void>
  captureClose(): void
  /** Search popup: open a result in the main window (closes the popup) */
  searchOpen(path: string, reveal?: { line: number; query?: string }, newTab?: boolean): void
  searchClose(): void
  /** Fit the popup window to its content */
  popupHeight(px: number): void
  /** Open views in a new window of their own (under the pointer when a tab is dragged out) */
  openWindow(views: ViewRef[], atCursor?: boolean): Promise<void>
  /** Which window this is */
  windowInfo(): Promise<{ id: number; main: boolean }>
  /** If another window already has this note/board open, switch to it there and resolve true */
  claimOpen(path: string): Promise<boolean>
  /** Tell the main process what this window has open */
  reportWindowState(state: { views: ViewRef[]; paths: string[] }): void
  showMain(): void
  /** From a content window: bring up the main window with this folder shown in its sidebar */
  revealInMain(path: string): void
  /** Close this window (content windows only) */
  closeWindow(): void
  /** Another window renamed/moved something */
  onMoved(cb: (from: string, to: string) => void): () => void
  /** Another window deleted something */
  onRemoved(cb: (path: string) => void): () => void
  /** Another window is about to rename/move/delete: save unsaved edits now */
  onFlushRequest(cb: () => Promise<void>): () => void
  onPrefsChanged(cb: (prefs: Prefs) => void): () => void
  /** Clipboard and selection actions for context menus */
  editAction(action: 'cut' | 'copy' | 'paste' | 'selectAll'): void
  /** Icons by vault-relative path: an emoji, or "img:<file>" for a stored picture */
  icons(): Promise<Record<string, string>>
  setIcon(path: string, icon: string | null): Promise<void>
  /** Pick an image file and use it as the icon; null if cancelled */
  iconFromFile(path: string): Promise<string | null>
  /** Download an image and use it as the icon */
  iconFromUrl(path: string, url: string): Promise<string>
  /** Open Windows' emoji panel (it types into the focused box) */
  showEmojiPanel(): void
  /** Save a picture for a note in attachments/; resolves to its vault-relative path */
  saveAttachment(name: string, data: Uint8Array): Promise<string>
  /** Pick a picture file and save it the same way; null if cancelled */
  pickAttachment(): Promise<string | null>
  onIconsChanged(cb: () => void): () => void
  /** Font families installed on this PC (sorted) */
  installedFonts(): Promise<string[]>
  /** Match the native title-bar buttons to the page's colours */
  setChrome(background: string, symbols: string): void
  /** Zip the vault into the backup folder now; returns the file written */
  backupNow(): Promise<string>
  /** New Excalidraw board in a folder; returns its path */
  createBoard(dir: string, name: string): Promise<string>
  /** Show a nudge right away (ignores timing rules; for trying it out) */
  nudgeNow(): Promise<void>
  /** Plugins found, with their switches and status (docs/plugins.md) */
  plugins(): Promise<PluginInfo[]>
  pluginEnable(id: string, on: boolean): Promise<void>
  pluginRestart(id: string): Promise<void>
  /** Open the plugin's plugin.log */
  pluginOpenLog(id: string): Promise<void>
  /** Load a plugin from a folder in place (it starts off); throws if the folder has no plugin.json */
  pluginAddDevPath(dir: string): Promise<void>
  pluginRemoveDevPath(dir: string): Promise<void>
  /** A page's waypoint.call, forwarded to the plugin; errors come back as data so `status` survives */
  pluginCall(id: string, method: string, params: unknown): Promise<PluginResult>
  /** A page's waypoint.openExternal (http(s), mailto, claude:// only) */
  pluginOpenExternal(url: string): Promise<void>
  /** A plugin was switched on or off, started, stopped or failed, or the list of plugins changed */
  onPluginsChanged(cb: () => void): () => void
  /** A plugin's main module sent an event with host.emit (to every window; each forwards it to its pages) */
  onPluginEvent(cb: (plugin: string, event: string, data: unknown) => void): () => void
}

/** Whether Claude Code is installed and knows about Waypoint (see src/main/claudeCode.ts) */
export interface ClaudeStatus {
  /** The claude command was found */
  cli: boolean
  /** The connector in Claude Code's user config: missing, pointing at this Waypoint, or at an old install */
  connector: 'missing' | 'connected' | 'outdated'
  /** The project's repo has Waypoint's section in CLAUDE.local.md */
  instructions: boolean
  /** Name it's registered under ("waypoint", or "waypoint-dev" for dev builds) */
  serverName: string
}

/** One change made through the Claude Code connector (a line of .app/claude-log.jsonl) */
export interface ClaudeChange {
  id: string
  /** ISO time */
  at: string
  /** Connector tool, e.g. "update_task" */
  tool: string
  action: 'created' | 'updated' | 'renamed' | 'moved' | 'appended'
  /** Vault-relative path after the change (a folder for a new project) */
  path: string
  /** Where it was before a rename/move */
  from?: string
  summary: string
  /** Folder the Claude Code session ran in */
  session: string
  /** Hash of the file right after the change, to spot later edits before undoing */
  afterHash?: string
  /** The old text was kept, so undo can restore it */
  hasSnapshot?: boolean
  /** Undone from the app */
  undone?: boolean
}

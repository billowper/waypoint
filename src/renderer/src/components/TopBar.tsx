import { useState, type ReactNode, type DragEvent, type MouseEvent } from 'react'
import { baseName } from '@shared/names'
import type { Project, ViewRef } from '@shared/types'
import type { PluginInfo } from '@shared/pluginApi'
import { flushEditors, isContentWindow, toRef, useStore, type Tab } from '../store'
import { projectMenu, showMenu, tabMenu, treeMenu } from '../menus'
import Icon, { noteDefault } from './Icon'
import { pluginGlyph } from './pluginIcons'

const SAVE_LABEL = { saved: 'Saved', saving: 'Saving…', unsaved: 'Edited', error: 'Save failed' }

// Dragging tabs between windows: the tab travels as JSON; a second type names the source window,
// because drag data can only be read on drop but the list of types is visible while hovering.
const TAB_TYPE = 'application/x-waypoint-tab'
let myWindowId = -1
window.api.windowInfo().then((w) => (myWindowId = w.id))
const fromType = (id: number) => `application/x-waypoint-from-${id}`

export function tabTitle(t: Tab, projects: Project[], plugins: PluginInfo[] = useStore.getState().plugins): string {
  const v = t.view
  if (v.kind === 'plugin') {
    const info = plugins.find((p) => p.id === v.plugin && p.status !== 'invalid')
    const title = info?.views.find((x) => x.id === v.view)?.title ?? `${v.plugin}: ${v.view}`
    // A view opened for a project (project button) says which
    const slug = (v.state as { project?: unknown } | undefined)?.project
    const project = typeof slug === 'string' ? (projects.find((x) => x.slug === slug)?.title ?? slug) : ''
    return project ? `${title} · ${project}` : title
  }
  if (v.kind === 'file') return baseName(v.path)
  if (v.kind === 'canvas') return baseName(v.path).replace(/\.excalidraw$/i, '')
  if (v.kind === 'project' || v.kind === 'board' || v.kind === 'gallery' || v.kind === 'roadmap') {
    const title = projects.find((p) => p.slug === v.slug)?.title ?? v.slug
    return v.kind === 'board' ? `${title} · tasks` : v.kind === 'gallery' ? `${title} · gallery` : v.kind === 'roadmap' ? `${title} · roadmap` : title
  }
  if (v.kind === 'settings') return 'Settings'
  if (v.kind === 'history') return `History · ${v.path ? baseName(v.path) : 'vault'}`
  return 'Home'
}

/** The glyph for a plugin tab: its view's icon */
function pluginIcon(t: Tab, plugins: PluginInfo[]): ReactNode {
  const v = t.view
  if (v.kind !== 'plugin') return null
  return pluginGlyph(plugins.find((p) => p.id === v.plugin)?.views.find((x) => x.id === v.view)?.icon)
}

/** Tab strip across the top of the window (also the window's drag area) */
export function TabBar() {
  const { tabs, activeTab, activateTab, closeTab, newTab, projects, plugins, moveTabToWindow, receiveTab, navBack, navForward, navigate } = useStore()
  const [dropHere, setDropHere] = useState(false)

  const onMouseDown = (t: Tab) => (e: MouseEvent) => {
    if (e.button === 1) {
      e.preventDefault()
      closeTab(t.id) // middle-click closes, like a browser
    }
  }

  const onDragStart = (t: Tab) => (e: DragEvent) => {
    e.dataTransfer.setData(TAB_TYPE, JSON.stringify(toRef(t.view)))
    e.dataTransfer.setData(fromType(myWindowId), '')
    e.dataTransfer.effectAllowed = 'move'
    void flushEditors() // whichever window it lands in reads the latest text
  }

  const onDragEnd = (t: Tab) => (e: DragEvent) => {
    // Dropped on another Waypoint window's tabs: it opened there, so let go of it here
    if (e.dataTransfer.dropEffect === 'move') return closeTab(t.id)
    // Dropped outside any Waypoint window: give it a window of its own, under the pointer
    const outside =
      (e.clientX !== 0 || e.clientY !== 0) &&
      (e.clientX < 0 || e.clientY < 0 || e.clientX > window.innerWidth || e.clientY > window.innerHeight)
    if (outside) moveTabToWindow(t.id, true)
  }

  const acceptsDrop = (e: DragEvent) =>
    e.dataTransfer.types.includes(TAB_TYPE) && !e.dataTransfer.types.includes(fromType(myWindowId))

  return (
    <header
      className={`tabbar ${dropHere ? 'drop-tabs' : ''}`}
      onDragOver={(e) => {
        if (!acceptsDrop(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setDropHere(true)
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDropHere(false)}
      onDrop={(e) => {
        setDropHere(false)
        if (!acceptsDrop(e)) return
        e.preventDefault()
        try {
          receiveTab(JSON.parse(e.dataTransfer.getData(TAB_TYPE)) as ViewRef)
        } catch {
          /* not a tab after all */
        }
      }}
    >
      {isContentWindow && (
        <button className="window-home icon-btn" title="Show the main Waypoint window" onClick={() => window.api.showMain()}>
          ◆
        </button>
      )}
      <div className="nav-arrows">
        <button className="icon-btn" title="Back (Alt+Left)" disabled={!navBack.length} onClick={() => navigate(-1)}>
          ←
        </button>
        <button className="icon-btn" title="Forward (Alt+Right)" disabled={!navForward.length} onClick={() => navigate(1)}>
          →
        </button>
      </div>
      <div className="tabs">
        {tabs.map((t) => (
          <div
            key={t.id}
            className={`tab ${t.id === activeTab ? 'active' : ''}`}
            title={(t.view.kind === 'file' ? t.view.path : tabTitle(t, projects, plugins)) + '\nDrag out of the window to open it in its own'}
            draggable
            onDragStart={onDragStart(t)}
            onDragEnd={onDragEnd(t)}
            onMouseDown={onMouseDown(t)}
            onContextMenu={(e) => showMenu(e, tabMenu(t))}
          >
            <button className="tab-title" onClick={() => activateTab(t.id)}>
              {t.view.kind === 'home' && <span className="tab-icon">⌂</span>}
              {t.view.kind === 'project' && <Icon path={`projects/${t.view.slug}`} fallback={<span className="tab-icon">◇</span>} />}
              {t.view.kind === 'board' && <Icon path={`projects/${t.view.slug}`} fallback={<span className="tab-icon">▦</span>} />}
              {t.view.kind === 'gallery' && <Icon path={`projects/${t.view.slug}`} fallback={<span className="tab-icon">🖼</span>} />}
              {t.view.kind === 'roadmap' && <Icon path={`projects/${t.view.slug}`} fallback={<span className="tab-icon">◆</span>} />}
              {t.view.kind === 'canvas' && <Icon path={t.view.path} fallback={<span className="tab-icon">✎</span>} />}
              {t.view.kind === 'plugin' && <span className="tab-icon">{pluginIcon(t, plugins)}</span>}
              {t.view.kind === 'file' && <Icon path={t.view.path} fallback={noteDefault(t.view.path, /^projects\/[^/]+\/tasks\//.test(t.view.path))} />}
              {tabTitle(t, projects, plugins)}
            </button>
            <button className="tab-close" title="Close tab (Ctrl+W)" onClick={() => closeTab(t.id)}>
              ×
            </button>
          </div>
        ))}
        <button className="tab-new icon-btn" title="New tab (Ctrl+T)" onClick={newTab}>
          ＋
        </button>
      </div>
    </header>
  )
}

/** Folder path, title (click to rename) and note actions for the open note */
export function PathBar() {
  const { view, activeTab, saveStates, rawDocs, toggleRaw, rename, backlinksOpen, toggleBacklinks, tocOpen, toggleToc, openHistory, git, projects, notes, openFile, openProject, openBoard, revealFolder, openIconPicker } =
    useStore()
  if (view.kind !== 'file') return null
  const crumbs = view.path.replace(/\.md$/i, '').split('/')
  const saveState = saveStates[activeTab] ?? 'saved'
  // Folder crumbs: a project's own folder opens the project; any other folder is shown in the sidebar
  const folderAt = (i: number) => view.path.split('/').slice(0, i + 1).join('/')
  // A project's tasks folder is its task board
  const boardAt = (dir: string) => /^projects\/([^/]+)\/tasks$/.exec(dir)?.[1] ?? null
  const projectAt = (dir: string) => {
    const m = /^projects\/([^/]+)$/.exec(dir)
    return m && projects.some((p) => p.slug === m[1]) ? m[1] : null
  }

  return (
    <div className="pathbar">
      <button className={`icon-btn ${tocOpen ? 'on' : ''}`} title="Contents (Ctrl+Shift+O)" onClick={toggleToc}>
        ☰
      </button>
      <nav className="crumbs">
        {crumbs.map((c, i) =>
          i === crumbs.length - 1 ? (
            <span key={i} className="crumb-last">
              {/* The note's icon, right by its name (click to choose one) */}
              <button
                className="crumb-icon"
                title="Icon"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect()
                  openIconPicker(view.path, { x: r.left, y: r.bottom + 4 })
                }}
              >
                <Icon path={view.path} fallback={noteDefault(view.path, /^projects\/[^/]+\/tasks\//.test(view.path)) ?? <span className="icon-add">☺</span>} />
              </button>
              <button className="crumb current" title="Rename (F2)" onClick={() => rename(view.path)}>
                {c}
              </button>
            </span>
          ) : (
            (() => {
              const dir = folderAt(i)
              const slug = projectAt(dir)
              // The folder of a note's sub-pages stands for that note
              const parentNote = notes.includes(`${dir}.md`) ? `${dir}.md` : null
              return (
                <button
                  key={i}
                  className="crumb link"
                  title={slug ? 'Open the project' : boardAt(dir) ? 'Open the task board' : parentNote ? 'Open this page' : 'Show this folder in the sidebar'}
                  onClick={(e) => {
                    const board = boardAt(dir)
                    if (slug) openProject(slug, { newTab: e.ctrlKey })
                    else if (board) openBoard(board, { newTab: e.ctrlKey })
                    else if (parentNote) openFile(parentNote, { newTab: e.ctrlKey })
                    else revealFolder(dir)
                  }}
                  onContextMenu={(e) => showMenu(e, slug ? projectMenu(slug) : treeMenu(dir, 'dir'))}
                >
                  {slug ? (projects.find((p) => p.slug === slug)?.title ?? c) : c}
                </button>
              )
            })()
          )
        )}
      </nav>
      <span className={`save-state ${saveState}`}>{SAVE_LABEL[saveState]}</span>
      <button
        className={`icon-btn md-toggle ${rawDocs[view.docId] ? 'on' : ''}`}
        title={rawDocs[view.docId] ? 'Back to the page (Ctrl+Shift+M)' : 'Show the markdown (Ctrl+Shift+M)'}
        onClick={() => toggleRaw(view.docId)}
      >
        M↓
      </button>
      {git?.isRepo && (
        <button className="icon-btn" title="History of this note" onClick={(e) => openHistory(view.path, { newTab: e.ctrlKey })}>
          ⟲
        </button>
      )}
      <button className="icon-btn" title="Show in Explorer" onClick={() => window.api.reveal(view.path)}>
        ⧉
      </button>
      <button
        className={`icon-btn ${backlinksOpen ? 'on' : ''}`}
        title="Linked from (Ctrl+Shift+B)"
        onClick={toggleBacklinks}
      >
        ⇠
      </button>
    </div>
  )
}

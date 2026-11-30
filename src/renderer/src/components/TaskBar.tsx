import { useEffect, useState } from 'react'
import { PRIORITIES_DESC, PRIORITY_LABEL, TASK_STATUSES, TASK_STATUS_LABEL, type Priority, type TaskStatus } from '@shared/types'
import { isForClaude } from '@shared/types'
import { claudeOn, useStore } from '../store'
import { sendItems, sendToClaude, setForClaude, showMenu } from '../menus'
import { dueState } from './Board'

/** Task properties for the open task note, edited without touching its YAML */
export default function TaskBar({ path }: { path: string }) {
  const { tasks, milestones, updateTask, archiveTasks, openBoard, prefs } = useStore()
  const task = tasks.find((t) => t.path === path)
  const [title, setTitle] = useState(task?.title ?? '')
  const [labels, setLabels] = useState(task?.labels.join(', ') ?? '')
  const canAssign = useStore((s) => !!task && claudeOn(s, task.project))
  const refreshClaude = useStore((s) => s.refreshClaude)
  useEffect(() => void refreshClaude(), [task?.project, refreshClaude])

  useEffect(() => {
    setTitle(task?.title ?? '')
    setLabels(task?.labels.join(', ') ?? '')
  }, [task?.title, task?.labels.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!task) return null
  const assigned = isForClaude(task)
  const commitTitle = () => title.trim() && title.trim() !== task.title && updateTask(path, { title: title.trim() })
  const commitLabels = () => {
    const next = labels.split(',').map((l) => l.trim()).filter(Boolean)
    if (next.join(',') !== task.labels.join(',')) updateTask(path, { labels: next })
  }

  return (
    <div className="taskbar">
      <button className="task-id link" title="Open the board" onClick={() => openBoard(task.project)}>
        {task.id}
      </button>
      <input
        className="tb-title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={commitTitle}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
        aria-label="Task title"
      />
      <select value={task.status} onChange={(e) => updateTask(path, { status: e.target.value as TaskStatus })}>
        {TASK_STATUSES.map((s) => (
          <option key={s} value={s}>
            {TASK_STATUS_LABEL[s]}
          </option>
        ))}
      </select>
      <select value={task.priority} aria-label="Priority" title="Priority" onChange={(e) => updateTask(path, { priority: e.target.value as Priority })}>
        {PRIORITIES_DESC.map((p) => (
          <option key={p} value={p}>
            {PRIORITY_LABEL[p]}
          </option>
        ))}
      </select>
      <input
        type="date"
        className={`due ${dueState(task)}`}
        value={task.due}
        onChange={(e) => updateTask(path, { due: e.target.value })}
        aria-label="Due date"
      />
      {(() => {
        const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
        const ms = milestones
          .filter((m) => m.project === task.project && (m.status !== 'done' || same(m.name, task.milestone)))
          .sort((a, b) => (a.target || '9999').localeCompare(b.target || '9999') || a.name.localeCompare(b.name))
        if (!ms.length && !task.milestone) return null
        const current = ms.find((m) => same(m.name, task.milestone))?.name ?? task.milestone
        return (
          <select
            className="tb-milestone"
            value={current}
            aria-label="Milestone"
            title="Milestone (see the project's roadmap)"
            onChange={(e) => updateTask(path, { milestone: e.target.value })}
          >
            <option value="">No milestone</option>
            {ms.map((m) => (
              <option key={m.path} value={m.name}>
                {m.name}
              </option>
            ))}
            {current && !ms.some((m) => m.name === current) && <option value={current}>{current} (no note)</option>}
          </select>
        )
      })()}
      <input
        className="tb-labels"
        value={labels}
        placeholder="labels"
        onChange={(e) => setLabels(e.target.value)}
        onBlur={commitLabels}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
        aria-label="Labels"
      />
      {(canAssign || assigned) && (
        <button
          className={`filter-chip ${assigned ? 'on' : ''}`}
          aria-pressed={assigned}
          title={assigned ? 'Assigned to Claude (the "claude" label). Click to unassign' : 'Assign this task to Claude (adds the "claude" label)'}
          onClick={() => setForClaude(task, !assigned)}
        >
          {assigned ? 'Assigned to Claude' : 'Assign to Claude'}
        </button>
      )}
      {prefs?.claudeCode && (
        <button
          className="btn small"
          title={`Start a Claude Code session on this task, in the project's repo (${prefs.claudeSendTo === 'app' ? 'Claude app' : 'terminal'}). Right-click for the other way`}
          onClick={() => sendToClaude(task, prefs.claudeSendTo)}
          onContextMenu={(e) => showMenu(e, sendItems(task).slice(1))}
        >
          Send to Claude
        </button>
      )}
      <button
        className={`filter-chip ${task.archived ? 'on' : ''}`}
        aria-pressed={!!task.archived}
        title={task.archived ? 'Archived: hidden from the board, Home and the project page. Click to bring it back' : 'Archive: hide it from the board, Home and the project page'}
        onClick={() => archiveTasks([path], !task.archived)}
      >
        {task.archived ? 'Archived' : 'Archive'}
      </button>
    </div>
  )
}

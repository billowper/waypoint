import { useStore } from '../store'

/**
 * A brief message in the corner: a plugin command's {toast}, or a notification (task change, plugin) while the window is
 * in front. A notification's click runs its command; any click dismisses it.
 */
export default function NoticeToast() {
  const notice = useStore((s) => s.notice)
  if (!notice) return null
  const click = () => {
    useStore.setState({ notice: null })
    if (notice.open) useStore.getState().runCommand(notice.open)
  }
  return (
    <div
      className={`notice-toast ${notice.error ? 'error' : ''} ${notice.open ? 'clickable' : ''}`}
      role="status"
      onClick={click}
    >
      {notice.title && <div className="notice-title">{notice.title}</div>}
      <div className="notice-body">{notice.text}</div>
    </div>
  )
}

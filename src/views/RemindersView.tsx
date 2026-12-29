import { useEffect, useState } from 'react'
import {
  Bell, BellRing, CalendarClock, Check, Clock3, Mic, Pencil, Plus,
  Sparkles, Trash2, Volume2,
} from 'lucide-react'
import { parseReminderCommand } from '../services/aiService'
import { formatLongDate, formatShortDate, relativeDayLabel, shiftDays, todayISO } from '../services/dateUtils'
import { usePathCheck } from '../store/PathCheckContext'
import type { Priority, Reminder } from '../types'
import { Modal } from '../components/common/Modal'
import { VoiceRecorder } from '../components/voice/VoiceRecorder'

export function RemindersView() {
  const { data, addReminder, updateReminder, toggleReminder, deleteReminder, updateSettings, showToast } = usePathCheck()
  const [command, setCommand] = useState('')
  const [preview, setPreview] = useState(() => parseReminderCommand(command))
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [filter, setFilter] = useState<'upcoming' | 'all' | 'completed'>('upcoming')
  const [editing, setEditing] = useState<Reminder | null>(null)
  const [notifState, setNotifState] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'))

  useEffect(() => {
    setPreview(parseReminderCommand(command))
  }, [command])

  const filtered = data.reminders.filter((r) => {
    if (filter === 'upcoming') return !r.completed && r.date >= todayISO()
    if (filter === 'completed') return r.completed
    return true
  })

  const grouped = filtered.reduce<Record<string, Reminder[]>>((acc, r) => {
    ;(acc[r.date] ||= []).push(r)
    return acc
  }, {})
  const sortedDates = Object.keys(grouped).sort()

  const requestNotifications = async () => {
    if (!('Notification' in window)) {
      showToast('Notifications unsupported', 'This browser does not expose desktop notifications. In-app alerts remain active.', 'yellow')
      return
    }
    const perm = await Notification.requestPermission()
    setNotifState(perm)
    updateSettings({ browserNotifications: perm === 'granted' })
    if (perm === 'granted') {
      new Notification('PATHCHECK reminders enabled', { body: 'You will receive alerts for due reminders while PATHCHECK is open.' })
      showToast('Browser notifications on', 'Due-today reminders trigger a browser notification.', 'yellow')
    } else {
      showToast('Permission not granted', 'You can still use in-app notifications from the bell menu.', 'dark')
    }
  }

  return (
    <div className="view-stack">
      <section className="page-title-row">
        <div>
          <span className="tag tag-yellow">SPOKEN COMMITMENTS</span>
          <h1>Reminders</h1>
          <p>Say it once in plain language — PATHCHECK extracts the title, date, time, priority, and context.</p>
        </div>
        <button type="button" className={`btn ${notifState === 'granted' ? 'btn-secondary' : 'btn-primary'} extrude-sm`} onClick={() => void requestNotifications()}>
          {notifState === 'granted' ? <><BellRing size={17} /> Browser alerts on</> : <><Bell size={17} /> Enable browser alerts</>}
        </button>
      </section>

      <section className="reminder-composer-grid">
        <div className="natural-reminder-card">
          <div className="natural-card-head">
            <span className="mono-label"><Sparkles size={14} /> NATURAL LANGUAGE REMINDER</span>
            <button type="button" className="btn btn-yellow btn-sm" onClick={() => setVoiceOpen(true)}><Mic size={16} /> Speak reminder</button>
          </div>
          <textarea
            className="natural-input"
            rows={3}
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="Type a reminder here — what to do, which day, and an optional time…"
            aria-label="Natural language reminder"
          />
          <p className="muted-note natural-tip">Tip: combine an action with a date phrase (“in 2 days” or “next Friday”) and an optional time (“at 15:00”).</p>
        </div>

        <div className="reminder-preview-card">
          <div className="preview-card-label"><Check size={15} /> AI EXTRACTION PREVIEW</div>
          <input className="preview-title-input" value={preview.title} onChange={(e) => setPreview({ ...preview, title: e.target.value })} aria-label="Reminder title" />
          <div className="preview-meta-grid">
            <label>Date<input type="date" value={preview.date} onChange={(e) => setPreview({ ...preview, date: e.target.value })} /></label>
            <label>Time<input type="time" value={preview.time} onChange={(e) => setPreview({ ...preview, time: e.target.value })} /></label>
            <label>Priority
              <select value={preview.priority} onChange={(e) => setPreview({ ...preview, priority: e.target.value as Priority })}>
                <option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
              </select>
            </label>
          </div>
          <p className="preview-context">{preview.context}</p>
          <button
            type="button"
            className="btn btn-primary btn-block extrude-sm"
            disabled={!preview.title.trim() || !preview.date}
            onClick={() => addReminder(preview)}
          >
            <Plus size={18} /> Add reminder · {relativeDayLabel(preview.date)} {preview.time}
          </button>
        </div>
      </section>

      <section className="panel-card reminders-library">
        <div className="library-toolbar">
          <div className="segmented-control">
            {(['upcoming', 'all', 'completed'] as const).map((f) => (
              <button key={f} type="button" className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>
                {f[0].toUpperCase() + f.slice(1)} {f === 'upcoming' ? `(${data.reminders.filter((r) => !r.completed && r.date >= todayISO()).length})` : ''}
              </button>
            ))}
          </div>
          <span className="mono-label">REMINDER NOTIFICATIONS USE BROWSER PERMISSION + IN-APP ALERTS</span>
        </div>

        {sortedDates.length === 0 ? (
          <div className="empty-card"><Bell size={28} /><h3>No reminders in this view</h3><p>Speak a reminder above or switch the filter.</p></div>
        ) : (
          sortedDates.map((date) => (
            <div key={date} className="reminder-date-group">
              <div className="date-group-header">
                <CalendarClock size={17} />
                <strong>{relativeDayLabel(date)}</strong>
                <span>{formatLongDate(date)}</span>
              </div>
              <div className="reminder-cards-list">
                {grouped[date].map((r) => (
                  <article key={r.id} className={`reminder-card ${r.completed ? 'is-completed' : ''}`}>
                    <button type="button" className={`checkbox-box large ${r.completed ? 'checked' : ''}`} onClick={() => toggleReminder(r.id)} aria-label={`${r.completed ? 'Reopen' : 'Complete'} ${r.title}`}>
                      {r.completed && <Check size={15} />}
                    </button>
                    <div className="reminder-card-body">
                      <div className="flex-between-wrap">
                        <h4>{r.title}</h4>
                        <span className={`tag priority-tag-${r.priority}`}>{r.priority.toUpperCase()}</span>
                      </div>
                      <p>{r.context}</p>
                      <div className="reminder-card-meta">
                        <span><Clock3 size={13} /> {r.time}</span>
                        <span>{formatShortDate(r.date)}</span>
                        {!r.completed && (
                          <div className="snooze-actions">
                            <button type="button" onClick={() => {
                              const [h, m] = r.time.split(':').map(Number)
                              const d = new Date(`${r.date}T${r.time}:00`)
                              d.setMinutes(d.getMinutes() + 60)
                              updateReminder(r.id, { date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, time: `${String(d.getHours()).padStart(2, '0')}:${m.toString().padStart(2, '0')}` })
                              showToast('Snoozed 1 hour', `Now set for ${r.time === `${String(h).padStart(2, '0')}:${m}` ? 'the next hour' : 'later'}`, 'blue')
                            }}><Volume2 size={12} /> +1h</button>
                            <button type="button" onClick={() => updateReminder(r.id, { date: shiftDays(1, new Date(r.date + 'T12:00:00')) })}>Tomorrow</button>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="reminder-row-actions">
                      <button type="button" className="icon-btn icon-btn-sm" onClick={() => setEditing({ ...r })} aria-label={`Edit ${r.title}`}><Pencil size={15} /></button>
                      <button type="button" className="icon-btn icon-btn-sm" onClick={() => deleteReminder(r.id)} aria-label={`Delete ${r.title}`}><Trash2 size={15} /></button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ))
        )}
      </section>

      {voiceOpen && (
        <Modal title="Speak your reminder" subtitle="Say what you want to be reminded of and when — review before adding." onClose={() => setVoiceOpen(false)} wide darkHeader>
          <VoiceRecorder
            purpose="callback"
            language={data.settings.language}
            onResult={(text) => { setVoiceOpen(false); setCommand(text) }}
            onCancel={() => setVoiceOpen(false)}
          />
        </Modal>
      )}

      {editing && (
        <Modal title="Edit reminder" onClose={() => setEditing(null)}>
          <form className="stack-16" onSubmit={(e) => { e.preventDefault(); updateReminder(editing.id, editing); setEditing(null); showToast('Reminder updated', undefined, 'blue') }}>
            <label className="field-label">Title<input className="input" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} required /></label>
            <label className="field-label">Context<textarea className="input" rows={2} value={editing.context} onChange={(e) => setEditing({ ...editing, context: e.target.value })} /></label>
            <div className="form-grid-2">
              <label className="field-label">Date<input className="input" type="date" value={editing.date} onChange={(e) => setEditing({ ...editing, date: e.target.value })} required /></label>
              <label className="field-label">Time<input className="input" type="time" value={editing.time} onChange={(e) => setEditing({ ...editing, time: e.target.value })} required /></label>
            </div>
            <label className="field-label">Priority
              <select className="input" value={editing.priority} onChange={(e) => setEditing({ ...editing, priority: e.target.value as Priority })}>
                <option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
              </select>
            </label>
            <div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>Cancel</button><button type="submit" className="btn btn-primary">Save reminder</button></div>
          </form>
        </Modal>
      )}
    </div>
  )
}

import { useState } from 'react'
import {
  ArrowRight, ArrowUpRight, Bell, CalendarClock, Check, CheckCircle2, Clock3,
  Crosshair, Flame, Mic, Pencil, Plus, Sparkles, Swords, Target, Trash2, Waves,
} from 'lucide-react'
import { usePathCheck } from '../store/PathCheckContext'
import {
  daysFromToday, formatMonthDay, formatShortDate, relativeDayLabel, todayISO,
} from '../services/dateUtils'
import type { TaskItem, ViewId } from '../types'
import { Modal } from '../components/common/Modal'

interface DashboardProps {
  onNavigate: (view: ViewId) => void
  onOpenCapture: () => void
  onOpenDuels: () => void
  onOpenEntry: (id: string) => void
  onAskAssistant: (prompt: string) => void
}

export function DashboardView({ onNavigate, onOpenCapture, onOpenDuels, onOpenEntry, onAskAssistant }: DashboardProps) {
  const { data, toggleTask, addTask, updateTask, deleteTask, toggleReminder } = usePathCheck()
  const [newTask, setNewTask] = useState('')
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null)

  const now = new Date()
  const hour = now.getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const firstName = data.settings.name.trim()
  const todayStr = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

  const completedToday = data.tasks.filter((t) => t.completed && (t.completedAt === todayISO() || t.dueDate === todayISO()))
  const completedTotal = data.tasks.filter((t) => t.completed)
  const pendingTasks = data.tasks.filter((t) => !t.completed)
  const upcomingReminders = data.reminders.filter((r) => !r.completed && r.date >= todayISO())
  const recentEntries = data.entries.slice(0, 3)
  const todayEntry = data.entries.find((e) => e.date === todayISO())
  const focusGoals = data.goals.filter((g) => g.tier === 'now')
  const nextReminder = upcomingReminders[0]

  const summary = todayEntry
    ? todayEntry.summary
    : 'No journal note saved for today yet. Tap Talk to PathCheck to record your own update — nothing is assumed before you record it.'

  const openTasksForFocus = pendingTasks.slice(0, 4)

  return (
    <div className="view-stack">
      <section className="hero-command">
        <div className="hero-blue-block">
          <div className="hero-topline">
            <span className="tag tag-yellow">{todayStr}</span>
            <span className="hero-mono"><Sparkles size={14} /> AI DAILY BRIEF · GROUNDED IN YOUR JOURNAL</span>
          </div>
          <h1 className={firstName ? '' : 'hero-greeting-plain'}>{firstName ? <>{greeting},<br /><span>{firstName}.</span></> : <>{greeting}<br /><span>ready when you are.</span></>}</h1>
          <div className="ai-brief-box">
            <div className="ai-brief-label"><Waves size={16} /> TODAY’S THREAD</div>
            <p>{summary}</p>
          </div>
          <div className="hero-actions">
            <button type="button" className="btn btn-yellow btn-xl extrude-yellow" onClick={onOpenCapture}>
              <Mic size={22} /> Talk to PathCheck
            </button>
            <button type="button" className="btn btn-cream" onClick={() => onNavigate('journal')}>
              Open journal <ArrowUpRight size={17} />
            </button>
          </div>
          <div className="prompt-chips-dark">
            <button type="button" onClick={() => onAskAssistant('What have I been postponing?')}>“What have I been postponing?”</button>
            <button type="button" onClick={() => onAskAssistant('What did I record today?')}>“What did I record today?”</button>
          </div>
        </div>

        <div className="signal-side-card">
          <div className="signal-card-head">
            <span className="mono-label">VOICE SIGNAL DECK</span>
            <span className="live-pill"><i /> LIVE READY</span>
          </div>
          <div className="orbital-mic-wrap" aria-hidden="true">
            <span className="orbit orbit-1" />
            <span className="orbit orbit-2" />
            <div className="orbital-mic"><Mic size={38} strokeWidth={2.3} /></div>
          </div>
          <div className="mini-bars" aria-hidden="true">
            {[30, 55, 80, 44, 92, 68, 36, 75, 100, 60, 40, 82, 58, 34, 66, 48].map((h, i) => <span key={i} style={{ height: `${h}%` }} />)}
          </div>
          <h2>Speak like you think.</h2>
          <p>No formatting, no templates. Mention what you did, what slipped, and what’s on your mind.</p>
          <div className="signal-facts">
            <div><strong>{data.entries.filter((e) => e.source === 'voice' || e.source === 'sample').length}</strong><span>voice notes</span></div>
            <div><strong>{data.entries.reduce((acc, e) => acc + e.transcript.split(/\s+/).filter(Boolean).length, 0)}</strong><span>words recalled</span></div>
          </div>
          <button type="button" className="btn btn-primary btn-block extrude-sm" onClick={onOpenCapture}>
            <Mic size={18} /> Start 60-second capture
          </button>
        </div>
      </section>

      <section className="stat-strip" aria-label="Daily metrics">
        <div className="stat-cell stat-cell-blue">
          <span className="stat-icon"><CheckCircle2 size={20} /></span>
          <div><strong>{completedToday.length}<small> today</small></strong><span>{completedTotal.length} completed overall</span></div>
        </div>
        <div className="stat-cell">
          <span className="stat-icon bg-yellow"><Target size={20} /></span>
          <div><strong>{pendingTasks.length}</strong><span>{pendingTasks.filter((t) => t.priority === 'high').length} high-priority pending</span></div>
        </div>
        <div className="stat-cell">
          <span className="stat-icon bg-cream"><Bell size={20} /></span>
          <div><strong>{upcomingReminders.length}</strong><span>{nextReminder ? `Next: ${formatShortDate(nextReminder.date)} · ${nextReminder.time}` : 'No upcoming reminders'}</span></div>
        </div>
        <div className="stat-cell stat-cell-yellow">
          <span className="stat-icon bg-paper"><Flame size={20} /></span>
          <div><strong className="stat-focus-text">{focusGoals[0]?.title.split(' ').slice(0, 3).join(' ') || 'Set focus'}</strong><span>Current focus area</span></div>
        </div>
      </section>

      <section className="dashboard-grid-main">
        <div className="panel-card">
          <div className="panel-head">
            <div>
              <span className="mono-label">MEMORY STREAM</span>
              <h2>Recent voice entries</h2>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('journal')}>All entries <ArrowRight size={15} /></button>
          </div>

          <div className="entry-stream">
            {recentEntries.length === 0 && (
              <div className="dashboard-empty-note">
                <Mic size={22} />
                <div>
                  <strong>No entries recorded yet.</strong>
                  <p>Your voice journal is private and starts empty. Your first note will appear here.</p>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={onOpenCapture}>Start recording</button>
              </div>
            )}
            {recentEntries.map((entry) => (
              <article key={entry.id} className="stream-item">
                <div className="stream-date-block">
                  <strong>{formatShortDate(entry.date).split(' ')[1]}</strong>
                  <span>{formatShortDate(entry.date).split(' ')[0]}</span>
                </div>
                <div className="stream-content">
                  <div className="stream-meta">
                    <span className="mono-label">{relativeDayLabel(entry.date)} · {entry.time}</span>
                    {entry.source !== 'text' && <span className="source-chip"><Mic size={11} /> VOICE · {entry.durationSec ? `${entry.durationSec}s` : 'LOG'}</span>}
                  </div>
                  <h3>{entry.title}</h3>
                  <p>{entry.summary}</p>
                  <div className="tag-row">
                    {entry.tags.slice(0, 4).map((tag) => <span key={tag} className="tag tag-soft">{tag}</span>)}
                    {entry.unfinishedTasks.length > 0 && <span className="tag tag-yellow-outline">{entry.unfinishedTasks.length} open task{entry.unfinishedTasks.length > 1 ? 's' : ''}</span>}
                  </div>
                </div>
                <button type="button" className="icon-btn stream-open" onClick={() => onOpenEntry(entry.id)} aria-label={`Open ${entry.title}`}>
                  <ArrowUpRight size={19} />
                </button>
              </article>
            ))}
          </div>
        </div>

        <div className="side-stack">
          <div className="panel-card focus-panel">
            <div className="panel-head">
              <div>
                <span className="mono-label">CURRENT DIRECTION</span>
                <h2>Focus area</h2>
              </div>
              <Crosshair size={22} />
            </div>
            <p className="focus-statement">{data.settings.focusArea || 'Choose your main focus for this season'}</p>
            {focusGoals.length === 0 && <p className="muted-note" style={{ marginBottom: 12 }}>No immediate priorities on your roadmap yet.</p>}
            <div className="focus-goal-list">
              {focusGoals.slice(0, 2).map((g) => (
                <div key={g.id} className="focus-goal-item">
                  <div className="flex-between"><strong>{g.title}</strong><span className="mono-label">{g.progress}%</span></div>
                  <div className="progress-track"><span style={{ width: `${g.progress}%` }} /></div>
                  <small>{g.timeframe}</small>
                </div>
              ))}
            </div>
            <div className="button-row">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('roadmap')}>Roadmap</button>
              <button type="button" className="btn btn-yellow btn-sm" onClick={onOpenDuels}><Swords size={15} /> Re-rank</button>
            </div>
          </div>

          <div className="panel-card reminders-panel">
            <div className="panel-head">
              <div>
                <span className="mono-label">UPCOMING SIGNALS</span>
                <h2>Reminders</h2>
              </div>
              <button type="button" className="icon-btn" onClick={() => onNavigate('reminders')} aria-label="Open reminders"><ArrowUpRight size={18} /></button>
            </div>
            {upcomingReminders.length === 0 && <p className="muted-note">No upcoming reminders set.</p>}
            {upcomingReminders.slice(0, 3).map((r) => (
              <div key={r.id} className="mini-reminder-row">
                <button type="button" className="checkbox-box" onClick={() => toggleReminder(r.id)} aria-label={`Complete ${r.title}`} />
                <div>
                  <strong>{r.title}</strong>
                  <span><Clock3 size={12} /> {relativeDayLabel(r.date)} · {r.time}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="dashboard-lower-grid">
        <div className="panel-card">
          <div className="panel-head">
            <div>
              <span className="mono-label">EXECUTION BOARD</span>
              <h2>Active tasks</h2>
            </div>
            <span className="tag tag-blue-soft">{openTasksForFocus.length} shown · {pendingTasks.length} open</span>
          </div>
          <form
            className="inline-add-row"
            onSubmit={(e) => {
              e.preventDefault()
              if (!newTask.trim()) return
              addTask({ title: newTask.trim(), priority: 'high', dueDate: todayISO() })
              setNewTask('')
            }}
          >
            <input className="input" value={newTask} onChange={(e) => setNewTask(e.target.value)} placeholder="Add a task, or just say it in Voice Journal…" aria-label="Add a new task" />
            <button type="submit" className="btn btn-dark" disabled={!newTask.trim()}><Plus size={17} /> Add</button>
          </form>
          <div className="task-list">
            {openTasksForFocus.map((task) => (
              <div key={task.id} className="task-row">
                <button type="button" className="checkbox-box large" onClick={() => toggleTask(task.id)} aria-label={`Mark ${task.title} complete`}>
                  <Check size={14} className="check-hidden" />
                </button>
                <div className="task-main">
                  <strong>{task.title}</strong>
                  <span>
                    <span className={`priority-dot priority-${task.priority}`} /> {task.priority.toUpperCase()}
                    {task.dueDate && <> · due {relativeDayLabel(task.dueDate)} ({formatMonthDay(task.dueDate)})</>}
                    {task.postponements > 0 && <> · <b>{task.postponements}× deferred</b></>}
                  </span>
                </div>
                <button type="button" className="icon-btn icon-btn-sm" onClick={() => setEditingTask({ ...task })} aria-label={`Edit ${task.title}`}><Pencil size={15} /></button>
              </div>
            ))}
          </div>
        </div>

        <div className="duel-banner-card">
          <div className="duel-stamp"><Swords size={26} /> <span>SMART PRIORITY<br />DECISION SYSTEM</span></div>
          <h2>Too many “top” priorities?</h2>
          <p>Put goals head-to-head in pairwise duels. PATHCHECK learns from what you choose — then builds a roadmap without discarding the rest.</p>
          <div className="duel-mini-pair" aria-hidden="true">
            <span>{pendingTasks[0]?.title.slice(0, 24) || 'Priority A'}<br /><b>vs.</b></span>
            <span>{pendingTasks[1]?.title.slice(0, 24) || 'Priority B'}<br /><b>→</b></span>
          </div>
          <button type="button" className="btn btn-primary btn-lg extrude" onClick={onOpenDuels}>
            Start priority duels <ArrowRight size={19} />
          </button>
          <p className="duel-footnote"><CalendarClock size={14} /> Takes ~90 seconds · {daysFromToday(todayISO()) === 0 ? 'Updated today' : ''}</p>
        </div>
      </section>

      {editingTask && (
        <Modal title="Edit task" subtitle="Changes save immediately to your board" onClose={() => setEditingTask(null)}>
          <form
            className="stack-16"
            onSubmit={(e) => {
              e.preventDefault()
              updateTask(editingTask.id, editingTask)
              setEditingTask(null)
            }}
          >
            <label className="field-label">Title
              <input className="input" value={editingTask.title} onChange={(e) => setEditingTask({ ...editingTask, title: e.target.value })} required />
            </label>
            <label className="field-label">Notes
              <textarea className="input" rows={3} value={editingTask.notes} onChange={(e) => setEditingTask({ ...editingTask, notes: e.target.value })} />
            </label>
            <div className="form-grid-2">
              <label className="field-label">Priority
                <select className="input" value={editingTask.priority} onChange={(e) => setEditingTask({ ...editingTask, priority: e.target.value as TaskItem['priority'] })}>
                  <option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
                </select>
              </label>
              <label className="field-label">Due date
                <input className="input" type="date" value={editingTask.dueDate || ''} onChange={(e) => setEditingTask({ ...editingTask, dueDate: e.target.value || null })} />
              </label>
            </div>
            <div className="modal-actions spread">
              <button type="button" className="btn btn-danger-ghost" onClick={() => { deleteTask(editingTask.id); setEditingTask(null) }}><Trash2 size={16} /> Delete</button>
              <div className="button-row">
                <button type="button" className="btn btn-secondary" onClick={() => setEditingTask(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save task</button>
              </div>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

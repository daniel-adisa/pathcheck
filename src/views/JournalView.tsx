import { useEffect, useState } from 'react'
import {
  CheckCircle2, FileAudio2, Lightbulb, Mic, Pencil, Search, Sparkles,
  Target, Trash2, Waves, Zap,
} from 'lucide-react'
import { VoiceRecorder } from '../components/voice/VoiceRecorder'
import { EntryAudio } from '../components/common/EntryAudio'
import { Modal } from '../components/common/Modal'
import { usePathCheck } from '../store/PathCheckContext'
import { formatLongDate, formatMonthDay, formatWeekdayDate, relativeDayLabel } from '../services/dateUtils'
import type { JournalEntry } from '../types'

export function JournalView({ initialEntryId, onConsumeInitial }: { initialEntryId?: string | null; onConsumeInitial?: () => void }) {
  const { data, updateJournalEntry, deleteJournalEntry } = usePathCheck()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'tasks' | 'ideas' | 'commitments'>('all')
  const [selectedId, setSelectedId] = useState<string | null>(initialEntryId || null)
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [editBuffer, setEditBuffer] = useState<JournalEntry | null>(null)

  useEffect(() => {
    if (initialEntryId) {
      setSelectedId(initialEntryId)
      onConsumeInitial?.()
    }
  }, [initialEntryId, onConsumeInitial])

  const selected = data.entries.find((e) => e.id === selectedId) || null

  const filtered = data.entries.filter((e) => {
    const hay = `${e.title} ${e.summary} ${e.transcript} ${e.tags.join(' ')}`.toLowerCase()
    const matchQ = !query || hay.includes(query.toLowerCase())
    const matchF = filter === 'all' || (filter === 'tasks' && e.unfinishedTasks.length > 0) || (filter === 'ideas' && e.ideas.length > 0) || (filter === 'commitments' && e.commitments.length > 0)
    return matchQ && matchF
  })

  const openEntry = (entry: JournalEntry) => {
    setSelectedId(entry.id)
    setEditBuffer({ ...entry })
    setEditing(false)
    setConfirmDelete(false)
  }

  return (
    <div className="view-stack">
      <section className="page-title-row">
        <div>
          <span className="tag tag-yellow">HEART OF PATHCHECK</span>
          <h1>Voice Journal</h1>
          <p>Speak naturally about your day. Keep the raw transcript — and the structure AI extracts from it.</p>
        </div>
        <div className="journal-count-badge">
          <strong>{data.entries.length}</strong>
          <span>recorded<br />entries</span>
        </div>
      </section>

      <section className="journal-top-grid">
        <VoiceRecorder language={data.settings.language} />
        <aside className="pipeline-card">
          <span className="mono-label">WHAT HAPPENS WHEN YOU SPEAK</span>
          <h2>From rambling to recall.</h2>
          <ol className="pipeline-steps">
            <li><span>01</span><div><strong>Capture & transcribe</strong><p>Original words and session audio stay attached to the entry.</p></div></li>
            <li><span>02</span><div><strong>Extract the signals</strong><p>Completed work, open tasks, ideas, decisions, and commitments.</p></div></li>
            <li><span>03</span><div><strong>You approve the memory</strong><p>Edit or discard anything before it joins your long-term record.</p></div></li>
          </ol>
          <div className="quote-strip">
            <FileAudio2 size={18} />
            <p>Your exact words stay attached to every structured item, so you can verify what you said — and correct what AI got wrong.</p>
          </div>
        </aside>
      </section>

      <section className="journal-library">
        <div className="library-toolbar">
          <div className="segmented-control">
            {([
              ['all', 'All entries'], ['tasks', 'Open tasks'], ['ideas', 'Ideas'], ['commitments', 'Commitments'],
            ] as const).map(([id, label]) => (
              <button key={id} type="button" className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>{label}</button>
            ))}
          </div>
          <label className="search-input-wrap">
            <Search size={17} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter by project, person, keyword…" aria-label="Filter journal entries" />
          </label>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-card">
            <Waves size={28} />
            <h3>No entries match this view</h3>
            <p>Try clearing the filter or record a new note above.</p>
            <button type="button" className="btn btn-secondary" onClick={() => { setFilter('all'); setQuery('') }}>Clear filters</button>
          </div>
        ) : (
          <div className="journal-card-grid">
            {filtered.map((entry) => (
              <article key={entry.id} className="journal-entry-card">
                <div className="entry-card-top">
                  <span className="tag tag-blue">{formatWeekdayDate(entry.date)}</span>
                  <span className="mono-label">{entry.time} · {relativeDayLabel(entry.date)}</span>
                </div>
                <h3>{entry.title}</h3>
                <p className="entry-summary">{entry.summary}</p>
                <div className="entry-fact-chips">
                  {entry.activities.length > 0 && <span><CheckCircle2 size={13} /> {entry.activities.length} done</span>}
                  {entry.unfinishedTasks.length > 0 && <span className="fact-warn"><Zap size={13} /> {entry.unfinishedTasks.length} open</span>}
                  {entry.ideas.length > 0 && <span className="fact-idea"><Lightbulb size={13} /> {entry.ideas.length} idea{entry.ideas.length > 1 ? 's' : ''}</span>}
                </div>
                <div className="tag-row">
                  {entry.tags.slice(0, 4).map((t) => <span key={t} className="tag tag-soft">{t}</span>)}
                </div>
                <div className="entry-card-foot">
                  <span className="mono-label"><Mic size={12} /> {entry.durationSec ? `${entry.durationSec}s · ` : ''}{entry.transcript.split(/\s+/).length} WORDS</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEntry(entry)}>Open entry</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {selected && editBuffer && (
        <Modal
          title={editing ? 'Edit journal entry' : formatLongDate(selected.date)}
          subtitle={editing ? 'Update structured fields or correct the transcript' : `${selected.time} · ${selected.source.toUpperCase()} CAPTURE · ORIGINAL PRESERVED`}
          onClose={() => setSelectedId(null)}
          wide
          darkHeader={!editing}
        >
          {editing ? (
            <form
              className="stack-16"
              onSubmit={(e) => {
                e.preventDefault()
                updateJournalEntry(editBuffer.id, {
                  title: editBuffer.title,
                  date: editBuffer.date,
                  summary: editBuffer.summary,
                  transcript: editBuffer.transcript,
                  activities: splitLines(editBuffer.activities.join('\n')),
                  unfinishedTasks: splitLines(editBuffer.unfinishedTasks.join('\n')),
                  ideas: splitLines(editBuffer.ideas.join('\n')),
                  decisions: splitLines(editBuffer.decisions.join('\n')),
                  commitments: splitLines(editBuffer.commitments.join('\n')),
                })
                setEditing(false)
              }}
            >
              <div className="form-grid-2">
                <label className="field-label">Title<input className="input" value={editBuffer.title} onChange={(e) => setEditBuffer({ ...editBuffer, title: e.target.value })} required /></label>
                <label className="field-label">Date<input className="input" type="date" value={editBuffer.date} onChange={(e) => setEditBuffer({ ...editBuffer, date: e.target.value })} required /></label>
              </div>
              <label className="field-label">Summary<textarea className="input" rows={2} value={editBuffer.summary} onChange={(e) => setEditBuffer({ ...editBuffer, summary: e.target.value })} /></label>
              <div className="form-grid-2">
                {([
                  ['activities', 'Activities (one per line)'],
                  ['unfinishedTasks', 'Unfinished tasks (one per line)'],
                  ['ideas', 'New ideas (one per line)'],
                  ['decisions', 'Decisions (one per line)'],
                  ['commitments', 'Commitments (one per line)'],
                ] as const).map(([field, label]) => (
                  <label key={field} className="field-label">{label}
                    <textarea
                      className="input"
                      rows={3}
                      value={editBuffer[field].join('\n')}
                      onChange={(e) => setEditBuffer({ ...editBuffer, [field]: e.target.value.split('\n') })}
                    />
                  </label>
                ))}
              </div>
              <label className="field-label">Original transcript<textarea className="input" rows={4} value={editBuffer.transcript} onChange={(e) => setEditBuffer({ ...editBuffer, transcript: e.target.value })} /></label>
              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" onClick={() => { setEditing(false); setEditBuffer({ ...selected }) }}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save changes</button>
              </div>
            </form>
          ) : (
            <div className="entry-detail">
              <h3 className="detail-title-lg">{selected.title}</h3>
              <div className="detail-summary-block">
                <span className="mono-label">DAILY SUMMARY</span>
                <p>{selected.summary}</p>
              </div>
              <div className="detail-section-grid">
                <DetailList icon={<CheckCircle2 size={17} />} title="Activities completed" items={selected.activities} tone="blue" />
                <DetailList icon={<Zap size={17} />} title="Unfinished tasks" items={selected.unfinishedTasks} tone="yellow" />
                <DetailList icon={<Lightbulb size={17} />} title="New ideas" items={selected.ideas} tone="cream" />
                <DetailList icon={<Sparkles size={17} />} title="Important conversations & decisions" items={selected.decisions} tone="cream" />
                <DetailList icon={<Target size={17} />} title="Upcoming commitments" items={selected.commitments} tone="yellow" />
              </div>
              <EntryAudio audioKey={selected.audioKey} />
              <div className="original-transcript-box">
                <span className="mono-label"><Mic size={13} /> ORIGINAL TRANSCRIPT · {formatMonthDay(selected.date)}</span>
                <p>{selected.transcript ? `“${selected.transcript}”` : 'No transcript typed yet — add one via Edit entry, or play back the original audio above.'}</p>
              </div>
              <div className="modal-actions spread">
                {confirmDelete ? (
                  <div className="button-row">
                    <span className="danger-note">Permanently delete this entry?</span>
                    <button type="button" className="btn btn-danger" onClick={() => { deleteJournalEntry(selected.id); setSelectedId(null) }}>Yes, delete</button>
                    <button type="button" className="btn btn-secondary" onClick={() => setConfirmDelete(false)}>Keep it</button>
                  </div>
                ) : (
                  <button type="button" className="btn btn-danger-ghost" onClick={() => setConfirmDelete(true)}><Trash2 size={16} /> Delete entry</button>
                )}
                <button type="button" className="btn btn-primary" onClick={() => { setEditBuffer({ ...selected }); setEditing(true) }}><Pencil size={16} /> Edit entry</button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}

function splitLines(value: string) {
  return value.split('\n').map((s) => s.trim()).filter(Boolean)
}

function DetailList({ icon, title, items, tone }: { icon: React.ReactNode; title: string; items: string[]; tone: string }) {
  return (
    <section className={`detail-list detail-tone-${tone}`}>
      <h4>{icon} {title}</h4>
      {items.length === 0 ? <p className="empty-inline">Nothing recorded in this category.</p> : (
        <ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul>
      )}
    </section>
  )
}

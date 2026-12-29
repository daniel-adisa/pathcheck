import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight, BrainCircuit, CheckCircle2, Database, FileText, Lightbulb,
  Search, ShieldCheck, Sparkles, Target, Zap,
} from 'lucide-react'
import { searchMemory } from '../services/aiService'
import { formatLongDate, formatShortDate, parseLocalDate } from '../services/dateUtils'
import { usePathCheck } from '../store/PathCheckContext'
import type { MemoryResult, ViewId } from '../types'
import { Modal } from '../components/common/Modal'

const SUGGESTIONS = [
  'commitments this month',
  'idea last week',
  'postponed repeatedly',
]

export function MemoryView({ initialQuery, onConsumeInitialQuery, onNavigate }: {
  initialQuery?: string | null
  onConsumeInitialQuery?: () => void
  onNavigate: (view: ViewId) => void
}) {
  const { data } = usePathCheck()
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [openEntryId, setOpenEntryId] = useState<string | null>(null)

  useEffect(() => {
    if (initialQuery !== undefined && initialQuery !== null) {
      setQuery(initialQuery)
      setCategoryFilter('all')
      onConsumeInitialQuery?.()
    }
  }, [initialQuery, onConsumeInitialQuery])

  const results = useMemo(() => (query.trim() ? searchMemory(query, data) : []), [query, data])
  const visible = categoryFilter === 'all' ? results : results.filter((r) => r.category === categoryFilter)

  const grouped = visible.reduce<Record<string, MemoryResult[]>>((acc, r) => {
    ;(acc[r.date] ||= []).push(r)
    return acc
  }, {})
  const dates = Object.keys(grouped).sort((a, b) => b.localeCompare(a))
  const openEntry = data.entries.find((e) => e.id === openEntryId) || null

  const runSuggestion = (s: string) => {
    setQuery(s)
    setCategoryFilter('all')
  }

  return (
    <div className="view-stack">
      <section className="memory-hero">
        <div className="memory-hero-copy">
          <span className="tag tag-yellow"><BrainCircuit size={14} /> INTELLIGENT MEMORY</span>
          <h1>Your past, on record.<br /><span>Never invented.</span></h1>
          <p>Search transcripts, completed work, commitments, decisions, and ideas. Every result points back to the original entry — and missing history stays missing.</p>
        </div>
        <div className="memory-trust-badge">
          <ShieldCheck size={32} />
          <strong>CONFIRMED-ONLY INDEX</strong>
          <span>{data.entries.length} source documents · full transcript retention</span>
        </div>
      </section>

      <section className="memory-search-panel">
        <form className="memory-search-bar" onSubmit={(e) => e.preventDefault()}>
          <Search size={24} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your own entries — a keyword, person, topic, or date…" aria-label="Search historical memory" />
          {query && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuery('')}>Clear</button>}
          <button type="submit" className="btn btn-primary extrude-sm" onClick={() => setQuery(query.trim())}>Search memory</button>
        </form>
        <div className="suggestion-row">
          <span className="mono-label">TRY A REAL MEMORY:</span>
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" className={`suggestion-chip ${query === s ? 'active' : ''}`} onClick={() => runSuggestion(s)}>{s}</button>
          ))}
        </div>
      </section>

      <section className="memory-results-section">
        <div className="results-toolbar">
          <div>
            <span className="mono-label">SEARCH RESULTS</span>
            <h2>{!query.trim() ? 'Enter a question, date, or keyword above' : `${dates.length} ${dates.length === 1 ? 'date' : 'dates'} · ${visible.length} matching records`}</h2>
          </div>
          <div className="category-pills">
            {['all', 'Activity', 'Task', 'Idea', 'Decision', 'Commitment'].map((cat) => (
              <button key={cat} type="button" className={categoryFilter === cat ? 'active' : ''} onClick={() => setCategoryFilter(cat)}>{cat === 'all' ? 'All types' : cat}</button>
            ))}
          </div>
        </div>

        {!query.trim() ? (
          <div className="empty-memory-card">
            <BrainCircuit size={32} />
            <span className="tag tag-blue-soft">SEARCHES YOUR RECORDS ONLY</span>
            <h3>{data.entries.length ? 'What do you want to remember?' : 'Your memory is empty — and private.'}</h3>
            <p>{data.entries.length ? `There ${data.entries.length === 1 ? 'is' : 'are'} ${data.entries.length} recorded journal entr${data.entries.length === 1 ? 'y' : 'ies'} you can search. Results always link back to the original entry.` : 'Record your first voice note or type a journal entry. Nothing from sample data will ever be mixed into your results.'}</p>
            <button type="button" className="btn btn-primary" onClick={() => onNavigate('journal')}>Open Voice Journal</button>
          </div>
        ) : dates.length === 0 ? (
          <div className="empty-memory-card">
            <Database size={32} />
            <span className="tag tag-yellow">NO RECORDED EVIDENCE</span>
            <h3>No record found for that search.</h3>
            <p>No matching entries exist in your saved history for “{query}”. PATHCHECK will not fill the gap with plausible-sounding guesses.</p>
            <div className="button-row center">
              <button type="button" className="btn btn-primary" onClick={() => setQuery('')}>Clear search</button>
              <button type="button" className="btn btn-secondary" onClick={() => onNavigate('journal')}>Record a new entry</button>
            </div>
          </div>
        ) : (
          <div className="date-group-stack">
            {dates.map((date) => {
              const d = parseLocalDate(date)
              return (
                <section key={date} className="memory-date-group">
                  <aside className="date-rail">
                    <strong>{String(d.getDate()).padStart(2, '0')}</strong>
                    <span>{d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}</span>
                    <small>{d.getFullYear()}</small>
                  </aside>
                  <div className="date-results-body">
                    <div className="date-results-head">
                      <h3>{formatLongDate(date)}</h3>
                      <span className="tag tag-blue-soft"><ShieldCheck size={12} /> ALL VERIFIED AGAINST ORIGINALS</span>
                    </div>
                    {grouped[date].map((r) => (
                      <article key={r.id} className="memory-result-row">
                        <span className={`memory-cat-icon cat-${r.category.toLowerCase()}`}><CategoryIcon category={r.category} /></span>
                        <div className="memory-result-copy">
                          <div className="flex-between-wrap">
                            <span className="mono-label">{r.category.toUpperCase()}</span>
                            <span className="confirmed-inline"><CheckCircle2 size={12} /> Confirmed record</span>
                          </div>
                          <p>{r.text}</p>
                          <small>From: {r.context}</small>
                        </div>
                        {r.entryId ? (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpenEntryId(r.entryId!)}>Original entry <ArrowUpRight size={14} /></button>
                        ) : (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('reminders')}>Open reminders <ArrowUpRight size={14} /></button>
                        )}
                      </article>
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
        )}
      </section>

      {openEntry && (
        <Modal title={`Original record · ${formatShortDate(openEntry.date)}`} subtitle={`${openEntry.title} · ${openEntry.time}`} onClose={() => setOpenEntryId(null)} wide darkHeader>
          <div className="stack-16">
            <div className="tag tag-blue-soft"><ShieldCheck size={13} /> VERIFIED SOURCE DOCUMENT</div>
            <p className="detail-summary-text">{openEntry.summary}</p>
            <div className="original-transcript-box">
              <span className="mono-label">ORIGINAL TRANSCRIPT</span>
              <p>“{openEntry.transcript}”</p>
            </div>
            <div className="form-grid-2">
              <div className="detail-list detail-tone-blue"><h4><CheckCircle2 size={16} /> Activities</h4><ul>{openEntry.activities.map((a, i) => <li key={i}>{a}</li>)}</ul></div>
              <div className="detail-list detail-tone-yellow"><h4><Zap size={16} /> Unfinished</h4><ul>{openEntry.unfinishedTasks.map((a, i) => <li key={i}>{a}</li>)}</ul></div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => { setOpenEntryId(null); onNavigate('journal') }}>Open in Journal</button>
              <button type="button" className="btn btn-primary" onClick={() => setOpenEntryId(null)}>Close</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

function CategoryIcon({ category }: { category: MemoryResult['category'] }) {
  if (category === 'Idea') return <Lightbulb size={18} />
  if (category === 'Commitment') return <Target size={18} />
  if (category === 'Transcript') return <FileText size={18} />
  if (category === 'Task') return <Zap size={18} />
  if (category === 'Decision') return <Sparkles size={18} />
  return <CheckCircle2 size={18} />
}

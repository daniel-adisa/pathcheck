import { useEffect, useState } from 'react'
import {
  ArrowDown, ArrowLeftRight, ArrowUp, CalendarRange, Check, GripVertical, Pencil,
  Plus, Sparkles, Swords, Target, Trash2,
} from 'lucide-react'
import { usePathCheck } from '../store/PathCheckContext'
import { formatShortDate, shiftDays, todayISO } from '../services/dateUtils'
import type { RoadmapGoal, RoadmapTier } from '../types'
import { Modal } from '../components/common/Modal'
import { PriorityDuel } from '../components/PriorityDuel'

const TIERS: { id: RoadmapTier; label: string; short: string; span: string; cls: string }[] = [
  { id: 'now', label: 'Immediate priorities', short: 'NOW', span: 'Next 7 days', cls: 'tier-now' },
  { id: 'week', label: 'This week', short: 'WEEK', span: 'Days 1–14', cls: 'tier-week' },
  { id: 'month', label: 'This month', short: 'MONTH', span: 'Days 1–30', cls: 'tier-month' },
  { id: 'quarter', label: 'Next three months', short: '90 DAYS', span: 'Months 1–3', cls: 'tier-quarter' },
  { id: 'long', label: 'Long-term goals', short: 'HORIZON', span: '6–18 months', cls: 'tier-long' },
]

export function RoadmapView({ initialTab, onConsumeInitialTab }: { initialTab?: 'timeline' | 'duels' | null; onConsumeInitialTab?: () => void }) {
  const { data, addGoal, updateGoal, deleteGoal, moveGoal } = usePathCheck()
  const [tab, setTab] = useState<'timeline' | 'duels'>(initialTab || 'timeline')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingGoal, setEditingGoal] = useState<RoadmapGoal | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Omit<RoadmapGoal, 'id'>>({
    title: '', description: '', tier: 'week', timeframe: 'Next 2 weeks', progress: 0, targetDate: shiftDays(14), category: 'Personal',
  })

  useEffect(() => {
    if (initialTab) {
      setTab(initialTab)
      onConsumeInitialTab?.()
    }
  }, [initialTab, onConsumeInitialTab])

  const openNewGoal = () => {
    setDraft({ title: '', description: '', tier: 'week', timeframe: 'Next 2 weeks', progress: 0, targetDate: shiftDays(14), category: 'Personal' })
    setEditingGoal(null)
    setModalOpen(true)
  }

  const openEditGoal = (g: RoadmapGoal) => {
    setEditingGoal(g)
    setDraft({ title: g.title, description: g.description, tier: g.tier, timeframe: g.timeframe, progress: g.progress, targetDate: g.targetDate, category: g.category })
    setModalOpen(true)
  }

  const saveGoal = (e: React.FormEvent) => {
    e.preventDefault()
    if (editingGoal) updateGoal(editingGoal.id, draft)
    else addGoal(draft)
    setModalOpen(false)
  }

  const handleDropOn = (target: RoadmapGoal) => {
    if (!dragId || dragId === target.id) return
    const moving = data.goals.find((g) => g.id === dragId)
    if (!moving) return
    if (moving.tier !== target.tier) updateGoal(dragId, { tier: target.tier })
    // Reorder by moving stepwise toward target index within peer list.
    const peers = data.goals.filter((g) => g.tier === target.tier).map((g) => g.id)
    const from = peers.indexOf(dragId)
    const to = peers.indexOf(target.id)
    if (from >= 0 && to >= 0) {
      const steps = Math.abs(to - from)
      const dir: 1 | -1 = to > from ? 1 : -1
      for (let i = 0; i < steps; i++) moveGoal(dragId, dir)
    }
    setDragId(null)
  }

  return (
    <div className="view-stack">
      <section className="page-title-row">
        <div>
          <span className="tag tag-yellow">STRATEGIC DIRECTION</span>
          <h1>My Roadmap</h1>
          <p>See the arc from today’s critical path to the long horizon — and rearrange it whenever reality changes.</p>
        </div>
        <div className="button-row">
          <div className="segmented-control">
            <button type="button" className={tab === 'timeline' ? 'active' : ''} onClick={() => setTab('timeline')}><CalendarRange size={15} /> Timeline</button>
            <button type="button" className={tab === 'duels' ? 'active' : ''} onClick={() => setTab('duels')}><Swords size={15} /> Priority Duels</button>
          </div>
          {tab === 'timeline' && <button type="button" className="btn btn-primary extrude-sm" onClick={openNewGoal}><Plus size={17} /> Add goal</button>}
        </div>
      </section>

      {tab === 'duels' ? (
        <div className="duel-embedded-shell">
          <PriorityDuel onAppliedRoadmap={() => setTab('timeline')} />
        </div>
      ) : (
        <>
          <section className="roadmap-main-focus-banner">
            <div className="focus-flag"><Target size={22} /><span>MAIN FOCUS</span></div>
            <div className="focus-banner-copy">
              <h2>{data.goals.filter((g) => g.tier === 'now')[0]?.title || 'Set an immediate priority'}</h2>
              <p>{data.goals.filter((g) => g.tier === 'now')[0]?.description || 'Add a goal below or run Priority Duels to decide what comes first.'}</p>
            </div>
            <div className="focus-next-chain">
              <div><span>NEXT FOCUS</span><strong>{data.goals.filter((g) => g.tier === 'week')[0]?.title || '—'}</strong></div>
              <ArrowRightChain />
              <div><span>LATER FOCUS</span><strong>{data.goals.filter((g) => g.tier === 'quarter')[0]?.title || '—'}</strong></div>
            </div>
          </section>

          <section className="horizon-strip" aria-label="Roadmap horizons">
            {TIERS.map((tier, i) => (
              <div key={tier.id} className={`horizon-cell ${tier.cls}`}>
                <span className="mono-label">{tier.short} · {data.goals.filter((g) => g.tier === tier.id).length} GOALS</span>
                <strong>{tier.label}</strong>
                <small>{tier.span}</small>
                {i < TIERS.length - 1 && <span className="horizon-tick" />}
              </div>
            ))}
          </section>

          <section className="timeline-board">
            {TIERS.map((tier) => {
              const goals = data.goals.filter((g) => g.tier === tier.id)
              return (
                <div key={tier.id} className={`timeline-lane ${tier.cls}`}>
                  <div className="lane-sticky-label">
                    <span className="lane-pill">{tier.short}</span>
                    <h3>{tier.label}</h3>
                    <span className="mono-label">{tier.span.toUpperCase()} · {goals.length} ITEMS</span>
                    <p>Drag cards between lanes or use arrows to reorder.</p>
                  </div>
                  <div className="lane-cards">
                    {goals.length === 0 && (
                      <button type="button" className="lane-empty-drop" onClick={openNewGoal}>
                        <Plus size={16} /> Drop or add a goal here
                      </button>
                    )}
                    {goals.map((goal, idx) => (
                      <article
                        key={goal.id}
                        draggable
                        onDragStart={() => setDragId(goal.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => handleDropOn(goal)}
                        className={`roadmap-goal-card ${dragId === goal.id ? 'is-dragging' : ''}`}
                      >
                        <div className="goal-card-top">
                          <span className="drag-handle" title="Drag to rearrange"><GripVertical size={18} /></span>
                          <span className="tag tag-soft">{goal.category}</span>
                          <span className="mono-label">{goal.timeframe}</span>
                        </div>
                        <h4>{goal.title}</h4>
                        <p>{goal.description}</p>
                        <div className="goal-progress-row">
                          <div className="progress-track"><span style={{ width: `${goal.progress}%` }} /></div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            value={goal.progress}
                            onChange={(e) => updateGoal(goal.id, { progress: Number(e.target.value) })}
                            aria-label={`Progress for ${goal.title}`}
                          />
                          <strong>{goal.progress}%</strong>
                        </div>
                        <div className="goal-card-controls">
                          <label className="mini-select-label">Horizon
                            <select value={goal.tier} onChange={(e) => updateGoal(goal.id, { tier: e.target.value as RoadmapTier })}>
                              {TIERS.map((t) => <option key={t.id} value={t.id}>{t.short}</option>)}
                            </select>
                          </label>
                          <span className="goal-target">Target: {goal.targetDate ? formatShortDate(goal.targetDate) : '—'}</span>
                          <div className="goal-icon-actions">
                            <button type="button" className="icon-btn icon-btn-sm" onClick={() => moveGoal(goal.id, -1)} disabled={idx === 0} aria-label={`Move ${goal.title} up`}><ArrowUp size={14} /></button>
                            <button type="button" className="icon-btn icon-btn-sm" onClick={() => moveGoal(goal.id, 1)} disabled={idx === goals.length - 1} aria-label={`Move ${goal.title} down`}><ArrowDown size={14} /></button>
                            <button type="button" className="icon-btn icon-btn-sm" onClick={() => openEditGoal(goal)} aria-label={`Edit ${goal.title}`}><Pencil size={14} /></button>
                            <button type="button" className="icon-btn icon-btn-sm" onClick={() => deleteGoal(goal.id)} aria-label={`Delete ${goal.title}`}><Trash2 size={14} /></button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )
            })}
          </section>

          <section className="priority-callout-strip">
            <div>
              <span className="tag tag-paper"><ArrowLeftRight size={13} /> NOT SURE WHERE TO PLACE SOMETHING?</span>
              <h3>Let 6 trade-offs decide your order.</h3>
              <p>We pull contenders from your own open tasks and roadmap goals — or you can type your own. Nothing is pre-filled.</p>
            </div>
            <button type="button" className="btn btn-yellow btn-lg extrude-yellow" onClick={() => setTab('duels')}>
              <Swords size={19} /> Launch Priority Duels
            </button>
          </section>
        </>
      )}

      {modalOpen && (
        <Modal title={editingGoal ? 'Edit roadmap goal' : 'Add roadmap goal'} subtitle="Set its horizon, timeframe, and progress" onClose={() => setModalOpen(false)}>
          <form className="stack-16" onSubmit={saveGoal}>
            <label className="field-label">Goal title
              <input className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Name a goal that matters to you" required />
            </label>
            <label className="field-label">Why it matters / scope
              <textarea className="input" rows={2} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} required />
            </label>
            <div className="form-grid-2">
              <label className="field-label">Timeline horizon
                <select className="input" value={draft.tier} onChange={(e) => setDraft({ ...draft, tier: e.target.value as RoadmapTier })}>
                  {TIERS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </label>
              <label className="field-label">Timeframe label
                <input className="input" value={draft.timeframe} onChange={(e) => setDraft({ ...draft, timeframe: e.target.value })} required />
              </label>
              <label className="field-label">Target date
                <input className="input" type="date" value={draft.targetDate} onChange={(e) => setDraft({ ...draft, targetDate: e.target.value })} />
              </label>
              <label className="field-label">Category
                <input className="input" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} />
              </label>
            </div>
            <label className="field-label">Progress · {draft.progress}%
              <input type="range" min={0} max={100} step={5} value={draft.progress} onChange={(e) => setDraft({ ...draft, progress: Number(e.target.value) })} />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary"><Check size={17} /> {editingGoal ? 'Save goal' : 'Add to roadmap'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

function ArrowRightChain() {
  return <span className="chain-arrow" aria-hidden="true">→</span>
}

export function todayRoadmapLabel() {
  void Sparkles
  return todayISO()
}

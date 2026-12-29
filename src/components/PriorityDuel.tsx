import { useMemo, useState } from 'react'
import {
  ArrowRight, Check, Clock3, Download, Flame, Layers, Plus,
  RotateCcw, Sparkles, Swords, TrendingUp, Trophy, X, Zap,
} from 'lucide-react'
import { computeDuelResult, defaultPriorityScores } from '../services/aiService'
import { formatShortDate, shiftDays } from '../services/dateUtils'
import type { DuelBucket, DuelResult, PriorityOption, RoadmapTier } from '../types'
import { usePathCheck } from '../store/PathCheckContext'

const BUCKET_META: Record<DuelBucket, { label: string; description: string; cls: string; tier: RoadmapTier }> = {
  focus: { label: 'Focus now', description: 'Your strongest winners — protect calendar space here first.', cls: 'bucket-focus', tier: 'now' },
  next: { label: 'Schedule next', description: 'Close contenders. Give them a concrete window soon.', cls: 'bucket-next', tier: 'week' },
  backlog: { label: 'Backlog', description: 'Still valuable, just below your current critical path.', cls: 'bucket-backlog', tier: 'month' },
  reconsider: { label: 'Reconsider later', description: 'Kept safe — revisit when capacity or context changes.', cls: 'bucket-reconsider', tier: 'quarter' },
}

function candidatesFromWorkspace(tasks: ReturnType<typeof usePathCheck>['data']['tasks'], goals: ReturnType<typeof usePathCheck>['data']['goals']): PriorityOption[] {
  const out: PriorityOption[] = []
  const seen = new Set<string>()
  for (const g of goals) {
    const key = g.title.trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push({
      id: `goal-${g.id}`,
      title: g.title,
      explanation: g.description || 'Roadmap goal added by you.',
      importance: g.tier === 'now' ? 'High' : 'Medium',
      effort: 'See roadmap estimate',
      impact: g.category || 'Personal goal',
      timeline: g.timeframe || 'Flexible',
      category: g.category || 'Goal',
      tierHint: g.tier,
    })
  }
  for (const t of tasks) {
    if (t.completed) continue
    const key = t.title.trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push({
      id: `task-${t.id}`,
      title: t.title,
      explanation: t.notes || 'Open task from your task board.',
      importance: t.priority === 'high' ? 'Critical' : t.priority === 'medium' ? 'High' : 'Medium',
      effort: t.estimate || 'Not estimated',
      impact: t.impact || t.category || 'Open task',
      timeline: t.dueDate ? `Due ${formatShortDate(t.dueDate)}` : 'No fixed deadline',
      category: t.category || 'Task',
      tierHint: t.priority === 'high' ? 'now' : 'week',
    })
  }
  return out
}

interface PriorityDuelProps {
  onClose?: () => void
  onAppliedRoadmap?: () => void
}

export function PriorityDuel({ onClose, onAppliedRoadmap }: PriorityDuelProps) {
  const { addGoal, updateGoal, data, showToast } = usePathCheck()
  const initialPool = useMemo(() => candidatesFromWorkspace(data.tasks, data.goals), []) // Snapshot at mount; user can manage pool explicitly.
  const [pool, setPool] = useState<PriorityOption[]>(initialPool)
  const [started, setStarted] = useState(false)
  const [customInput, setCustomInput] = useState('')
  const [slots, setSlots] = useState<[string, string]>([initialPool[0]?.id || '', initialPool[1]?.id || ''])
  const [history, setHistory] = useState<string[]>([])
  const [scores, setScores] = useState<Record<string, number>>(() => defaultPriorityScores(initialPool))
  const [animating, setAnimating] = useState<{ position: 0 | 1; id: string } | null>(null)
  const [results, setResults] = useState<DuelResult | null>(null)
  const [overrides, setOverrides] = useState<Record<string, DuelBucket>>({})
  const [applied, setApplied] = useState(false)
  const [cursor, setCursor] = useState(2)

  const left = pool.find((o) => o.id === slots[0]) || pool[0]
  const right = pool.find((o) => o.id === slots[1]) || pool[1]
  const roundsTarget = Math.min(6, Math.max(2, pool.length))
  const round = history.length + 1

  const syncAndStart = (nextPool: PriorityOption[]) => {
    setPool(nextPool)
    setScores(defaultPriorityScores(nextPool))
    setHistory([])
    setResults(null)
    setOverrides({})
    setApplied(false)
    setCursor(2)
    setSlots([nextPool[0]?.id || '', nextPool[1]?.id || ''])
    setAnimating(null)
    if (nextPool.length >= 2) setStarted(true)
  }

  const addCustomOption = () => {
    const title = customInput.trim()
    if (!title) return
    if (pool.some((o) => o.title.toLowerCase() === title.toLowerCase())) {
      setCustomInput('')
      return
    }
    const option: PriorityOption = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      explanation: 'Competing priority added by you for this decision session.',
      importance: 'Medium',
      effort: 'To estimate',
      impact: 'Defined by your choice pattern',
      timeline: 'Flexible',
      category: 'Your priority',
      tierHint: 'week',
    }
    const nextPool = [...pool, option]
    setPool(nextPool)
    setCustomInput('')
  }

  const removeFromPool = (id: string) => {
    const nextPool = pool.filter((o) => o.id !== id)
    setPool(nextPool)
    if (started && nextPool.length < 2) {
      setStarted(false)
      setHistory([])
      setResults(null)
    }
  }

  const choose = (chosenSlot: 0 | 1) => {
    if (animating || results || pool.length < 2) return
    const chosenOpt = chosenSlot === 0 ? left : right
    if (!chosenOpt) return
    const nextHistory = [...history, chosenOpt.id]
    const nextScores = { ...scores, [chosenOpt.id]: (scores[chosenOpt.id] || 0) + 3 }

    setAnimating({ position: chosenSlot, id: chosenOpt.id })
    setHistory(nextHistory)
    setScores(nextScores)

    window.setTimeout(() => {
      const opponentId = chosenSlot === 0 ? slots[1] : slots[0]
      // Keep unselected card in its place; find a different contender from pool.
      let replacementId = chosenOpt.id
      for (let step = 0; step < pool.length; step++) {
        const candidate = pool[(cursor + step) % pool.length]
        if (candidate.id !== opponentId && candidate.id !== chosenOpt.id) {
          replacementId = candidate.id
          setCursor((cursor + step + 1) % Math.max(1, pool.length))
          break
        }
      }
      const nextSlots: [string, string] = chosenSlot === 0 ? [replacementId, opponentId] : [opponentId, replacementId]
      setSlots(nextSlots)
      setAnimating(null)
      if (nextHistory.length >= roundsTarget) {
        setResults(computeDuelResult(pool, nextScores, nextHistory.length))
      }
    }, 540)
  }

  const reset = () => {
    setSlots([pool[0]?.id || '', pool[1]?.id || ''])
    setHistory([])
    setScores(defaultPriorityScores(pool))
    setAnimating(null)
    setResults(null)
    setOverrides({})
    setApplied(false)
    setCursor(2)
  }

  const resolvedBuckets = useMemo(() => {
    if (!results) return null
    const next: Record<DuelBucket, PriorityOption[]> = { focus: [], next: [], backlog: [], reconsider: [] }
    ;(Object.keys(results.buckets) as DuelBucket[]).forEach((b) => {
      results.buckets[b].forEach((opt) => {
        const target = overrides[opt.id] || b
        next[target].push(opt)
      })
    })
    return next
  }, [results, overrides])

  const applyToRoadmap = () => {
    if (!resolvedBuckets) return
    const timeframeByBucket: Record<DuelBucket, string> = {
      focus: 'Now · next 7 days', next: 'Schedule · next 2 weeks', backlog: 'Later · this month', reconsider: 'Revisit · next quarter',
    }
    const targetDays: Record<DuelBucket, number> = { focus: 7, next: 14, backlog: 30, reconsider: 75 }
    ;(Object.keys(resolvedBuckets) as DuelBucket[]).forEach((bucket) => {
      resolvedBuckets[bucket].forEach((opt) => {
        const existing = data.goals.find((g) => g.title.trim().toLowerCase() === opt.title.trim().toLowerCase())
        const tier = BUCKET_META[bucket].tier
        if (existing) {
          updateGoal(existing.id, { tier, timeframe: timeframeByBucket[bucket] })
        } else {
          addGoal({
            title: opt.title,
            description: opt.explanation,
            tier,
            timeframe: timeframeByBucket[bucket],
            progress: 0,
            targetDate: shiftDays(targetDays[bucket]),
            category: opt.category === 'Your priority' ? 'Personal' : opt.category,
          })
        }
      })
    })
    setApplied(true)
    showToast('Roadmap updated', `All ${pool.length} priorities placed — none discarded.`, 'yellow')
    window.setTimeout(() => onAppliedRoadmap?.(), 650)
  }

  const exportPlan = () => {
    if (!resolvedBuckets) return
    const lines = ['PATHCHECK PRIORITY ROADMAP', '']
    ;(Object.keys(resolvedBuckets) as DuelBucket[]).forEach((b) => {
      lines.push(BUCKET_META[b].label.toUpperCase())
      resolvedBuckets[b].forEach((o) => lines.push(`- ${o.title} (${o.timeline}) — ${o.impact}`))
      lines.push('')
    })
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'pathcheck-priority-roadmap.txt'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="priority-duel-root">
      <div className="duel-header-band">
        <div>
          <div className="duel-title-line">
            <span className="duel-icon-block"><Swords size={24} /></span>
            <div>
              <span className="mono-label">SMART PRIORITY DECISION SYSTEM</span>
              <h2>Head-to-head, not gut-guessing.</h2>
            </div>
          </div>
          <p>Compare only your own priorities. Your pick flies out to your priority stack; the other card stays and faces a new challenger.</p>
        </div>
        {onClose && <button type="button" className="icon-btn" onClick={onClose} aria-label="Close priority duels"><X size={20} /></button>}
      </div>

      {!started ? (
        <div className="duel-setup-view">
          <div className="duel-setup-card">
            <span className="tag tag-yellow"><Layers size={13} /> YOUR CONTENDERS · {pool.length}</span>
            <h3>Choose at least two priorities to compare.</h3>
            <p>We pulled from your current open tasks and roadmap goals — nothing pre-filled. Remove any item or add your own below.</p>

            <form className="inline-add-row" onSubmit={(e) => { e.preventDefault(); addCustomOption() }}>
              <input className="input" value={customInput} onChange={(e) => setCustomInput(e.target.value)} placeholder="Add one of your competing goals…" aria-label="Add competing priority" />
              <button type="submit" className="btn btn-primary" disabled={!customInput.trim()}><Plus size={16} /> Add</button>
            </form>

            <div className="duel-pool-list">
              {pool.length === 0 && <p className="empty-inline">No open tasks or goals yet — type your first contender above.</p>}
              {pool.map((opt) => (
                <div key={opt.id} className="duel-pool-chip">
                  <div><strong>{opt.title}</strong><span>{opt.timeline}</span></div>
                  <button type="button" className="mini-btn" onClick={() => removeFromPool(opt.id)} aria-label={`Remove ${opt.title}`}><X size={14} /></button>
                </div>
              ))}
            </div>

            <div className="modal-actions spread">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPool(candidatesFromWorkspace(data.tasks, data.goals))}>Reload from tasks & goals</button>
              <button type="button" className="btn btn-primary btn-lg extrude-sm" disabled={pool.length < 2} onClick={() => syncAndStart(pool)}>
                Start duels ({pool.length} options) <ArrowRight size={18} />
              </button>
            </div>
          </div>
        </div>
      ) : !results ? (
        <>
          <div className="duel-progress-row">
            <div className="duel-progress-copy">
              <strong>Decision {Math.min(round, roundsTarget)} of {roundsTarget}</strong>
              <span>{animating ? 'Recording your choice…' : `${pool.length} of your priorities in this session`}</span>
            </div>
            <div className="button-row">
              <div className="duel-progress-dots" aria-label={`${history.length} of ${roundsTarget} decisions complete`}>
                {Array.from({ length: roundsTarget }).map((_, i) => <span key={i} className={i < history.length ? 'filled' : ''} />)}
              </div>
              <button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(animating)} onClick={() => { setStarted(false); reset() }}>Manage pool</button>
            </div>
          </div>

          <div className="duel-arena">
            <div className="duel-slot">
              {left && (
                <DuelCard
                  key={`slot0-${left.id}`}
                  opt={left}
                  side="left"
                  points={scores[left.id] || 0}
                  state={animating ? (animating.position === 0 ? 'exit-left' : 'stay') : 'idle'}
                  onChoose={() => choose(0)}
                  disabled={Boolean(animating)}
                />
              )}
            </div>
            <div className="duel-vs-badge" aria-hidden="true"><span>VS</span></div>
            <div className="duel-slot">
              {right && (
                <DuelCard
                  key={`slot1-${right.id}`}
                  opt={right}
                  positionLabel
                  side="right"
                  points={scores[right.id] || 0}
                  state={animating ? (animating.position === 1 ? 'exit-right' : 'stay') : 'idle'}
                  onChoose={() => choose(1)}
                  disabled={Boolean(animating)}
                />
              )}
            </div>
          </div>

          <div className="duel-tray-bar">
            <div className="tray-icon"><Layers size={20} /></div>
            <div>
              <strong>Your live priority stack</strong>
              <p>{history.length === 0 ? 'Nothing chosen yet — no options have been discarded.' : `${history.length} winning choice${history.length > 1 ? 's' : ''} recorded. Every contender stays in the pool until classification.`}</p>
            </div>
            <div className="tray-chips">
              {history.slice(-3).map((id, i) => {
                const opt = pool.find((p) => p.id === id)
                return opt ? <span key={`${id}-${i}`} className="tag tag-yellow">{opt.category}</span> : null
              })}
            </div>
            {history.length >= Math.min(2, roundsTarget) && (
              <button type="button" className="btn btn-dark btn-sm" onClick={() => setResults(computeDuelResult(pool, scores, history.length))}>
                Generate roadmap now <Sparkles size={14} />
              </button>
            )}
          </div>
        </>
      ) : (
        resolvedBuckets && (
          <div className="duel-results-view">
            <div className="results-hero-row">
              <div className="results-hero-icon"><Trophy size={28} /></div>
              <div>
                <span className="mono-label">ROADMAP GENERATED FROM {history.length} DECISIONS</span>
                <h3>Your priorities, ranked by revealed preference.</h3>
                <p>Reclassify anything you disagree with, then push the result straight to My Roadmap. Nothing is permanently discarded.</p>
              </div>
            </div>

            <div className="duel-buckets-grid">
              {(Object.keys(BUCKET_META) as DuelBucket[]).map((bucket) => {
                const meta = BUCKET_META[bucket]
                return (
                  <section key={bucket} className={`result-bucket ${meta.cls}`}>
                    <div className="bucket-head">
                      <h4>{meta.label}</h4>
                      <span className="count-chip">{resolvedBuckets[bucket].length}</span>
                    </div>
                    <p className="bucket-desc">{meta.description}</p>
                    <div className="bucket-items">
                      {resolvedBuckets[bucket].length === 0 && <p className="empty-inline">No options in this bucket.</p>}
                      {resolvedBuckets[bucket].map((opt) => (
                        <div key={opt.id} className="bucket-item">
                          <strong>{opt.title}</strong>
                          <span>{opt.timeline}</span>
                          <label className="sr-only" htmlFor={`move-${opt.id}`}>Move {opt.title}</label>
                          <select
                            id={`move-${opt.id}`}
                            value={bucket}
                            onChange={(e) => setOverrides((prev) => ({ ...prev, [opt.id]: e.target.value as DuelBucket }))}
                          >
                            {(Object.keys(BUCKET_META) as DuelBucket[]).map((b) => <option key={b} value={b}>{BUCKET_META[b].label}</option>)}
                          </select>
                        </div>
                      ))}
                    </div>
                  </section>
                )
              })}
            </div>

            <div className="duel-rationale-box">
              <div className="rationale-head"><Sparkles size={18} /><strong>Why PATHCHECK organised it this way</strong></div>
              <ul>{results.rationale.map((r, i) => <li key={i}>{r}</li>)}</ul>
            </div>

            <div className="modal-actions spread">
              <button type="button" className="btn btn-secondary" onClick={reset}><RotateCcw size={16} /> Run again</button>
              <div className="button-row">
                <button type="button" className="btn btn-secondary" onClick={exportPlan}><Download size={16} /> Export plan</button>
                <button type="button" className={`btn btn-primary extrude-sm ${applied ? 'btn-success-flash' : ''}`} onClick={applyToRoadmap}>
                  {applied ? <><Check size={18} /> Applied — opening roadmap…</> : <>Apply to my roadmap <ArrowRight size={18} /></>}
                </button>
              </div>
            </div>
          </div>
        )
      )}
    </div>
  )
}

function DuelCard({
  opt, side, points, state, onChoose, disabled,
}: {
  opt: PriorityOption
  positionLabel?: boolean
  side: 'left' | 'right'
  points: number
  state: 'idle' | 'exit-left' | 'exit-right' | 'stay'
  onChoose: () => void
  disabled: boolean
}) {
  return (
    <article className={`duel-option-card duel-theme-${side} card-enter state-${state}`}>
      <div className="duel-card-head">
        <span className="tag tag-paper">{opt.category}</span>
        <span className="duel-score-badge">{points} pts</span>
      </div>
      <h3>{opt.title}</h3>
      <p className="duel-explanation">{opt.explanation}</p>
      <dl className="duel-spec-grid">
        <div><dt>Importance</dt><dd><Flame size={14} /> {opt.importance}</dd></div>
        <div><dt>Est. effort</dt><dd><Clock3 size={14} /> {opt.effort}</dd></div>
        <div><dt>Potential impact</dt><dd><TrendingUp size={14} /> {opt.impact}</dd></div>
        <div><dt>Suggested timeline</dt><dd><Zap size={14} /> {opt.timeline}</dd></div>
      </dl>
      <button
        type="button"
        className={`btn ${side === 'left' ? 'btn-primary' : 'btn-yellow'} btn-lg btn-block extrude-sm`}
        onClick={onChoose}
        disabled={disabled}
      >
        {side === 'left' ? 'Choose left card' : 'Choose right card'} <ArrowRight size={19} />
      </button>
    </article>
  )
}

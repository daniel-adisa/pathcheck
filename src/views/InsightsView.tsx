import { useState } from 'react'
import {
  AlertTriangle, ArrowRight, CheckCircle2, Clock, Download, Flame,
  Lightbulb, Sparkles, Target, TrendingUp,
} from 'lucide-react'
import {
  Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import { usePathCheck } from '../store/PathCheckContext'
import { daysFromToday, formatShortDate, shiftDays, todayISO } from '../services/dateUtils'
import type { RoadmapTier } from '../types'

const PIE_COLORS = ['#2457F5', '#F2D77A', '#1739A5', '#8FB4FF', '#C8B998', '#171717']

export function InsightsView({ onOpenDuels, onNavigateJournal }: { onOpenDuels: () => void; onNavigateJournal: () => void }) {
  const { data, updateGoal, addGoal, showToast } = usePathCheck()
  const [period, setPeriod] = useState<'week' | 'month'>('week')

  const daysCount = period === 'week' ? 7 : 30
  const windowStart = shiftDays(-(daysCount - 1))

  const entriesInPeriod = data.entries.filter((e) => e.date >= windowStart && e.date <= todayISO())
  const tasksDoneInPeriod = data.tasks.filter((t) => t.completed && t.completedAt && t.completedAt >= windowStart)
  const openTasks = data.tasks.filter((t) => !t.completed)
  const delayedTasks = openTasks.filter((t) => t.postponements > 0).sort((a, b) => b.postponements - a.postponements)
  const ideas = entriesInPeriod.flatMap((e) => e.ideas.map((idea) => ({ idea, date: e.date, id: e.id })))
  const commitments = [
    ...entriesInPeriod.flatMap((e) => e.commitments.map((c) => ({ label: c, source: formatShortDate(e.date), kind: 'Recorded commitment' }))),
    ...openTasks.filter((t) => t.dueDate && daysFromToday(t.dueDate) >= 0 && daysFromToday(t.dueDate) <= 14).map((t) => ({ label: `${t.title} — due ${formatShortDate(t.dueDate!)}`, source: t.priority.toUpperCase(), kind: 'Deadline' })),
  ].slice(0, 7)

  const chartData = Array.from({ length: period === 'week' ? 7 : 6 }).map((_, i) => {
    if (period === 'week') {
      const iso = shiftDays(-6 + i)
      return {
        name: shiftDayLabel(iso),
        JournalSignals: data.entries.filter((e) => e.date === iso).reduce((a, e) => a + e.activities.length, 0),
        TasksCompleted: data.tasks.filter((t) => t.completedAt === iso).length,
      }
    }
    const startOffset = -29 + i * 5
    const from = shiftDays(startOffset)
    const to = shiftDays(startOffset + 4)
    return {
      name: formatShortDate(from),
      JournalSignals: data.entries.filter((e) => e.date >= from && e.date <= to).reduce((a, e) => a + e.activities.length, 0),
      TasksCompleted: data.tasks.filter((t) => t.completedAt && t.completedAt >= from && t.completedAt <= to).length,
    }
  })

  const categoryMap = new Map<string, number>()
  entriesInPeriod.forEach((e) => e.tags.forEach((t) => categoryMap.set(t, (categoryMap.get(t) || 0) + 1)))
  const pieData = Array.from(categoryMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, value]) => ({ name, value }))

  const avgGoalProgress = Math.round(data.goals.reduce((a, g) => a + g.progress, 0) / Math.max(1, data.goals.length))
  const periodLabel = period === 'week' ? `${formatShortDate(windowStart)} – ${formatShortDate(todayISO())}` : `Last 30 days · since ${formatShortDate(windowStart)}`

  const downloadReport = () => {
    const md = `# PATHCHECK ${period === 'week' ? 'Weekly' : 'Monthly'} Review\n${periodLabel}\n\n` +
      `## Snapshot\n- Completed tasks: ${tasksDoneInPeriod.length}\n- Activities logged: ${entriesInPeriod.reduce((a, e) => a + e.activities.length, 0)}\n- Unfinished tasks: ${openTasks.length}\n- Average roadmap progress: ${avgGoalProgress}%\n\n` +
      `## Unfinished tasks\n${openTasks.map((t) => `- ${t.title} (${t.postponements} postponements)`).join('\n')}\n\n` +
      `## Ideas\n${ideas.map((i) => `- ${i.idea}`).join('\n')}\n`
    const blob = new Blob([md], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `pathcheck-${period}-review-${todayISO()}.md`
    a.click()
    URL.revokeObjectURL(url)
    showToast('Review exported', 'Markdown report downloaded.', 'blue')
  }

  const priorityWeight = { high: 3, medium: 2, low: 1 }
  const rankedOpen = [...openTasks].sort((a, b) => b.postponements - a.postponements || priorityWeight[b.priority] - priorityWeight[a.priority] || Number(Boolean(b.dueDate)) - Number(Boolean(a.dueDate)))
  const focusCandidates = rankedOpen.slice(0, 3).map((t) => ({
    title: t.title,
    body: t.postponements > 0
      ? `Deferred ${t.postponements}× already — closing this removes a repeated bottleneck.`
      : t.dueDate
        ? `Due ${formatShortDate(t.dueDate)} — ${t.priority} priority on your board.`
        : `Open ${t.priority}-priority task from your own list.`,
  }))
  const recoItems = focusCandidates.length ? focusCandidates : data.goals.filter((g) => g.tier === 'now' || g.tier === 'week').slice(0, 3).map((g) => ({ title: g.title, body: `${g.timeframe || 'Roadmap goal'} · ${g.progress}% progress.` }))

  const promoteNextPriorities = () => {
    recoItems.forEach((item, idx) => {
      const tier: RoadmapTier = idx === 0 ? 'now' : idx === 1 ? 'now' : 'week'
      const existing = data.goals.find((g) => g.title.trim().toLowerCase() === item.title.trim().toLowerCase())
      if (existing) updateGoal(existing.id, { tier })
      else addGoal({ title: item.title, description: item.body, tier, timeframe: idx < 2 ? 'Now · this week' : 'Next 2 weeks', progress: 0, targetDate: shiftDays(idx < 2 ? 7 : 14), category: 'Focus' })
    })
    showToast('Priorities applied', 'Recommended focus order is reflected on your roadmap.', 'yellow')
  }

  return (
    <div className="view-stack">
      <section className="page-title-row">
        <div>
          <span className="tag tag-yellow">PERSONAL REVIEW</span>
          <h1>Insights & Reviews</h1>
          <p>Weekly and monthly reports generated from what you actually recorded — plus what keeps slipping.</p>
        </div>
        <div className="button-row">
          <div className="segmented-control">
            <button type="button" className={period === 'week' ? 'active' : ''} onClick={() => setPeriod('week')}>Weekly</button>
            <button type="button" className={period === 'month' ? 'active' : ''} onClick={() => setPeriod('month')}>Monthly</button>
          </div>
          <button type="button" className="btn btn-secondary extrude-sm" onClick={downloadReport}><Download size={16} /> Export report</button>
        </div>
      </section>

      <div className="review-period-strip">
        <span className="mono-label">REPORT WINDOW</span>
        <strong>{periodLabel}</strong>
        <span>{entriesInPeriod.length} journal entries analysed</span>
      </div>

      <section className="insights-kpi-grid">
        <div className="insight-kpi kpi-blue"><CheckCircle2 size={22} /><strong>{tasksDoneInPeriod.length}</strong><span>Goals & tasks completed</span></div>
        <div className="insight-kpi"><TrendingUp size={22} /><strong>{avgGoalProgress}%</strong><span>Avg. roadmap progress</span></div>
        <div className="insight-kpi kpi-yellow"><Clock size={22} /><strong>{openTasks.length}</strong><span>Unfinished tasks</span></div>
        <div className="insight-kpi kpi-warn"><Flame size={22} /><strong>{delayedTasks.reduce((a, t) => a + t.postponements, 0)}</strong><span>Repeated delays logged</span></div>
        <div className="insight-kpi"><Lightbulb size={22} /><strong>{ideas.length}</strong><span>New ideas captured</span></div>
        <div className="insight-kpi kpi-blue-soft"><Target size={22} /><strong>{commitments.length}</strong><span>Time-sensitive commitments</span></div>
      </section>

      {entriesInPeriod.length === 0 && tasksDoneInPeriod.length === 0 && (
        <div className="review-period-strip">
          <span className="mono-label">NO DATA YET</span>
          <strong>Charts will populate from your own journal entries and completed tasks in this window.</strong>
          <button type="button" className="btn btn-dark btn-sm" onClick={onNavigateJournal}>Record a note</button>
        </div>
      )}

      <section className="charts-grid">
        <div className="panel-card chart-card">
          <div className="panel-head">
            <div><span className="mono-label">ACTIVITY RHYTHM</span><h2>Logged work vs completed tasks</h2></div>
            <div className="chart-legend"><span><i className="legend-blue" /> Activities</span><span><i className="legend-yellow" /> Tasks</span></div>
          </div>
          <div className="chart-canvas">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={chartData} barGap={6}>
                <CartesianGrid stroke="#171717" strokeOpacity={0.12} vertical={false} />
                <XAxis dataKey="name" stroke="#171717" fontSize={12} tickLine={false} axisLine={{ stroke: '#171717' }} />
                <YAxis allowDecimals={false} stroke="#171717" fontSize={12} tickLine={false} axisLine={{ stroke: '#171717' }} />
                <Tooltip cursor={{ fill: 'rgba(242,215,122,0.25)' }} contentStyle={{ border: '2px solid #171717', borderRadius: 8, boxShadow: '4px 4px 0 #171717', background: '#FFFDF7' }} />
                <Bar isAnimationActive={false} dataKey="JournalSignals" name="Logged activities" fill="#2457F5" stroke="#171717" strokeWidth={1.5} radius={[4, 4, 0, 0]} />
                <Bar isAnimationActive={false} dataKey="TasksCompleted" name="Tasks completed" fill="#F2D77A" stroke="#171717" strokeWidth={1.5} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel-card chart-card">
          <div className="panel-head">
            <div><span className="mono-label">ATTENTION DISTRIBUTION</span><h2>Where your notes cluster</h2></div>
          </div>
          {pieData.length > 0 ? (
            <div className="donut-layout">
              <div className="donut-wrap">
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie isAnimationActive={false} data={pieData} dataKey="value" nameKey="name" innerRadius={56} outerRadius={88} stroke="#171717" strokeWidth={2}>
                      {pieData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                    </Pie>
                    <Tooltip contentStyle={{ border: '2px solid #171717', borderRadius: 8, background: '#FFFDF7' }} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="donut-center"><strong>{pieData.reduce((a, p) => a + p.value, 0)}</strong><span>tags</span></div>
              </div>
              <ul className="donut-legend">
                {pieData.map((p, i) => <li key={p.name}><i style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} /> <span>{p.name}</span><strong>{p.value}</strong></li>)}
              </ul>
            </div>
          ) : <p className="empty-inline">Not enough tagged entries in this period.</p>}
        </div>
      </section>

      <section className="review-columns-grid">
        <div className="panel-card">
          <div className="panel-head"><h3><AlertTriangle size={19} /> Repeated delays</h3><span className="tag tag-yellow">PATTERN</span></div>
          {delayedTasks.length === 0 && <p className="empty-inline">No repeated delays recorded on your open tasks.</p>}
          {delayedTasks.slice(0, 4).map((t) => (
            <div key={t.id} className="insight-list-row">
              <div><strong>{t.title}</strong><span>{t.postponements} postponements · {t.estimate}</span></div>
              <span className="delay-pill">{t.postponements}×</span>
            </div>
          ))}
          <div className="insight-list-section">
            <h4><Clock size={16} /> Unfinished tasks</h4>
            <ul className="compact-bullet-list">
              {openTasks.slice(0, 5).map((t) => <li key={t.id}>{t.title}</li>)}
            </ul>
          </div>
        </div>

        <div className="panel-card">
          <div className="panel-head"><h3><Lightbulb size={19} /> New ideas</h3><span className="tag tag-blue-soft">{ideas.length}</span></div>
          {ideas.length === 0 && <p className="empty-inline">No new ideas captured in this period.</p>}
          {ideas.slice(0, 4).map((item, i) => (
            <div key={i} className="idea-review-row"><strong>{item.idea}</strong><span>Captured {formatShortDate(item.date)}</span></div>
          ))}
          <div className="insight-list-section">
            <h4><Target size={16} /> Time-sensitive commitments</h4>
            {commitments.length === 0 && <p className="empty-inline">No time-sensitive commitments in this window.</p>}
            <ul className="compact-bullet-list">
              {commitments.slice(0, 4).map((c, i) => <li key={i}>{c.label}</li>)}
            </ul>
          </div>
        </div>

        <div className="panel-card recommended-panel">
          <div className="reco-tag"><Sparkles size={15} /> RECOMMENDED NEXT PRIORITIES</div>
          <h3>{recoItems.length ? 'Suggested from your own list.' : 'Ready when you record.'}</h3>
          <p>Based on your open tasks, deadlines, and delays (inference, not a recorded fact):</p>
          {recoItems.length > 0 ? (
            <>
              <ol className="reco-list">
                {recoItems.map((item, i) => (
                  <li key={i}><span>{i + 1}</span><div><strong>{item.title}</strong><p>{item.body}</p></div></li>
                ))}
              </ol>
              <button type="button" className="btn btn-yellow btn-block" onClick={promoteNextPriorities}>Apply to roadmap</button>
            </>
          ) : (
            <p className="reco-empty-copy">Add an open task or roadmap goal and I’ll base next-priority suggestions on your own items — never sample projects.</p>
          )}
          <button type="button" className="btn btn-secondary btn-block mt-8" onClick={onOpenDuels}>Open Priority Duels <ArrowRight size={15} /></button>
        </div>
      </section>
    </div>
  )
}

function shiftDayLabel(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' })
}

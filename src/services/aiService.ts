import type {
  AppData,
  DuelBucket,
  DuelResult,
  JournalDraft,
  MemoryResult,
  ParsedReminder,
  Priority,
  PriorityOption,
} from '../types'
import {
  daysFromToday,
  formatMonthDay,
  formatShortDate,
  lastMondayISO,
  shiftDays,
  todayISO,
} from './dateUtils'

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'had', 'was', 'were', 'are',
  'what', 'when', 'did', 'do', 'my', 'me', 'i', 'a', 'an', 'to', 'of', 'in', 'on', 'at', 'about',
  'last', 'week', 'month', 'show', 'tell', 'me', 'all', 'which', 'how', 'been',
])

function cleanItem(sentence: string, patterns: RegExp[]): string {
  let out = sentence.trim().replace(/^[-•]\s*/, '')
  for (const p of patterns) out = out.replace(p, '')
  out = out.trim().replace(/^[,:\s]+/, '').replace(/[.\s]+$/, '')
  return out ? out.charAt(0).toUpperCase() + out.slice(1) : ''
}

function truncateWords(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const lastSpace = cut.lastIndexOf(' ')
  return `${cut.slice(0, lastSpace > max * 0.5 ? lastSpace : max).replace(/[,\s]+$/, '')}…`
}

function unique(items: string[]): string[] {
  return Array.from(new Set(items.filter((item) => item.length > 2)))
}

export async function extractJournalDraft(transcript: string, date = todayISO()): Promise<JournalDraft> {
  await new Promise((resolve) => setTimeout(resolve, 380))
  return extractJournalSync(transcript, date)
}

export function extractJournalSync(transcript: string, date = todayISO()): JournalDraft {
  const clean = transcript.trim()
  const sentences = clean
    .split(/(?<=[.!?])\s+|\n+|;(?=\s)/)
    .flatMap((chunk) => chunk.split(/,\s+(?:and\s+)?(?=(?:attended|studied|worked|completed|reviewed|finished|tested|built|researched|practised|practiced)\b)|\s+and\s+(?=(?:studied|attended|worked on|reviewed)\b)|\s+and\s+(?=(?:(?:still\s+)?need|have)\s+to\b)|,\s+and\s+(?=i\b)|\s+and\s+(?=i\s+(?:decided|had|also|want|need))\b/gi))
    .map((s) => s.trim())
    .filter(Boolean)

  const activities: string[] = []
  const unfinishedTasks: string[] = []
  const ideas: string[] = []
  const decisions: string[] = []
  const commitments: string[] = []
  const tags = new Set<string>()

  const knownTopics: [RegExp, string][] = [
    [/esp32/i, 'ESP32'], [/pcb/i, 'PCB'], [/kicad/i, 'KiCad'], [/physics/i, 'nuclear physics'],
    [/mentor/i, 'mentor'], [/meeting/i, 'meetings'], [/research|paper/i, 'research'],
    [/sensor/i, 'sensors'], [/firmware/i, 'firmware'], [/ble|bluetooth/i, 'BLE'],
  ]
  for (const [rx, label] of knownTopics) if (rx.test(clean)) tags.add(label)

  for (const raw of sentences) {
    const s = raw.toLowerCase()
    const isNegative = /(did not|didn't|not yet|haven't|have not|never got to)/.test(s)
    const taskSignal = /(need to|have to|still need|must |todo|to-do|should |before (monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow)|deadline|due |finish .* before|remind me|postponed|keep postponing)/.test(s)
    const ideaSignal = /(idea|what if|could build|thinking (about|of|a)|maybe we|maybe i|inspiration|concept)/.test(s)
    const decisionSignal = /(decided|decision|chose|going with|settled on|keep the|not to start)/.test(s)
    const doneSignal = /(worked on|attended|studied|finished|completed|reviewed|researched|learned|practised|practiced|tested|built|calibrated|installed|discussed|spoke with|talked with|had a .*conversation|spent .* (hour|minute)|cleaned up|prepared|read )/.test(s)
    const commitmentSignal = /(remind me|promised|i will|committed|commitment|meeting (with|on|at)|office hours|book .* (friday|monday|tomorrow)|before the end of)/.test(s)
    const planSignal = /(next week|want to start|plan to|planning to|aiming to)/.test(s)

    if (ideaSignal) {
      ideas.push(cleanItem(raw, [/^(i am thinking|i had an idea (that|to)?|my idea is( to)?|the big idea (from today )?is( that)?|idea:?)/i]))
    }
    if (decisionSignal) {
      decisions.push(cleanItem(raw, [/^(important decision:|i decided (that|to)?|we decided (that|to)?)/i]))
    }
    if (commitmentSignal || (taskSignal && /(meeting|appointment|call with|speak to)/.test(s))) {
      commitments.push(cleanItem(raw, [/^(remind me to|i also need to remember to|remember to|i promised to|i also promised to)/i]))
    }
    if (taskSignal || isNegative || planSignal) {
      if (!commitmentSignal || /(finish|complete|book|submit|prepare)/.test(s)) {
        unfinishedTasks.push(cleanItem(raw, [/^(i also need to|still need to|i need to|i have to|need to|i should|i want to)/i]))
      }
    }
    if (doneSignal && !isNegative && !/(need to .* finish|need to .* complete)/.test(s)) {
      activities.push(cleanItem(raw, [/^(today i |today i spent .*? working on |i also |and i |i )/i]))
    }
    if (/meeting|spoke with|talked with|conversation/.test(s) && decisions.length === 0 && /decided|agreed|scope/.test(s)) {
      decisions.push(raw.replace(/\.$/, ''))
    }
  }

  // If text is short or conversational, preserve useful content in activities.
  if (activities.length === 0 && unfinishedTasks.length === 0 && ideas.length === 0) {
    activities.push(cleanItem(sentences[0] || clean, [/^(today i|i)/i]))
  }

  const primaryTags = Array.from(tags).slice(0, 3)
  const rawTitle = (activities[0] || unfinishedTasks[0] || 'Daily voice note')
  const title = primaryTags.length
    ? `${primaryTags.slice(0, 2).join(' & ')} update${unfinishedTasks.length ? ` — ${unfinishedTasks.length} open thread${unfinishedTasks.length > 1 ? 's' : ''}` : ''}`
    : truncateWords(rawTitle, 58)

  const summaryParts: string[] = []
  if (activities.length) summaryParts.push(`${activities.length} completed activit${activities.length === 1 ? 'y' : 'ies'} captured`)
  if (unfinishedTasks.length) summaryParts.push(`${unfinishedTasks.length} open task${unfinishedTasks.length === 1 ? '' : 's'} (${truncateWords(unfinishedTasks[0].toLowerCase(), 52)})`)
  if (commitments.length) summaryParts.push(`${commitments.length} commitment${commitments.length === 1 ? '' : 's'} to track`)
  if (ideas.length) summaryParts.push(`${ideas.length} new idea${ideas.length === 1 ? '' : 's'}`)

  const summary = summaryParts.length
    ? `${summaryParts.slice(0, -1).join(', ')}${summaryParts.length > 1 ? ' and ' : ''}${summaryParts.slice(-1)[0]}.`
    : 'Personal note captured and preserved in your searchable memory.'

  return {
    title,
    summary,
    transcript: clean,
    activities: unique(activities).slice(0, 6),
    unfinishedTasks: unique(unfinishedTasks).slice(0, 6),
    ideas: unique(ideas).slice(0, 5),
    decisions: unique(decisions).slice(0, 5),
    commitments: unique(commitments).slice(0, 5),
    tags: Array.from(tags).slice(0, 6),
    date,
  }
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
}

export function parseReminderCommand(text: string): ParsedReminder {
  const original = text.trim().replace(/\.$/, '')
  const NUM_WORDS: Record<string, string> = {
    one: '1', two: '2', three: '3', four: '4', five: '5', six: '6',
    seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12',
  }
  const wordAlt = Object.keys(NUM_WORDS).join('|')
  const lower = original.toLowerCase().replace(
    new RegExp(`\\b(${wordAlt})\\b(?=\\s+(?:days?|weeks?|hours?|minutes?))`, 'g'),
    (w) => NUM_WORDS[w] || w,
  )
  let date = todayISO()
  let time = '09:00'
  let priority: Priority = 'medium'

  const inDays = lower.match(/in\s+(\d+)\s+day/)
  const inWeeks = lower.match(/in\s+(\d+)\s+week/)
  const inHours = lower.match(/in\s+(\d+)\s+hour/)
  const inMinutes = lower.match(/in\s+(\d+)\s+minute/)
  if (inDays) date = shiftDays(Number(inDays[1]))
  else if (inWeeks) date = shiftDays(Number(inWeeks[1]) * 7)
  else if (/\bday after tomorrow\b/.test(lower)) date = shiftDays(2)
  else if (/\btomorrow\b/.test(lower)) date = shiftDays(1)
  else if (/\btoday\b|\btonight\b/.test(lower)) date = todayISO()

  const beforeDay = lower.match(/before\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)/)
  const nextDay = lower.match(/next\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)/)
  const onDay = lower.match(/(?:on\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/)
  const dayMatch = beforeDay || nextDay || onDay
  if (!inDays && !inWeeks && dayMatch && !/\btomorrow\b/.test(lower)) {
    const target = WEEKDAYS[dayMatch[1]]
    const now = new Date()
    let delta = (target - now.getDay() + 7) % 7
    if (delta === 0 || nextDay) delta = delta === 0 ? 7 : delta + 7
    if (beforeDay && delta === 0) delta = 7
    date = shiftDays(beforeDay ? Math.max(0, delta - 1) : delta)
  }

  const timeMatch = lower.match(/(?:at\s+|by\s+)(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/)
  if (timeMatch) {
    let h = Number(timeMatch[1])
    const m = timeMatch[2] || '00'
    const mer = timeMatch[3]
    if (mer === 'pm' && h < 12) h += 12
    if (mer === 'am' && h === 12) h = 0
    if (!mer && h >= 1 && h <= 7) h += 12
    time = `${String(Math.min(h, 23)).padStart(2, '0')}:${m}`
  } else if (inHours || inMinutes) {
    const d = new Date(Date.now() + (inHours ? Number(inHours[1]) * 60 : Number(inMinutes?.[1] ?? 0)) * 60000)
    date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  }

  if (/urgent|high priority|critical|asap/.test(lower)) priority = 'high'
  else if (/low priority|not urgent/.test(lower)) priority = 'low'

  const temporalPattern = new RegExp(`\\b(in (?:\\d+|${wordAlt}) (?:days?|weeks?|hours?|minutes?)|day after tomorrow|tomorrow|today|tonight|next (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|before (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|at \\d{1,2}(?::\\d{2})?\\s*(?:am|pm)?|by \\d{1,2}(?::\\d{2})?\\s*(?:am|pm)?)\\b`, 'gi')
  let title = original
    .replace(/^remind me (to|about)\s+/i, '')
    .replace(temporalPattern, ' ')
    .replace(/\b(high priority|low priority|urgent|asap)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[,;\s—–-]+$/, '')
    .trim()
  if (title.length < 2) title = original.replace(/^remind me (to|about)\s+/i, '')
  title = title.charAt(0).toUpperCase() + title.slice(1)

  return { title, date, time, priority, context: `Extracted from: “${original}”` }
}

export interface AssistantReply {
  text: string
  evidence?: { entryId: string; date: string; label: string }[]
  followUp?: string
  isInference?: boolean
  action?: 'promote-top-delayed' | 'open-duels' | 'open-memory'
}

const NUMBER_WORDS_TO_INT: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
}

export function answerQuestion(query: string, data: AppData): AssistantReply {
  const q = query.toLowerCase().trim()
  const evidenceFor = (ids: string[]) =>
    Array.from(new Set(ids))
      .map((id) => data.entries.find((e) => e.id === id))
      .filter((e): e is NonNullable<typeof e> => Boolean(e))
      .map((e) => ({ entryId: e.id, date: e.date, label: `${formatShortDate(e.date)} · ${e.title}` }))

  const describeEntry = (entry: { activities: string[]; summary: string; unfinishedTasks: string[]; ideas: string[] }) => {
    const parts: string[] = []
    if (entry.activities.length) parts.push(`completed work: ${entry.activities.join('; ')}`)
    if (entry.summary && !entry.activities.length) parts.push(entry.summary)
    if (entry.unfinishedTasks.length) parts.push(`open items: ${entry.unfinishedTasks.join('; ')}`)
    if (entry.ideas.length) parts.push(`ideas: ${entry.ideas.join('; ')}`)
    return parts.join(' · ')
  }

  if (/what did i record today|what happened today|today's summary/i.test(q)) {
    const matches = data.entries.filter((e) => e.date === todayISO())
    if (matches.length) {
      return {
        text: `From what you recorded today (${formatMonthDay(todayISO())}):\n${matches.map((e) => `• ${describeEntry(e)}`).join('\n')}`,
        evidence: evidenceFor(matches.map((m) => m.id)),
        followUp: 'Would you like to review the original transcripts for today?',
      }
    }
    return {
      text: 'You haven’t saved a journal entry for today yet, so there is nothing recorded to summarise. I won’t guess what you did.',
      followUp: 'Do you want to record a quick voice note now?',
    }
  }

  const relDaysMatch = q.match(/\b(\d+|one|two|three|four|five|six|seven)\s+days?\s+ago\b/)
  const daysAgo = /\byesterday\b/.test(q) ? 1 : relDaysMatch ? (NUMBER_WORDS_TO_INT[relDaysMatch[1]] || Number(relDaysMatch[1])) : null
  if (daysAgo !== null) {
    const iso = shiftDays(-daysAgo)
    const matches = data.entries.filter((e) => e.date === iso).sort((a, b) => a.time.localeCompare(b.time))
    if (matches.length) {
      return {
        text: `On ${formatMonthDay(iso)} (${daysAgo} day${daysAgo === 1 ? '' : 's'} ago), your confirmed record shows:\n${matches.map((m) => `• ${describeEntry(m)}`).join('\n')}`,
        evidence: evidenceFor(matches.map((m) => m.id)),
        followUp: 'Would you like to pull an unfinished item from that day into your current plan?',
      }
    }
    return {
      text: `I found no confirmed journal entry for ${formatMonthDay(iso)}. I won’t invent past activity for dates with no record.`,
      followUp: 'Would you like to add a note for that date?',
    }
  }

  if (/postpon|procrastinat|putting off|repeatedly unfinished/.test(q)) {
    const delayed = data.tasks.filter((t) => !t.completed && t.postponements > 0).sort((a, b) => b.postponements - a.postponements)
    const sourceIds = delayed.map((t) => t.sourceEntryId || '').filter(Boolean)
    if (delayed.length) {
      const top = delayed.slice(0, 3)
      return {
        text: `Confirmed from your task board and linked entries, these open items carry logged postponements:\n${top.map((t) => `• ${t.title} — ${t.postponements} logged postponement${t.postponements === 1 ? '' : 's'}${t.dueDate ? `, due ${formatMonthDay(t.dueDate)}` : ''}`).join('\n')}\n\nYour notes are the source here; the “why” below is only an inference unless you recorded a reason.`,
        evidence: evidenceFor(sourceIds),
        followUp: `Would you like to make “${top[0].title}” your main focus this week, or compare it with your other priorities?`,
        action: 'promote-top-delayed',
      }
    }
    return {
      text: 'I found no unfinished tasks with logged postponements in your current board. As you use Voice Journal or defer tasks, repeated delays will show up here.',
      followUp: 'Would you like to record what is on your plate right now?',
    }
  }

  if (/last monday|monday last week/.test(q)) {
    const iso = lastMondayISO()
    const matches = data.entries.filter((e) => e.date === iso)
    if (matches.length) {
      return {
        text: `On last Monday (${formatMonthDay(iso)}), your confirmed record shows:\n${matches.map((m) => `• ${describeEntry(m)}`).join('\n')}`,
        evidence: evidenceFor(matches.map((m) => m.id)),
        followUp: 'Should I pull any unfinished item from that day into your current week?',
      }
    }
    return { text: `There is no confirmed journal record for last Monday (${formatMonthDay(iso)}).`, followUp: 'Would you like to search another date or topic?' }
  }

  // Generic "When did I start / first ..." lookup grounded in earliest matching transcript.
  if (/\bwhen did i (start|begin|first)|\bwhen was the first time i\b/.test(q)) {
    const topic = q
      .replace(/^.*?(?:when did i (?:start|begin|first)|when was the first time i)\s+/, '')
      .replace(/\b(?:learning|learn|starting|begin)\b/g, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .trim()
    const tokens = topic.split(/\s+/).filter((w) => w.length > 2)
    const matches = tokens.length
      ? data.entries.filter((e) => {
          const hay = `${e.transcript} ${e.title} ${e.activities.join(' ')} ${e.ideas.join(' ')}`.toLowerCase()
          return tokens.some((t) => hay.includes(t))
        }).sort((a, b) => a.date.localeCompare(b.date))
      : []
    if (matches.length) {
      const first = matches[0]
      const sentence = first.transcript.split(/(?<=[.!?])\s+/).find((s) => tokens.some((t) => s.toLowerCase().includes(t))) || first.summary
      return {
        text: `The earliest confirmed mention I found${topic ? ` for “${topic}”` : ''} is on ${formatMonthDay(first.date)}:\n“${sentence}”\n\nIt appears in ${matches.length} recorded entr${matches.length === 1 ? 'y' : 'ies'} in total. I’m using the earliest saved mention, which is not necessarily the absolute first day you ever encountered it.`,
        evidence: evidenceFor(matches.map((m) => m.id)),
        followUp: 'Do you want to open the full original transcript for that date?',
        action: 'open-memory',
      }
    }
    return {
      text: 'I searched your saved entries and found no recorded mention matching that start date. I won’t guess a date without evidence.',
      followUp: 'Would you like to search with a shorter keyword?',
    }
  }

  if (/commitment|promised|promises/.test(q)) {
    const monthPrefix = todayISO().slice(0, 7)
    const monthEntries = data.entries.filter((e) => e.date.startsWith(monthPrefix))
    const commitments = monthEntries.flatMap((e) => e.commitments.map((c) => ({ c, e })))
    const openReminders = data.reminders.filter((r) => !r.completed && r.date >= todayISO())
    const text = commitments.length
      ? `Confirmed commitments recorded this month:\n${commitments.map(({ c, e }) => `• ${c} — recorded ${formatShortDate(e.date)}`).join('\n')}\n\nYou also have ${openReminders.length} upcoming reminder${openReminders.length === 1 ? '' : 's'} on your list.`
      : 'I found no explicit commitments saved in this month’s journal entries.'
    return { text, evidence: evidenceFor(commitments.map(({ e }) => e.id)), followUp: 'Would you like to add a reminder for any of these?' }
  }

  if (/idea|ideas/.test(q) && /(last week|recent|discuss|remember|that|noted|recorded)/.test(q)) {
    const recent = data.entries.filter((e) => e.ideas.length > 0 && daysFromToday(e.date) >= -10).sort((a, b) => b.date.localeCompare(a.date))
    if (recent.length) {
      return {
        text: `Your recorded ideas from the last 10 days:\n${recent.slice(0, 4).flatMap((e) => e.ideas.map((idea) => `• “${idea}” — ${formatMonthDay(e.date)}`)).join('\n')}`,
        evidence: evidenceFor(recent.slice(0, 4).map((e) => e.id)),
        followUp: 'Do you want to add one of these to your roadmap?',
      }
    }
    return { text: 'No ideas have been tagged from entries in the last 10 days. I only surface ideas that were explicitly extracted and saved by you.', followUp: 'Would you like to capture an idea now?' }
  }

  if (/break (down|into)|smaller steps/.test(q)) {
    const cleanedTarget = q.replace(/.*?break (?:down|into)\s+(?:my\s+|the\s+)?/, '').replace(/\s+into\s+smaller\s+steps.*/, '').trim()
    const fallbackTask = data.tasks.find((t) => !t.completed)?.title || data.settings.focusArea || 'your main goal'
    const target = cleanedTarget.length > 3 && !/^(task|project|goal|it)$/.test(cleanedTarget) ? cleanedTarget : fallbackTask
    return {
      text: `Proposed first-step breakdown for “${target}” (planning suggestion, not a recorded fact):\n1. 10 min — Define what “done” looks like in one sentence.\n2. 25 min — Do the smallest visible piece first to remove starting friction.\n3. 45 min — Work on the core part with notifications off; stop only when the timer ends.\n4. 10 min — Check what works, list open blockers, and park distractions.\n5. 5 min — Name the exact next action and when you will pick it up.`,
      isInference: true,
      followUp: 'Want to compare this against your other priorities before committing your next block?',
      action: 'open-duels',
    }
  }

  if (/compare|priority|priorities|which should|focus on/.test(q)) {
    const open = data.tasks.filter((t) => !t.completed).slice(0, 4)
    if (!open.length) {
      return {
        text: 'Your open task list is currently empty, so there are no competing tasks for me to compare. Add a task or record a journal note first.',
        followUp: 'Would you like to open Priority Duels to enter a few competing goals manually?',
        action: 'open-duels',
      }
    }
    return {
      text: `Based on your recorded priorities, due dates, and deferral counts, my current suggestion (inference, not a recorded fact) is:\n${open.map((t, i) => `${i + 1}. ${t.title} — ${t.priority} priority${t.dueDate ? `, due ${formatMonthDay(t.dueDate)}` : ''}${t.postponements ? `, deferred ${t.postponements}×` : ''}`).join('\n')}`,
      evidence: evidenceFor(open.map((t) => t.sourceEntryId || '').filter(Boolean)),
      isInference: true,
      followUp: 'Want to settle this with head-to-head choices using your own goals?',
      action: 'open-duels',
    }
  }

  const tokens = q
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w))

  const scored = data.entries
    .map((e) => {
      const hay = `${e.title} ${e.summary} ${e.transcript} ${e.tags.join(' ')} ${e.activities.join(' ')} ${e.ideas.join(' ')} ${e.decisions.join(' ')}`.toLowerCase()
      const score = tokens.reduce((acc, t) => acc + (hay.includes(t) ? 1 : 0), 0)
      return { e, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.e.date.localeCompare(a.e.date))

  if (scored.length) {
    const top = scored.slice(0, 3).map((x) => x.e)
    const details = top.map((e) => `• ${formatMonthDay(e.date)}: ${e.activities[0] || e.ideas[0] || e.unfinishedTasks[0] || e.summary}`)
    return {
      text: `Here is what I can confirm from your journal (only recorded entries, no filling gaps):\n${details.join('\n')}`,
      evidence: evidenceFor(top.map((e) => e.id)),
      followUp: 'Do you want to open the original transcript for one of these dates?',
      action: 'open-memory',
    }
  }

  if (!data.entries.length) {
    return {
      text: 'Your journal is currently empty, so I have no past activities to recall. Record or type a note first — I will only answer from your saved history.',
      followUp: 'Would you like to capture your first note now?',
    }
  }

  return {
    text: 'I searched your saved transcripts, activities, tasks, decisions, and ideas, and found no confirmed record matching that. I won’t invent past activity. Try a specific date or a shorter keyword.',
    followUp: 'Would you like to record this topic now so it’s in memory next time?',
  }
}

export function searchMemory(query: string, data: AppData): MemoryResult[] {
  const raw = query.trim().toLowerCase()
  const results: MemoryResult[] = []
  const addEntryItems = (entryDateFilter: (date: string) => boolean, keywordTest?: (hay: string) => boolean) => {
    for (const e of data.entries) {
      if (!entryDateFilter(e.date)) continue
      const hayAll = `${e.title} ${e.summary} ${e.transcript} ${e.activities.join(' ')} ${e.unfinishedTasks.join(' ')} ${e.ideas.join(' ')} ${e.decisions.join(' ')} ${e.commitments.join(' ')}`.toLowerCase()
      if (keywordTest && !keywordTest(hayAll)) continue
      const groups: { category: MemoryResult['category']; items: string[] }[] = [
        { category: 'Activity', items: e.activities },
        { category: 'Task', items: e.unfinishedTasks },
        { category: 'Idea', items: e.ideas },
        { category: 'Decision', items: e.decisions },
        { category: 'Commitment', items: e.commitments },
      ]
      for (const g of groups) {
        for (const item of g.items) {
          const hay = item.toLowerCase()
          const match = !raw || keywordTest ? true : hay.includes(raw)
          if (!raw || match || keywordTest) {
            results.push({ id: `${e.id}-${g.category}-${item.slice(0, 8)}`, entryId: e.id, date: e.date, category: g.category, text: item, context: e.title, confirmed: true })
          }
        }
      }
      if (results.filter((r) => r.entryId === e.id).length === 0) {
        results.push({ id: `${e.id}-tr`, entryId: e.id, date: e.date, category: 'Transcript', text: e.summary, context: e.title, confirmed: true })
      }
    }
  }

  if (!raw) {
    for (const e of data.entries.slice(0, 6)) {
      results.push({ id: `${e.id}-sum`, entryId: e.id, date: e.date, category: 'Transcript', text: e.summary, context: e.title, confirmed: true })
    }
    return results
  }

  if (/postpon|procrastinat/.test(raw)) {
    for (const t of data.tasks.filter((x) => x.postponements > 0 || x.sourceEntryId)) {
      const source = data.entries.find((e) => e.id === t.sourceEntryId)
      results.push({
        id: `task-${t.id}`,
        entryId: source?.id,
        date: source?.date || t.createdAt.slice(0, 10),
        category: 'Task',
        text: `${t.title} — ${t.postponements} logged postponement${t.postponements === 1 ? '' : 's'}${t.completed ? ' (now completed)' : ''}`,
        context: source ? source.title : t.notes,
        confirmed: true,
      })
    }
    return dedupeMemory(results)
  }

  const rangeStart = /last monday/.test(raw) ? lastMondayISO() : null
  const rangeEnd = /last monday/.test(raw) ? lastMondayISO() : null
  const threeDaysAgo = /three days ago|3 days ago/.test(raw)
  const lastWeek = /last week/.test(raw)
  const thisMonth = /this month/.test(raw)
  const commitmentOnly = /commitment|promised|promise/.test(raw)
  const ideaOnly = /\bideas?\b/.test(raw)

  const dateFilter = (date: string): boolean => {
    if (rangeStart && rangeEnd) return date === rangeStart
    if (threeDaysAgo) return date === shiftDays(-3)
    if (lastWeek) {
      const diff = daysFromToday(date)
      return diff <= -1 && diff >= -7
    }
    if (thisMonth) return date.startsWith(todayISO().slice(0, 7))
    return true
  }

  const cleaned = raw
    .replace(/what did i do|what was|when did i|which|show me|find|my|the|last monday|three days ago|3 days ago|last week|this month|commitments?|i have made|discussed|idea|start learning|start|on|in|at/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 2 && !['and', 'for', 'did', 'was', 'the'].includes(t))

  for (const e of data.entries) {
    if (!dateFilter(e.date)) continue
    const fullHay = `${e.title} ${e.summary} ${e.transcript} ${e.tags.join(' ')} ${e.activities.join(' ')} ${e.unfinishedTasks.join(' ')} ${e.ideas.join(' ')} ${e.decisions.join(' ')} ${e.commitments.join(' ')}`.toLowerCase()
    const matchesKeywords = cleaned.length === 0 || cleaned.some((tok) => fullHay.includes(tok))
    if (!matchesKeywords) continue

    const groups: { category: MemoryResult['category']; items: string[] }[] = commitmentOnly
      ? [{ category: 'Commitment', items: e.commitments }]
      : ideaOnly
      ? [{ category: 'Idea', items: e.ideas }]
      : [
          { category: 'Activity', items: e.activities },
          { category: 'Task', items: e.unfinishedTasks },
          { category: 'Idea', items: e.ideas },
          { category: 'Decision', items: e.decisions },
          { category: 'Commitment', items: e.commitments },
        ]

    let added = 0
    for (const g of groups) {
      for (const item of g.items) {
        const itemHay = item.toLowerCase()
        const itemMatches = cleaned.length === 0 || cleaned.some((tok) => itemHay.includes(tok))
        if (itemMatches || (rangeStart || threeDaysAgo || lastWeek || thisMonth) && matchesKeywords) {
          results.push({ id: `${e.id}-${g.category}-${added++}`, entryId: e.id, date: e.date, category: g.category, text: item, context: e.title, confirmed: true })
        }
      }
    }
    if (added === 0 && cleaned.some((tok) => e.transcript.toLowerCase().includes(tok))) {
      const sentence = e.transcript.split(/(?<=[.!?])\s+/).find((s) => cleaned.some((tok) => s.toLowerCase().includes(tok))) || e.summary
      results.push({ id: `${e.id}-transcript`, entryId: e.id, date: e.date, category: 'Transcript', text: sentence, context: e.title, confirmed: true })
    }
  }

  if (!commitmentOnly && (cleaned.length === 0 || cleaned.some((tok) => 'reminder'.includes(tok)))) {
    for (const r of data.reminders) {
      if (dateFilter(r.date) && (cleaned.length === 0 || cleaned.some((tok) => `${r.title} ${r.context}`.toLowerCase().includes(tok)))) {
        results.push({ id: r.id, date: r.date, category: 'Reminder', text: `${r.title} (${r.time})`, context: r.context, confirmed: true })
      }
    }
  }

  void addEntryItems
  return dedupeMemory(results).sort((a, b) => b.date.localeCompare(a.date))
}

function dedupeMemory(results: MemoryResult[]): MemoryResult[] {
  const seen = new Set<string>()
  return results.filter((r) => {
    const key = `${r.date}|${r.category}|${r.text.toLowerCase()}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function computeDuelResult(options: PriorityOption[], scores: Record<string, number>, totalChoices: number): DuelResult {
  const order = new Map(options.map((o, idx) => [o.id, idx]))
  const sorted = [...options].sort((a, b) => (scores[b.id] || 0) - (scores[a.id] || 0) || (order.get(a.id) || 0) - (order.get(b.id) || 0))
  const n = sorted.length
  const c1 = n ? Math.min(n, Math.max(1, Math.round(n * 0.25))) : 0
  const c2 = Math.min(n, Math.max(c1, Math.round(n * 0.5)))
  const c3 = Math.min(n, Math.max(c2, Math.round(n * 0.75)))
  const buckets: Record<DuelBucket, PriorityOption[]> = {
    focus: sorted.slice(0, c1),
    next: sorted.slice(c1, c2),
    backlog: sorted.slice(c2, c3),
    reconsider: sorted.slice(c3, n),
  }
  const rationale: string[] = [
    `Built from ${totalChoices} explicit pairwise choice${totalChoices === 1 ? '' : 's'} — nothing was permanently discarded.`,
  ]
  if (buckets.focus[0]) rationale.push(`“${buckets.focus[0].title}” leads because you chose it most often under direct trade-offs, not abstract ratings.`)
  if (buckets.next[0]) rationale.push(`“${buckets.next[0].title}” has real pull, but sits just behind your immediate focus based on your picks.`)
  rationale.push('Options placed in Backlog or Reconsider later remain on your roadmap and can be promoted anytime.')
  return { buckets, scores, rationale: rationale.filter(Boolean) }
}

export function defaultPriorityScores(options: PriorityOption[]): Record<string, number> {
  return Object.fromEntries(options.map((p) => [p.id, 0]))
}

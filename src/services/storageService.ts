import type { User } from '@supabase/supabase-js'
import { createEmptyData } from '../data/seed'
import type { AppData } from '../types'
import { supabase } from './supabaseClient'

const STORAGE_KEY = 'pathcheck.workspace.v2'
const LEGACY_STORAGE_KEY = 'pathcheck.workspace.v1'

const LEGACY_SEED_ENTRIES = new Set([
  'entry-today', 'entry-yesterday', 'entry-3d', 'entry-mon', 'entry-8d', 'entry-kicad', 'entry-paper',
])
const LEGACY_SEED_REMINDERS = new Set(['rem-mentor', 'rem-fab', 'rem-lab', 'rem-prof'])
const LEGACY_SEED_GOALS = new Set([
  'goal-pcb', 'goal-embedded', 'goal-kicad', 'goal-physics', 'goal-field', 'goal-lit', 'goal-paper', 'goal-lab',
])

function normaliseData(parsed: Partial<AppData>): AppData {
  const base = createEmptyData()
  return {
    entries: Array.isArray(parsed.entries) ? parsed.entries : base.entries,
    tasks: Array.isArray(parsed.tasks) ? parsed.tasks : base.tasks,
    reminders: Array.isArray(parsed.reminders) ? parsed.reminders : base.reminders,
    goals: Array.isArray(parsed.goals) ? parsed.goals : base.goals,
    messages: Array.isArray(parsed.messages) && parsed.messages.length ? parsed.messages : base.messages,
    settings: { ...base.settings, ...(parsed.settings || {}) },
  }
}

function migrateLegacyWorkspace(): AppData {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY)
    if (!raw) return createEmptyData()
    const legacy = normaliseData(JSON.parse(raw) as Partial<AppData>)
    const cleanEntries = legacy.entries.filter((e) => !LEGACY_SEED_ENTRIES.has(e.id))
    const clean: AppData = {
      ...legacy,
      entries: cleanEntries,
      tasks: legacy.tasks.filter((t) => !t.sourceEntryId || !LEGACY_SEED_ENTRIES.has(t.sourceEntryId)).filter((t) => !['task-pcb', 'task-drc', 'task-mentor-pdf', 'task-battery', 'task-lab', 'task-refs', 'task-proposal', 'task-fw-cal', 'task-schem', 'task-phys', 'task-kicad-tut'].includes(t.id)),
      reminders: legacy.reminders.filter((r) => !LEGACY_SEED_REMINDERS.has(r.id)),
      goals: legacy.goals.filter((g) => !LEGACY_SEED_GOALS.has(g.id)),
      messages: createEmptyData().messages,
      settings: {
        ...legacy.settings,
        name: legacy.settings.name === 'Alex Morgan' ? '' : legacy.settings.name,
        focusArea: legacy.settings.focusArea === 'Embedded systems & PCB prototype' ? '' : legacy.settings.focusArea,
      },
    }
    // Remove legacy sample-laden cache after writing the cleaned v2 workspace.
    localStorage.removeItem(LEGACY_STORAGE_KEY)
    saveLocalData(clean)
    return clean
  } catch {
    return createEmptyData()
  }
}

export function loadLocalData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return normaliseData(JSON.parse(raw) as Partial<AppData>)
    return migrateLegacyWorkspace()
  } catch {
    return createEmptyData()
  }
}

export function saveLocalData(data: AppData) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch {
    // Storage quota or private mode: keep session state alive.
  }
}

export function clearLocalData() {
  localStorage.removeItem(STORAGE_KEY)
}

export async function getCurrentUser(): Promise<User | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getUser()
  return data.user
}

export async function signInEmail(email: string, password: string) {
  if (!supabase) throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
  return data.user
}

export async function signUpEmail(email: string, password: string, name: string) {
  if (!supabase) throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: name } },
  })
  if (error) throw error
  return data.user
}

export async function signOutSupabase() {
  if (!supabase) return
  await supabase.auth.signOut()
}

function toEntryRow(e: AppData['entries'][number], userId: string) {
  return {
    id: e.id,
    user_id: userId,
    entry_date: e.date,
    entry_time: e.time,
    title: e.title,
    summary: e.summary,
    transcript: e.transcript,
    activities: e.activities,
    unfinished_tasks: e.unfinishedTasks,
    ideas: e.ideas,
    decisions: e.decisions,
    commitments: e.commitments,
    tags: e.tags,
    source: e.source,
    duration_sec: e.durationSec || null,
  }
}

export async function pushWorkspaceToSupabase(userId: string, data: AppData): Promise<void> {
  if (!supabase) throw new Error('Supabase client is not configured.')
  // Replace-per-user sync keeps prototype deletions consistent while localStorage stays the live cache.
  const tables = ['journal_entries', 'tasks', 'reminders', 'roadmap_goals', 'chat_messages']
  for (const table of tables) {
    const { error } = await supabase.from(table).delete().eq('user_id', userId)
    if (error) throw new Error(`${table}: ${error.message}`)
  }

  const ops: PromiseLike<{ error: unknown }>[] = []
  if (data.entries.length) {
    const { error: entriesError } = await supabase.from('journal_entries').insert(data.entries.map((e) => toEntryRow(e, userId)))
    if (entriesError) throw new Error(entriesError.message)
  }
  if (data.tasks.length) {
    ops.push(
      supabase.from('tasks').insert(
        data.tasks.map((t) => ({
          id: t.id,
          user_id: userId,
          source_entry_id: t.sourceEntryId && data.entries.some((e) => e.id === t.sourceEntryId) ? t.sourceEntryId : null,
          title: t.title,
          notes: t.notes,
          priority: t.priority,
          completed: t.completed,
          due_date: t.dueDate,
          estimate: t.estimate,
          impact: t.impact,
          category: t.category,
          postponements: t.postponements,
          completed_at: t.completedAt || null,
        })),
      ),
    )
  }
  if (data.reminders.length) {
    ops.push(
      supabase.from('reminders').insert(
        data.reminders.map((r) => ({
          id: r.id,
          user_id: userId,
          title: r.title,
          reminder_date: r.date,
          reminder_time: r.time,
          priority: r.priority,
          context: r.context,
          completed: r.completed,
        })),
      ),
    )
  }
  if (data.goals.length) {
    ops.push(
      supabase.from('roadmap_goals').insert(
        data.goals.map((g, idx) => ({
          id: g.id,
          user_id: userId,
          title: g.title,
          description: g.description,
          tier: g.tier,
          timeframe: g.timeframe,
          progress: g.progress,
          target_date: g.targetDate,
          category: g.category,
          sort_order: idx,
        })),
      ),
    )
  }
  if (data.messages.length) {
    ops.push(
      supabase.from('chat_messages').insert(
        data.messages.map((m) => ({
          id: m.id,
          user_id: userId,
          role: m.role,
          content: m.text,
          metadata: { evidence: m.evidence, followUp: m.followUp, isInference: m.isInference, action: m.action },
          created_at: m.timestamp,
        })),
      ),
    )
  }

  const results = await Promise.all(ops)
  for (const r of results) {
    if (r.error) throw new Error(JSON.stringify(r.error))
  }

  const { error: settingsErr } = await supabase.from('user_settings').upsert({
    user_id: userId,
    settings: data.settings,
    updated_at: new Date().toISOString(),
  })
  if (settingsErr) throw new Error(settingsErr.message)
}

export async function pullWorkspaceFromSupabase(userId: string): Promise<Partial<AppData>> {
  if (!supabase) throw new Error('Supabase client is not configured.')
  const [entries, tasks, reminders, goals, messages, settings] = await Promise.all([
    supabase.from('journal_entries').select('*').eq('user_id', userId).order('entry_date', { ascending: false }),
    supabase.from('tasks').select('*').eq('user_id', userId),
    supabase.from('reminders').select('*').eq('user_id', userId).order('reminder_date'),
    supabase.from('roadmap_goals').select('*').eq('user_id', userId).order('sort_order'),
    supabase.from('chat_messages').select('*').eq('user_id', userId).order('created_at'),
    supabase.from('user_settings').select('settings').eq('user_id', userId).maybeSingle(),
  ])
  const firstError = [entries, tasks, reminders, goals, messages].find((r) => r.error)?.error
  if (firstError) throw new Error(firstError.message)

  const patch: Partial<AppData> = {}
  if (entries.data && entries.data.length) {
    patch.entries = entries.data.map((r) => ({
      id: r.id,
      date: r.entry_date,
      time: r.entry_time || '09:00',
      title: r.title,
      summary: r.summary || '',
      transcript: r.transcript || '',
      activities: r.activities || [],
      unfinishedTasks: r.unfinished_tasks || [],
      ideas: r.ideas || [],
      decisions: r.decisions || [],
      commitments: r.commitments || [],
      tags: r.tags || [],
      source: r.source || 'text',
      durationSec: r.duration_sec || undefined,
      audioKey: undefined,
      createdAt: r.created_at,
    }))
  }
  if (tasks.data && tasks.data.length) {
    patch.tasks = tasks.data.map((t) => ({
      id: t.id, title: t.title, notes: t.notes || '', priority: t.priority || 'medium',
      completed: Boolean(t.completed), dueDate: t.due_date, estimate: t.estimate || '',
      impact: t.impact || '', category: t.category || 'General', postponements: t.postponements || 0,
      createdAt: t.created_at, completedAt: t.completed_at || undefined, sourceEntryId: t.source_entry_id || undefined,
    }))
  }
  if (reminders.data) {
    patch.reminders = reminders.data.map((r) => ({
      id: r.id, title: r.title, date: r.reminder_date, time: r.reminder_time || '09:00',
      priority: r.priority || 'medium', context: r.context || '', completed: Boolean(r.completed),
    }))
  }
  if (goals.data && goals.data.length) {
    patch.goals = goals.data.map((g) => ({
      id: g.id, title: g.title, description: g.description || '', tier: g.tier, timeframe: g.timeframe || '',
      progress: g.progress || 0, targetDate: g.target_date || '', category: g.category || 'General',
    }))
  }
  if (messages.data && messages.data.length) {
    patch.messages = messages.data.map((m) => ({
      id: m.id, role: m.role, text: m.content, timestamp: m.created_at,
      evidence: m.metadata?.evidence, followUp: m.metadata?.followUp,
      isInference: m.metadata?.isInference, action: m.metadata?.action,
    }))
  }
  if (settings.data?.settings) patch.settings = settings.data.settings as AppData['settings']
  return patch
}

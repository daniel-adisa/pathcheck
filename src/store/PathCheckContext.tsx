import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { createEmptyData } from '../data/seed'
import { deleteAudioBlob, saveAudioBlob } from '../services/audioStore'
import { currentTimeHHMM, shiftDays, todayISO, uid } from '../services/dateUtils'
import {
  clearLocalData,
  getCurrentUser,
  loadLocalData,
  pullWorkspaceFromSupabase,
  pushWorkspaceToSupabase,
  saveLocalData,
  signInEmail,
  signOutSupabase,
  signUpEmail,
} from '../services/storageService'
import type {
  AppData,
  ChatMessage,
  JournalDraft,
  JournalEntry,
  Reminder,
  RoadmapGoal,
  TaskItem,
  UserSettings,
} from '../types'

interface ToastItem {
  id: string
  title: string
  message?: string
  tone?: 'blue' | 'yellow' | 'dark'
}

interface PathCheckContextValue {
  data: AppData
  toast: ToastItem | null
  showToast: (title: string, message?: string, tone?: ToastItem['tone']) => void
  dismissToast: () => void
  saveJournalEntry: (draft: JournalDraft, source: JournalEntry['source'], durationSec?: number, audioBlob?: Blob) => Promise<string>
  updateJournalEntry: (id: string, patch: Partial<JournalEntry>) => void
  deleteJournalEntry: (id: string) => void
  toggleTask: (id: string) => void
  addTask: (partial: Pick<TaskItem, 'title'> & Partial<TaskItem>) => void
  updateTask: (id: string, patch: Partial<TaskItem>) => void
  deleteTask: (id: string) => void
  postponeTask: (id: string) => void
  addReminder: (reminder: Omit<Reminder, 'id' | 'completed'> & Partial<Pick<Reminder, 'id' | 'completed'>>) => void
  updateReminder: (id: string, patch: Partial<Reminder>) => void
  toggleReminder: (id: string) => void
  deleteReminder: (id: string) => void
  addGoal: (goal: Omit<RoadmapGoal, 'id'> & Partial<Pick<RoadmapGoal, 'id'>>) => void
  updateGoal: (id: string, patch: Partial<RoadmapGoal>) => void
  deleteGoal: (id: string) => void
  moveGoal: (id: string, direction: -1 | 1) => void
  addMessage: (message: Omit<ChatMessage, 'id' | 'timestamp'> & Partial<Pick<ChatMessage, 'id' | 'timestamp'>>) => void
  clearConversation: () => void
  updateSettings: (patch: Partial<UserSettings>) => void
  clearWorkspace: () => void
  importData: (incoming: AppData) => void
  exportData: () => void
  user: User | null
  authOpen: boolean
  setAuthOpen: (open: boolean) => void
  cloudBusy: boolean
  authAction: (mode: 'in' | 'up', email: string, password: string, name?: string) => Promise<void>
  logout: () => Promise<void>
  syncCloud: (direction: 'push' | 'pull') => Promise<void>
}

const PathCheckContext = createContext<PathCheckContextValue | null>(null)

function inferDueDate(text: string): string | null {
  const lower = text.toLowerCase()
  if (/tomorrow/.test(lower)) return shiftDays(1)
  if (/friday/.test(lower)) {
    const now = new Date().getDay()
    let delta = (5 - now + 7) % 7
    if (delta === 0) delta = 7
    return shiftDays(delta)
  }
  if (/next week/.test(lower)) return shiftDays(7)
  return null
}

export function PathCheckProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(() => loadLocalData())
  const [toast, setToast] = useState<ToastItem | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [cloudBusy, setCloudBusy] = useState(false)

  useEffect(() => {
    saveLocalData(data)
  }, [data])

  useEffect(() => {
    void getCurrentUser().then(setUser)
    const timer = setTimeout(() => {
      const dueToday = data.reminders.filter((r) => !r.completed && r.date === todayISO())
      if (dueToday.length > 0 && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(`${dueToday.length} reminder${dueToday.length > 1 ? 's' : ''} due today — PATHCHECK`, {
          body: dueToday.map((r) => `${r.time} · ${r.title}`).join('\n'),
        })
      }
    }, 5000)
    return () => clearTimeout(timer)
    // Only check on cold start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const showToast = useCallback((title: string, message?: string, tone: ToastItem['tone'] = 'blue') => {
    setToast({ id: uid('toast'), title, message, tone })
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4200)
    return () => clearTimeout(t)
  }, [toast])

  const saveJournalEntry: PathCheckContextValue['saveJournalEntry'] = useCallback(
    async (draft, source, durationSec, audioBlob) => {
      const id = uid('entry')
      let audioKey: string | undefined
      if (audioBlob && audioBlob.size > 0) {
        audioKey = uid('audio')
        await saveAudioBlob(audioKey, audioBlob)
      }
      const entry: JournalEntry = {
        ...draft,
        id,
        time: currentTimeHHMM(),
        source,
        durationSec,
        audioKey,
        createdAt: new Date().toISOString(),
      }
      const newTasks: TaskItem[] = draft.unfinishedTasks.slice(0, 5).map((t, i) => ({
        id: uid('task'),
        title: t.length > 92 ? `${t.slice(0, 89)}…` : t,
        notes: `Extracted from journal entry on ${draft.date}`,
        priority: i === 0 ? 'high' : 'medium',
        completed: false,
        dueDate: inferDueDate(t),
        estimate: '45–60 min',
        impact: 'Captured from your journal note',
        category: draft.tags[0] || 'Journal',
        postponements: /postpon/.test(t.toLowerCase()) ? 1 : 0,
        createdAt: new Date().toISOString(),
        sourceEntryId: id,
      }))
      const shouldExtractTasks = newTasks.length > 0 && data.settings.autoExtract
      setData((prev) => ({
        ...prev,
        entries: [entry, ...prev.entries].sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`)),
        tasks: prev.settings.autoExtract ? [...newTasks, ...prev.tasks] : prev.tasks,
      }))
      showToast(
        'Saved to memory',
        shouldExtractTasks ? `Original recording preserved · ${newTasks.length} task${newTasks.length > 1 ? 's' : ''} extracted.` : audioKey ? 'Original audio and transcript preserved.' : 'Entry saved privately.',
        'yellow',
      )
      return id
    },
    [data.settings.autoExtract, showToast],
  )

  const updateJournalEntry = useCallback((id: string, patch: Partial<JournalEntry>) => {
    setData((prev) => ({
      ...prev,
      entries: prev.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }))
  }, [])

  const deleteJournalEntry = useCallback(
    (id: string) => {
      const target = data.entries.find((e) => e.id === id)
      if (target?.audioKey) void deleteAudioBlob(target.audioKey)
      setData((prev) => ({ ...prev, entries: prev.entries.filter((e) => e.id !== id) }))
      showToast('Entry deleted', 'Entry and local recording removed.', 'dark')
    },
    [data.entries, showToast],
  )

  const toggleTask = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === id ? { ...t, completed: !t.completed, completedAt: !t.completed ? todayISO() : undefined } : t,
      ),
    }))
  }, [])

  const addTask = useCallback((partial: Pick<TaskItem, 'title'> & Partial<TaskItem>) => {
    const task: TaskItem = {
      id: uid('task'),
      title: partial.title,
      notes: partial.notes || '',
      priority: partial.priority || 'medium',
      completed: false,
      dueDate: partial.dueDate ?? null,
      estimate: partial.estimate || '30 min',
      impact: partial.impact || '',
      category: partial.category || 'Personal',
      postponements: 0,
      createdAt: new Date().toISOString(),
      sourceEntryId: partial.sourceEntryId,
    }
    setData((prev) => ({ ...prev, tasks: [task, ...prev.tasks] }))
  }, [])

  const updateTask = useCallback((id: string, patch: Partial<TaskItem>) => {
    setData((prev) => ({ ...prev, tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }))
  }, [])

  const deleteTask = useCallback(
    (id: string) => {
      setData((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }))
      showToast('Task removed', undefined, 'dark')
    },
    [showToast],
  )

  const postponeTask = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === id ? { ...t, postponements: t.postponements + 1, dueDate: shiftDays(2, t.dueDate ? new Date(t.dueDate + 'T12:00:00') : new Date()) } : t,
        ),
      }))
      showToast('Deferred by 2 days', 'PATHCHECK logged this postponement for pattern analysis.', 'yellow')
    },
    [showToast],
  )

  const addReminder: PathCheckContextValue['addReminder'] = useCallback(
    (reminder) => {
      const item: Reminder = { id: reminder.id || uid('rem'), completed: false, ...reminder }
      setData((prev) => ({
        ...prev,
        reminders: [...prev.reminders, item].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)),
      }))
      showToast('Reminder set', `${item.date} at ${item.time} · ${item.title}`, 'yellow')
    },
    [showToast],
  )

  const updateReminder = useCallback((id: string, patch: Partial<Reminder>) => {
    setData((prev) => ({
      ...prev,
      reminders: prev.reminders.map((r) => (r.id === id ? { ...r, ...patch } : r)).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)),
    }))
  }, [])

  const toggleReminder = useCallback((id: string) => {
    setData((prev) => ({ ...prev, reminders: prev.reminders.map((r) => (r.id === id ? { ...r, completed: !r.completed } : r)) }))
  }, [])

  const deleteReminder = useCallback(
    (id: string) => {
      setData((prev) => ({ ...prev, reminders: prev.reminders.filter((r) => r.id !== id) }))
      showToast('Reminder deleted', undefined, 'dark')
    },
    [showToast],
  )

  const addGoal: PathCheckContextValue['addGoal'] = useCallback(
    (goal) => {
      const item: RoadmapGoal = { ...goal, id: goal.id || uid('goal') }
      setData((prev) => {
        const firstOfTier = prev.goals.findIndex((g) => g.tier === item.tier)
        const next = [...prev.goals]
        next.splice(firstOfTier >= 0 ? firstOfTier : next.length, 0, item)
        return { ...prev, goals: next }
      })
      showToast('Added to roadmap', `${item.title} · ${item.timeframe}`, 'blue')
    },
    [showToast],
  )

  const updateGoal = useCallback((id: string, patch: Partial<RoadmapGoal>) => {
    setData((prev) => ({ ...prev, goals: prev.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) }))
  }, [])

  const deleteGoal = useCallback(
    (id: string) => {
      setData((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== id) }))
      showToast('Goal removed from roadmap', undefined, 'dark')
    },
    [showToast],
  )

  const moveGoal = useCallback((id: string, direction: -1 | 1) => {
    setData((prev) => {
      const goal = prev.goals.find((g) => g.id === id)
      if (!goal) return prev
      const peers = prev.goals.filter((g) => g.tier === goal.tier)
      const peerIdx = peers.findIndex((g) => g.id === id)
      const swapPeer = peers[peerIdx + direction]
      if (!swapPeer) return prev
      const next = [...prev.goals]
      const i1 = next.findIndex((g) => g.id === goal.id)
      const i2 = next.findIndex((g) => g.id === swapPeer.id)
      next[i1] = swapPeer
      next[i2] = goal
      return { ...prev, goals: next }
    })
  }, [])

  const addMessage: PathCheckContextValue['addMessage'] = useCallback((message) => {
    setData((prev) => ({
      ...prev,
      messages: [
        ...prev.messages,
        { id: message.id || uid('msg'), timestamp: message.timestamp || new Date().toISOString(), ...message },
      ],
    }))
  }, [])

  const clearConversation = useCallback(() => {
    const fresh = createEmptyData().messages
    setData((prev) => ({ ...prev, messages: fresh }))
  }, [])

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setData((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }))
  }, [])

  const clearWorkspace = useCallback(() => {
    clearLocalData()
    setData(createEmptyData())
    showToast('Workspace cleared', 'All local entries, tasks, reminders, and roadmap goals removed.', 'dark')
  }, [showToast])

  const importData = useCallback(
    (incoming: AppData) => {
      setData(incoming)
      showToast('Workspace imported', undefined, 'blue')
    },
    [showToast],
  )

  const exportData = useCallback(() => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `pathcheck-export-${todayISO()}.json`
    a.click()
    URL.revokeObjectURL(url)
    showToast('Export downloaded', 'Your workspace JSON file is ready.', 'blue')
  }, [data, showToast])

  const authAction = useCallback(
    async (mode: 'in' | 'up', email: string, password: string, name?: string) => {
      setCloudBusy(true)
      try {
        const u = mode === 'in' ? await signInEmail(email, password) : await signUpEmail(email, password, name || '')
        if (u) setUser(u)
        setAuthOpen(false)
        showToast(mode === 'in' ? 'Signed in' : 'Account created', u ? `${u.email} connected to Supabase.` : 'Check your email to confirm your account.', 'blue')
      } finally {
        setCloudBusy(false)
      }
    },
    [showToast],
  )

  const logout = useCallback(async () => {
    await signOutSupabase()
    setUser(null)
    showToast('Signed out', 'Still working locally in this browser.', 'dark')
  }, [showToast])

  const syncCloud = useCallback(
    async (direction: 'push' | 'pull') => {
      if (!user) {
        setAuthOpen(true)
        return
      }
      setCloudBusy(true)
      try {
        if (direction === 'push') {
          await pushWorkspaceToSupabase(user.id, data)
          showToast('Synced to Supabase', 'Workspace pushed to your cloud tables.', 'blue')
        } else {
          const patch = await pullWorkspaceFromSupabase(user.id)
          setData((prev) => ({ ...prev, ...patch }))
          showToast('Loaded from Supabase', 'Cloud records merged into this device.', 'blue')
        }
      } finally {
        setCloudBusy(false)
      }
    },
    [user, data, showToast],
  )

  const value = useMemo<PathCheckContextValue>(
    () => ({
      data,
      toast,
      showToast,
      dismissToast: () => setToast(null),
      saveJournalEntry,
      updateJournalEntry,
      deleteJournalEntry,
      toggleTask,
      addTask,
      updateTask,
      deleteTask,
      postponeTask,
      addReminder,
      updateReminder,
      toggleReminder,
      deleteReminder,
      addGoal,
      updateGoal,
      deleteGoal,
      moveGoal,
      addMessage,
      clearConversation,
      updateSettings,
      clearWorkspace,
      importData,
      exportData,
      user,
      authOpen,
      setAuthOpen,
      cloudBusy,
      authAction,
      logout,
      syncCloud,
    }),
    [
      data, toast, showToast, saveJournalEntry, updateJournalEntry, deleteJournalEntry, toggleTask, addTask,
      updateTask, deleteTask, postponeTask, addReminder, updateReminder, toggleReminder, deleteReminder,
      addGoal, updateGoal, deleteGoal, moveGoal, addMessage, clearConversation, updateSettings, clearWorkspace,
      importData, exportData, user, authOpen, cloudBusy, authAction, logout, syncCloud,
    ],
  )

  return <PathCheckContext.Provider value={value}>{children}</PathCheckContext.Provider>
}

export function usePathCheck() {
  const ctx = useContext(PathCheckContext)
  if (!ctx) throw new Error('usePathCheck must be used within PathCheckProvider')
  return ctx
}

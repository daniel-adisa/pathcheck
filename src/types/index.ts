export type ViewId =
  | 'home'
  | 'journal'
  | 'assistant'
  | 'roadmap'
  | 'reminders'
  | 'memory'
  | 'insights'
  | 'settings'

export type Priority = 'high' | 'medium' | 'low'
export type RoadmapTier = 'now' | 'week' | 'month' | 'quarter' | 'long'
export type DuelBucket = 'focus' | 'next' | 'backlog' | 'reconsider'

export interface JournalEntry {
  id: string
  date: string
  time: string
  title: string
  summary: string
  transcript: string
  activities: string[]
  unfinishedTasks: string[]
  ideas: string[]
  decisions: string[]
  commitments: string[]
  tags: string[]
  source: 'voice' | 'text' | 'sample'
  durationSec?: number
  audioKey?: string
  createdAt: string
}

export interface TaskItem {
  id: string
  title: string
  notes: string
  priority: Priority
  completed: boolean
  dueDate: string | null
  estimate: string
  impact: string
  category: string
  postponements: number
  createdAt: string
  completedAt?: string
  sourceEntryId?: string
}

export interface Reminder {
  id: string
  title: string
  date: string
  time: string
  priority: Priority
  context: string
  completed: boolean
}

export interface RoadmapGoal {
  id: string
  title: string
  description: string
  tier: RoadmapTier
  timeframe: string
  progress: number
  targetDate: string
  category: string
}

export interface EvidenceLink {
  entryId: string
  date: string
  label: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  timestamp: string
  evidence?: EvidenceLink[]
  followUp?: string
  isInference?: boolean
  action?: 'promote-top-delayed' | 'open-duels' | 'open-memory'
}

export interface UserSettings {
  name: string
  focusArea: string
  language: string
  autoExtract: boolean
  ttsEnabled: boolean
  browserNotifications: boolean
  compactMode: boolean
  dailyBriefTime: string
}

export interface AppData {
  entries: JournalEntry[]
  tasks: TaskItem[]
  reminders: Reminder[]
  goals: RoadmapGoal[]
  messages: ChatMessage[]
  settings: UserSettings
}

export interface JournalDraft {
  title: string
  summary: string
  transcript: string
  activities: string[]
  unfinishedTasks: string[]
  ideas: string[]
  decisions: string[]
  commitments: string[]
  tags: string[]
  date: string
}

export interface ParsedReminder {
  title: string
  date: string
  time: string
  priority: Priority
  context: string
}

export interface PriorityOption {
  id: string
  title: string
  explanation: string
  importance: string
  effort: string
  impact: string
  timeline: string
  category: string
  tierHint: RoadmapTier
}

export interface DuelResult {
  buckets: Record<DuelBucket, PriorityOption[]>
  rationale: string[]
  scores: Record<string, number>
}

export interface MemoryResult {
  id: string
  entryId?: string
  date: string
  category: 'Activity' | 'Task' | 'Idea' | 'Decision' | 'Commitment' | 'Reminder' | 'Transcript'
  text: string
  context: string
  confirmed: boolean
}

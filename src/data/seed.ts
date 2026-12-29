import type { AppData, UserSettings } from '../types'

export function defaultSettings(): UserSettings {
  return {
    name: '',
    focusArea: '',
    language: 'en-US',
    autoExtract: true,
    ttsEnabled: false,
    browserNotifications: false,
    compactMode: false,
    dailyBriefTime: '08:30',
  }
}

export function createEmptyData(): AppData {
  return {
    entries: [],
    tasks: [],
    reminders: [],
    goals: [],
    messages: [
      {
        id: 'msg-welcome-clean',
        role: 'assistant',
        text: 'Your private PATHCHECK workspace is ready. Nothing has been pre-filled with sample history. Record a voice note or type what happened today, and I’ll answer from what you actually save — never by inventing past activity.',
        timestamp: new Date().toISOString(),
        followUp: 'Would you like to record your first note now?',
      },
    ],
    settings: defaultSettings(),
  }
}

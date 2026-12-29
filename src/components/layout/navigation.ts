import { Bell, BrainCircuit, CalendarRange, Home, Lightbulb, Mic2, PanelLeftClose, Settings, Swords } from './navIcons'

export const NAV_ITEMS = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'journal', label: 'Voice Journal', icon: Mic2 },
  { id: 'assistant', label: 'AI Assistant', icon: BrainCircuit },
  { id: 'roadmap', label: 'My Roadmap', icon: CalendarRange },
  { id: 'reminders', label: 'Reminders', icon: Bell },
  { id: 'memory', label: 'Memory', icon: Lightbulb },
  { id: 'insights', label: 'Insights', icon: Swords },
  { id: 'settings', label: 'Settings', icon: Settings },
] as const

export { PanelLeftClose }

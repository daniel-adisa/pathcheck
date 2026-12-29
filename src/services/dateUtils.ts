export function toISODate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function todayISO(): string {
  return toISODate(new Date())
}

export function shiftDays(days: number, base = new Date()): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate())
  d.setDate(d.getDate() + days)
  return toISODate(d)
}

export function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d, 12, 0, 0)
}

export function formatShortDate(iso: string): string {
  return parseLocalDate(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function formatLongDate(iso: string): string {
  return parseLocalDate(iso).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

export function formatMonthDay(iso: string): string {
  return parseLocalDate(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
}

export function formatWeekdayDate(iso: string): string {
  return parseLocalDate(iso).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

export function relativeDayLabel(iso: string): string {
  const diff = Math.round((parseLocalDate(iso).getTime() - parseLocalDate(todayISO()).getTime()) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === -1) return 'Yesterday'
  if (diff === 1) return 'Tomorrow'
  if (diff < -1 && diff >= -6) return `${Math.abs(diff)} days ago`
  if (diff > 1 && diff <= 7) return `In ${diff} days`
  return formatShortDate(iso)
}

export function lastMondayISO(): string {
  const now = new Date()
  const day = now.getDay()
  const offset = day === 0 ? 6 : day === 1 ? 7 : day - 1
  return shiftDays(-offset)
}

export function currentTimeHHMM(): string {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function uid(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36).slice(-4)}`
}

export function daysFromToday(iso: string): number {
  return Math.round((parseLocalDate(iso).getTime() - parseLocalDate(todayISO()).getTime()) / 86400000)
}

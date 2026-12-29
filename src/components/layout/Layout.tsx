import { useState, type ReactNode } from 'react'
import {
  Bell, ChevronRight, Cloud, Menu, Mic, PanelLeftClose, PanelLeftOpen,
  Search, Sparkles, Swords, UserRound, X,
} from 'lucide-react'
import { NAV_ITEMS } from './navigation'
import type { ViewId } from '../../types'
import { usePathCheck } from '../../store/PathCheckContext'
import { formatShortDate, relativeDayLabel, todayISO } from '../../services/dateUtils'
import { isSupabaseConfigured } from '../../services/supabaseClient'

interface LayoutProps {
  activeView: ViewId
  onNavigate: (view: ViewId) => void
  onSearch: (query: string) => void
  onQuickCapture: () => void
  onOpenDuels: () => void
  children: ReactNode
}

export function Layout({ activeView, onNavigate, onSearch, onQuickCapture, onOpenDuels, children }: LayoutProps) {
  const { data, user, setAuthOpen, showToast, toggleReminder } = usePathCheck()
  const [collapsed, setCollapsed] = useState(false)
  const [query, setQuery] = useState('')
  const [bellOpen, setBellOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)

  const openCount = data.tasks.filter((t) => !t.completed).length
  const upcoming = data.reminders.filter((r) => !r.completed && r.date >= todayISO()).slice(0, 4)
  const currentItem = NAV_ITEMS.find((n) => n.id === activeView) || NAV_ITEMS[0]

  const handleNav = (id: ViewId) => {
    onNavigate(id)
    setMoreOpen(false)
    setBellOpen(false)
  }

  return (
    <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''} ${data.settings.compactMode ? 'compact-mode' : ''}`}>
      <aside className="sidebar" aria-label="Primary navigation">
        <button type="button" className="brand-block" onClick={() => handleNav('home')} aria-label="PATHCHECK home">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 28 28" width="24" height="24" fill="none">
              <path d="M5 14.5L11 20.5L23 7.5" stroke="currentColor" strokeWidth="4" strokeLinecap="square" />
            </svg>
          </span>
          <span className="brand-wordmark">
            <strong>PATHCHECK</strong>
            <small>VOICE · MEMORY · DIRECTION</small>
          </span>
        </button>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = item.id === activeView
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${active ? 'active' : ''}`}
                onClick={() => handleNav(item.id)}
                title={collapsed ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={19} strokeWidth={2.2} />
                <span className="nav-label">{item.label}</span>
                {item.id === 'reminders' && openCount > 0 && <span className="nav-count">{upcoming.length}</span>}
                {item.id === 'journal' && <span className="nav-live-dot" aria-hidden="true" />}
              </button>
            )
          })}
        </nav>

        <div className="sidebar-bottom">
          <button type="button" className="duel-promo" onClick={onOpenDuels}>
            <span className="duel-promo-icon"><Swords size={20} /></span>
            <span>
              <strong>Priority Duels</strong>
              <small>Resolve competing goals</small>
            </span>
            <ChevronRight size={16} />
          </button>

          <button type="button" className="account-chip" onClick={() => setAuthOpen(true)}>
            <span className="avatar-box">{data.settings.name.trim() ? data.settings.name.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase() : <UserRound size={16} />}</span>
            <span className="account-meta">
              <strong>{data.settings.name.trim() || 'Private workspace'}</strong>
              <small>{user ? 'Supabase connected' : 'Local memory active'}</small>
            </span>
            <Cloud size={15} />
          </button>

          <button type="button" className="collapse-btn" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            <span>{collapsed ? '' : 'Collapse sidebar'}</span>
          </button>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <span className="mobile-brand">PC</span>
            <div className="crumb-block">
              <span className="mono-label">WORKSPACE / {currentItem.label.toUpperCase()}</span>
              <strong>{currentItem.label}</strong>
            </div>
          </div>

          <form
            className="global-search"
            onSubmit={(e) => {
              e.preventDefault()
              if (query.trim()) onSearch(query.trim())
            }}
          >
            <Search size={17} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your own memory — keywords or dates…"
              aria-label="Search your memory"
            />
            <kbd>↵</kbd>
          </form>

          <div className="topbar-actions">
            <div className="notification-wrap">
              <button type="button" className="icon-btn has-badge" onClick={() => setBellOpen((b) => !b)} aria-label="Upcoming reminder notifications" aria-expanded={bellOpen}>
                <Bell size={19} />
                {upcoming.length > 0 && <span className="badge-dot">{upcoming.length}</span>}
              </button>
              {bellOpen && (
                <div className="notification-popover" role="dialog" aria-label="Notifications">
                  <div className="popover-head">
                    <strong>Notifications</strong>
                    <button type="button" className="mini-btn" onClick={() => setBellOpen(false)} aria-label="Close notifications"><X size={15} /></button>
                  </div>
                  {upcoming.length === 0 ? (
                    <p className="empty-inline">No upcoming reminders.</p>
                  ) : (
                    upcoming.map((r) => (
                      <div key={r.id} className="popover-reminder">
                        <div>
                          <strong>{r.title}</strong>
                          <small>{relativeDayLabel(r.date)} ({formatShortDate(r.date)}) · {r.time}</small>
                        </div>
                        <button type="button" className="mini-btn" onClick={() => toggleReminder(r.id)}>Done</button>
                      </div>
                    ))
                  )}
                  <button
                    type="button"
                    className="btn btn-yellow btn-block btn-sm"
                    onClick={async () => {
                      if ('Notification' in window && Notification.permission === 'default') {
                        try { await Notification.requestPermission() } catch { /* ignore */ }
                      }
                      showToast('PATHCHECK test notification', upcoming[0] ? `${upcoming[0].title} · ${upcoming[0].time}` : 'No upcoming reminders — add one in Reminders.', 'yellow')
                    }}
                  >
                    <Bell size={14} /> Send test notification
                  </button>
                </div>
              )}
            </div>
            <button type="button" className="btn btn-primary topbar-record extrude-sm" onClick={onQuickCapture}>
              <Mic size={17} /> <span>Talk to PathCheck</span>
            </button>
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {NAV_ITEMS.slice(0, 4).map((item) => {
          const Icon = item.icon
          return (
            <button key={item.id} type="button" className={activeView === item.id ? 'active' : ''} onClick={() => handleNav(item.id)}>
              <Icon size={20} />
              <span>{item.id === 'assistant' ? 'Assistant' : item.id === 'roadmap' ? 'Roadmap' : item.id === 'journal' ? 'Journal' : item.label}</span>
            </button>
          )
        })}
        <button type="button" className={[5, 6, 7].includes(NAV_ITEMS.findIndex((n) => n.id === activeView)) ? 'active' : ''} onClick={() => setMoreOpen(true)}>
          <Menu size={20} />
          <span>More</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="mobile-sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setMoreOpen(false) }}>
          <div className="mobile-sheet" role="dialog" aria-label="More navigation">
            <div className="sheet-handle-row">
              <strong>All workspaces</strong>
              <button type="button" className="icon-btn" onClick={() => setMoreOpen(false)} aria-label="Close menu"><X size={19} /></button>
            </div>
            <div className="sheet-grid">
              {NAV_ITEMS.slice(4).map((item) => {
                const Icon = item.icon
                return (
                  <button key={item.id} type="button" className={activeView === item.id ? 'active' : ''} onClick={() => handleNav(item.id)}>
                    <Icon size={22} /> {item.label}
                  </button>
                )
              })}
              <button type="button" onClick={() => { setMoreOpen(false); onOpenDuels() }}><Swords size={22} /> Priority Duels</button>
              <button type="button" onClick={() => { setMoreOpen(false); onQuickCapture() }}><Sparkles size={22} /> Quick Voice Note</button>
            </div>
          </div>
        </div>
      )}

      {!isSupabaseConfigured && <span className="sr-only"><UserRound size={1} /> Local demo storage active</span>}
    </div>
  )
}

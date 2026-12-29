import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Mic, Swords, X } from 'lucide-react'
import { Layout } from './components/layout/Layout'
import { Modal } from './components/common/Modal'
import { AuthModal } from './components/common/AuthModal'
import { VoiceRecorder } from './components/voice/VoiceRecorder'
import { DashboardView } from './views/DashboardView'
const JournalView = lazy(() => import('./views/JournalView').then((m) => ({ default: m.JournalView })))
const AssistantView = lazy(() => import('./views/AssistantView').then((m) => ({ default: m.AssistantView })))
const RoadmapView = lazy(() => import('./views/RoadmapView').then((m) => ({ default: m.RoadmapView })))
const RemindersView = lazy(() => import('./views/RemindersView').then((m) => ({ default: m.RemindersView })))
const MemoryView = lazy(() => import('./views/MemoryView').then((m) => ({ default: m.MemoryView })))
const InsightsView = lazy(() => import('./views/InsightsView').then((m) => ({ default: m.InsightsView })))
const SettingsView = lazy(() => import('./views/SettingsView').then((m) => ({ default: m.SettingsView })))
import { PathCheckProvider, usePathCheck } from './store/PathCheckContext'
import type { ViewId } from './types'

const VALID_VIEWS: ViewId[] = ['home', 'journal', 'assistant', 'roadmap', 'reminders', 'memory', 'insights', 'settings']

function initialViewFromHash(): ViewId {
  const raw = window.location.hash.replace(/^#\/?/, '')
  return VALID_VIEWS.includes(raw as ViewId) ? (raw as ViewId) : 'home'
}

function WorkspaceShell() {
  const { data, toast, dismissToast } = usePathCheck()
  const [activeView, setActiveView] = useState<ViewId>(initialViewFromHash)
  const [captureOpen, setCaptureOpen] = useState(false)
  const [journalEntryId, setJournalEntryId] = useState<string | null>(null)
  const [assistantPrompt, setAssistantPrompt] = useState<string | null>(null)
  const [memoryQuery, setMemoryQuery] = useState<string | null>(null)
  const [roadmapTab, setRoadmapTab] = useState<'timeline' | 'duels' | null>(null)

  const navigate = useCallback((view: ViewId) => {
    setActiveView(view)
    window.history.replaceState(null, '', `#/${view}`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  useEffect(() => {
    const onHash = () => setActiveView(initialViewFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const openDuels = useCallback(() => {
    setRoadmapTab('duels')
    navigate('roadmap')
  }, [navigate])

  const consumeEntryId = useCallback(() => setJournalEntryId(null), [])
  const consumePrompt = useCallback(() => setAssistantPrompt(null), [])
  const consumeMemoryQuery = useCallback(() => setMemoryQuery(null), [])
  const consumeRoadmapTab = useCallback(() => setRoadmapTab(null), [])

  return (
    <>
      <Layout
        activeView={activeView}
        onNavigate={navigate}
        onSearch={(q) => { setMemoryQuery(q); navigate('memory') }}
        onQuickCapture={() => setCaptureOpen(true)}
        onOpenDuels={openDuels}
      >
        {activeView === 'home' && (
          <DashboardView
            onNavigate={navigate}
            onOpenCapture={() => setCaptureOpen(true)}
            onOpenDuels={openDuels}
            onOpenEntry={(id) => { setJournalEntryId(id); navigate('journal') }}
            onAskAssistant={(prompt) => { setAssistantPrompt(prompt); navigate('assistant') }}
          />
        )}
        <Suspense fallback={<div className="panel-card route-loading">Loading workspace…</div>}>
          {activeView === 'journal' && <JournalView initialEntryId={journalEntryId} onConsumeInitial={consumeEntryId} />}
          {activeView === 'assistant' && (
            <AssistantView
              initialPrompt={assistantPrompt}
              onConsumePrompt={consumePrompt}
              onOpenDuels={openDuels}
              onOpenMemory={(q) => { setMemoryQuery(q ?? null); navigate('memory') }}
              onQuickCapture={() => setCaptureOpen(true)}
            />
          )}
          {activeView === 'roadmap' && <RoadmapView initialTab={roadmapTab} onConsumeInitialTab={consumeRoadmapTab} />}
          {activeView === 'reminders' && <RemindersView />}
          {activeView === 'memory' && <MemoryView initialQuery={memoryQuery} onConsumeInitialQuery={consumeMemoryQuery} onNavigate={navigate} />}
          {activeView === 'insights' && <InsightsView onOpenDuels={openDuels} onNavigateJournal={() => navigate('journal')} />}
          {activeView === 'settings' && <SettingsView />}
        </Suspense>
      </Layout>

      {captureOpen && (
        <Modal title="Talk to PathCheck" subtitle="Speak about your day — review the structured memory before saving" onClose={() => setCaptureOpen(false)} wide darkHeader>
          <VoiceRecorder
            language={data.settings.language}
            onCancel={() => setCaptureOpen(false)}
            onSaved={() => { setCaptureOpen(false); navigate('journal') }}
          />
        </Modal>
      )}

      <AuthModal />

      {toast && (
        <div className={`app-toast toast-tone-${toast.tone || 'blue'}`} role="status">
          <span className="toast-icon">
            {toast.tone === 'yellow' ? <Mic size={19} /> : toast.tone === 'dark' ? <Swords size={18} /> : <CheckCircle2 size={19} />}
          </span>
          <div>
            <strong>{toast.title}</strong>
            {toast.message && <p>{toast.message}</p>}
          </div>
          <button type="button" onClick={dismissToast} aria-label="Dismiss notification"><X size={16} /></button>
        </div>
      )}
    </>
  )
}

export default function App() {
  return (
    <PathCheckProvider>
      <WorkspaceShell />
    </PathCheckProvider>
  )
}

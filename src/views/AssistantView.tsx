import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight, Bot, Check, Database, Loader2, Mic, RotateCcw, Send, ShieldCheck,
  Sparkles, Swords, UserRound, Volume2, AlertCircle,
} from 'lucide-react'
import { usePathCheck } from '../store/PathCheckContext'
import { answerQuestion } from '../services/aiService'
import { speakText, stopSpeaking } from '../services/speechService'
import { formatShortDate, shiftDays } from '../services/dateUtils'
import type { ChatMessage, JournalEntry } from '../types'
import { Modal } from '../components/common/Modal'
import { VoiceRecorder } from '../components/voice/VoiceRecorder'
import { EntryAudio } from '../components/common/EntryAudio'

const STARTERS = [
  'What did I record today?',
  'What have I been postponing?',
  'What commitments did I make this month?',
  'What ideas have I noted recently?',
  'Help me break down my main task into smaller steps',
  'Which of my open priorities should come first?',
]

interface AssistantViewProps {
  initialPrompt?: string | null
  onConsumePrompt?: () => void
  onOpenDuels: () => void
  onOpenMemory: (q?: string) => void
  onQuickCapture: () => void
}

export function AssistantView({ initialPrompt, onConsumePrompt, onOpenDuels, onOpenMemory, onQuickCapture }: AssistantViewProps) {
  const { data, addMessage, clearConversation, updateGoal, addGoal, updateSettings, showToast } = usePathCheck()
  const [input, setInput] = useState('')
  const [thinking, setThinking] = useState(false)
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [sourceEntry, setSourceEntry] = useState<JournalEntry | null>(null)
  const [ttsActive, setTtsActive] = useState(data.settings.ttsEnabled)
  const scrollRef = useRef<HTMLDivElement>(null)
  const lastPromptRef = useRef<string | null>(null)

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [data.messages.length, thinking])

  useEffect(() => {
    if (initialPrompt && lastPromptRef.current !== initialPrompt) {
      lastPromptRef.current = initialPrompt
      onConsumePrompt?.()
      void sendMessage(initialPrompt)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt])

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim()
    if (!text || thinking) return
    setInput('')
    addMessage({ role: 'user', text })
    setThinking(true)

    if (/^yes.*main focus|^yes, make it|^make it my main focus/i.test(text)) {
      await new Promise((r) => setTimeout(r, 350))
      const promotedTitle = promoteTopDelayedTask()
      setThinking(false)
      addMessage({
        role: 'assistant',
        text: promotedTitle
          ? `Done — I set “${promotedTitle}” as your main focus and placed it in Immediate priorities. Your other goals are still on your roadmap, not deleted.`
          : 'You don’t have an open task to promote yet. Add a task or save a journal entry first, and I can focus it for you.',
        followUp: 'Would you like to compare your priorities in Priority Duels?',
        action: 'open-duels',
      })
      return
    }

    await new Promise((r) => setTimeout(r, 780))
    const reply = answerQuestion(text, data)
    setThinking(false)
    addMessage({
      role: 'assistant',
      text: reply.text,
      evidence: reply.evidence,
      followUp: reply.followUp,
      isInference: reply.isInference,
      action: reply.action,
    })
    if (ttsActive) speakText(reply.text)
  }

  const promoteTopDelayedTask = (): string | null => {
    const rank = { high: 3, medium: 2, low: 1 }
    const top = data.tasks
      .filter((t) => !t.completed)
      .sort((a, b) => b.postponements - a.postponements || rank[b.priority] - rank[a.priority])[0]
    if (!top) {
      showToast('No open task to focus yet', 'Record a journal entry or add a task first.', 'yellow')
      return null
    }
    updateSettings({ focusArea: top.title })
    const existingGoal = data.goals.find((g) => g.title.trim().toLowerCase() === top.title.trim().toLowerCase())
    if (existingGoal) updateGoal(existingGoal.id, { tier: 'now', timeframe: 'Main focus · this week' })
    else addGoal({ title: top.title, description: top.notes || 'Set as your main focus from your open tasks.', tier: 'now', timeframe: 'Main focus · this week', progress: 0, targetDate: top.dueDate || shiftDays(7), category: top.category || 'Focus' })
    showToast('Main focus updated', `“${top.title}” is now your main focus.`, 'yellow')
    return top.title
  }
  const topDelayed = data.tasks.filter((t) => !t.completed && t.postponements > 0).sort((a, b) => b.postponements - a.postponements)[0]

  const lastAssistant = [...data.messages].reverse().find((m) => m.role === 'assistant')

  return (
    <div className="view-stack assistant-view-stack">
      <section className="page-title-row assistant-page-title">
        <div>
          <span className="tag tag-yellow">CONVERSATIONAL MEMORY</span>
          <h1>AI Assistant</h1>
          <p>Talk or type. Answers cite your recorded history and clearly label inference when it’s thinking ahead with you.</p>
        </div>
        <div className="button-row">
          <button
            type="button"
            className={`btn btn-secondary btn-sm ${ttsActive ? 'btn-toggled' : ''}`}
            onClick={() => {
              const next = !ttsActive
              setTtsActive(next)
              updateSettings({ ttsEnabled: next })
              if (!next) stopSpeaking()
              showToast(next ? 'Voice replies on' : 'Voice replies muted', undefined, 'blue')
            }}
          >
            <Volume2 size={16} /> {ttsActive ? 'Voice replies on' : 'Voice replies off'}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { clearConversation(); stopSpeaking() }}>
            <RotateCcw size={15} /> Clear chat
          </button>
        </div>
      </section>

      <section className="assistant-layout">
        <div className="chat-shell">
          <div className="chat-top-strip">
            <div className="chat-agent-id">
              <span className="agent-avatar"><Bot size={21} /></span>
              <div>
                <strong>PathCheck Intelligence</strong>
                <span><i className="online-dot" /> Memory-linked · {data.entries.length} journal entries in context</span>
              </div>
            </div>
            <span className="tag tag-blue-soft">GROUNDED MODE</span>
          </div>

          <div className="chat-messages" ref={scrollRef} aria-live="polite">
            {data.messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                msg={msg}
                onOpenSource={(id) => setSourceEntry(data.entries.find((e) => e.id === id) || null)}
                onAction={(action) => {
                  if (action === 'promote-top-delayed') promoteTopDelayedTask()
                  else if (action === 'open-duels') onOpenDuels()
                  else if (action === 'open-memory') onOpenMemory()
                }}
                onFollowUp={(q) => void sendMessage(q)}
              />
            ))}
            {thinking && (
              <div className="chat-row assistant-row">
                <div className="chat-avatar-assistant"><Bot size={18} /></div>
                <div className="thinking-bubble">
                  <Loader2 className="spin" size={18} />
                  <span>Searching transcripts, commitments, and past patterns…</span>
                </div>
              </div>
            )}
          </div>

          {lastAssistant?.action === 'promote-top-delayed' && (
            <div className="quick-reply-bar">
              <span className="mono-label">QUICK REPLY:</span>
              <button type="button" className="quick-chip" onClick={() => void sendMessage('Yes, make it my main focus')}>Yes — make it my main focus</button>
              <button type="button" className="quick-chip" onClick={onOpenDuels}>Test it in Priority Duels</button>
            </div>
          )}

          <form
            className="chat-composer"
            onSubmit={(e) => { e.preventDefault(); void sendMessage(input) }}
          >
            <button type="button" className="composer-mic-btn" onClick={() => setVoiceOpen(true)} aria-label="Speak to assistant">
              <Mic size={21} />
            </button>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void sendMessage(input)
                }
              }}
              rows={1}
              placeholder={typeof window !== 'undefined' && window.innerWidth < 700 ? 'Ask your memory…' : 'Ask about your past, plans, ideas, or what to do next…'}
              aria-label="Message PATHCHECK"
            />
            <button type="submit" className="btn btn-primary composer-send" disabled={!input.trim() || thinking} aria-label="Send message">
              <Send size={18} />
            </button>
          </form>
        </div>

        <aside className="assistant-context-rail">
          <div className="panel-card context-fact-card">
            <div className="panel-head compact">
              <h3><ShieldCheck size={19} /> How I answer</h3>
            </div>
            <div className="grounding-key">
              <div><span className="key-dot key-confirmed" /><p><strong>Confirmed record</strong> — backed by a dated entry, linked below the answer.</p></div>
              <div><span className="key-dot key-inference" /><p><strong>AI inference</strong> — my synthesis, ranking, or suggestion. Never passed off as history.</p></div>
            </div>
            <div className="context-stats">
              <div><strong>{data.entries.length}</strong><span>entries</span></div>
              <div><strong>{data.tasks.length}</strong><span>tasks</span></div>
              <div><strong>{data.reminders.length}</strong><span>reminders</span></div>
            </div>
          </div>

          {topDelayed ? (
            <div className="panel-card pattern-card">
              <span className="tag tag-yellow">YOUR REPEATED DELAY</span>
              <h3>{topDelayed.title}</h3>
              <p>This open task has {topDelayed.postponements} logged postponement{topDelayed.postponements === 1 ? '' : 's'} on your board.</p>
              <div className="stack-8">
                <button type="button" className="btn btn-primary btn-sm btn-block" onClick={() => void sendMessage('What have I been postponing?')}>Review postponed items</button>
                <button type="button" className="btn btn-secondary btn-sm btn-block" onClick={() => promoteTopDelayedTask()}><Check size={15} /> Make main focus</button>
              </div>
            </div>
          ) : (
            <div className="panel-card pattern-card">
              <span className="tag tag-yellow">PRIVATE BY DEFAULT</span>
              <h3>{data.entries.length ? 'No repeated delays detected.' : 'Your memory starts clean.'}</h3>
              <p>{data.entries.length ? 'Your open tasks have no logged postponements right now.' : 'Only notes you record appear here — no sample names, projects, or history are preloaded.'}</p>
              <button type="button" className="btn btn-primary btn-sm btn-block" onClick={onQuickCapture}>Record a voice note</button>
            </div>
          )}

          <div className="panel-card starter-card">
            <span className="mono-label">TRY ASKING</span>
            <div className="starter-list">
              {STARTERS.map((s) => (
                <button key={s} type="button" onClick={() => void sendMessage(s)}>
                  <Sparkles size={14} /> <span>{s}</span> <ArrowUpRight size={14} />
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-yellow btn-sm btn-block" onClick={onOpenDuels}>
              <Swords size={15} /> Or settle priorities in duels
            </button>
          </div>
        </aside>
      </section>

      {voiceOpen && (
        <Modal title="Talk to your assistant" subtitle="Speak a question naturally — the transcript goes straight into the conversation" onClose={() => setVoiceOpen(false)} wide darkHeader>
          <VoiceRecorder
            purpose="callback"
            language={data.settings.language}
            onResult={(text) => { setVoiceOpen(false); void sendMessage(text) }}
            onCancel={() => setVoiceOpen(false)}
          />
        </Modal>
      )}

      {sourceEntry && (
        <Modal title={formatShortDate(sourceEntry.date) + ' · Original record'} subtitle={sourceEntry.title} onClose={() => setSourceEntry(null)} darkHeader>
          <div className="stack-16">
            <div className="tag tag-blue"><Database size={13} /> CONFIRMED JOURNAL ENTRY · {sourceEntry.date}</div>
            <p className="detail-summary-text">{sourceEntry.summary}</p>
            <EntryAudio audioKey={sourceEntry.audioKey} />
            <div className="original-transcript-box">
              <span className="mono-label">VERBATIM TRANSCRIPT</span>
              <p>{sourceEntry.transcript ? `“${sourceEntry.transcript}”` : 'No transcript entered yet for this audio note.'}</p>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setSourceEntry(null)}>Back to conversation</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

function MessageBubble({
  msg, onOpenSource, onAction, onFollowUp,
}: {
  msg: ChatMessage
  onOpenSource: (entryId: string) => void
  onAction: (action: NonNullable<ChatMessage['action']>) => void
  onFollowUp: (text: string) => void
}) {
  const isUser = msg.role === 'user'
  return (
    <div className={`chat-row ${isUser ? 'user-row' : 'assistant-row'}`}>
      {!isUser && <div className="chat-avatar-assistant"><Bot size={18} /></div>}
      <div className={`chat-bubble ${isUser ? 'bubble-user' : 'bubble-assistant'}`}>
        {!isUser && (
          <div className="bubble-label">
            {msg.isInference ? <span className="tag tag-yellow"><AlertCircle size={11} /> AI INFERENCE / SUGGESTION</span> : <span className="tag tag-blue-soft"><ShieldCheck size={11} /> GROUNDED IN MEMORY</span>}
          </div>
        )}
        <p className="chat-text">{msg.text}</p>
        {msg.evidence && msg.evidence.length > 0 && (
          <div className="evidence-block">
            <span className="mono-label">SOURCES · CLICK TO VERIFY</span>
            <div className="evidence-chips">
              {msg.evidence.map((ev) => (
                <button key={ev.entryId} type="button" onClick={() => onOpenSource(ev.entryId)}>
                  <Database size={12} /> {ev.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {msg.followUp && (
          <button type="button" className="follow-up-box" onClick={() => onFollowUp(msg.followUp!)}>
            <span>Follow-up:</span> {msg.followUp}
          </button>
        )}
        {!isUser && msg.action && msg.action !== 'promote-top-delayed' && (
          <button type="button" className="btn btn-yellow btn-sm bubble-action" onClick={() => onAction(msg.action!)}>
            {msg.action === 'open-duels' ? <><Swords size={14} /> Open Priority Duels</> : <>Search these in Memory <ArrowUpRight size={14} /></>}
          </button>
        )}
        {!isUser && msg.action === 'promote-top-delayed' && (
          <button type="button" className="btn btn-yellow btn-sm bubble-action" onClick={() => onAction('promote-top-delayed')}>
            <Check size={14} /> Make top item my main focus
          </button>
        )}
      </div>
      {isUser && <div className="chat-avatar-user"><UserRound size={18} /></div>}
    </div>
  )
}

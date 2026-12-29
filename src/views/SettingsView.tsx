import { useRef, useState } from 'react'
import {
  Bell, Check, Cloud, CloudDownload, CloudUpload, Database, Download,
  FileJson, KeyRound, LogOut, Mic2, RefreshCw, ShieldCheck, Upload,
} from 'lucide-react'
import { usePathCheck } from '../store/PathCheckContext'
import { isSupabaseConfigured } from '../services/supabaseClient'
import type { AppData } from '../types'

export function SettingsView() {
  const {
    data, updateSettings, clearWorkspace, exportData, importData, showToast,
    user, setAuthOpen, logout, syncCloud, cloudBusy,
  } = usePathCheck()
  const [name, setName] = useState(data.settings.name)
  const [focusArea, setFocusArea] = useState(data.settings.focusArea)
  const [dailyBriefTime, setDailyBriefTime] = useState(data.settings.dailyBriefTime)
  const [confirmReset, setConfirmReset] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const toggleBrowserNotifications = async () => {
    if (!data.settings.browserNotifications && 'Notification' in window) {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') {
        showToast('Notification permission not granted', 'In-app alerts will still appear in the notification menu.', 'yellow')
        return
      }
    }
    updateSettings({ browserNotifications: !data.settings.browserNotifications })
  }

  const handleImport = (file?: File) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AppData
        if (!Array.isArray(parsed.entries) || !Array.isArray(parsed.tasks) || !parsed.settings) {
          throw new Error('Invalid workspace schema')
        }
        importData(parsed)
      } catch {
        showToast('Import failed', 'Please choose a JSON file exported by PATHCHECK.', 'dark')
      }
    }
    reader.readAsText(file)
  }

  return (
    <div className="view-stack">
      <section className="page-title-row">
        <div>
          <span className="tag tag-yellow">SYSTEM CONFIGURATION</span>
          <h1>Settings</h1>
          <p>Personalise your focus, voice behaviour, notifications, storage, and AI integration points.</p>
        </div>
      </section>

      <div className="settings-grid">
        <section className="panel-card">
          <div className="panel-head"><h3>Profile & daily focus</h3><span className="tag tag-blue-soft">PERSONAL</span></div>
          <form className="stack-16" onSubmit={(e) => { e.preventDefault(); updateSettings({ name, focusArea, dailyBriefTime }); showToast('Profile saved', undefined, 'yellow') }}>
            <label className="field-label">Display name (optional)<input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="How you’d like to be greeted" /></label>
            <label className="field-label">Current focus area (optional)<input className="input" value={focusArea} onChange={(e) => setFocusArea(e.target.value)} placeholder="What matters most to you right now?" /></label>
            <label className="field-label">Preferred morning brief time<input className="input" type="time" value={dailyBriefTime} onChange={(e) => setDailyBriefTime(e.target.value)} /></label>
            <button type="submit" className="btn btn-primary"><Check size={17} /> Save profile</button>
          </form>
        </section>

        <section className="panel-card">
          <div className="panel-head"><h3>Voice & AI behaviour</h3><Mic2 size={20} /></div>
          <div className="stack-16">
            <label className="field-label">Speech recognition language
              <select className="input" value={data.settings.language} onChange={(e) => updateSettings({ language: e.target.value })}>
                <option value="en-US">English (US)</option><option value="en-GB">English (UK)</option>
                <option value="de-DE">Deutsch</option><option value="fr-FR">Français</option><option value="es-ES">Español</option>
              </select>
            </label>
            <ToggleRow label="Auto-extract tasks from unfinished items" description="Saving a journal entry creates linked task cards from its unfinished list." checked={data.settings.autoExtract} onChange={() => updateSettings({ autoExtract: !data.settings.autoExtract })} />
            <ToggleRow label="Read assistant replies aloud" description="Uses your device’s speech synthesis voice for spoken responses." checked={data.settings.ttsEnabled} onChange={() => updateSettings({ ttsEnabled: !data.settings.ttsEnabled })} />
            <ToggleRow label="Compact layout density" description="Tightens card padding for higher information density on desktop." checked={data.settings.compactMode} onChange={() => updateSettings({ compactMode: !data.settings.compactMode })} />
          </div>
        </section>

        <section className="panel-card">
          <div className="panel-head"><h3>Notifications</h3><Bell size={20} /></div>
          <div className="stack-16">
            <ToggleRow label="Browser push-style notifications" description="Alerts for reminders due today while PATHCHECK is open in your browser." checked={data.settings.browserNotifications} onChange={() => void toggleBrowserNotifications()} />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                if ('Notification' in window && Notification.permission === 'granted') {
                  new Notification('PATHCHECK test reminder', { body: 'This is how a reminder alert from PATHCHECK looks.' })
                }
                showToast('PATHCHECK · Test reminder', 'This is how a reminder alert looks.', 'yellow')
              }}
            >
              <Bell size={16} /> Send test notification
            </button>
          </div>
        </section>

        <section className="panel-card integration-panel">
          <div className="panel-head"><h3>Supabase auth & cloud sync</h3><span className={`tag ${isSupabaseConfigured ? 'tag-blue' : 'tag-yellow'}`}>{isSupabaseConfigured ? 'CONFIGURED' : 'LOCAL MODE'}</span></div>
          <div className="stack-16">
            <div className="integration-status-row">
              <Cloud size={22} />
              <div>
                <strong>{user ? `Signed in as ${user.email}` : isSupabaseConfigured ? 'Supabase ready — not signed in' : 'Browser-local persistence active'}</strong>
                <p>{user ? 'Use manual sync below to push or pull workspace records.' : 'Data persists in localStorage on this device only. Configure Supabase environment variables and run supabase/schema.sql for cross-device accounts and cloud storage.'}</p>
              </div>
            </div>
            <div className="button-row wrap">
              {!user ? (
                <button type="button" className="btn btn-primary" onClick={() => setAuthOpen(true)}><KeyRound size={16} /> {isSupabaseConfigured ? 'Sign in / Sign up' : 'Account & setup info'}</button>
              ) : (
                <>
                  <button type="button" className="btn btn-primary" disabled={cloudBusy} onClick={() => void syncCloud('push')}><CloudUpload size={16} /> Push to cloud</button>
                  <button type="button" className="btn btn-secondary" disabled={cloudBusy} onClick={() => void syncCloud('pull')}><CloudDownload size={16} /> Pull from cloud</button>
                  <button type="button" className="btn btn-ghost" onClick={() => void logout()}><LogOut size={16} /> Sign out</button>
                </>
              )}
            </div>
            <div className="env-code-box">
              <code>VITE_SUPABASE_URL=https://your-project.supabase.co</code>
              <code>VITE_SUPABASE_ANON_KEY=your-anon-key</code>
              <small>SQL migration & RLS policies: <b>supabase/schema.sql</b></small>
            </div>
          </div>
        </section>

        <section className="panel-card span-2-panel">
          <div className="panel-head"><h3>Modular AI & speech architecture</h3><ShieldCheck size={20} /></div>
          <div className="architecture-grid">
            <ArchCard title="On-device Whisper speech-to-text" body="MediaRecorder captures your microphone audio, then an on-device Whisper model (Transformers.js Web Worker) transcribes the recording locally. Model cached in your browser after first download." status="RUNS IN YOUR BROWSER" />
            <ArchCard title="AI extraction & assistant" body="Isolated in src/services/aiService.ts. Swap extractJournalDraft and answerQuestion for your LLM endpoint without touching UI views." status="SWAPPABLE SERVICE" />
            <ArchCard title="Long-term memory & DB" body="LocalStorage repository with source-linked journal records; Supabase tables + RLS and storage schema prepared for cloud and audio persistence." status="READY TO EXTEND" />
          </div>
        </section>

        <section className="panel-card span-2-panel">
          <div className="panel-head"><h3>Data portability & demo controls</h3><Database size={20} /></div>
          <p className="muted-note">Your workspace currently lives in this browser’s localStorage unless synced to Supabase. Export a backup before clearing browser data.</p>
          <div className="button-row wrap">
            <button type="button" className="btn btn-secondary" onClick={exportData}><Download size={16} /> Export JSON</button>
            <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()}><Upload size={16} /> Import JSON</button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => handleImport(e.target.files?.[0])} />
            {confirmReset ? (
              <>
                <button type="button" className="btn btn-danger" onClick={() => { clearWorkspace(); setName(''); setFocusArea(''); setConfirmReset(false) }}><RefreshCw size={16} /> Yes, clear everything</button>
                <button type="button" className="btn btn-ghost" onClick={() => setConfirmReset(false)}>Cancel</button>
              </>
            ) : (
              <button type="button" className="btn btn-danger-ghost" onClick={() => setConfirmReset(true)}><FileJson size={16} /> Clear my workspace</button>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

function ToggleRow({ label, description, checked, onChange }: { label: string; description: string; checked: boolean; onChange: () => void }) {
  return (
    <div className="toggle-row">
      <div><strong>{label}</strong><p>{description}</p></div>
      <button type="button" role="switch" aria-checked={checked} className={`switch-btn ${checked ? 'on' : ''}`} onClick={onChange}><span /></button>
    </div>
  )
}

function ArchCard({ title, body, status }: { title: string; body: string; status: string }) {
  return (
    <div className="arch-card">
      <span className="mono-label">{status}</span>
      <h4>{title}</h4>
      <p>{body}</p>
    </div>
  )
}

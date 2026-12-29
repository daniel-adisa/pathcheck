import { useState } from 'react'
import { Cloud, LockKeyhole, ShieldCheck } from 'lucide-react'
import { isSupabaseConfigured } from '../../services/supabaseClient'
import { usePathCheck } from '../../store/PathCheckContext'
import { Modal } from './Modal'

export function AuthModal() {
  const { authOpen, setAuthOpen, authAction, cloudBusy } = usePathCheck()
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  if (!authOpen) return null

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!isSupabaseConfigured) {
      setError('Supabase credentials are not configured yet. Your prototype workspace continues saving locally in this browser.')
      return
    }
    try {
      await authAction(mode, email, password, name)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed')
    }
  }

  return (
    <Modal title="Your PATHCHECK account" subtitle="Sync your journal and memory across devices with Supabase" onClose={() => setAuthOpen(false)}>
      <form className="stack-16" onSubmit={submit}>
        <div className={`status-banner ${isSupabaseConfigured ? 'status-banner-blue' : 'status-banner-yellow'}`}>
          {isSupabaseConfigured ? <ShieldCheck size={22} /> : <Cloud size={22} />}
          <div>
            <strong>{isSupabaseConfigured ? 'Supabase connected' : 'Running in local-first demo mode'}</strong>
            <p>
              {isSupabaseConfigured
                ? 'Authentication and persistent database sync are active.'
                : 'All entries save in this browser. To enable accounts and cloud sync, add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY and run supabase/schema.sql.'}
            </p>
          </div>
        </div>

        {isSupabaseConfigured && (
          <>
            <div className="segmented-control">
              <button type="button" className={mode === 'in' ? 'active' : ''} onClick={() => setMode('in')}>Sign in</button>
              <button type="button" className={mode === 'up' ? 'active' : ''} onClick={() => setMode('up')}>Create account</button>
            </div>
            {mode === 'up' && (
              <label className="field-label">Full name
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name (optional)" required />
              </label>
            )}
            <label className="field-label">Email address
              <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
            </label>
            <label className="field-label">Password
              <input className="input" type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimum 6 characters" required />
            </label>
          </>
        )}

        {error && <p className="form-error" role="alert"><LockKeyhole size={15} /> {error}</p>}

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setAuthOpen(false)}>Continue locally</button>
          {isSupabaseConfigured && (
            <button type="submit" className="btn btn-primary" disabled={cloudBusy}>
              {cloudBusy ? 'Please wait…' : mode === 'in' ? 'Sign in to sync' : 'Create account'}
            </button>
          )}
        </div>
      </form>
    </Modal>
  )
}

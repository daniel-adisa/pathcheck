import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle, Check, CheckCircle2, FileText, Lightbulb, Loader2, Mic,
  RotateCcw, Sparkles, Square, Trash2, Volume2, X, Zap,
} from 'lucide-react'
import { extractJournalDraft } from '../../services/aiService'
import { todayISO } from '../../services/dateUtils'
import { transcribeAudioBlob, type TranscribeProgress } from '../../services/whisperService'
import type { JournalDraft } from '../../types'
import { usePathCheck } from '../../store/PathCheckContext'

interface VoiceRecorderProps {
  purpose?: 'journal' | 'callback'
  compact?: boolean
  language?: string
  submitLabel?: string
  onResult?: (transcript: string, audioBlob?: Blob) => void
  onSaved?: (entryId: string) => void
  onCancel?: () => void
}

type RecState = 'idle' | 'requesting' | 'recording' | 'processing' | 'review'

const BAR_COUNT = 32
const BASE_BARS = [0.28, 0.42, 0.62, 0.35, 0.74, 0.9, 0.5, 0.66, 0.95, 0.58, 0.36, 0.76, 0.88, 0.6, 0.42, 0.8, 0.68, 0.32, 0.52, 0.9, 0.76, 0.45, 0.62, 0.38, 0.72, 0.52, 0.86, 0.4, 0.58, 0.8, 0.48, 0.34]

function emptyDraft(text: string, date: string): JournalDraft {
  return {
    title: text ? 'Voice note' : 'Voice note — add a transcript',
    summary: text ? text.slice(0, 140) : 'Audio recorded. Listen to the clip or type the transcript below.',
    transcript: text,
    activities: [],
    unfinishedTasks: [],
    ideas: [],
    decisions: [],
    commitments: [],
    tags: [],
    date,
  }
}

function friendlyTranscribeError(raw: string): string {
  if (/failed to fetch|load failed|networkerror|fetch/i.test(raw)) {
    return 'the speech model could not be downloaded from Hugging Face (check your internet connection or whether this preview blocks external downloads)'
  }
  if (/decode|EncodingError|decoding/i.test(raw)) {
    return 'this browser could not decode the recorded audio format'
  }
  return raw.length > 140 ? `${raw.slice(0, 137)}…` : raw
}

export function VoiceRecorder({
  purpose = 'journal',
  compact = false,
  language = 'en-US',
  submitLabel,
  onResult,
  onSaved,
  onCancel,
}: VoiceRecorderProps) {
  const { saveJournalEntry, data } = usePathCheck()
  const [state, setState] = useState<RecState>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [draft, setDraft] = useState<JournalDraft | null>(null)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [manualText, setManualText] = useState('')
  const [selectedDate, setSelectedDate] = useState(todayISO())
  const [error, setError] = useState('')
  const [audioLevel, setAudioLevel] = useState(0)
  const [saving, setSaving] = useState(false)
  const [reextracting, setReextracting] = useState(false)
  const [transcribeProgress, setTranscribeProgress] = useState<TranscribeProgress>({ stage: 'decoding', percent: 0, detail: 'Preparing your recording…' })

  const stateRef = useRef<RecState>('idle')
  const pendingBlobRef = useRef<Blob | null>(null)
  const transcribeTokenRef = useRef(0)
  const requestTokenRef = useRef(0)
  const recordingRef = useRef(false)

  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  const recordedBlobRef = useRef<Blob | null>(null)
  const recorderStoppedPromiseRef = useRef<Promise<void> | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const rafRef = useRef<number | null>(null)
  const timerRef = useRef<number | null>(null)
  const barRefs = useRef<(HTMLSpanElement | null)[]>([])

  const setRecState = (s: RecState) => {
    stateRef.current = s
    setState(s)
  }

  const clearTimer = () => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current)
    timerRef.current = null
  }

  const stopAudioAnalysis = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined)
      audioCtxRef.current = null
    }
    setAudioLevel(0)
    barRefs.current.forEach((bar, i) => {
      if (bar) bar.style.transform = `scaleY(${BASE_BARS[i] * 0.45})`
    })
  }

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }

  useEffect(() => {
    return () => {
      recordingRef.current = false
      requestTokenRef.current += 1
      transcribeTokenRef.current += 1
      clearTimer()
      stopAudioAnalysis()
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop() } catch { /* noop */ }
      }
      stopTracks()
      if (audioUrl) URL.revokeObjectURL(audioUrl)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const startWaveformLoop = (stream: MediaStream) => {
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      const ctx = new Ctor()
      audioCtxRef.current = ctx
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.72
      const source = ctx.createMediaStreamSource(stream)
      source.connect(analyser)
      const data = new Uint8Array(analyser.frequencyBinCount)
      let lastLevelUpdate = 0

      const tick = (now: number) => {
        if (!recordingRef.current) return
        analyser.getByteFrequencyData(data)
        let energy = 0
        const usableBins = 72
        for (let i = 0; i < usableBins; i++) energy += data[i]
        const avg = energy / usableBins / 255
        for (let i = 0; i < BAR_COUNT; i++) {
          const bin = Math.min(usableBins - 1, Math.floor((i / BAR_COUNT) * usableBins))
          const scale = Math.max(0.1, Math.min(1.25, (data[bin] / 255) * 1.8 + avg * 0.45))
          const bar = barRefs.current[i]
          if (bar) bar.style.transform = `scaleY(${scale})`
        }
        if (now - lastLevelUpdate > 140) {
          setAudioLevel(Math.min(100, Math.round(avg * 260)))
          lastLevelUpdate = now
        }
        rafRef.current = requestAnimationFrame(tick)
      }
      rafRef.current = requestAnimationFrame(tick)
    } catch {
      // Recording still works without visualiser if Web Audio is blocked.
    }
  }

  const beginRecording = async () => {
    setError('')
    setNotice('')
    transcribeTokenRef.current += 1
    if (audioUrl) URL.revokeObjectURL(audioUrl)
    setAudioUrl(null)
    pendingBlobRef.current = null
    recordedBlobRef.current = null
    setDraft(null)
    setElapsed(0)

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone capture is not available here. Use HTTPS or a standard browser tab, or type your note in the box below.')
      return
    }

    const token = ++requestTokenRef.current
    setRecState('requesting')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      if (token !== requestTokenRef.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      streamRef.current = stream
      chunksRef.current = []
      recordedBlobRef.current = null

      const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
      const mime = mimeCandidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m))
      let recorder: MediaRecorder
      try {
        recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
      } catch {
        recorder = new MediaRecorder(stream)
      }
      mediaRecorderRef.current = recorder
      recorderStoppedPromiseRef.current = new Promise<void>((resolve) => {
        recorder.onstop = () => {
          recordedBlobRef.current = new Blob(chunksRef.current, { type: recorder.mimeType || mime || 'audio/webm' })
          resolve()
        }
      })
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data)
      }
      recorder.onerror = () => {
        setError('The browser’s audio recorder stopped unexpectedly. Stop and try recording again.')
      }
      recorder.start(200)
      startWaveformLoop(stream)
      recordingRef.current = true
      timerRef.current = window.setInterval(() => setElapsed((s) => s + 1), 1000)
      setRecState('recording')
    } catch (err) {
      const name = err instanceof DOMException ? err.name : ''
      if (token !== requestTokenRef.current) return
      setRecState('idle')
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
        setError('Microphone access was blocked. Allow microphone permission in your browser’s address-bar/site settings (and ensure this preview is allowed to use the mic), then try again. You can also type your note below.')
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setError('No microphone was found on this device. Connect or enable a microphone, or type your note below.')
      } else {
        setError('Could not start the microphone. Close other apps using the mic and try again, or type your note below.')
      }
    }
  }

  const cancelRequest = () => {
    requestTokenRef.current += 1
    stopTracks()
    setRecState('idle')
  }

  const runWhisperOnBlob = async (blob: Blob, date: string, customPurpose = purpose) => {
    const runToken = ++transcribeTokenRef.current
    setRecState('processing')
    setTranscribeProgress({ stage: 'decoding', percent: 3, detail: 'Preparing your audio clip…' })
    try {
      const result = await transcribeAudioBlob(blob, language, (p) => {
        if (transcribeTokenRef.current === runToken) setTranscribeProgress(p)
      })
      if (transcribeTokenRef.current !== runToken) return
      const text = result.text.trim()
      if (result.silent || !text) {
        setDraft(emptyDraft('', date))
        setNotice(result.silent
          ? 'This recording looks very quiet (low microphone level), so PATHCHECK did not guess words. Try moving closer to your microphone or speaking louder, or type what you said below — your audio is attached either way.'
          : 'No speech was recognised in this recording. You can press “Transcribe audio again” below or type the transcript manually — your original audio is attached.')
      } else {
        if (customPurpose === 'journal') setDraft(await extractJournalDraft(text, date))
        else setDraft(emptyDraft(text, date))
        setNotice('Transcribed on-device from your recorded audio using Whisper. Review or edit it before saving — nothing left your browser.')
      }
      if (transcribeTokenRef.current === runToken) setRecState('review')
    } catch (err) {
      if (transcribeTokenRef.current !== runToken) return
      const rawMsg = err instanceof Error ? err.message : String(err)
      setDraft(emptyDraft('', date))
      setNotice(`On-device transcription could not finish because ${friendlyTranscribeError(rawMsg)}. Your recording is still attached below — press “Transcribe audio again” to retry, or type the transcript manually and press ${customPurpose === 'callback' ? (submitLabel || 'Use transcript') : 'Keep entry'}.`)
      setRecState('review')
    }
  }

  const skipToManualTranscript = () => {
    transcribeTokenRef.current += 1
    setDraft(emptyDraft('', selectedDate))
    setNotice('Transcription skipped — type or paste your transcript below. Your original audio recording is attached.')
    setRecState('review')
  }

  const stopAndOrganise = async () => {
    if (!recordingRef.current && stateRef.current !== 'recording') return
    recordingRef.current = false
    clearTimer()
    stopAudioAnalysis()

    const recorder = mediaRecorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.stop() } catch { /* noop */ }
      await Promise.race([
        recorderStoppedPromiseRef.current || Promise.resolve(),
        new Promise<void>((resolve) => setTimeout(resolve, 1800)),
      ])
    }
    stopTracks()

    const blob = recordedBlobRef.current && recordedBlobRef.current.size > 0 ? recordedBlobRef.current : null
    pendingBlobRef.current = blob
    const url = blob ? URL.createObjectURL(blob) : null
    setAudioUrl(url)

    if (!blob) {
      setDraft(emptyDraft('', selectedDate))
      setNotice('No audio data was produced by the recorder. Type your note below or record again.')
      setRecState('review')
      return
    }

    if (elapsed < 1) {
      setDraft(emptyDraft('', selectedDate))
      setNotice('That recording was under one second — very little speech can fit in that time. Try a longer recording, or type the transcript below.')
      setRecState('review')
      return
    }

    await runWhisperOnBlob(blob, selectedDate)
  }

  const runManualExtraction = async () => {
    const text = manualText.trim()
    if (!text) return
    setError('')
    pendingBlobRef.current = null
    if (audioUrl) URL.revokeObjectURL(audioUrl)
    setAudioUrl(null)
    if (purpose === 'callback') {
      onResult?.(text)
      setManualText('')
      return
    }
    setRecState('processing')
    const extracted = await extractJournalDraft(text, selectedDate)
    setDraft(extracted)
    setRecState('review')
  }

  const reextractFromTranscript = async () => {
    if (!draft || !draft.transcript.trim()) return
    setReextracting(true)
    const fresh = await extractJournalDraft(draft.transcript, draft.date)
    setDraft(fresh)
    setReextracting(false)
  }

  const updateList = (field: 'activities' | 'unfinishedTasks' | 'ideas' | 'decisions' | 'commitments', index: number, value: string) => {
    if (!draft) return
    const next = [...draft[field]]
    next[index] = value
    setDraft({ ...draft, [field]: next })
  }

  const removeListItem = (field: 'activities' | 'unfinishedTasks' | 'ideas' | 'decisions' | 'commitments', index: number) => {
    if (!draft) return
    setDraft({ ...draft, [field]: draft[field].filter((_, i) => i !== index) })
  }

  const addListItem = (field: 'activities' | 'unfinishedTasks' | 'ideas' | 'decisions' | 'commitments') => {
    if (!draft) return
    setDraft({ ...draft, [field]: [...draft[field], ''] })
  }

  const finishReview = async () => {
    if (!draft) return
    const text = draft.transcript.trim()
    if (purpose === 'callback') {
      if (!text) return
      onResult?.(text, pendingBlobRef.current || undefined)
      setDraft(null)
      setRecState('idle')
      return
    }
    if (!text && !pendingBlobRef.current) return
    setSaving(true)
    const cleaned: JournalDraft = {
      ...draft,
      title: draft.title.trim() || 'Voice note',
      summary: draft.summary.trim() || (text ? text.slice(0, 150) : 'Audio recording saved. Add a transcript summary anytime.'),
      activities: draft.activities.filter((x) => x.trim()),
      unfinishedTasks: draft.unfinishedTasks.filter((x) => x.trim()),
      ideas: draft.ideas.filter((x) => x.trim()),
      decisions: draft.decisions.filter((x) => x.trim()),
      commitments: draft.commitments.filter((x) => x.trim()),
    }
    const id = await saveJournalEntry(cleaned, 'voice', elapsed || undefined, pendingBlobRef.current || undefined)
    setSaving(false)
    setDraft(null)
    setManualText('')
    setAudioUrl(null)
    setNotice('')
    setRecState('idle')
    onSaved?.(id)
  }

  const formatTimer = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`
  const statusLabel = state === 'recording'
    ? `REC · ${formatTimer} · RECORDING AUDIO`
    : state === 'requesting'
      ? 'REQUESTING MICROPHONE ACCESS…'
      : state === 'processing'
        ? 'WHISPER SPEECH-TO-TEXT…'
        : state === 'review'
          ? 'REVIEW TRANSCRIPT & SAVE'
          : 'MICROPHONE READY · ON-DEVICE WHISPER'

  const progressWidth = transcribeProgress.stage === 'transcribing' ? 100 : Math.max(6, transcribeProgress.percent)

  return (
    <div className={`voice-deck ${state === 'recording' ? 'voice-deck-recording' : ''} ${compact ? 'voice-deck-compact' : ''}`}>
      <div className="voice-deck-top">
        <div className="voice-deck-status">
          <span className={`status-dot ${state === 'recording' ? 'dot-recording' : state === 'processing' ? 'dot-busy' : ''}`} />
          <span className="mono-label">{statusLabel}</span>
        </div>
        {purpose === 'journal' && state !== 'processing' && (
          <label className="inline-date">Entry date <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} /></label>
        )}
      </div>

      {(state === 'idle' || state === 'requesting' || state === 'recording' || state === 'processing') && (
        <>
          <div className={`waveform-stage ${state === 'recording' ? 'is-live real-audio' : ''}`} aria-hidden="true">
            {BASE_BARS.map((_, i) => (
              <span
                key={i}
                ref={(el) => { barRefs.current[i] = el }}
                style={{ height: '86%', transform: `scaleY(${state === 'recording' ? 0.2 : BASE_BARS[i] * 0.45})` }}
              />
            ))}
          </div>

          {state === 'recording' && (
            <div className="mic-level-bar" aria-label={`Microphone input level ${audioLevel}%`}>
              <span className="mono-label">MIC INPUT</span>
              <div className="mic-level-track"><span style={{ width: `${Math.max(3, audioLevel)}%` }} /></div>
              <strong>{audioLevel}%</strong>
            </div>
          )}

          <div className="transcript-preview">
            {state === 'processing' ? (
              <div className="processing-line whisper-processing">
                <Loader2 className="spin" size={24} />
                <div style={{ flex: 1 }}>
                  <strong>{transcribeProgress.stage === 'loading-model' ? 'Loading on-device speech model…' : transcribeProgress.stage === 'transcribing' ? 'Transcribing your voice…' : 'Preparing your recording…'}</strong>
                  <p>{transcribeProgress.detail}</p>
                  <div className="whisper-progress-track" role="progressbar" aria-valuenow={progressWidth} aria-valuemin={0} aria-valuemax={100}>
                    <span style={{ width: `${progressWidth}%` }} />
                  </div>
                  {transcribeProgress.stage === 'loading-model' && (
                    <small className="muted-note">First use downloads ~80 MB once, then your browser caches it. All transcription runs locally on your device.</small>
                  )}
                </div>
              </div>
            ) : state === 'recording' ? (
              <>
                <p className="preview-lead">Speak naturally — your voice is being recorded.</p>
                <p className="preview-sample">Watch the MIC INPUT bar move as you talk. Press <b>Stop recording</b> when you finish and Whisper will transcribe the recording on your device.</p>
              </>
            ) : state === 'requesting' ? (
              <p className="preview-lead">Check your browser’s microphone permission prompt. Recording starts only when access is granted.</p>
            ) : (
              <div>
                <p className="preview-lead">Record first. Transcribe from your actual audio — no browser speech-service guesswork.</p>
                <p className="preview-sample">Whisper runs directly in your browser after you press Stop, then organises your transcript into structured notes for you to approve.</p>
              </div>
            )}
          </div>

          {notice && <p className="voice-notice" role="status">{notice}</p>}
          {error && <p className="form-error" role="alert"><AlertTriangle size={17} /> <span>{error}</span></p>}

          <div className="voice-controls">
            {state === 'idle' && (
              <button type="button" className="btn btn-primary btn-lg extrude" onClick={() => void beginRecording()}>
                <Mic size={20} /> Record voice
              </button>
            )}
            {state === 'requesting' && (
              <>
                <button type="button" className="btn btn-secondary btn-lg" disabled><Loader2 className="spin" size={19} /> Waiting for permission…</button>
                <button type="button" className="btn btn-ghost" onClick={cancelRequest}>Cancel</button>
              </>
            )}
            {state === 'recording' && (
              <button type="button" className="btn btn-dark btn-lg extrude" onClick={() => void stopAndOrganise()}>
                <Square size={18} fill="currentColor" /> Stop & transcribe <span className="mono-pill">{formatTimer}</span>
              </button>
            )}
            {state === 'processing' && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={skipToManualTranscript}>Skip & type transcript instead</button>
            )}
            {onCancel && state !== 'recording' && state !== 'processing' && (
              <button type="button" className="btn btn-ghost" onClick={onCancel}><X size={17} /> Close</button>
            )}
          </div>
        </>
      )}

      {state === 'idle' && (
        <div className="manual-capture">
          <label htmlFor="manual-journal" className="mono-label">OR TYPE / PASTE YOUR THOUGHTS</label>
          <div className="manual-row">
            <textarea
              id="manual-journal"
              className="input textarea-compact"
              rows={2}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="Write what happened today, what’s unfinished, or any ideas and deadlines…"
            />
            <button type="button" className="btn btn-secondary" disabled={!manualText.trim()} onClick={() => void runManualExtraction()}>
              <Sparkles size={16} /> {purpose === 'callback' ? 'Use text' : 'Extract'}
            </button>
          </div>
        </div>
      )}

      {state === 'review' && draft && (
        <div className="review-draft">
          <div className="review-banner">
            <CheckCircle2 size={20} />
            <span>{purpose === 'callback' ? 'Check the transcript below — edit anything before using it.' : 'Review, edit, or discard. Nothing is saved until you press Keep entry.'}</span>
          </div>

          {notice && <p className="voice-notice" role="status">{notice}</p>}

          {audioUrl && (
            <div className="review-audio-box">
              <span className="mono-label"><Volume2 size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />RECORDED AUDIO · PLAY TO VERIFY</span>
              <audio controls src={audioUrl} />
            </div>
          )}

          {purpose === 'callback' ? (
            <>
              <label className="field-label">Transcript
                <textarea className="input" rows={4} value={draft.transcript} onChange={(e) => setDraft({ ...draft, transcript: e.target.value })} placeholder="Your transcript appears here — or type what you said…" />
              </label>
              {pendingBlobRef.current && (
                <button type="button" className="btn btn-secondary btn-sm align-start" onClick={() => void runWhisperOnBlob(pendingBlobRef.current!, draft.date)}><Volume2 size={15} /> Transcribe audio again</button>
              )}
            </>
          ) : (
            <>
              <div className="form-grid-2">
                <label className="field-label">Entry title
                  <input className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
                </label>
                <label className="field-label">Associated date
                  <input className="input" type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
                </label>
              </div>
              <label className="field-label">Transcript (from your recording — edit freely)
                <textarea className="input transcript-main-input" rows={4} value={draft.transcript} onChange={(e) => setDraft({ ...draft, transcript: e.target.value })} placeholder="Your speech transcription appears here. You can also type or correct it manually…" />
              </label>
              <div className="review-utility-row">
                {pendingBlobRef.current && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => pendingBlobRef.current && void runWhisperOnBlob(pendingBlobRef.current, draft.date)}>
                    <Volume2 size={14} /> Transcribe audio again
                  </button>
                )}
                <button type="button" className="btn btn-secondary btn-sm" disabled={!draft.transcript.trim() || reextracting} onClick={() => void reextractFromTranscript()}>
                  {reextracting ? <Loader2 className="spin" size={14} /> : <Sparkles size={14} />} Re-extract structured fields
                </button>
                <span className="muted-note">Manual edits stay safe unless you click one of these buttons.</span>
              </div>
              <label className="field-label">Daily summary
                <textarea className="input" rows={2} value={draft.summary} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} />
              </label>

              <div className="draft-columns">
                {([
                  ['activities', 'Activities completed', Check, 'list-blue'],
                  ['unfinishedTasks', 'Unfinished tasks', Zap, 'list-yellow'],
                  ['ideas', 'New ideas', Lightbulb, 'list-cream'],
                  ['decisions', 'Decisions & conclusions', Sparkles, 'list-blue'],
                  ['commitments', 'Upcoming commitments', CheckCircle2, 'list-yellow'],
                ] as const).map(([field, label, Icon, cls]) => (
                  <section key={field} className={`draft-section ${cls}`}>
                    <div className="draft-section-head">
                      <h4><Icon size={16} /> {label} <span className="count-chip">{draft[field].length}</span></h4>
                      <button type="button" className="mini-btn" onClick={() => addListItem(field)} aria-label={`Add to ${label}`}>+</button>
                    </div>
                    {draft[field].length === 0 ? (
                      <p className="empty-inline">None added</p>
                    ) : (
                      draft[field].map((item, idx) => (
                        <div key={idx} className="editable-line">
                          <input className="line-input" value={item} onChange={(e) => updateList(field, idx, e.target.value)} aria-label={`${label} item ${idx + 1}`} />
                          <button type="button" className="line-delete" onClick={() => removeListItem(field, idx)} aria-label={`Remove item ${idx + 1}`}><X size={14} /></button>
                        </div>
                      ))
                    )}
                  </section>
                ))}
              </div>
            </>
          )}

          {data.settings.autoExtract && purpose === 'journal' && draft.unfinishedTasks.filter(Boolean).length > 0 && (
            <p className="muted-note">Saving will also add {draft.unfinishedTasks.filter(Boolean).length} unfinished item(s) to Tasks.</p>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => { transcribeTokenRef.current += 1; setDraft(null); setAudioUrl(null); pendingBlobRef.current = null; setNotice(''); setRecState('idle') }}>
              <Trash2 size={16} /> Discard
            </button>
            <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => { setDraft(null); setRecState('idle'); void beginRecording() }}>
              <RotateCcw size={16} /> Re-record
            </button>
            <button type="button" className="btn btn-primary extrude" disabled={saving || (purpose === 'callback' ? !draft.transcript.trim() : (!draft.transcript.trim() && !audioUrl))} onClick={() => void finishReview()}>
              {saving ? <Loader2 className="spin" size={17} /> : <Check size={18} />}
              {purpose === 'callback' ? (submitLabel || 'Use transcript') : 'Keep entry'}
            </button>
          </div>
          {purpose === 'journal' && !draft.transcript.trim() && audioUrl && (
            <p className="muted-note"><FileText size={13} /> No transcript yet — your audio clip can still be saved and played back anytime.</p>
          )}
        </div>
      )}
    </div>
  )
}

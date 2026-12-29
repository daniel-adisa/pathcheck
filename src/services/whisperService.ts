import { uid } from './dateUtils'

export interface TranscribeProgress {
  stage: 'decoding' | 'loading-model' | 'preparing' | 'transcribing'
  percent: number
  detail: string
}

interface PendingRequest {
  resolve: (text: string) => void
  reject: (err: Error) => void
  onProgress: (p: TranscribeProgress) => void
}

let worker: Worker | null = null
const pending = new Map<string, PendingRequest>()

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./whisperWorker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent) => {
      const data = event.data as {
        type: string
        id?: string
        stage?: TranscribeProgress['stage']
        percent?: number
        detail?: string
        text?: string
        message?: string
      }
      if (data.type === 'progress') {
        // Broadcast model loading progress to every listener currently waiting on the model.
        const payload: TranscribeProgress = {
          stage: data.stage || 'loading-model',
          percent: data.percent ?? 0,
          detail: data.detail || 'Loading speech model…',
        }
        pending.forEach((req) => req.onProgress(payload))
        return
      }
      if (!data.id) return
      const req = pending.get(data.id)
      if (!req) return
      pending.delete(data.id)
      if (data.type === 'result') req.resolve(data.text || '')
      else req.reject(new Error(data.message || 'Transcription failed'))
    }
    worker.onerror = (ev) => {
      const err = new Error(ev.message || 'Speech model worker failed to start.')
      pending.forEach((req) => req.reject(err))
      pending.clear()
    }
  }
  return worker
}

async function decodeTo16kMono(blob: Blob): Promise<Float32Array> {
  const ctx = new AudioContext()
  try {
    const buffer = await blob.arrayBuffer()
    const decoded = await ctx.decodeAudioData(buffer.slice(0))
    const channels: Float32Array[] = []
    for (let c = 0; c < decoded.numberOfChannels; c++) channels.push(decoded.getChannelData(c))
    const targetLength = Math.max(1, Math.ceil(decoded.duration * 16000))
    const out = new Float32Array(targetLength)
    const ratio = decoded.sampleRate / 16000
    for (let i = 0; i < targetLength; i++) {
      const pos = i * ratio
      const i0 = Math.floor(pos)
      const i1 = Math.min(channels[0].length - 1, i0 + 1)
      const frac = pos - i0
      let sample = 0
      for (const ch of channels) {
        sample += ch[Math.min(ch.length - 1, i0)] * (1 - frac) + ch[i1] * frac
      }
      out[i] = sample / channels.length
    }
    return out
  } finally {
    void ctx.close().catch(() => undefined)
  }
}

export function toWhisperLanguage(locale: string): string {
  const lang = locale.split('-')[0].toLowerCase()
  const map: Record<string, string> = {
    en: 'english', de: 'german', fr: 'french', es: 'spanish', it: 'italian', pt: 'portuguese', nl: 'dutch',
  }
  return map[lang] || 'english'
}

export async function transcribeAudioBlob(
  blob: Blob,
  locale: string,
  onProgress: (p: TranscribeProgress) => void,
): Promise<{ text: string; silent?: boolean }> {
  if (!blob || blob.size === 0) throw new Error('No recorded audio was captured.')
  onProgress({ stage: 'decoding', percent: 5, detail: 'Preparing your audio clip…' })
  const audio = await decodeTo16kMono(blob)

  let peak = 0
  let sumSq = 0
  for (let i = 0; i < audio.length; i++) {
    const a = Math.abs(audio[i])
    if (a > peak) peak = a
    sumSq += audio[i] * audio[i]
  }
  const rms = Math.sqrt(sumSq / Math.max(1, audio.length))
  // Avoid loading the model and avoid hallucinated speech for silent/near-silent clips.
  if (peak < 0.008 || rms < 0.0012) {
    return { text: '', silent: true }
  }

  const w = getWorker()
  const id = uid('whisper')
  return new Promise<{ text: string; silent?: boolean }>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id)
        reject(new Error('Transcription timed out after 3 minutes. Check your connection for the first-time model download.'))
      }
    }, 180000)
    pending.set(id, {
      resolve: (text) => { window.clearTimeout(timeout); resolve({ text }) },
      reject: (err) => { window.clearTimeout(timeout); reject(err) },
      onProgress,
    })
    w.postMessage({ type: 'transcribe', id, audio, language: toWhisperLanguage(locale) }, [audio.buffer])
  })
}

export function dismissPendingTranscriptions() {
  // Clears UI callbacks if a component unmounts; running model load continues and stays cached.
  pending.clear()
}

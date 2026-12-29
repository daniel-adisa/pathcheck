import { pipeline, env } from '@huggingface/transformers'

// On-device Whisper configuration: model downloaded from Hugging Face Hub and cached in browser Cache Storage.
env.allowLocalModels = false
env.allowRemoteModels = true
env.useBrowserCache = true

const wasmEnv = (env as unknown as { backends?: { onnx?: { wasm?: Record<string, unknown> } } }).backends?.onnx?.wasm
if (wasmEnv) {
  wasmEnv.numThreads = 1
  wasmEnv.proxy = false
  wasmEnv.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/'
}

const MODEL_ID = 'onnx-community/whisper-base'

type TranscriberFn = (audio: Float32Array, options: Record<string, unknown>) => Promise<unknown>

let transcriberPromise: Promise<TranscriberFn> | null = null

function loadTranscriber(): Promise<TranscriberFn> {
  if (!transcriberPromise) {
    const fileProgress = new Map<string, { loaded: number; total: number }>()
    transcriberPromise = pipeline('automatic-speech-recognition', MODEL_ID, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (raw: unknown) => {
        const p = raw as { status?: string; file?: string; loaded?: number; total?: number }
        if (p.file && typeof p.loaded === 'number' && typeof p.total === 'number' && p.total > 0) {
          fileProgress.set(p.file, { loaded: p.loaded, total: p.total })
          let loaded = 0
          let total = 0
          fileProgress.forEach((v) => { loaded += v.loaded; total += v.total })
          const percent = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0
          self.postMessage({
            type: 'progress',
            stage: 'loading-model',
            percent,
            detail: `Loading speech model… ${percent}%`,
          })
        } else if (p.status === 'ready' || p.status === 'done') {
          self.postMessage({ type: 'progress', stage: 'preparing', percent: 100, detail: 'Speech model ready.' })
        }
      },
    }) as unknown as Promise<TranscriberFn>
    // Forget a failed download so the next attempt can retry without a page reload.
    transcriberPromise.catch(() => { transcriberPromise = null })
  }
  return transcriberPromise
}

interface TranscribeRequest {
  type: 'transcribe'
  id: string
  audio: Float32Array
  language?: string
}

self.onmessage = async (event: MessageEvent<TranscribeRequest>) => {
  const msg = event.data
  if (!msg || msg.type !== 'transcribe') return
  const { id, audio, language } = msg
  try {
    const transcriber = await loadTranscriber()
    self.postMessage({ type: 'progress', id, stage: 'transcribing', percent: 100, detail: 'Transcribing your voice on-device…' })
    const options: Record<string, unknown> = {
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: false,
      condition_on_previous_text: false,
    }
    if (language) options.language = language
    const output = (await transcriber(audio, options)) as { text?: string } | { text?: string }[]
    const rawText = Array.isArray(output) ? output.map((o) => o.text || '').join(' ') : output?.text || ''
    const text = rawText.replace(/\s+/g, ' ').trim()
    self.postMessage({ type: 'result', id, text })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err || 'Unknown transcription error')
    self.postMessage({ type: 'error', id, message })
  }
}

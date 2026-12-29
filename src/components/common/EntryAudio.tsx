import { useEffect, useState } from 'react'
import { Volume2 } from 'lucide-react'
import { getAudioBlob } from '../../services/audioStore'

export function EntryAudio({ audioKey, compact = false }: { audioKey?: string; compact?: boolean }) {
  const [url, setUrl] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    let cancelled = false
    let objectUrl: string | null = null
    if (!audioKey) return
    void getAudioBlob(audioKey).then((blob) => {
      if (cancelled) return
      if (blob) {
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      } else {
        setMissing(true)
      }
    })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [audioKey])

  if (!audioKey) return null
  return (
    <div className={`entry-audio-player ${compact ? 'entry-audio-compact' : ''}`}>
      <div className="entry-audio-label"><Volume2 size={16} /> <span>Original voice recording</span></div>
      {url ? (
        <audio controls preload="metadata" src={url} />
      ) : (
        <span className="muted-note">{missing ? 'Audio clip not found on this device (it may have been recorded in another browser).' : 'Loading audio…'}</span>
      )}
    </div>
  )
}

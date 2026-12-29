// IndexedDB storage for original voice recordings so audio survives page reloads.

const DB_NAME = 'pathcheck-audio'
const STORE_NAME = 'clips'
const memoryFallback = new Map<string, Blob>()

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'))
      return
    }
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('Could not open audio database'))
  })
}

export async function saveAudioBlob(key: string, blob: Blob): Promise<void> {
  memoryFallback.set(key, blob)
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(blob, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    // In-memory fallback keeps playback working for this session.
  }
}

export async function getAudioBlob(key: string): Promise<Blob | undefined> {
  if (memoryFallback.has(key)) return memoryFallback.get(key)
  try {
    const db = await openDb()
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key)
      req.onsuccess = () => resolve(req.result as Blob | undefined)
      req.onerror = () => reject(req.error)
    })
    db.close()
    if (blob) memoryFallback.set(key, blob)
    return blob
  } catch {
    return undefined
  }
}

export async function deleteAudioBlob(key: string): Promise<void> {
  memoryFallback.delete(key)
  try {
    const db = await openDb()
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
    db.close()
  } catch {
    // Ignore cleanup failures.
  }
}

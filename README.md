# PATHCHECK

A voice-first personal productivity command centre built with React, TypeScript, Vite, and a neo-brutalist design system (electric blue `#2457F5`, sun-faded yellow `#F2D77A`, warm cream `#F8F5EA`, 2px ink rules, and tactile offset shadows).

## Features

- **Home command centre** — time-of-day greeting, grounded daily brief, task and reminder metrics, current focus, recent voice entries, inline task board, and quick capture.
- **Voice Journal** — real microphone capture with `MediaRecorder`, live Web Audio input meter, on-device Whisper speech-to-text (Transformers.js in a Web Worker — no external speech API key), manual transcript editing and re-extraction, audio blobs persisted in IndexedDB and playable from entries after reload, staged AI extraction, and full entry edit/delete.
- **AI Assistant** — text and voice questions grounded in recorded entries, clickable source evidence, explicit separation of confirmed records vs AI inference/suggestions, spoken replies via Speech Synthesis, and action chips.
- **Smart Priority Decision System** — pairwise card duels built from your own open tasks, roadmap goals, and custom contenders. The selected card animates out while the unselected card stays in place. Classifies all contenders into Focus now, Schedule next, Backlog, and Reconsider later (never discards them) and applies results to the roadmap.
- **My Roadmap** — Immediate, This week, This month, Next three months, and Long-term lanes with drag-and-drop, keyboard-accessible reorder buttons, horizon selects, progress sliders, and goal CRUD.
- **Reminders** — natural-language parser supporting “in two days”, tomorrow, weekdays, times, and priority keywords; preview-before-save, snooze, browser notifications, and in-app alerts.
- **Memory Search** — date- and concept-aware retrieval grouped by date with links to original transcripts; refuses to invent history when no matching record exists.
- **Insights & Reviews** — weekly/monthly charts, repeated-delay detection, ideas, commitments, next-priority recommendations, and Markdown export.
- **PWA** — web app manifest, icons, network-first service worker, and installable standalone shell.

## Run locally

```bash
npm install
npm run dev      # development server on port 3000
npm run build    # type-check + production build into dist/
npm run preview  # preview production build
```

## Supabase setup (optional)

The app starts with a clean, private workspace — no preloaded personal profile, sample journal history, or seeded tasks. All edits persist in browser `localStorage` (and audio clips in IndexedDB) without requiring credentials.

To enable Supabase Auth and persistent cloud storage:

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the SQL Editor. It creates journal, task, reminder, roadmap, chat, settings, and priority-decision tables with composite `(user_id, id)` keys, Row Level Security policies, optional `pgvector` embedding support, and a private `voice-notes` storage bucket with per-user policies.
3. Copy `.env.example` to `.env` and fill in:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Restart the dev server. Open the account dialog from the sidebar to sign in or create an account, then use **Settings → Supabase auth & cloud sync** to push or pull workspace records.

## Modular architecture

- `src/services/aiService.ts` — isolated extraction, reminder parsing, grounded Q&A, memory retrieval, and priority classification functions. Replace the local implementations with LLM/STT backend calls without changing views.
- `src/services/whisperService.ts` and `src/services/whisperWorker.ts` — on-device Whisper transcription pipeline and progress handling.
- `src/services/speechService.ts` — spoken assistant reply synthesis adapter.
- `src/services/storageService.ts` — localStorage repository plus Supabase auth and cloud sync methods.
- `src/store/PathCheckContext.tsx` — application state, cross-module task/entry linkage, toasts, and auth state.
- `src/types/index.ts` — shared domain types.

> On first transcription the browser downloads the quantized Whisper base model (~80 MB) from Hugging Face and caches it in browser Cache Storage. If external downloads are blocked, audio recording and manual transcript entry still work, and you can retry once online. Audio clips persist locally in IndexedDB; upload to the Supabase `voice-notes` bucket for cross-device playback.

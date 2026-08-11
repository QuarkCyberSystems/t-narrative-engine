import { useEffect, useState } from 'react'
import { useProjectStore, type MainView } from './store/projectStore'
import { StoryView } from './views/StoryView'
import { CharactersView } from './views/CharactersView'
import { VoicesView } from './views/VoicesView'
import { EvidenceView } from './views/EvidenceView'
import { StateView } from './views/StateView'
import { PlayView } from './views/PlayView'
import { SearchPalette } from './views/SearchPalette'
import { ValidationPanel } from './views/ValidationPanel'
import { ExportMenu } from './views/ExportMenu'
import { ProjectMenu } from './views/ProjectMenu'

const NAV: { view: MainView; label: string }[] = [
  { view: 'story', label: 'Story' },
  { view: 'characters', label: 'Characters' },
  { view: 'voices', label: 'Voices' },
  { view: 'evidence', label: 'Evidence' },
  { view: 'state', label: 'World State' },
  { view: 'play', label: 'Play' },
]

function SaveIndicator() {
  const saveState = useProjectStore((s) => s.saveState)
  const saveError = useProjectStore((s) => s.saveError)
  const label = {
    loading: 'Loading…',
    idle: '',
    dirty: 'Editing…',
    saving: 'Saving…',
    saved: 'Saved',
    error: 'Save failed — retrying',
    conflict: 'Conflict!',
  }[saveState]
  if (!label) return null
  const tone =
    saveState === 'error' || saveState === 'conflict' ? 'text-red-400' : 'text-zinc-600'
  return (
    <span className={`text-xs ${tone}`} title={saveError ?? undefined}>
      {label}
    </span>
  )
}

function ConflictBanner() {
  const saveState = useProjectStore((s) => s.saveState)
  const load = useProjectStore((s) => s.load)
  if (saveState !== 'conflict') return null
  return (
    <div className="flex items-center justify-between gap-4 border-b border-red-900 bg-red-950/60 px-4 py-2 text-sm text-red-200">
      <span>
        The project changed on disk since this window loaded it (another window, or a cloud-sync
        update). Saving is paused so nothing gets overwritten.
      </span>
      <button className="btn shrink-0" onClick={() => void load()}>
        Reload from disk
      </button>
    </div>
  )
}

export default function App() {
  const project = useProjectStore((s) => s.project)
  const view = useProjectStore((s) => s.view)
  const setView = useProjectStore((s) => s.setView)
  const load = useProjectStore((s) => s.load)
  const flushNow = useProjectStore((s) => s.flushNow)
  const [searchOpen, setSearchOpen] = useState(false)
  const [validateOpen, setValidateOpen] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    load().catch((err) => setLoadError(err instanceof Error ? err.message : String(err)))
  }, [load])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key === 'k') {
        e.preventDefault()
        setSearchOpen((v) => !v)
      }
      if (mod && e.key === 's') {
        e.preventDefault()
        void flushNow()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [flushNow])

  if (loadError) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="max-w-md text-center">
          <p className="text-lg text-zinc-300">Could not load the project.</p>
          <p className="mt-2 text-sm text-zinc-500">{loadError}</p>
          <p className="mt-2 text-sm text-zinc-600">
            Is the file server running? Start everything with <code>npm run dev</code>.
          </p>
        </div>
      </div>
    )
  }

  if (!project) {
    return (
      <div className="flex h-full items-center justify-center text-zinc-600">Loading project…</div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-zinc-900 px-4">
        <h1 className="shrink-0 text-sm font-semibold tracking-[0.2em] text-zinc-300 uppercase">
          T Narrative Engine
        </h1>
        <ProjectMenu />
        <SaveIndicator />
        <div className="flex-1" />
        <button className="btn btn-ghost text-zinc-500" onClick={() => setSearchOpen(true)}>
          Search <kbd className="rounded border border-zinc-800 px-1 text-[10px]">⌘K</kbd>
        </button>
        <button className="btn btn-ghost text-zinc-500" onClick={() => setValidateOpen(true)}>
          Validate
        </button>
        <ExportMenu />
      </header>

      <ConflictBanner />

      <div className="flex min-h-0 flex-1">
        <nav className="flex w-40 shrink-0 flex-col gap-0.5 border-r border-zinc-900 p-2">
          {NAV.map((item) => (
            <button
              key={item.view}
              onClick={() => setView(item.view)}
              className={`cursor-pointer rounded px-3 py-1.5 text-left text-sm ${
                view === item.view
                  ? 'bg-zinc-900 text-zinc-100'
                  : 'text-zinc-500 hover:bg-zinc-900/50 hover:text-zinc-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <main className="min-h-0 min-w-0 flex-1">
          {view === 'story' && <StoryView />}
          {view === 'characters' && <CharactersView />}
          {view === 'voices' && <VoicesView />}
          {view === 'evidence' && <EvidenceView />}
          {view === 'state' && <StateView />}
          {view === 'play' && <PlayView />}
        </main>
      </div>

      {searchOpen && <SearchPalette onClose={() => setSearchOpen(false)} />}
      {validateOpen && <ValidationPanel onClose={() => setValidateOpen(false)} />}
    </div>
  )
}

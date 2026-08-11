import { useEffect, useState } from 'react'
import { fetchProjects, type ProjectListing } from '../api'
import { useProject, useProjectStore } from '../store/projectStore'

/**
 * Header project controls: the project title is editable in place (rename),
 * and the ▾ menu lists all projects on disk, switches between them, and
 * creates new ones (stored under ./projects/<slug>/).
 */
export function ProjectMenu() {
  const project = useProject()
  const update = useProjectStore((s) => s.update)
  const switchProject = useProjectStore((s) => s.switchProject)
  const createNewProject = useProjectStore((s) => s.createNewProject)

  const [open, setOpen] = useState(false)
  const [projects, setProjects] = useState<ProjectListing[]>([])
  const [newTitle, setNewTitle] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) fetchProjects().then(setProjects).catch(() => setProjects([]))
  }, [open])

  async function onSwitch(id: string) {
    setBusy(true)
    try {
      await switchProject(id)
      setOpen(false)
    } catch (err) {
      alert(`Could not switch project: ${err instanceof Error ? err.message : err}`)
    } finally {
      setBusy(false)
    }
  }

  async function onCreate() {
    const title = newTitle.trim()
    if (!title) return
    setBusy(true)
    try {
      await createNewProject(title)
      setNewTitle('')
      setOpen(false)
    } catch (err) {
      alert(`Could not create project: ${err instanceof Error ? err.message : err}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative flex items-center gap-1">
      {/* Rename: the title is simply editable */}
      <input
        className="w-56 border-none bg-transparent text-sm text-zinc-400 placeholder:text-zinc-700 hover:text-zinc-200 focus:text-zinc-100 focus:outline-none"
        value={project.meta.title}
        title="Project title — click to rename"
        onChange={(e) =>
          update(['meta'], (draft) => {
            draft.meta.title = e.target.value
          })
        }
      />
      <button
        className="btn btn-ghost px-1.5 py-0.5 text-xs text-zinc-500"
        title="Switch or create projects"
        onClick={() => setOpen(!open)}
      >
        ▾
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute top-full left-0 z-40 mt-1 w-72 rounded border border-zinc-800 bg-zinc-950 py-1 shadow-2xl">
            <div className="px-3 py-1.5 text-[10px] font-bold tracking-widest text-zinc-600 uppercase">
              Projects
            </div>
            {projects.map((p) => (
              <button
                key={p.id}
                className="flex w-full cursor-pointer items-baseline gap-2 px-3 py-1.5 text-left hover:bg-zinc-900 disabled:opacity-50"
                disabled={busy || p.current}
                onClick={() => void onSwitch(p.id)}
              >
                <span className={`text-sm ${p.current ? 'text-zinc-100' : 'text-zinc-300'}`}>
                  {p.current ? '● ' : ''}
                  {p.title}
                </span>
                <span className="truncate text-xs text-zinc-600">{p.name}</span>
              </button>
            ))}
            {projects.length === 0 && (
              <p className="px-3 py-1.5 text-xs text-zinc-600">No projects found.</p>
            )}
            <div className="mt-1 flex items-center gap-1.5 border-t border-zinc-900 px-3 py-2">
              <input
                className="input px-2 py-1 text-xs"
                placeholder="New project title…"
                value={newTitle}
                disabled={busy}
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void onCreate()}
              />
              <button className="btn px-2 py-1 text-xs" disabled={busy || !newTitle.trim()} onClick={() => void onCreate()}>
                Create
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

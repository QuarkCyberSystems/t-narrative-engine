import { useRef, useState } from 'react'
import { exportProjectJson, exportRuntimeJson, importProjectJson } from '../engine/serialize'
import { slugify } from '../engine/factories'
import { useProject, useProjectStore } from '../store/projectStore'

function download(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function ExportMenu() {
  const project = useProject()
  const replaceProject = useProjectStore((s) => s.replaceProject)
  const [open, setOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const base = slugify(project.meta.title) || 'project'

  async function onImportFile(file: File | null) {
    if (!file) return
    try {
      const imported = importProjectJson(await file.text())
      const ok = confirm(
        `Replace the current project with “${imported.meta.title}” (${imported.scenes.length} scenes)? ` +
          'The current project will be overwritten on disk (a backup snapshot is kept in story/.backups).',
      )
      if (ok) replaceProject(imported)
    } catch (err) {
      alert(`Import failed: ${err instanceof Error ? err.message : err}`)
    } finally {
      if (fileRef.current) fileRef.current.value = ''
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <button className="btn btn-ghost text-zinc-500" onClick={() => setOpen(!open)}>
        Export ▾
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-1 w-64 rounded border border-zinc-800 bg-zinc-950 py-1 shadow-2xl">
            <MenuItem
              label="Export project (JSON)"
              hint="Everything, including writer notes."
              onClick={() => {
                download(`${base}.json`, exportProjectJson(project))
                setOpen(false)
              }}
            />
            <MenuItem
              label="Export runtime narrative"
              hint="Stripped for a game engine — no notes or editor data."
              onClick={() => {
                download(`${base}-runtime.json`, exportRuntimeJson(project))
                setOpen(false)
              }}
            />
            <div className="my-1 border-t border-zinc-900" />
            <MenuItem
              label="Import project…"
              hint="Replace this project from an exported JSON file."
              onClick={() => fileRef.current?.click()}
            />
          </div>
        </>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => void onImportFile(e.target.files?.[0] ?? null)}
      />
    </div>
  )
}

function MenuItem(props: { label: string; hint: string; onClick: () => void }) {
  return (
    <button
      className="block w-full cursor-pointer px-3 py-2 text-left hover:bg-zinc-900"
      onClick={props.onClick}
    >
      <div className="text-sm text-zinc-200">{props.label}</div>
      <div className="text-xs text-zinc-600">{props.hint}</div>
    </button>
  )
}

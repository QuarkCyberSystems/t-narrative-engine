import { create } from 'zustand'
import { produce } from 'immer'
import type { Project } from '../engine/types'
import { assembleProject, projectFilePath, splitProject } from '../engine/serialize'
import { now } from '../engine/factories'
import {
  createProjectOnServer,
  fetchProject,
  saveBatch,
  selectProjectOnServer,
  StaleSaveError,
} from '../api'

export type SaveState = 'loading' | 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict'

export type MainView = 'story' | 'characters' | 'voices' | 'evidence' | 'state' | 'play'

/**
 * Dirty-tracking keys map 1:1 to on-disk files:
 *   'meta' | 'variables' | 'assets' | 'scene:<id>' | 'character:<id>' | ...
 */
type DirtyKey = string

function keyToPath(key: DirtyKey): string {
  if (key === 'meta') return 'project.json'
  if (key === 'variables') return 'variables.json'
  if (key === 'assets') return 'assets.json'
  const [kind, id] = key.split(':') as [string, string]
  return projectFilePath(kind as never, id)
}

function dataForKey(project: Project, key: DirtyKey): unknown {
  if (key === 'meta') return project.meta
  if (key === 'variables') return project.variables
  if (key === 'assets') return project.assets
  const [kind, id] = key.split(':') as [string, string]
  switch (kind) {
    case 'scene':
      return project.scenes.find((x) => x.id === id)
    case 'character':
      return project.characters.find((x) => x.id === id)
    case 'voice':
      return project.voices.find((x) => x.id === id)
    case 'evidence':
      return project.evidence.find((x) => x.id === id)
    case 'card':
      return project.cards.find((x) => x.id === id)
    case 'profile':
      return project.profiles.find((x) => x.id === id)
    default:
      return undefined
  }
}

interface ProjectStore {
  project: Project | null
  rev: number
  saveState: SaveState
  saveError: string | null

  // UI state
  view: MainView
  selectedSceneId: string | null
  selectedNodeId: string | null
  selectedConnectionId: string | null
  /** A selected line inside a beat — drives the Context Inspector. */
  selectedContentId: string | null
  selectContent: (nodeId: string, contentId: string | null) => void
  /** Evidence opened in the Inspector (overrides other selection display). */
  inspectorEvidenceId: string | null
  openEvidence: (evidenceId: string | null) => void
  /** Set by "Play from here" — consumed by the Play view. */
  playFrom: { sceneId: string; nodeId: string } | null
  setPlayFrom: (playFrom: { sceneId: string; nodeId: string } | null) => void

  load: () => Promise<void>
  /** Flush pending edits, switch the server's active project, reload. */
  switchProject: (id: string) => Promise<void>
  /** Create a new empty project on the server and switch to it. */
  createNewProject: (title: string) => Promise<void>
  /**
   * The single mutation entry point: apply an immer recipe to the project and
   * declare which files it touched. Everything else (updatedAt, autosave
   * scheduling) happens here.
   */
  update: (dirtyKeys: DirtyKey[], recipe: (draft: Project) => void) => void
  /** Like update, but also deletes files (entity removal). */
  updateWithDeletes: (
    dirtyKeys: DirtyKey[],
    deleteKeys: DirtyKey[],
    recipe: (draft: Project) => void,
  ) => void
  /** Replace the whole project (import). Rewrites every file. */
  replaceProject: (project: Project) => void
  flushNow: () => Promise<void>

  setView: (view: MainView) => void
  selectScene: (sceneId: string | null) => void
  selectNode: (nodeId: string | null) => void
  selectConnection: (connectionId: string | null) => void
}

const dirty = new Set<DirtyKey>()
const deleted = new Set<DirtyKey>()
let saveTimer: ReturnType<typeof setTimeout> | null = null
let saving = false

export const useProjectStore = create<ProjectStore>((set, get) => {
  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void flush(), 800)
    set({ saveState: 'dirty' })
  }

  async function flush() {
    const { project, rev, saveState } = get()
    if (!project || saving || saveState === 'conflict') return
    if (dirty.size === 0 && deleted.size === 0) return

    saving = true
    set({ saveState: 'saving' })
    const writeKeys = [...dirty]
    const deleteKeys = [...deleted]
    dirty.clear()
    deleted.clear()

    try {
      const writes = writeKeys
        .map((key) => ({ path: keyToPath(key), data: dataForKey(project, key) }))
        .filter((w) => w.data !== undefined)
      const newRev = await saveBatch({ rev, writes, deletes: deleteKeys.map(keyToPath) })
      set({ rev: newRev, saveState: dirty.size > 0 ? 'dirty' : 'saved', saveError: null })
      if (dirty.size > 0 || deleted.size > 0) scheduleSave()
    } catch (err) {
      // Put the keys back so nothing is lost; surface the failure.
      for (const k of writeKeys) dirty.add(k)
      for (const k of deleteKeys) deleted.add(k)
      if (err instanceof StaleSaveError) {
        set({ saveState: 'conflict', saveError: err.message })
      } else {
        set({ saveState: 'error', saveError: err instanceof Error ? err.message : String(err) })
        if (saveTimer) clearTimeout(saveTimer)
        saveTimer = setTimeout(() => void flush(), 5000) // retry
      }
    } finally {
      saving = false
    }
  }

  return {
    project: null,
    rev: 0,
    saveState: 'loading',
    saveError: null,

    view: 'story',
    selectedSceneId: null,
    selectedNodeId: null,
    selectedConnectionId: null,
    selectedContentId: null,
    inspectorEvidenceId: null,
    playFrom: null,
    setPlayFrom: (playFrom) => set({ playFrom }),

    load: async () => {
      // Dirty keys reference the previously loaded project's entities —
      // never carry them across a (re)load.
      dirty.clear()
      deleted.clear()
      if (saveTimer) clearTimeout(saveTimer)
      const { rev, files } = await fetchProject()
      const project = assembleProject(files)
      set({
        project,
        rev,
        saveState: 'idle',
        selectedSceneId: project.scenes[0]?.id ?? null,
        selectedNodeId: null,
        selectedConnectionId: null,
        selectedContentId: null,
      })
    },

    switchProject: async (id) => {
      await get().flushNow()
      await selectProjectOnServer(id)
      await get().load()
    },

    createNewProject: async (title) => {
      await get().flushNow()
      await createProjectOnServer(title)
      await get().load()
    },

    update: (dirtyKeys, recipe) => {
      get().updateWithDeletes(dirtyKeys, [], recipe)
    },

    updateWithDeletes: (dirtyKeys, deleteKeys, recipe) => {
      const { project } = get()
      if (!project) return
      const next = produce(project, (draft) => {
        recipe(draft)
        draft.meta.updatedAt = now()
        // Stamp updatedAt on any scene being written.
        for (const key of dirtyKeys) {
          if (key.startsWith('scene:')) {
            const scene = draft.scenes.find((s) => s.id === key.slice('scene:'.length))
            if (scene) scene.updatedAt = now()
          }
        }
      })
      for (const key of dirtyKeys) dirty.add(key)
      dirty.add('meta')
      for (const key of deleteKeys) {
        deleted.add(key)
        dirty.delete(key)
      }
      set({ project: next })
      scheduleSave()
    },

    replaceProject: (project) => {
      const { project: old } = get()
      // Delete files for entities that no longer exist, then rewrite everything.
      if (old) {
        const oldFiles = Object.keys(splitProject(old))
        const newFiles = new Set(Object.keys(splitProject(project)))
        for (const f of oldFiles) {
          if (!newFiles.has(f)) deleted.add(fileKeyFromPath(f))
        }
      }
      for (const f of Object.keys(splitProject(project))) dirty.add(fileKeyFromPath(f))
      set({
        project,
        selectedSceneId: project.scenes[0]?.id ?? null,
        selectedNodeId: null,
        selectedConnectionId: null,
      })
      scheduleSave()
    },

    flushNow: async () => {
      if (saveTimer) clearTimeout(saveTimer)
      await flush()
    },

    setView: (view) => set({ view }),
    selectScene: (sceneId) =>
      set({
        selectedSceneId: sceneId,
        selectedNodeId: null,
        selectedConnectionId: null,
        selectedContentId: null,
        inspectorEvidenceId: null,
      }),
    selectNode: (nodeId) =>
      set({
        selectedNodeId: nodeId,
        selectedConnectionId: null,
        selectedContentId: null,
        inspectorEvidenceId: null,
      }),
    selectConnection: (connectionId) =>
      set({
        selectedConnectionId: connectionId,
        selectedNodeId: null,
        selectedContentId: null,
        inspectorEvidenceId: null,
      }),
    selectContent: (nodeId, contentId) =>
      set({
        selectedNodeId: nodeId,
        selectedContentId: contentId,
        selectedConnectionId: null,
        inspectorEvidenceId: null,
      }),
    openEvidence: (evidenceId) => set({ inspectorEvidenceId: evidenceId }),
  }
})

function fileKeyFromPath(path: string): DirtyKey {
  if (path === 'project.json') return 'meta'
  if (path === 'variables.json') return 'variables'
  if (path === 'assets.json') return 'assets'
  const m = path.match(/^(scenes|characters|voices|evidence|cards|profiles)\/(.+)\.json$/)
  if (!m) return path
  const kind = { scenes: 'scene', characters: 'character', voices: 'voice', evidence: 'evidence', cards: 'card', profiles: 'profile' }[m[1] as string]
  return `${kind}:${m[2]}`
}

/** Convenience hook: the loaded project (views render only after load). */
export function useProject(): Project {
  const project = useProjectStore((s) => s.project)
  if (!project) throw new Error('Project not loaded yet')
  return project
}

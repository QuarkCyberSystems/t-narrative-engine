import type { AssetMeta } from './engine/types'
import type { FileMap } from './engine/serialize'

export interface SaveBatch {
  rev: number
  writes: { path: string; data: unknown }[]
  deletes: string[]
}

export class StaleSaveError extends Error {
  serverRev: number
  constructor(serverRev: number) {
    super('The project changed on disk since it was loaded (another window or a sync update).')
    this.serverRev = serverRev
  }
}

export async function fetchProject(): Promise<{ rev: number; files: FileMap }> {
  const res = await fetch('/api/project')
  if (!res.ok) throw new Error(`Failed to load project: ${res.status}`)
  return res.json()
}

export async function saveBatch(batch: SaveBatch): Promise<number> {
  const res = await fetch('/api/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(batch),
  })
  if (res.status === 409) {
    const body = (await res.json()) as { serverRev: number }
    throw new StaleSaveError(body.serverRev)
  }
  if (!res.ok) throw new Error(`Save failed: ${res.status}`)
  const body = (await res.json()) as { rev: number }
  return body.rev
}

export async function uploadAsset(file: File): Promise<AssetMeta> {
  const res = await fetch(`/api/assets?name=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    body: file,
  })
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`)
  return res.json()
}

export function assetUrl(filename: string): string {
  return `/assets/${encodeURIComponent(filename)}`
}

export interface ProjectListing {
  id: string
  name: string
  title: string
  current: boolean
}

export async function fetchProjects(): Promise<ProjectListing[]> {
  const res = await fetch('/api/projects')
  if (!res.ok) throw new Error(`Failed to list projects: ${res.status}`)
  const body = (await res.json()) as { projects: ProjectListing[] }
  return body.projects
}

export async function selectProjectOnServer(id: string): Promise<void> {
  const res = await fetch('/api/projects/select', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  })
  if (!res.ok) throw new Error(`Failed to switch project: ${res.status}`)
}

export async function createProjectOnServer(title: string): Promise<void> {
  const res = await fetch('/api/projects/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  })
  if (!res.ok) throw new Error(`Failed to create project: ${res.status}`)
}

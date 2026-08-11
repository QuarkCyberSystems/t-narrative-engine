import type { Project, Scene } from './types'
import { createProject } from './factories'

/**
 * On disk, a project is a folder of small JSON files (one per scene/character/
 * evidence/…). In memory and in exports it is one assembled Project object.
 * This module converts between the two shapes and produces the two export
 * formats required by the spec.
 */

export type FileMap = Record<string, unknown>

export const CURRENT_SCHEMA_VERSION = 1

export function projectFilePath(
  kind: 'scene' | 'character' | 'voice' | 'evidence' | 'card' | 'profile',
  id: string,
): string {
  const dir = {
    scene: 'scenes',
    character: 'characters',
    voice: 'voices',
    evidence: 'evidence',
    card: 'cards',
    profile: 'profiles',
  }[kind]
  return `${dir}/${id}.json`
}

/** Split an assembled project into its on-disk file map. */
export function splitProject(project: Project): FileMap {
  const files: FileMap = {
    'project.json': project.meta,
    'variables.json': project.variables,
    'assets.json': project.assets,
  }
  for (const s of project.scenes) files[projectFilePath('scene', s.id)] = s
  for (const c of project.characters) files[projectFilePath('character', c.id)] = c
  for (const v of project.voices) files[projectFilePath('voice', v.id)] = v
  for (const e of project.evidence) files[projectFilePath('evidence', e.id)] = e
  for (const k of project.cards) files[projectFilePath('card', k.id)] = k
  for (const p of project.profiles) files[projectFilePath('profile', p.id)] = p
  return files
}

/** Assemble a project from a file map (as returned by the server). Unknown
 *  files are ignored; missing sections default to empty. */
export function assembleProject(files: FileMap): Project {
  const project = createProject('Untitled')
  const meta = files['project.json']
  if (meta && typeof meta === 'object') project.meta = { ...project.meta, ...(meta as object) }
  if (Array.isArray(files['variables.json'])) project.variables = files['variables.json'] as never
  if (Array.isArray(files['assets.json'])) project.assets = files['assets.json'] as never

  for (const [path, data] of Object.entries(files)) {
    const m = path.match(/^(scenes|characters|voices|evidence|cards|profiles)\//)
    if (!m || !data || typeof data !== 'object') continue
    switch (m[1]) {
      case 'scenes': {
        const scene = data as Scene
        scene.nodes ??= []
        scene.connections ??= []
        project.scenes.push(scene)
        break
      }
      case 'characters':
        project.characters.push(data as never)
        break
      case 'voices':
        project.voices.push(data as never)
        break
      case 'evidence':
        project.evidence.push(data as never)
        break
      case 'cards':
        project.cards.push(data as never)
        break
      case 'profiles':
        project.profiles.push(data as never)
        break
    }
  }

  // Stable ordering so the UI doesn't reshuffle between loads.
  project.scenes.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return migrateProject(project)
}

/** Placeholder for future on-disk format migrations, keyed by schemaVersion. */
export function migrateProject(project: Project): Project {
  // schemaVersion 1 is current; add stepwise migrations here as it grows.
  project.meta.schemaVersion = CURRENT_SCHEMA_VERSION
  return project
}

// ---------------------------------------------------------------------------
// Full project export / import (single JSON document)
// ---------------------------------------------------------------------------

export function exportProjectJson(project: Project): string {
  return JSON.stringify(project, null, 2)
}

export function importProjectJson(json: string): Project {
  const raw = JSON.parse(json) as Partial<Project>
  if (!raw || typeof raw !== 'object' || !raw.meta || !Array.isArray(raw.scenes)) {
    throw new Error('Not a valid T Narrative Engine project file.')
  }
  const base = createProject(raw.meta.title ?? 'Imported project')
  const project: Project = {
    meta: { ...base.meta, ...raw.meta },
    variables: raw.variables ?? [],
    characters: raw.characters ?? [],
    voices: raw.voices ?? [],
    evidence: raw.evidence ?? [],
    cards: raw.cards ?? [],
    scenes: (raw.scenes ?? []).map((s) => ({ ...s, nodes: s.nodes ?? [], connections: s.connections ?? [] })),
    profiles: raw.profiles ?? [],
    assets: raw.assets ?? [],
  }
  return migrateProject(project)
}

// ---------------------------------------------------------------------------
// Runtime export — the stripped narrative a game engine consumes
// ---------------------------------------------------------------------------

/** Remove authoring-only data (writer notes, research notes, editor
 *  coordinates) while preserving all ids, narrative, conditions and effects. */
export function exportRuntimeJson(project: Project): string {
  const runtime = {
    project: {
      id: project.meta.id,
      title: project.meta.title,
      version: project.meta.version,
      format: 't-narrative-runtime',
    },
    variables: project.variables.map(({ description: _d, ...v }) => v),
    characters: project.characters.map((c) => ({
      id: c.id,
      name: c.name,
      role: c.role,
      shortDescription: c.shortDescription,
      speakingStyle: c.speakingStyle,
      tags: c.tags,
    })),
    voices: project.voices.map((v) => ({
      id: v.id,
      name: v.name,
      shortDescription: v.shortDescription,
      associatedVariableId: v.associatedVariableId,
    })),
    evidence: project.evidence.map((e) => ({
      id: e.id,
      title: e.title,
      evidenceType: e.evidenceType,
      description: e.description,
      discoverySceneId: e.discoverySceneId,
      status: e.status,
      interpretations: e.interpretations.map(({ notes: _n, ...i }) => i),
      tags: e.tags,
      imageIds: e.imageIds,
    })),
    cards: project.cards.map(({ notes: _n, ...c }) => c),
    scenes: project.scenes.map((s) => ({
      id: s.id,
      title: s.title,
      slug: s.slug,
      location: s.location,
      summary: s.summary,
      situation: s.situation,
      playerObjective: s.playerObjective,
      entryNodeId: s.entryNodeId,
      tags: s.tags,
      imageIds: s.imageIds,
    })),
    nodes: project.scenes.flatMap((s) =>
      s.nodes.map((n) => ({
        id: n.id,
        sceneId: n.sceneId,
        type: n.type,
        title: n.title,
        body: n.body,
        speakerType: n.speakerType,
        speakerId: n.speakerId,
        conditionMode: n.conditionMode,
        conditions: n.conditions,
        effects: n.effects,
        check: n.check,
        jumpToSceneId: n.jumpToSceneId,
        imageIds: n.imageIds,
        tags: n.tags,
      })),
    ),
    connections: project.scenes.flatMap((s) => s.connections),
    assets: project.assets,
  }
  return JSON.stringify(runtime, null, 2)
}

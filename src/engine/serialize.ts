import type { BeatContentItem, NarrativeNode, Project, Scene } from './types'
import { createEpistemicState, createProject } from './factories'

/**
 * On disk, a project is a folder of small JSON files (one per scene/character/
 * evidence/…). In memory and in exports it is one assembled Project object.
 * This module converts between the two shapes and produces the two export
 * formats required by the spec.
 */

export type FileMap = Record<string, unknown>

export const CURRENT_SCHEMA_VERSION = 2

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

/** Fill in fields introduced after a file was written, so older JSON never
 *  crashes newer code. Runs on every load, regardless of schemaVersion. */
function normalizeProject(project: Project): Project {
  for (const scene of project.scenes) {
    scene.dramaticQuestion ??= ''
    scene.sceneSecret ??= ''
    scene.epistemic ??= createEpistemicState()
    for (const key of Object.keys(createEpistemicState()) as (keyof Scene['epistemic'])[]) {
      scene.epistemic[key] ??= [] as never
    }
    for (const node of scene.nodes) {
      node.content ??= []
      node.imageIds ??= []
    }
    for (const conn of scene.connections) {
      conn.effects ??= []
    }
  }
  for (const asset of project.assets) {
    asset.category ??= 'mood'
    asset.caption ??= ''
    asset.source ??= ''
    asset.url ??= ''
    asset.notes ??= ''
  }
  for (const character of project.characters) {
    character.knowledge ??= []
    for (const entry of character.knowledge) {
      entry.evidenceIds ??= []
      entry.initiallyKnown ??= false
      entry.sourceNote ??= ''
      entry.notes ??= ''
    }
  }
  return project
}

/**
 * v1 → v2: collapse linear chains of standalone content nodes (description /
 * dialogue / thought) into beat nodes. Content, conditions and effects are
 * preserved as beat content items; connections are rewired; nothing is
 * deleted. Structural nodes (choice, check, outcome, jump) are untouched.
 */
function migrateV1ToBeats(project: Project): Project {
  const CONTENT_TYPES = new Set(['description', 'dialogue', 'thought'])

  for (const scene of project.scenes) {
    const nodeById = new Map(scene.nodes.map((n) => [n.id, n]))
    const outgoing = new Map<string, typeof scene.connections>()
    const incoming = new Map<string, typeof scene.connections>()
    for (const c of scene.connections) {
      outgoing.set(c.sourceNodeId, [...(outgoing.get(c.sourceNodeId) ?? []), c])
      incoming.set(c.targetNodeId, [...(incoming.get(c.targetNodeId) ?? []), c])
    }

    // A plain link is an unlabeled, unconditioned, untagged connection — the
    // only kind that can be safely absorbed into a beat.
    const isPlainLink = (c: (typeof scene.connections)[number]) =>
      !c.label && c.conditions.length === 0 && c.checkResult === null

    // A node can continue a chain if it's a content node with at most one
    // incoming and at most one outgoing connection.
    const chainable = (n: NarrativeNode | undefined): n is NarrativeNode =>
      !!n &&
      CONTENT_TYPES.has(n.type) &&
      (incoming.get(n.id) ?? []).length <= 1 &&
      (outgoing.get(n.id) ?? []).length <= 1

    const consumed = new Set<string>()
    const chains: NarrativeNode[][] = []

    for (const node of scene.nodes) {
      if (consumed.has(node.id) || !chainable(node)) continue
      // Only start a chain at its head: no chainable predecessor via plain link.
      const pred = (incoming.get(node.id) ?? [])[0]
      if (pred && isPlainLink(pred) && chainable(nodeById.get(pred.sourceNodeId))) continue

      const chain: NarrativeNode[] = [node]
      consumed.add(node.id)
      let current = node
      for (;;) {
        const out = (outgoing.get(current.id) ?? [])[0]
        if (!out || !isPlainLink(out)) break
        const next = nodeById.get(out.targetNodeId)
        if (!chainable(next) || consumed.has(next.id)) break
        chain.push(next)
        consumed.add(next.id)
        current = next
      }
      chains.push(chain)
    }

    for (const chain of chains) {
      const head = chain[0]!
      const beat: NarrativeNode = {
        // Reuse the chain head's id: connections and entryNodeId that pointed
        // at the head keep working, and the migration is deterministic across
        // repeated loads of an unsaved project.
        id: head.id,
        sceneId: scene.id,
        type: 'beat',
        title: head.title || firstWords(head.body),
        body: '',
        speakerType: 'none',
        speakerId: null,
        conditionMode: 'all',
        conditions: [],
        effects: [],
        check: null,
        jumpToSceneId: null,
        content: chain.map(
          (n): BeatContentItem => ({
            id: n.id, // keep the node id so nothing external dangles
            type: n.type as BeatContentItem['type'],
            speakerId: n.speakerId,
            body: n.body,
            conditionMode: n.conditionMode,
            conditions: n.conditions,
            effects: n.effects,
            notes: n.notes,
          }),
        ),
        imageIds: chain.flatMap((n) => n.imageIds),
        tags: [...new Set(chain.flatMap((n) => n.tags))],
        notes: '',
        x: head.x,
        y: head.y,
        createdAt: head.createdAt,
        updatedAt: head.updatedAt,
      }

      const chainIds = new Set(chain.map((n) => n.id))
      scene.nodes = scene.nodes.filter((n) => !chainIds.has(n.id))
      scene.nodes.push(beat)
      // Drop internal links; re-point external connections at the beat. The
      // beat keeps the head's id, so incoming connections already match.
      scene.connections = scene.connections.filter(
        (c) => !(chainIds.has(c.sourceNodeId) && chainIds.has(c.targetNodeId)),
      )
      for (const c of scene.connections) {
        if (chainIds.has(c.sourceNodeId)) c.sourceNodeId = beat.id
      }
      if (scene.entryNodeId && chainIds.has(scene.entryNodeId)) scene.entryNodeId = beat.id
    }
  }
  return project
}

function firstWords(text: string): string {
  const words = text.trim().split(/\s+/).slice(0, 5).join(' ')
  return words.length > 0 ? words : 'Beat'
}

/** Stepwise on-disk format migrations, keyed by schemaVersion. */
export function migrateProject(project: Project): Project {
  normalizeProject(project)
  if (project.meta.schemaVersion < 2) migrateV1ToBeats(project)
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
      knowledge: c.knowledge.map(({ notes: _n, sourceNote: _s, ...k }) => k),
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
        content: n.content.map(({ notes: _n, ...item }) => item),
        imageIds: n.imageIds,
        tags: n.tags,
      })),
    ),
    connections: project.scenes.flatMap((s) => s.connections),
    assets: project.assets,
  }
  return JSON.stringify(runtime, null, 2)
}

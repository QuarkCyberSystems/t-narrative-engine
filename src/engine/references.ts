import type { Condition, Effect, EntityId, Project } from './types'

export type RefKind = 'variable' | 'evidence' | 'card' | 'character' | 'voice' | 'scene' | 'asset'

export interface Reference {
  /** Where the reference lives, for display: e.g. "Condition on node 'Stone thought' (Trimurti Chamber)". */
  description: string
  sceneId: EntityId | null
  nodeId: EntityId | null
}

function conditionRefersTo(c: Condition, kind: RefKind, id: EntityId): boolean {
  switch (kind) {
    case 'variable':
      return (c.kind === 'variable' || c.kind === 'boolean') && c.variableId === id
    case 'evidence':
      return (
        (c.kind === 'evidence' && c.evidenceId === id) ||
        (c.kind === 'characterSeenEvidence' && c.evidenceId === id)
      )
    case 'card':
      return c.kind === 'card' && c.cardId === id
    case 'scene':
      return c.kind === 'sceneVisited' && c.sceneId === id
    case 'character':
      return (
        (c.kind === 'characterKnows' || c.kind === 'characterSeenEvidence') && c.characterId === id
      )
    default:
      return false
  }
}

function effectRefersTo(e: Effect, kind: RefKind, id: EntityId): boolean {
  switch (kind) {
    case 'variable':
      return (
        (e.type === 'increment' || e.type === 'setNumber' || e.type === 'setBoolean') &&
        e.variableId === id
      )
    case 'evidence':
      return (
        (e.type === 'discoverEvidence' && e.evidenceId === id) ||
        (e.type === 'characterSeesEvidence' && e.evidenceId === id)
      )
    case 'card':
      return e.type === 'unlockCard' && e.cardId === id
    case 'character':
      return (
        (e.type === 'grantKnowledge' || e.type === 'characterSeesEvidence') && e.characterId === id
      )
    default:
      return false
  }
}

/** Find every place in the project that references an entity. Used for the
 *  deletion-safety dialog and by validation (missing-reference checks). */
export function findReferences(project: Project, kind: RefKind, id: EntityId): Reference[] {
  const refs: Reference[] = []

  for (const scene of project.scenes) {
    for (const node of scene.nodes) {
      const where = `node “${node.title || node.type}” in ${scene.title}`
      if (node.conditions.some((c) => conditionRefersTo(c, kind, id)))
        refs.push({ description: `Condition on ${where}`, sceneId: scene.id, nodeId: node.id })
      if (node.effects.some((e) => effectRefersTo(e, kind, id)))
        refs.push({ description: `Effect on ${where}`, sceneId: scene.id, nodeId: node.id })
      for (const item of node.content) {
        const lineWhere = `a ${item.type} line in beat “${node.title || 'untitled'}” (${scene.title})`
        if (item.conditions.some((c) => conditionRefersTo(c, kind, id)))
          refs.push({ description: `Condition on ${lineWhere}`, sceneId: scene.id, nodeId: node.id })
        if (item.effects.some((e) => effectRefersTo(e, kind, id)))
          refs.push({ description: `Effect on ${lineWhere}`, sceneId: scene.id, nodeId: node.id })
        if (
          (kind === 'character' && item.type === 'dialogue' && item.speakerId === id) ||
          (kind === 'voice' && item.type === 'thought' && item.speakerId === id)
        )
          refs.push({ description: `Speaker of ${lineWhere}`, sceneId: scene.id, nodeId: node.id })
      }
      if (kind === 'variable' && node.check?.variableId === id)
        refs.push({ description: `Check skill on ${where}`, sceneId: scene.id, nodeId: node.id })
      if (kind === 'scene' && node.jumpToSceneId === id)
        refs.push({ description: `Jump target of ${where}`, sceneId: scene.id, nodeId: node.id })
      if (
        (kind === 'character' && node.speakerType === 'character' && node.speakerId === id) ||
        (kind === 'voice' && node.speakerType === 'voice' && node.speakerId === id)
      )
        refs.push({ description: `Speaker of ${where}`, sceneId: scene.id, nodeId: node.id })
      if (kind === 'asset' && node.imageIds.includes(id))
        refs.push({ description: `Image on ${where}`, sceneId: scene.id, nodeId: node.id })
    }
    for (const conn of scene.connections) {
      if (conn.conditions.some((c) => conditionRefersTo(c, kind, id)))
        refs.push({
          description: `Condition on connection “${conn.label || 'unlabeled'}” in ${scene.title}`,
          sceneId: scene.id,
          nodeId: conn.sourceNodeId,
        })
      if (conn.effects.some((e) => effectRefersTo(e, kind, id)))
        refs.push({
          description: `Effect on option “${conn.label || 'unlabeled'}” in ${scene.title}`,
          sceneId: scene.id,
          nodeId: conn.sourceNodeId,
        })
    }
    if (kind === 'evidence') {
      const epistemicLists = [
        scene.epistemic.observations,
        scene.epistemic.institutionalClaims,
        scene.epistemic.playerKnowledge,
        scene.epistemic.worldTruth,
      ]
      if (
        epistemicLists.some((list) => list.some((e) => e.evidenceIds.includes(id))) ||
        scene.epistemic.characterBeliefs.some((b) => b.evidenceIds.includes(id))
      )
        refs.push({
          description: `Epistemic state of scene ${scene.title}`,
          sceneId: scene.id,
          nodeId: null,
        })
    }
    if (kind === 'character' && scene.epistemic.characterBeliefs.some((b) => b.characterId === id))
      refs.push({
        description: `Character belief in scene ${scene.title}`,
        sceneId: scene.id,
        nodeId: null,
      })
    if (kind === 'asset' && scene.imageIds.includes(id))
      refs.push({ description: `Image on scene ${scene.title}`, sceneId: scene.id, nodeId: null })
  }

  if (kind === 'variable') {
    for (const voice of project.voices) {
      if (voice.associatedVariableId === id)
        refs.push({ description: `Associated variable of voice ${voice.name}`, sceneId: null, nodeId: null })
    }
  }
  if (kind === 'evidence') {
    for (const card of project.cards) {
      if (card.evidenceId === id)
        refs.push({ description: `Source evidence of card “${card.title}”`, sceneId: null, nodeId: null })
    }
    for (const character of project.characters) {
      if (character.knowledge.some((k) => k.evidenceIds.includes(id)))
        refs.push({
          description: `Knowledge entry on character ${character.name}`,
          sceneId: null,
          nodeId: null,
        })
    }
  }
  if (kind === 'scene') {
    for (const ev of project.evidence) {
      if (ev.discoverySceneId === id)
        refs.push({ description: `Discovery scene of evidence “${ev.title}”`, sceneId: null, nodeId: null })
    }
  }
  if (kind === 'asset') {
    for (const ch of project.characters) {
      if (ch.imageIds.includes(id))
        refs.push({ description: `Image on character ${ch.name}`, sceneId: null, nodeId: null })
    }
    for (const ev of project.evidence) {
      if (ev.imageIds.includes(id))
        refs.push({ description: `Image on evidence “${ev.title}”`, sceneId: null, nodeId: null })
    }
  }
  if (kind === 'character' || kind === 'voice') {
    for (const ev of project.evidence) {
      if (ev.interpretations.some((i) => i.perspectiveId === id))
        refs.push({
          description: `Interpretation perspective on evidence “${ev.title}”`,
          sceneId: null,
          nodeId: null,
        })
    }
  }

  return refs
}

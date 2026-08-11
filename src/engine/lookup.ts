import type {
  Character,
  Connection,
  EntityId,
  Evidence,
  KnowledgeCard,
  NarrativeNode,
  Project,
  Scene,
  Variable,
  Voice,
} from './types'

/** Small lookup helpers shared across the engine. Linear scans are fine at
 *  authoring scale (hundreds of nodes); nothing here should be hot. */

export function getScene(project: Project, id: EntityId | null): Scene | undefined {
  return project.scenes.find((s) => s.id === id)
}

export function getVariable(project: Project, id: EntityId | null): Variable | undefined {
  return project.variables.find((v) => v.id === id)
}

export function getEvidence(project: Project, id: EntityId | null): Evidence | undefined {
  return project.evidence.find((e) => e.id === id)
}

export function getCard(project: Project, id: EntityId | null): KnowledgeCard | undefined {
  return project.cards.find((c) => c.id === id)
}

export function getCharacter(project: Project, id: EntityId | null): Character | undefined {
  return project.characters.find((c) => c.id === id)
}

export function getVoice(project: Project, id: EntityId | null): Voice | undefined {
  return project.voices.find((v) => v.id === id)
}

export function findNode(
  project: Project,
  nodeId: EntityId,
): { node: NarrativeNode; scene: Scene } | undefined {
  for (const scene of project.scenes) {
    const node = scene.nodes.find((n) => n.id === nodeId)
    if (node) return { node, scene }
  }
  return undefined
}

export function findConnection(
  project: Project,
  connectionId: EntityId,
): { connection: Connection; scene: Scene } | undefined {
  for (const scene of project.scenes) {
    const connection = scene.connections.find((c) => c.id === connectionId)
    if (connection) return { connection, scene }
  }
  return undefined
}

export function outgoingConnections(project: Project, nodeId: EntityId): Connection[] {
  const found = findNode(project, nodeId)
  if (!found) return []
  return found.scene.connections
    .filter((c) => c.sourceNodeId === nodeId)
    .sort((a, b) => a.priority - b.priority)
}

export function speakerName(project: Project, node: NarrativeNode): string | null {
  if (node.speakerType === 'character') return getCharacter(project, node.speakerId)?.name ?? null
  if (node.speakerType === 'voice') return getVoice(project, node.speakerId)?.name ?? null
  return null
}

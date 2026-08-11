import type {
  BeatContentItem,
  BeatContentType,
  Character,
  CharacterKnowledgeEntry,
  Connection,
  EpistemicState,
  Evidence,
  KnowledgeCard,
  NarrativeNode,
  NodeType,
  PlayProfile,
  Project,
  Scene,
  Variable,
  VariableCategory,
  VariableType,
  Voice,
} from './types'

export function uuid(): string {
  return globalThis.crypto.randomUUID()
}

export function now(): string {
  return new Date().toISOString()
}

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

export function createEpistemicState(): EpistemicState {
  return {
    observations: [],
    institutionalClaims: [],
    characterBeliefs: [],
    playerKnowledge: [],
    worldTruth: [],
  }
}

export function createScene(title: string): Scene {
  const ts = now()
  return {
    id: uuid(),
    title,
    slug: slugify(title),
    location: '',
    summary: '',
    situation: '',
    playerObjective: '',
    hiddenTruth: '',
    dramaticQuestion: '',
    sceneSecret: '',
    epistemic: createEpistemicState(),
    entryNodeId: null,
    imageIds: [],
    tags: [],
    notes: '',
    nodes: [],
    connections: [],
    createdAt: ts,
    updatedAt: ts,
  }
}

export function createNode(sceneId: string, type: NodeType, x = 0, y = 0): NarrativeNode {
  const ts = now()
  return {
    id: uuid(),
    sceneId,
    type,
    title: '',
    body: '',
    speakerType: 'none',
    speakerId: null,
    conditionMode: 'all',
    conditions: [],
    effects: [],
    check: type === 'check' ? { variableId: null, difficulty: 5 } : null,
    jumpToSceneId: null,
    content: [],
    imageIds: [],
    tags: [],
    notes: '',
    x,
    y,
    createdAt: ts,
    updatedAt: ts,
  }
}

export function createConnection(
  sceneId: string,
  sourceNodeId: string,
  targetNodeId: string,
): Connection {
  return {
    id: uuid(),
    sceneId,
    sourceNodeId,
    targetNodeId,
    label: '',
    conditionMode: 'all',
    conditions: [],
    priority: 0,
    checkResult: null,
    effects: [],
  }
}

export function createBeatContent(type: BeatContentType): BeatContentItem {
  return {
    id: uuid(),
    type,
    speakerId: null,
    body: '',
    conditionMode: 'all',
    conditions: [],
    effects: [],
    notes: '',
  }
}

export function createVariable(
  name: string,
  type: VariableType = 'number',
  category: VariableCategory = 'skill',
): Variable {
  return {
    id: uuid(),
    name,
    type,
    category,
    initial: type === 'number' ? 0 : false,
    description: '',
  }
}

export function createCharacter(name: string): Character {
  return {
    id: uuid(),
    name,
    role: '',
    shortDescription: '',
    biography: '',
    worldview: '',
    motivations: '',
    fears: '',
    secrets: '',
    speakingStyle: '',
    relationships: [],
    knowledge: [],
    imageIds: [],
    tags: [],
    notes: '',
  }
}

export function createKnowledgeEntry(text = ''): CharacterKnowledgeEntry {
  return {
    id: uuid(),
    type: 'knowledge',
    text,
    evidenceIds: [],
    initiallyKnown: false,
    sourceNote: '',
    notes: '',
  }
}

export function createVoice(name: string): Voice {
  return {
    id: uuid(),
    name,
    shortDescription: '',
    worldview: '',
    voiceFunction: '',
    personality: '',
    writingRules: '',
    forbiddenBehaviors: '',
    examples: [],
    associatedVariableId: null,
    imageIds: [],
    notes: '',
  }
}

export function createEvidence(title: string): Evidence {
  return {
    id: uuid(),
    title,
    evidenceType: '',
    description: '',
    discoverySceneId: null,
    status: 'unknown',
    historicalContext: '',
    sourceNotes: '',
    interpretations: [],
    attachments: [],
    imageIds: [],
    tags: [],
    notes: '',
  }
}

export function createCard(title: string): KnowledgeCard {
  return { id: uuid(), title, description: '', evidenceId: null, tags: [], notes: '' }
}

export function createProfile(name: string): PlayProfile {
  return { id: uuid(), name, variables: {}, evidence: [], flags: [], scenesVisited: [] }
}

export function createProject(title: string): Project {
  const ts = now()
  return {
    meta: {
      id: uuid(),
      title,
      description: '',
      version: '0.2',
      schemaVersion: 2,
      createdAt: ts,
      updatedAt: ts,
    },
    variables: [],
    characters: [],
    voices: [],
    evidence: [],
    cards: [],
    scenes: [],
    profiles: [],
    assets: [],
  }
}

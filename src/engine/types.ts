/**
 * Domain types for the T Narrative Engine.
 *
 * This module (and everything under src/engine/) is plain TypeScript with no
 * React or browser dependencies, so the interpreter can later be moved into a
 * game-engine runtime unchanged.
 */

export type EntityId = string

/** Omit that distributes over union members (plain Omit collapses unions). */
export type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never

// ---------------------------------------------------------------------------
// Variables (world state definitions)
// ---------------------------------------------------------------------------

export type VariableType = 'number' | 'boolean'

export type VariableCategory =
  | 'skill'
  | 'relationship'
  | 'world'
  | 'knowledge'
  | 'player'
  | 'flag'

export interface Variable {
  id: EntityId
  name: string
  type: VariableType
  category: VariableCategory
  /** Starting value for a fresh player state. */
  initial: number | boolean
  description: string
}

// ---------------------------------------------------------------------------
// Conditions
// ---------------------------------------------------------------------------

export type NumericOp = 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq'

export type Condition =
  | { id: EntityId; kind: 'variable'; variableId: EntityId; op: NumericOp; value: number }
  | { id: EntityId; kind: 'boolean'; variableId: EntityId; value: boolean }
  | { id: EntityId; kind: 'evidence'; evidenceId: EntityId; discovered: boolean }
  | { id: EntityId; kind: 'card'; cardId: EntityId; unlocked: boolean }
  | { id: EntityId; kind: 'flag'; flag: string; present: boolean }
  | { id: EntityId; kind: 'sceneVisited'; sceneId: EntityId; visited: boolean }
  | { id: EntityId; kind: 'choiceMade'; connectionId: EntityId; made: boolean }
  /** Does a specific character know/believe a registered knowledge entry?
   *  Per-character — Sam knowing something says nothing about Meghana. */
  | { id: EntityId; kind: 'characterKnows'; characterId: EntityId; knowledgeId: EntityId; knows: boolean }
  /** Has a specific character personally seen a piece of evidence? Distinct
   *  from the player's global evidence discovery. */
  | { id: EntityId; kind: 'characterSeenEvidence'; characterId: EntityId; evidenceId: EntityId; seen: boolean }

export type ConditionKind = Condition['kind']

/** 'all' = every condition must pass (AND); 'any' = at least one (OR). */
export type ConditionMode = 'all' | 'any'

// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------

export type Effect =
  /** amount may be negative — the UI presents increase/decrease separately. */
  | { id: EntityId; type: 'increment'; variableId: EntityId; amount: number }
  | { id: EntityId; type: 'setNumber'; variableId: EntityId; value: number }
  | { id: EntityId; type: 'setBoolean'; variableId: EntityId; value: boolean }
  | { id: EntityId; type: 'discoverEvidence'; evidenceId: EntityId }
  | { id: EntityId; type: 'unlockCard'; cardId: EntityId }
  | { id: EntityId; type: 'addFlag'; flag: string }
  | { id: EntityId; type: 'removeFlag'; flag: string }
  /** A character learns / comes to believe a registered knowledge entry. */
  | { id: EntityId; type: 'grantKnowledge'; characterId: EntityId; knowledgeId: EntityId }
  /** A character personally sees a piece of evidence. */
  | { id: EntityId; type: 'characterSeesEvidence'; characterId: EntityId; evidenceId: EntityId }

export type EffectType = Effect['type']

// ---------------------------------------------------------------------------
// Narrative nodes & connections
// ---------------------------------------------------------------------------

export type NodeType =
  /** Structural unit: a continuous dramatic beat containing content items.
   *  Since v0.2 this is the primary narrative node in the graph. */
  | 'beat'
  /** Legacy standalone content nodes (pre-beat projects); still playable. */
  | 'description'
  | 'dialogue'
  | 'thought'
  | 'choice'
  | 'check'
  | 'outcome'
  | 'jump'

// ---------------------------------------------------------------------------
// Beat content (the lines that live inside a beat)
// ---------------------------------------------------------------------------

export type BeatContentType = 'description' | 'dialogue' | 'thought' | 'choice'

export interface BeatContentItem {
  id: EntityId
  type: BeatContentType
  /** characterId for dialogue, voiceId for thought; null otherwise. */
  speakerId: EntityId | null
  /** The prose; for a 'choice' item this is the prompt (options are the
   *  beat's outgoing connections). */
  body: string
  conditionMode: ConditionMode
  conditions: Condition[]
  effects: Effect[]
  notes: string
}

export type SpeakerType = 'none' | 'character' | 'voice'

export interface CheckConfig {
  variableId: EntityId | null
  difficulty: number
}

export interface NarrativeNode {
  id: EntityId
  sceneId: EntityId
  type: NodeType
  title: string
  body: string
  speakerType: SpeakerType
  speakerId: EntityId | null
  conditionMode: ConditionMode
  conditions: Condition[]
  effects: Effect[]
  /** Only meaningful when type === 'check'. */
  check: CheckConfig | null
  /** Only meaningful when type === 'jump'. */
  jumpToSceneId: EntityId | null
  /** Only meaningful when type === 'beat': the lines inside the beat. */
  content: BeatContentItem[]
  imageIds: EntityId[]
  tags: string[]
  notes: string
  x: number
  y: number
  createdAt: string
  updatedAt: string
}

export interface Connection {
  id: EntityId
  sceneId: EntityId
  sourceNodeId: EntityId
  targetNodeId: EntityId
  /** Choice option text when the source is a choice node. */
  label: string
  conditionMode: ConditionMode
  conditions: Condition[]
  /** Lower number = tried first when auto-advancing. */
  priority: number
  /** For connections leaving a check node: which outcome this represents. */
  checkResult: 'success' | 'failure' | null
  /** Applied when this connection is followed (e.g. a choice option's cost). */
  effects: Effect[]
}

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------

/** Writer-only epistemic bookkeeping: keeps observation, claim, belief and
 *  truth from collapsing into each other. Never shown in Play mode; stripped
 *  from the runtime export. */
export interface EpistemicEntry {
  id: EntityId
  text: string
  evidenceIds: EntityId[]
  notes: string
}

export interface CharacterBelief {
  id: EntityId
  characterId: EntityId | null
  text: string
  evidenceIds: EntityId[]
}

export interface EpistemicState {
  observations: EpistemicEntry[]
  institutionalClaims: EpistemicEntry[]
  characterBeliefs: CharacterBelief[]
  playerKnowledge: EpistemicEntry[]
  worldTruth: EpistemicEntry[]
}

export interface Scene {
  id: EntityId
  title: string
  slug: string
  location: string
  summary: string
  situation: string
  playerObjective: string
  hiddenTruth: string
  /** The central question creating tension in this scene (writer-only). */
  dramaticQuestion: string
  /** Information present in the scene the player may or may not discover.
   *  Writer-only; never surfaces in Play mode. */
  sceneSecret: string
  epistemic: EpistemicState
  entryNodeId: EntityId | null
  imageIds: EntityId[]
  tags: string[]
  notes: string
  nodes: NarrativeNode[]
  connections: Connection[]
  createdAt: string
  updatedAt: string
}

// ---------------------------------------------------------------------------
// Characters & internal voices
// ---------------------------------------------------------------------------

export interface CharacterRelationship {
  id: EntityId
  characterId: EntityId
  description: string
}

/**
 * A registered piece of character knowledge (spec v0.3 §26-34): something a
 * character can know, believe, or keep secret. Entries are authored on the
 * character; whether the character HAS them at a given story moment lives in
 * PlayerState (initiallyKnown seeds a fresh state). Knowledge is strictly
 * per-character — never a global boolean.
 */
export type KnowledgeType = 'knowledge' | 'belief' | 'secret' | 'witnessed'

export interface CharacterKnowledgeEntry {
  id: EntityId
  type: KnowledgeType
  text: string
  /** Optional link to the evidence this knowledge concerns. */
  evidenceIds: EntityId[]
  /** Part of the character's starting state? */
  initiallyKnown: boolean
  /** Writer note on where/how this is typically learned. */
  sourceNote: string
  notes: string
}

export interface Character {
  id: EntityId
  name: string
  role: string
  shortDescription: string
  biography: string
  worldview: string
  motivations: string
  fears: string
  secrets: string
  speakingStyle: string
  relationships: CharacterRelationship[]
  knowledge: CharacterKnowledgeEntry[]
  imageIds: EntityId[]
  tags: string[]
  notes: string
}

export interface Voice {
  id: EntityId
  name: string
  shortDescription: string
  worldview: string
  voiceFunction: string
  personality: string
  writingRules: string
  forbiddenBehaviors: string
  examples: string[]
  associatedVariableId: EntityId | null
  imageIds: EntityId[]
  notes: string
}

// ---------------------------------------------------------------------------
// Evidence & knowledge cards
// ---------------------------------------------------------------------------

export type EvidenceStatus =
  | 'unknown'
  | 'observed'
  | 'disputed'
  | 'corroborated'
  | 'contradicted'
  | 'resolved'

export type PerspectiveType = 'character' | 'voice' | 'convention' | 'other'

export interface EvidenceInterpretation {
  id: EntityId
  title: string
  perspectiveType: PerspectiveType
  /** Character or voice id when perspectiveType is character/voice. */
  perspectiveId: EntityId | null
  text: string
  notes: string
}

export type AttachmentKind = 'url' | 'note' | 'citation' | 'image'

export interface ResearchAttachment {
  id: EntityId
  kind: AttachmentKind
  label: string
  /** URL, note text, citation text, or asset id depending on kind. */
  value: string
}

export interface Evidence {
  id: EntityId
  title: string
  evidenceType: string
  description: string
  discoverySceneId: EntityId | null
  status: EvidenceStatus
  historicalContext: string
  sourceNotes: string
  interpretations: EvidenceInterpretation[]
  attachments: ResearchAttachment[]
  imageIds: EntityId[]
  tags: string[]
  notes: string
}

export interface KnowledgeCard {
  id: EntityId
  title: string
  description: string
  evidenceId: EntityId | null
  tags: string[]
  notes: string
}

// ---------------------------------------------------------------------------
// Assets (images attached for mood/reference)
// ---------------------------------------------------------------------------

export type ReferenceCategory =
  | 'mood'
  | 'location'
  | 'object'
  | 'character'
  | 'document'
  | 'inscription'
  | 'architecture'
  | 'other'

export interface AssetMeta {
  id: EntityId
  /** File name inside the project's assets/ directory. */
  filename: string
  title: string
  category: ReferenceCategory
  caption: string
  source: string
  url: string
  notes: string
}

// ---------------------------------------------------------------------------
// Test play profiles
// ---------------------------------------------------------------------------

export interface PlayProfile {
  id: EntityId
  name: string
  variables: Record<EntityId, number | boolean>
  evidence: EntityId[]
  flags: string[]
  scenesVisited: EntityId[]
}

// ---------------------------------------------------------------------------
// Project (fully assembled, in-memory)
// ---------------------------------------------------------------------------

export interface ProjectMeta {
  id: EntityId
  title: string
  description: string
  version: string
  /** Bumped when the on-disk format changes; used by migrations on load. */
  schemaVersion: number
  createdAt: string
  updatedAt: string
}

export interface Project {
  meta: ProjectMeta
  variables: Variable[]
  characters: Character[]
  voices: Voice[]
  evidence: Evidence[]
  cards: KnowledgeCard[]
  scenes: Scene[]
  profiles: PlayProfile[]
  assets: AssetMeta[]
}

// ---------------------------------------------------------------------------
// Player state (play-mode runtime)
// ---------------------------------------------------------------------------

/** Per-character knowledge at runtime. `sources` maps a knowledgeId (or
 *  `ev:<evidenceId>`) to the scene where it was acquired, for continuity
 *  debugging ("why does Sam know this?"). */
export interface CharacterRuntimeKnowledge {
  known: EntityId[]
  seenEvidence: EntityId[]
  sources: Record<string, EntityId>
}

export interface PlayerState {
  variables: Record<EntityId, number | boolean>
  evidence: EntityId[]
  cards: EntityId[]
  flags: string[]
  scenesVisited: EntityId[]
  /** Connection ids the player has chosen. */
  choicesMade: EntityId[]
  nodesVisited: EntityId[]
  /** What each character knows/has seen — kept strictly separate from the
   *  player's own knowledge (spec v0.3 §33, §59). */
  characters: Record<EntityId, CharacterRuntimeKnowledge>
}

// ---------------------------------------------------------------------------
// Interpreter results (with debug information)
// ---------------------------------------------------------------------------

export interface ConditionResult {
  condition: Condition
  /** Human-readable description, e.g. "Stone is greater than 5". */
  description: string
  /** Current value as a display string, e.g. "7". */
  actual: string
  passed: boolean
}

export interface GroupResult {
  mode: ConditionMode
  results: ConditionResult[]
  passed: boolean
}

export interface EffectResult {
  effect: Effect
  /** Human-readable description, e.g. "Sam Trust 4 → 3". */
  description: string
  before: string
  after: string
}

/** Per-line execution record inside a beat. */
export interface ContentExecution {
  item: BeatContentItem
  visible: boolean
  conditions: GroupResult
  effects: EffectResult[]
}

export interface NodeExecution {
  node: NarrativeNode
  /** Did this node's conditions pass (i.e. is it shown to the player)? */
  visible: boolean
  conditions: GroupResult
  effects: EffectResult[]
  /** For beat nodes: each content item's own evaluation. */
  content: ContentExecution[]
  stateBefore: PlayerState
  stateAfter: PlayerState
}

export interface ConnectionEval {
  connection: Connection
  conditions: GroupResult
  passed: boolean
}

export interface CheckResult {
  variableId: EntityId | null
  variableName: string
  value: number
  roll: number | null
  total: number
  difficulty: number
  passed: boolean
}

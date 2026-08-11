import type {
  CheckResult,
  ConnectionEval,
  ContentExecution,
  EntityId,
  NarrativeNode,
  NodeExecution,
  PlayerState,
  Project,
} from './types'
import { evaluateConditionGroup, readVariable } from './conditions'
import { applyEffects } from './effects'
import { findNode, getVariable, outgoingConnections } from './lookup'

export interface PlaySettings {
  /** false = deterministic checks (skill >= difficulty); true = skill + d6. */
  diceMode: boolean
  /** Injectable RNG (0..1) so dice checks are testable. */
  rng?: () => number
}

export const DEFAULT_SETTINGS: PlaySettings = { diceMode: false }

export function createInitialState(
  project: Project,
  overrides?: Partial<Pick<PlayerState, 'variables' | 'evidence' | 'flags' | 'scenesVisited'>>,
): PlayerState {
  const variables: Record<EntityId, number | boolean> = {}
  for (const v of project.variables) variables[v.id] = v.initial

  // Seed each character's runtime knowledge from their authored baseline.
  const characters: PlayerState['characters'] = {}
  for (const c of project.characters) {
    characters[c.id] = {
      known: c.knowledge.filter((k) => k.initiallyKnown).map((k) => k.id),
      seenEvidence: [],
      sources: {},
    }
  }

  return {
    variables: { ...variables, ...(overrides?.variables ?? {}) },
    evidence: [...(overrides?.evidence ?? [])],
    cards: [],
    flags: [...(overrides?.flags ?? [])],
    scenesVisited: [...(overrides?.scenesVisited ?? [])],
    choicesMade: [],
    nodesVisited: [],
    characters,
  }
}

/**
 * Execute a single node: evaluate its conditions, and if visible, apply its
 * effects. Invisible nodes apply nothing — they are simply skipped over during
 * traversal, but the execution record is kept so debug mode can explain WHY
 * the node did not appear.
 */
export function executeNode(
  nodeId: EntityId,
  state: PlayerState,
  project: Project,
): NodeExecution | undefined {
  const found = findNode(project, nodeId)
  if (!found) return undefined
  const { node } = found

  const conditions = evaluateConditionGroup(node.conditions, node.conditionMode, state, project)
  const stateBefore = state

  if (!conditions.passed) {
    return {
      node,
      visible: false,
      conditions,
      effects: [],
      content: [],
      stateBefore,
      stateAfter: state,
    }
  }

  const context = { sceneId: node.sceneId }
  let { state: current, results } = applyEffects(node.effects, state, project, context)

  // Beat content: each line has its own conditions; effects of hidden lines
  // are NOT applied. Lines are evaluated in order against the evolving state,
  // so an earlier line's effect can satisfy a later line's condition.
  const content: ContentExecution[] = []
  for (const item of node.content) {
    const itemConditions = evaluateConditionGroup(
      item.conditions,
      item.conditionMode,
      current,
      project,
    )
    if (!itemConditions.passed) {
      content.push({ item, visible: false, conditions: itemConditions, effects: [] })
      continue
    }
    const applied = applyEffects(item.effects, current, project, context)
    current = applied.state
    content.push({ item, visible: true, conditions: itemConditions, effects: applied.results })
  }

  return { node, visible: true, conditions, effects: results, content, stateBefore, stateAfter: current }
}

/** Evaluate every outgoing connection of a node (sorted by priority), keeping
 *  per-condition debug results. Callers filter on `.passed` for traversal and
 *  show the failed ones in debug mode. */
export function evaluateConnections(
  nodeId: EntityId,
  state: PlayerState,
  project: Project,
): ConnectionEval[] {
  return outgoingConnections(project, nodeId).map((connection) => {
    const conditions = evaluateConditionGroup(
      connection.conditions,
      connection.conditionMode,
      state,
      project,
    )
    return { connection, conditions, passed: conditions.passed }
  })
}

/** Spec-named convenience: only the connections that can currently be followed. */
export function getAvailableConnections(
  nodeId: EntityId,
  state: PlayerState,
  project: Project,
): ConnectionEval[] {
  return evaluateConnections(nodeId, state, project).filter((e) => e.passed)
}

export function resolveCheck(
  node: NarrativeNode,
  state: PlayerState,
  project: Project,
  settings: PlaySettings,
): CheckResult {
  const variableId = node.check?.variableId ?? null
  const difficulty = node.check?.difficulty ?? 0
  const variable = getVariable(project, variableId)
  const raw = variableId ? readVariable(state, project, variableId) : undefined
  const value = typeof raw === 'number' ? raw : 0

  let roll: number | null = null
  if (settings.diceMode) {
    const rng = settings.rng ?? Math.random
    roll = 1 + Math.floor(rng() * 6)
  }
  const total = value + (roll ?? 0)
  return {
    variableId,
    variableName: variable?.name ?? '(missing variable)',
    value,
    roll,
    total,
    difficulty,
    passed: total >= difficulty,
  }
}

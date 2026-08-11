import type {
  Condition,
  ConditionMode,
  ConditionResult,
  GroupResult,
  NumericOp,
  PlayerState,
  Project,
} from './types'
import { getCard, getCharacter, getEvidence, getScene, getVariable } from './lookup'

const OP_LABEL: Record<NumericOp, string> = {
  gt: 'is greater than',
  gte: 'is at least',
  lt: 'is less than',
  lte: 'is at most',
  eq: 'equals',
  neq: 'does not equal',
}

function compareNumbers(op: NumericOp, actual: number, expected: number): boolean {
  switch (op) {
    case 'gt':
      return actual > expected
    case 'gte':
      return actual >= expected
    case 'lt':
      return actual < expected
    case 'lte':
      return actual <= expected
    case 'eq':
      return actual === expected
    case 'neq':
      return actual !== expected
  }
}

/** Read a variable's current value, falling back to its declared initial value
 *  so a stale player state never crashes evaluation. */
export function readVariable(
  state: PlayerState,
  project: Project,
  variableId: string,
): number | boolean | undefined {
  if (variableId in state.variables) return state.variables[variableId]
  return getVariable(project, variableId)?.initial
}

/** Human-readable sentence for a condition, using entity names. Used by both
 *  the condition editor and the play-mode debug panel. */
export function describeCondition(condition: Condition, project: Project): string {
  switch (condition.kind) {
    case 'variable': {
      const name = getVariable(project, condition.variableId)?.name ?? '(missing variable)'
      return `${name} ${OP_LABEL[condition.op]} ${condition.value}`
    }
    case 'boolean': {
      const name = getVariable(project, condition.variableId)?.name ?? '(missing variable)'
      return `${name} is ${condition.value ? 'true' : 'false'}`
    }
    case 'evidence': {
      const name = getEvidence(project, condition.evidenceId)?.title ?? '(missing evidence)'
      return condition.discovered ? `Discovered: ${name}` : `Not discovered: ${name}`
    }
    case 'card': {
      const name = getCard(project, condition.cardId)?.title ?? '(missing card)'
      return condition.unlocked ? `Has card: ${name}` : `Does not have card: ${name}`
    }
    case 'flag':
      return condition.present ? `Flag set: ${condition.flag}` : `Flag not set: ${condition.flag}`
    case 'sceneVisited': {
      const name = getScene(project, condition.sceneId)?.title ?? '(missing scene)'
      return condition.visited ? `Visited: ${name}` : `Not visited: ${name}`
    }
    case 'choiceMade': {
      let label = '(missing choice)'
      for (const scene of project.scenes) {
        const c = scene.connections.find((x) => x.id === condition.connectionId)
        if (c) {
          label = c.label || '(unlabeled choice)'
          break
        }
      }
      return condition.made ? `Previously chose: ${label}` : `Did not choose: ${label}`
    }
    case 'characterKnows': {
      const character = getCharacter(project, condition.characterId)
      const entry = character?.knowledge.find((k) => k.id === condition.knowledgeId)
      const who = character?.name ?? '(missing character)'
      const what = entry?.text ?? '(missing knowledge)'
      const verb = entry?.type === 'belief' ? 'believes' : 'knows'
      return condition.knows ? `${who} ${verb}: ${what}` : `${who} does not ${entry?.type === 'belief' ? 'believe' : 'know'}: ${what}`
    }
    case 'characterSeenEvidence': {
      const who = getCharacter(project, condition.characterId)?.name ?? '(missing character)'
      const what = getEvidence(project, condition.evidenceId)?.title ?? '(missing evidence)'
      return condition.seen ? `${who} has seen: ${what}` : `${who} has not seen: ${what}`
    }
  }
}

export function evaluateCondition(
  condition: Condition,
  state: PlayerState,
  project: Project,
): ConditionResult {
  const description = describeCondition(condition, project)

  switch (condition.kind) {
    case 'variable': {
      const value = readVariable(state, project, condition.variableId)
      if (typeof value !== 'number') {
        // Missing or type-mismatched variable: fail safely rather than crash.
        return { condition, description, actual: String(value ?? 'missing'), passed: false }
      }
      return {
        condition,
        description,
        actual: String(value),
        passed: compareNumbers(condition.op, value, condition.value),
      }
    }
    case 'boolean': {
      const value = readVariable(state, project, condition.variableId)
      const actual = value === undefined ? 'missing' : String(value)
      return { condition, description, actual, passed: value === condition.value }
    }
    case 'evidence': {
      const has = state.evidence.includes(condition.evidenceId)
      return { condition, description, actual: has ? 'discovered' : 'not discovered', passed: has === condition.discovered }
    }
    case 'card': {
      const has = state.cards.includes(condition.cardId)
      return { condition, description, actual: has ? 'unlocked' : 'not unlocked', passed: has === condition.unlocked }
    }
    case 'flag': {
      const has = state.flags.includes(condition.flag)
      return { condition, description, actual: has ? 'set' : 'not set', passed: has === condition.present }
    }
    case 'sceneVisited': {
      const has = state.scenesVisited.includes(condition.sceneId)
      return { condition, description, actual: has ? 'visited' : 'not visited', passed: has === condition.visited }
    }
    case 'choiceMade': {
      const has = state.choicesMade.includes(condition.connectionId)
      return { condition, description, actual: has ? 'chosen' : 'not chosen', passed: has === condition.made }
    }
    case 'characterKnows': {
      const has = state.characters[condition.characterId]?.known.includes(condition.knowledgeId) ?? false
      return { condition, description, actual: has ? 'knows' : 'does not know', passed: has === condition.knows }
    }
    case 'characterSeenEvidence': {
      const has =
        state.characters[condition.characterId]?.seenEvidence.includes(condition.evidenceId) ?? false
      return { condition, description, actual: has ? 'seen' : 'not seen', passed: has === condition.seen }
    }
  }
}

export function evaluateConditionGroup(
  conditions: Condition[],
  mode: ConditionMode,
  state: PlayerState,
  project: Project,
): GroupResult {
  const results = conditions.map((c) => evaluateCondition(c, state, project))
  // An empty condition list always passes — unconditioned content simply shows.
  const passed =
    results.length === 0
      ? true
      : mode === 'all'
        ? results.every((r) => r.passed)
        : results.some((r) => r.passed)
  return { mode, results, passed }
}

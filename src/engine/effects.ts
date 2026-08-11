import type { Effect, EffectResult, PlayerState, Project } from './types'
import { getCard, getEvidence, getVariable } from './lookup'
import { readVariable } from './conditions'

function cloneState(state: PlayerState): PlayerState {
  return {
    variables: { ...state.variables },
    evidence: [...state.evidence],
    cards: [...state.cards],
    flags: [...state.flags],
    scenesVisited: [...state.scenesVisited],
    choicesMade: [...state.choicesMade],
    nodesVisited: [...state.nodesVisited],
  }
}

export function describeEffect(effect: Effect, project: Project): string {
  switch (effect.type) {
    case 'increment': {
      const name = getVariable(project, effect.variableId)?.name ?? '(missing variable)'
      return `${name} ${effect.amount >= 0 ? '+' : ''}${effect.amount}`
    }
    case 'setNumber': {
      const name = getVariable(project, effect.variableId)?.name ?? '(missing variable)'
      return `${name} = ${effect.value}`
    }
    case 'setBoolean': {
      const name = getVariable(project, effect.variableId)?.name ?? '(missing variable)'
      return `${name} = ${effect.value}`
    }
    case 'discoverEvidence': {
      const name = getEvidence(project, effect.evidenceId)?.title ?? '(missing evidence)'
      return `Discover evidence: ${name}`
    }
    case 'unlockCard': {
      const name = getCard(project, effect.cardId)?.title ?? '(missing card)'
      return `Unlock card: ${name}`
    }
    case 'addFlag':
      return `Set flag: ${effect.flag}`
    case 'removeFlag':
      return `Remove flag: ${effect.flag}`
  }
}

/** Apply one effect immutably; returns the new state plus a debug record. */
export function applyEffect(
  effect: Effect,
  state: PlayerState,
  project: Project,
): { state: PlayerState; result: EffectResult } {
  const next = cloneState(state)
  const description = describeEffect(effect, project)
  let before = ''
  let after = ''

  switch (effect.type) {
    case 'increment': {
      const current = readVariable(state, project, effect.variableId)
      const base = typeof current === 'number' ? current : 0
      before = String(base)
      next.variables[effect.variableId] = base + effect.amount
      after = String(base + effect.amount)
      break
    }
    case 'setNumber': {
      const current = readVariable(state, project, effect.variableId)
      before = String(current ?? 'unset')
      next.variables[effect.variableId] = effect.value
      after = String(effect.value)
      break
    }
    case 'setBoolean': {
      const current = readVariable(state, project, effect.variableId)
      before = String(current ?? 'unset')
      next.variables[effect.variableId] = effect.value
      after = String(effect.value)
      break
    }
    case 'discoverEvidence': {
      const had = state.evidence.includes(effect.evidenceId)
      before = had ? 'discovered' : 'not discovered'
      if (!had) next.evidence.push(effect.evidenceId)
      after = 'discovered'
      break
    }
    case 'unlockCard': {
      const had = state.cards.includes(effect.cardId)
      before = had ? 'unlocked' : 'not unlocked'
      if (!had) next.cards.push(effect.cardId)
      after = 'unlocked'
      break
    }
    case 'addFlag': {
      const had = state.flags.includes(effect.flag)
      before = had ? 'set' : 'not set'
      if (!had) next.flags.push(effect.flag)
      after = 'set'
      break
    }
    case 'removeFlag': {
      const had = state.flags.includes(effect.flag)
      before = had ? 'set' : 'not set'
      next.flags = next.flags.filter((f) => f !== effect.flag)
      after = 'not set'
      break
    }
  }

  return { state: next, result: { effect, description, before, after } }
}

export function applyEffects(
  effects: Effect[],
  state: PlayerState,
  project: Project,
): { state: PlayerState; results: EffectResult[] } {
  let current = state
  const results: EffectResult[] = []
  for (const effect of effects) {
    const applied = applyEffect(effect, current, project)
    current = applied.state
    results.push(applied.result)
  }
  return { state: current, results }
}

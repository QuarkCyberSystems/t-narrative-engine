import type { CharacterRuntimeKnowledge, Effect, EffectResult, PlayerState, Project } from './types'
import { getCard, getCharacter, getEvidence, getVariable } from './lookup'
import { readVariable } from './conditions'

/** Where an effect is being applied from — used to record knowledge sources. */
export interface EffectContext {
  sceneId?: string
}

function cloneState(state: PlayerState): PlayerState {
  const characters: Record<string, CharacterRuntimeKnowledge> = {}
  for (const [id, k] of Object.entries(state.characters)) {
    characters[id] = {
      known: [...k.known],
      seenEvidence: [...k.seenEvidence],
      sources: { ...k.sources },
    }
  }
  return {
    variables: { ...state.variables },
    evidence: [...state.evidence],
    cards: [...state.cards],
    flags: [...state.flags],
    scenesVisited: [...state.scenesVisited],
    choicesMade: [...state.choicesMade],
    nodesVisited: [...state.nodesVisited],
    characters,
  }
}

function ensureCharacter(state: PlayerState, characterId: string): CharacterRuntimeKnowledge {
  state.characters[characterId] ??= { known: [], seenEvidence: [], sources: {} }
  return state.characters[characterId]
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
    case 'grantKnowledge': {
      const character = getCharacter(project, effect.characterId)
      const entry = character?.knowledge.find((k) => k.id === effect.knowledgeId)
      const verb = entry?.type === 'belief' ? 'believes' : 'learns'
      return `${character?.name ?? '(missing character)'} ${verb}: ${entry?.text ?? '(missing knowledge)'}`
    }
    case 'characterSeesEvidence': {
      const who = getCharacter(project, effect.characterId)?.name ?? '(missing character)'
      const what = getEvidence(project, effect.evidenceId)?.title ?? '(missing evidence)'
      return `${who} sees evidence: ${what}`
    }
  }
}

/** Apply one effect immutably; returns the new state plus a debug record. */
export function applyEffect(
  effect: Effect,
  state: PlayerState,
  project: Project,
  context?: EffectContext,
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
    case 'grantKnowledge': {
      const k = ensureCharacter(next, effect.characterId)
      const had = k.known.includes(effect.knowledgeId)
      before = had ? 'knows' : 'does not know'
      if (!had) {
        k.known.push(effect.knowledgeId)
        if (context?.sceneId) k.sources[effect.knowledgeId] = context.sceneId
      }
      after = 'knows'
      break
    }
    case 'characterSeesEvidence': {
      const k = ensureCharacter(next, effect.characterId)
      const had = k.seenEvidence.includes(effect.evidenceId)
      before = had ? 'seen' : 'not seen'
      if (!had) {
        k.seenEvidence.push(effect.evidenceId)
        if (context?.sceneId) k.sources[`ev:${effect.evidenceId}`] = context.sceneId
      }
      after = 'seen'
      break
    }
  }

  return { state: next, result: { effect, description, before, after } }
}

export function applyEffects(
  effects: Effect[],
  state: PlayerState,
  project: Project,
  context?: EffectContext,
): { state: PlayerState; results: EffectResult[] } {
  let current = state
  const results: EffectResult[] = []
  for (const effect of effects) {
    const applied = applyEffect(effect, current, project, context)
    current = applied.state
    results.push(applied.result)
  }
  return { state: current, results }
}

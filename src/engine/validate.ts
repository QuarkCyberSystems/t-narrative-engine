import type { Condition, Effect, EntityId, Project } from './types'
import { describeCondition } from './conditions'
import { getCard, getCharacter, getEvidence, getScene, getVariable } from './lookup'

export type Severity = 'error' | 'warning' | 'info'

export interface ValidationIssue {
  id: string
  severity: Severity
  message: string
  sceneId: EntityId | null
  nodeId: EntityId | null
}

function conditionMissingRef(c: Condition, project: Project): string | null {
  switch (c.kind) {
    case 'variable':
    case 'boolean':
      return getVariable(project, c.variableId) ? null : 'a deleted variable'
    case 'evidence':
      return getEvidence(project, c.evidenceId) ? null : 'deleted evidence'
    case 'card':
      return getCard(project, c.cardId) ? null : 'a deleted card'
    case 'sceneVisited':
      return getScene(project, c.sceneId) ? null : 'a deleted scene'
    case 'choiceMade':
      return project.scenes.some((s) => s.connections.some((x) => x.id === c.connectionId))
        ? null
        : 'a deleted choice connection'
    case 'characterKnows': {
      const character = getCharacter(project, c.characterId)
      if (!character) return 'a deleted character'
      return character.knowledge.some((k) => k.id === c.knowledgeId)
        ? null
        : 'a deleted knowledge entry'
    }
    case 'characterSeenEvidence':
      if (!getCharacter(project, c.characterId)) return 'a deleted character'
      return getEvidence(project, c.evidenceId) ? null : 'deleted evidence'
    case 'flag':
      return null
  }
}

function effectMissingRef(e: Effect, project: Project): string | null {
  switch (e.type) {
    case 'increment':
    case 'setNumber':
    case 'setBoolean':
      return getVariable(project, e.variableId) ? null : 'a deleted variable'
    case 'discoverEvidence':
      return getEvidence(project, e.evidenceId) ? null : 'deleted evidence'
    case 'unlockCard':
      return getCard(project, e.cardId) ? null : 'a deleted card'
    case 'grantKnowledge': {
      const character = getCharacter(project, e.characterId)
      if (!character) return 'a deleted character'
      return character.knowledge.some((k) => k.id === e.knowledgeId)
        ? null
        : 'a deleted knowledge entry'
    }
    case 'characterSeesEvidence':
      if (!getCharacter(project, e.characterId)) return 'a deleted character'
      return getEvidence(project, e.evidenceId) ? null : 'deleted evidence'
    default:
      return null
  }
}

/** Detect ALL-groups that can never pass, e.g. "x > 5 AND x < 3". Only simple
 *  same-variable numeric contradictions are checked — full satisfiability is
 *  out of scope for the MVP. */
function findImpossibleGroup(conditions: Condition[]): string | null {
  const byVar = new Map<string, { op: string; value: number }[]>()
  for (const c of conditions) {
    if (c.kind !== 'variable') continue
    const list = byVar.get(c.variableId) ?? []
    list.push({ op: c.op, value: c.value })
    byVar.set(c.variableId, list)
  }
  for (const [, cs] of byVar) {
    let lower = -Infinity // strictest lower bound (value must be > lower)
    let upper = Infinity // strictest upper bound (value must be < upper)
    const eqs: number[] = []
    for (const { op, value } of cs) {
      if (op === 'gt') lower = Math.max(lower, value)
      if (op === 'gte') lower = Math.max(lower, value - 1)
      if (op === 'lt') upper = Math.min(upper, value)
      if (op === 'lte') upper = Math.min(upper, value + 1)
      if (op === 'eq') eqs.push(value)
    }
    if (new Set(eqs).size > 1) return 'requires the same variable to equal two different values'
    if (eqs.length > 0) {
      const v = eqs[0]!
      if (v <= lower || v >= upper) return 'combines an equality with a range that excludes it'
    }
    if (lower + 1 >= upper) return 'combines numeric bounds that no value can satisfy'
  }
  return null
}

export function validateProject(project: Project): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  let n = 0
  const add = (
    severity: Severity,
    message: string,
    sceneId: EntityId | null = null,
    nodeId: EntityId | null = null,
  ) => issues.push({ id: `issue-${++n}`, severity, message, sceneId, nodeId })

  // Character knowledge entries referencing deleted evidence
  for (const character of project.characters) {
    for (const entry of character.knowledge) {
      for (const evId of entry.evidenceIds) {
        if (!getEvidence(project, evId))
          add('error', `Knowledge entry “${entry.text || 'untitled'}” on ${character.name} references deleted evidence.`)
      }
    }
  }

  const slugCounts = new Map<string, number>()
  for (const s of project.scenes) slugCounts.set(s.slug, (slugCounts.get(s.slug) ?? 0) + 1)
  for (const [slug, count] of slugCounts) {
    if (count > 1 && slug) add('warning', `Duplicate scene slug “${slug}” (${count} scenes).`)
  }

  for (const scene of project.scenes) {
    const nodeIds = new Set(scene.nodes.map((x) => x.id))
    const label = (id: EntityId) => {
      const node = scene.nodes.find((x) => x.id === id)
      return node ? `“${node.title || node.type}”` : id
    }

    if (!scene.entryNodeId || !nodeIds.has(scene.entryNodeId)) {
      add(
        scene.nodes.length > 0 ? 'error' : 'info',
        `Scene “${scene.title}” has no valid entry node.`,
        scene.id,
      )
    }

    for (const conn of scene.connections) {
      if (!nodeIds.has(conn.sourceNodeId))
        add('error', `Connection in “${scene.title}” starts at a deleted node.`, scene.id)
      if (!nodeIds.has(conn.targetNodeId))
        add('error', `Connection from ${label(conn.sourceNodeId)} points to a deleted node.`, scene.id, conn.sourceNodeId)
      for (const c of conn.conditions) {
        const missing = conditionMissingRef(c, project)
        if (missing)
          add('error', `Condition on connection “${conn.label || 'unlabeled'}” references ${missing}.`, scene.id, conn.sourceNodeId)
      }
      for (const e of conn.effects) {
        const missing = effectMissingRef(e, project)
        if (missing)
          add('error', `An effect on option “${conn.label || 'unlabeled'}” references ${missing}.`, scene.id, conn.sourceNodeId)
      }
    }

    const hasIncoming = new Set(scene.connections.map((c) => c.targetNodeId))
    const hasOutgoing = new Set(scene.connections.map((c) => c.sourceNodeId))

    for (const node of scene.nodes) {
      const where = `${label(node.id)} in “${scene.title}”`

      if (node.id !== scene.entryNodeId && !hasIncoming.has(node.id) && scene.nodes.length > 1)
        add('warning', `Node ${where} has no incoming connection (unreachable).`, scene.id, node.id)

      if (!hasOutgoing.has(node.id) && node.type !== 'outcome' && node.type !== 'jump')
        add('info', `Node ${where} has no outgoing connection (story ends here).`, scene.id, node.id)

      if (node.type === 'check') {
        const outs = scene.connections.filter((c) => c.sourceNodeId === node.id)
        if (!outs.some((c) => c.checkResult === 'failure'))
          add('warning', `Check ${where} has no failure outcome.`, scene.id, node.id)
        if (outs.length > 0 && !outs.some((c) => c.checkResult === 'success' || c.checkResult === null))
          add('warning', `Check ${where} has no success outcome.`, scene.id, node.id)
        // Substantial branches deserve dramatic names, not "Success"/"Failure"
        // (spec v0.4 §49-50). Substantial = it leads to a beat.
        for (const c of outs) {
          if (!c.checkResult || c.label) continue
          const target = scene.nodes.find((n) => n.id === c.targetNodeId)
          if (target?.type === 'beat')
            add(
              'info',
              `Check ${where} uses the default name “${c.checkResult}” for a branch leading to “${target.title || 'a beat'}” — consider a narrative title.`,
              scene.id,
              node.id,
            )
        }
        if (!node.check?.variableId)
          add('error', `Check ${where} has no skill variable selected.`, scene.id, node.id)
        else if (!getVariable(project, node.check.variableId))
          add('error', `Check ${where} tests a deleted variable.`, scene.id, node.id)
      }

      if (node.type === 'jump') {
        if (!node.jumpToSceneId) add('error', `Jump ${where} has no target scene.`, scene.id, node.id)
        else if (!getScene(project, node.jumpToSceneId))
          add('error', `Jump ${where} targets a deleted scene.`, scene.id, node.id)
      }

      if (node.speakerType === 'character' && !project.characters.some((c) => c.id === node.speakerId))
        add('warning', `Node ${where} has a missing character speaker.`, scene.id, node.id)
      if (node.speakerType === 'voice' && !project.voices.some((v) => v.id === node.speakerId))
        add('warning', `Node ${where} has a missing voice speaker.`, scene.id, node.id)
      if ((node.type === 'dialogue' || node.type === 'thought') && node.speakerType === 'none')
        add('warning', `${node.type === 'dialogue' ? 'Dialogue' : 'Thought'} ${where} has no speaker.`, scene.id, node.id)

      // Beat content items
      for (const item of node.content) {
        const lineWhere = `a ${item.type} line in beat ${where}`
        if (item.type === 'dialogue' && !project.characters.some((c) => c.id === item.speakerId))
          add('warning', `Dialogue line in beat ${where} has no valid character speaker.`, scene.id, node.id)
        if (item.type === 'thought' && !project.voices.some((v) => v.id === item.speakerId))
          add('warning', `Thought line in beat ${where} has no valid voice speaker.`, scene.id, node.id)
        for (const c of item.conditions) {
          const missing = conditionMissingRef(c, project)
          if (missing) add('error', `Condition on ${lineWhere} references ${missing}.`, scene.id, node.id)
        }
        for (const e of item.effects) {
          const missing = effectMissingRef(e, project)
          if (missing) add('error', `An effect on ${lineWhere} references ${missing}.`, scene.id, node.id)
        }
        if (item.conditionMode === 'all') {
          const impossible = findImpossibleGroup(item.conditions)
          if (impossible)
            add('warning', `Conditions on ${lineWhere} can never pass: the group ${impossible}.`, scene.id, node.id)
        }
      }
      if (
        node.type === 'beat' &&
        node.content.some((i) => i.type === 'choice') &&
        !scene.connections.some((c) => c.sourceNodeId === node.id)
      )
        add('warning', `Beat ${where} ends in a choice but has no option connections.`, scene.id, node.id)

      for (const c of node.conditions) {
        const missing = conditionMissingRef(c, project)
        if (missing)
          add('error', `Condition “${describeCondition(c, project)}” on ${where} references ${missing}.`, scene.id, node.id)
      }
      for (const e of node.effects) {
        const missing = effectMissingRef(e, project)
        if (missing) add('error', `An effect on ${where} references ${missing}.`, scene.id, node.id)
      }

      if (node.conditionMode === 'all') {
        const impossible = findImpossibleGroup(node.conditions)
        if (impossible)
          add('warning', `Conditions on ${where} can never pass: the group ${impossible}.`, scene.id, node.id)
      }
    }
  }

  return issues
}

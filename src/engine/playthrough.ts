import type {
  CheckResult,
  Connection,
  ConnectionEval,
  EffectResult,
  EntityId,
  NodeExecution,
  PlayerState,
  Project,
} from './types'
import { applyEffects } from './effects'
import {
  DEFAULT_SETTINGS,
  evaluateConnections,
  executeNode,
  resolveCheck,
  type PlaySettings,
} from './interpreter'
import { getScene } from './lookup'

export interface TranscriptEntry {
  id: string
  kind: 'scene' | 'node'
  sceneId: EntityId
  /** Set for kind === 'scene'. */
  sceneTitle?: string
  /** Set for kind === 'node'. */
  execution?: NodeExecution
  check?: CheckResult
  /** All outgoing options at a choice node (including failed ones, for debug). */
  choiceEvals?: ConnectionEval[]
  chosenConnectionId?: EntityId
  chosenLabel?: string
  /** Effects applied by the chosen option's connection. */
  chosenEffects?: EffectResult[]
  /** Effects applied by the connection that led INTO this entry's node. */
  viaEffects?: EffectResult[]
}

export interface PlaySession {
  startSceneId: EntityId
  initialState: PlayerState
  state: PlayerState
  transcript: TranscriptEntry[]
  /** Non-null while waiting for the player to pick a choice option. */
  awaiting: { nodeId: EntityId; evals: ConnectionEval[] } | null
  ended: boolean
  /** Set if traversal was aborted (e.g. suspected connection loop). */
  warning: string | null
  choiceLog: { connectionId: EntityId; label: string }[]
  settings: PlaySettings
}

const MAX_STEPS_PER_ADVANCE = 500

let entryCounter = 0
function entryId(): string {
  // Monotonic ids are enough — entries are session-local and never persisted.
  entryCounter += 1
  return `entry-${entryCounter}`
}

function enterScene(session: PlaySession, project: Project, sceneId: EntityId): EntityId | null {
  const scene = getScene(project, sceneId)
  if (!scene) return null
  if (!session.state.scenesVisited.includes(sceneId)) {
    session.state = { ...session.state, scenesVisited: [...session.state.scenesVisited, sceneId] }
  }
  session.transcript.push({ id: entryId(), kind: 'scene', sceneId, sceneTitle: scene.title })
  return scene.entryNodeId
}

/**
 * Advance the session from a node, executing nodes and following connections
 * until we hit a choice the player must make, or the story runs out of
 * connections. Mutates and returns the session (callers treat it as opaque).
 */
/** Apply a connection's own effects (e.g. a choice option's cost) and return
 *  the debug records. */
function followConnection(
  session: PlaySession,
  project: Project,
  connection: Connection,
): EffectResult[] {
  if (connection.effects.length === 0) return []
  const applied = applyEffects(connection.effects, session.state, project, {
    sceneId: connection.sceneId,
  })
  session.state = applied.state
  return applied.results
}

function run(session: PlaySession, project: Project, startNodeId: EntityId | null): PlaySession {
  let nodeId = startNodeId
  let steps = 0
  // Effects applied by the connection we just traversed, attached to the next
  // entry so debug mode can show where a state change came from.
  let viaEffects: EffectResult[] = []

  while (nodeId) {
    if (++steps > MAX_STEPS_PER_ADVANCE) {
      session.warning = 'Traversal stopped: too many steps (possible connection loop).'
      break
    }

    const execution = executeNode(nodeId, session.state, project)
    if (!execution) break
    const { node } = execution

    session.state = {
      ...execution.stateAfter,
      nodesVisited: [...execution.stateAfter.nodesVisited, node.id],
    }

    const entry: TranscriptEntry = { id: entryId(), kind: 'node', sceneId: node.sceneId, execution }
    if (viaEffects.length > 0) {
      entry.viaEffects = viaEffects
      viaEffects = []
    }
    session.transcript.push(entry)

    // A visible beat whose content ends in a choice pauses like a choice node;
    // its outgoing connections are the options.
    const beatAwaitsChoice =
      node.type === 'beat' &&
      execution.visible &&
      execution.content.some((c) => c.visible && c.item.type === 'choice')

    // A visible choice node (or choice-bearing beat) pauses traversal and
    // waits for the player. An invisible one is passed through.
    if ((node.type === 'choice' && execution.visible) || beatAwaitsChoice) {
      const evals = evaluateConnections(node.id, session.state, project)
      entry.choiceEvals = evals
      if (evals.some((e) => e.passed)) {
        session.awaiting = { nodeId: node.id, evals }
        return session
      }
      break // A choice with no available options ends the playthrough.
    }

    // Jump nodes teleport to another scene's entry node.
    if (node.type === 'jump' && execution.visible && node.jumpToSceneId) {
      nodeId = enterScene(session, project, node.jumpToSceneId)
      continue
    }

    const evals = evaluateConnections(node.id, session.state, project)

    if (node.type === 'check' && execution.visible) {
      const check = resolveCheck(node, session.state, project, session.settings)
      entry.check = check
      const wanted = check.passed ? 'success' : 'failure'
      const match =
        evals.find((e) => e.passed && e.connection.checkResult === wanted) ??
        // Fail forward: if the writer only authored one path, follow any
        // passing connection rather than dead-ending the story.
        evals.find((e) => e.passed && e.connection.checkResult === null)
      if (match) viaEffects = followConnection(session, project, match.connection)
      nodeId = match?.connection.targetNodeId ?? null
      continue
    }

    const next = evals.find((e) => e.passed)
    if (next) viaEffects = followConnection(session, project, next.connection)
    nodeId = next?.connection.targetNodeId ?? null
  }

  session.awaiting = null
  session.ended = true
  return session
}

export function startSession(
  project: Project,
  sceneId: EntityId,
  initialState: PlayerState,
  settings: PlaySettings = DEFAULT_SETTINGS,
  startNodeId?: EntityId,
): PlaySession {
  const session: PlaySession = {
    startSceneId: sceneId,
    initialState,
    state: initialState,
    transcript: [],
    awaiting: null,
    ended: false,
    warning: null,
    choiceLog: [],
    settings,
  }
  const entry = enterScene(session, project, sceneId)
  return run(session, project, startNodeId ?? entry)
}

/** Resolve the pending choice by connection id and continue the story. */
export function chooseOption(
  session: PlaySession,
  project: Project,
  connectionId: EntityId,
): PlaySession {
  if (!session.awaiting) return session
  const pick = session.awaiting.evals.find((e) => e.connection.id === connectionId && e.passed)
  if (!pick) return session

  session.state = {
    ...session.state,
    choicesMade: [...session.state.choicesMade, connectionId],
  }
  session.choiceLog.push({ connectionId, label: pick.connection.label || '(unlabeled)' })
  const chosenEffects = followConnection(session, project, pick.connection)

  const last = session.transcript[session.transcript.length - 1]
  if (last && last.choiceEvals) {
    last.chosenConnectionId = connectionId
    last.chosenLabel = pick.connection.label
    if (chosenEffects.length > 0) last.chosenEffects = chosenEffects
  }

  session.awaiting = null
  return run(session, project, pick.connection.targetNodeId)
}

/** Summary data for the end-of-run playthrough report. */
export interface PlaySummary {
  startSceneTitle: string
  endNodeTitle: string | null
  nodesVisited: number
  choices: string[]
  evidenceDiscovered: EntityId[]
  variableChanges: { variableId: EntityId; from: number | boolean; to: number | boolean }[]
  scenesVisited: EntityId[]
}

export function summarizeSession(session: PlaySession, project: Project): PlaySummary {
  const changes: PlaySummary['variableChanges'] = []
  for (const [id, to] of Object.entries(session.state.variables)) {
    const from = session.initialState.variables[id]
    if (from !== to && from !== undefined) changes.push({ variableId: id, from, to })
  }
  const lastNode = [...session.transcript].reverse().find((e) => e.kind === 'node' && e.execution?.visible)
  return {
    startSceneTitle: getScene(project, session.startSceneId)?.title ?? '',
    endNodeTitle: lastNode?.execution
      ? lastNode.execution.node.title || lastNode.execution.node.body.slice(0, 60)
      : null,
    nodesVisited: session.transcript.filter((e) => e.kind === 'node' && e.execution?.visible).length,
    choices: session.choiceLog.map((c) => c.label),
    evidenceDiscovered: session.state.evidence.filter(
      (id) => !session.initialState.evidence.includes(id),
    ),
    variableChanges: changes,
    scenesVisited: session.state.scenesVisited,
  }
}

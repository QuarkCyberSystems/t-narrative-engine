import type { Connection, NarrativeNode, Scene } from '../engine/types'

/**
 * Branch Focus navigation (spec v0.3 §4-9, §47-48).
 *
 * A "branch path" is transient UI state: the ordered list of connection ids
 * the writer picked at each branch point. It is presentation-only — the
 * canonical topology stays in Scene.connections. Stale entries (after edits)
 * simply stop matching and the walk pauses at that branch point again.
 */

export interface WalkStep {
  node: NarrativeNode
  /** The connection followed INTO this node (null for the entry node). */
  via: Connection | null
  /** Was `via` picked at a branch point (i.e. removable from the path)? */
  viaBranch: boolean
  /** If this node is a branch point on the current path: all its options and
   *  the one currently chosen (undefined when the walk stops here). */
  branchOptions?: Connection[]
  chosenConnectionId?: string
}

export interface Walk {
  steps: WalkStep[]
  /** Set when the walk stopped at an unresolved branch point. */
  pendingBranch: { node: NarrativeNode; options: Connection[] } | null
  /** The path entries actually consumed (stale tail entries dropped). */
  usedPath: string[]
  /** Nodes not reachable along the current focused path. */
  offPathCount: number
}

function outgoing(scene: Scene, nodeId: string): Connection[] {
  return scene.connections
    .filter((c) => c.sourceNodeId === nodeId)
    .sort((a, b) => a.priority - b.priority)
}

/** Walk the scene from its entry, following single connections automatically
 *  and consuming `path` at branch points (nodes with 2+ outgoing links). */
export function walkScene(scene: Scene, path: string[]): Walk {
  const byId = new Map(scene.nodes.map((n) => [n.id, n]))
  const steps: WalkStep[] = []
  const usedPath: string[] = []
  const visited = new Set<string>()
  let pendingBranch: Walk['pendingBranch'] = null

  let nodeId = scene.entryNodeId
  let via: Connection | null = null
  let viaBranch = false
  let pathIdx = 0

  while (nodeId && !visited.has(nodeId)) {
    const node = byId.get(nodeId)
    if (!node) break
    visited.add(nodeId)
    const step: WalkStep = { node, via, viaBranch }
    steps.push(step)

    const outs = outgoing(scene, nodeId)
    if (outs.length === 0) break

    if (outs.length === 1) {
      via = outs[0]!
      viaBranch = false
      nodeId = via.targetNodeId
      continue
    }

    // Branch point: consume the next path entry if it still matches.
    const chosen = outs.find((c) => c.id === path[pathIdx])
    step.branchOptions = outs
    if (chosen) {
      step.chosenConnectionId = chosen.id
      usedPath.push(chosen.id)
      pathIdx += 1
      via = chosen
      viaBranch = true
      nodeId = chosen.targetNodeId
      continue
    }

    pendingBranch = { node, options: outs }
    break
  }

  return {
    steps,
    pendingBranch,
    usedPath,
    offPathCount: scene.nodes.length - steps.length,
  }
}

/** Dramatic label for a branch connection: the writer's label first, then a
 *  technical fallback (Success/Failure), then the target's title. */
export function branchLabel(scene: Scene, connection: Connection): string {
  if (connection.label) return connection.label
  if (connection.checkResult) return connection.checkResult === 'success' ? 'Success' : 'Failure'
  const target = scene.nodes.find((n) => n.id === connection.targetNodeId)
  return target?.title || target?.type || 'untitled path'
}

/** Secondary technical hint for a branch ("Chronology succeeds"), shown small
 *  under the dramatic label. Empty when there is nothing technical to say. */
export function branchHint(
  scene: Scene,
  connection: Connection,
  variableName?: (id: string | null) => string | undefined,
): string {
  if (!connection.checkResult) return ''
  const source = scene.nodes.find((n) => n.id === connection.sourceNodeId)
  const name =
    (source?.check?.variableId && variableName?.(source.check.variableId)) || 'The check'
  return `${name} ${connection.checkResult === 'success' ? 'succeeds' : 'fails'}`
}

/** Compute a branch path whose walk reaches `targetNodeId` (used by
 *  Graph → "Open in Writer"). BFS over connections from the entry node,
 *  then keep only the connections leaving branch points. */
export function pathToNode(scene: Scene, targetNodeId: string): string[] {
  if (scene.entryNodeId === targetNodeId) return []
  const prev = new Map<string, Connection>()
  const queue = [scene.entryNodeId]
  const seen = new Set(scene.entryNodeId ? [scene.entryNodeId] : [])
  while (queue.length > 0) {
    const current = queue.shift()
    if (!current) break
    for (const conn of outgoing(scene, current)) {
      if (seen.has(conn.targetNodeId)) continue
      seen.add(conn.targetNodeId)
      prev.set(conn.targetNodeId, conn)
      if (conn.targetNodeId === targetNodeId) {
        // Reconstruct, keeping only branch-point exits.
        const route: Connection[] = []
        let at = targetNodeId
        while (prev.has(at)) {
          const c = prev.get(at)!
          route.unshift(c)
          at = c.sourceNodeId
        }
        return route.filter((c) => outgoing(scene, c.sourceNodeId).length > 1).map((c) => c.id)
      }
      queue.push(conn.targetNodeId)
    }
  }
  return []
}

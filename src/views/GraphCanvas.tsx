import { useCallback, useEffect, useMemo } from 'react'
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type Connection as FlowConnection,
} from '@xyflow/react'
import type { NarrativeNode, NodeType, Scene } from '../engine/types'
import { createConnection } from '../engine/factories'
import { useProject, useProjectStore } from '../store/projectStore'
import { speakerName } from '../engine/lookup'

export const NODE_COLORS: Record<NodeType, string> = {
  beat: '#e4e4e7',
  description: '#71717b',
  dialogue: '#38bdf8',
  thought: '#a78bfa',
  choice: '#fbbf24',
  check: '#34d399',
  outcome: '#fb7185',
  jump: '#22d3ee',
}

interface FlowData extends Record<string, unknown> {
  nnode: NarrativeNode
  isEntry: boolean
  speaker: string | null
  checkMissingFailure: boolean
}

function NarrativeFlowNode(props: NodeProps<Node<FlowData>>) {
  const { nnode, isEntry, speaker, checkMissingFailure } = props.data
  const color = NODE_COLORS[nnode.type]

  // Beat nodes summarize their content (spec v0.2 §29): counts + a preview
  // line, never the full dialogue.
  if (nnode.type === 'beat') {
    const lines = nnode.content.length
    const voices = new Set(
      nnode.content.filter((i) => i.type === 'thought' && i.speakerId).map((i) => i.speakerId),
    ).size
    const conditional = nnode.content.filter((i) => i.conditions.length > 0).length
    const preview = nnode.content.find((i) => i.body.trim())?.body ?? ''
    return (
      <div
        className={`w-56 rounded border bg-zinc-900/95 shadow-lg ${
          props.selected ? 'border-zinc-300' : 'border-zinc-700'
        }`}
        style={{ borderLeftColor: color, borderLeftWidth: 3 }}
      >
        <Handle type="target" position={Position.Top} />
        <div className="flex items-center gap-1.5 px-2 pt-1.5">
          <span className="text-[9px] font-bold tracking-widest text-zinc-400 uppercase">beat</span>
          {isEntry && (
            <span className="rounded bg-zinc-800 px-1 text-[9px] tracking-wider text-zinc-400">ENTRY</span>
          )}
          {nnode.conditions.length > 0 && (
            <span className="text-[9px] text-zinc-500">◇{nnode.conditions.length}</span>
          )}
        </div>
        <div className="px-2 pt-0.5 text-xs font-semibold tracking-wide text-zinc-100 uppercase">
          {nnode.title || 'Untitled beat'}
        </div>
        <div className="px-2 pt-0.5 text-[10px] text-zinc-500">
          {lines} line{lines === 1 ? '' : 's'}
          {voices > 0 && ` · ${voices} voice${voices === 1 ? '' : 's'}`}
          {conditional > 0 && ` · ${conditional} conditional`}
        </div>
        {preview && (
          <div className="px-2 pt-0.5 pb-1.5 font-serif text-[11px] leading-snug text-zinc-500 italic">
            {preview.length > 70 ? preview.slice(0, 70) + '…' : preview}
          </div>
        )}
        {!preview && <div className="pb-1.5" />}
        <Handle type="source" position={Position.Bottom} />
      </div>
    )
  }

  const excerpt = nnode.body.length > 90 ? nnode.body.slice(0, 90) + '…' : nnode.body
  return (
    <div
      className={`w-56 rounded border bg-zinc-900/95 shadow-lg ${
        props.selected ? 'border-zinc-300' : 'border-zinc-800'
      }`}
      style={{ borderLeftColor: color, borderLeftWidth: 3 }}
    >
      <Handle type="target" position={Position.Top} />
      <div className="flex items-center gap-1.5 px-2 pt-1.5">
        <span className="text-[9px] font-bold tracking-widest uppercase" style={{ color }}>
          {nnode.type}
        </span>
        {isEntry && (
          <span className="rounded bg-zinc-800 px-1 text-[9px] tracking-wider text-zinc-400">
            ENTRY
          </span>
        )}
        {nnode.conditions.length > 0 && (
          <span className="text-[9px] text-zinc-500" title={`${nnode.conditions.length} condition(s)`}>
            ◇{nnode.conditions.length}
          </span>
        )}
        {nnode.effects.length > 0 && (
          <span className="text-[9px] text-zinc-500" title={`${nnode.effects.length} effect(s)`}>
            Δ{nnode.effects.length}
          </span>
        )}
      </div>
      {speaker && <div className="px-2 text-[10px] font-medium text-zinc-400">{speaker}</div>}
      {nnode.title && (
        <div className="px-2 pt-0.5 text-xs font-medium text-zinc-200">{nnode.title}</div>
      )}
      {excerpt && (
        <div className="px-2 pt-0.5 pb-1.5 font-serif text-[11px] leading-snug text-zinc-400">
          {excerpt}
        </div>
      )}
      {!excerpt && <div className="pb-1.5" />}
      {checkMissingFailure && (
        <div className="border-t border-amber-900/40 px-2 py-1 text-[10px] text-amber-500">
          ⚠ no failure outcome
        </div>
      )}
      <Handle type="source" position={Position.Bottom} />
    </div>
  )
}

const nodeTypes = { narrative: NarrativeFlowNode }

export function GraphCanvas(props: {
  scene: Scene
  /** Double-clicking a node opens Writer View focused on the branch reaching it. */
  onOpenInWriter?: (nodeId: string) => void
}) {
  const { scene } = props
  const project = useProject()
  const update = useProjectStore((s) => s.update)
  const selectNode = useProjectStore((s) => s.selectNode)
  const selectConnection = useProjectStore((s) => s.selectConnection)
  const selectedNodeId = useProjectStore((s) => s.selectedNodeId)
  const selectedConnectionId = useProjectStore((s) => s.selectedConnectionId)
  const { setCenter, getViewport } = useReactFlow()

  // "Show in Graph": center the selected node, preserving the current zoom.
  useEffect(() => {
    const node = scene.nodes.find((n) => n.id === selectedNodeId)
    if (!node) return
    setCenter(node.x + 112, node.y + 50, { zoom: getViewport().zoom, duration: 300 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNodeId])

  const nodes: Node<FlowData>[] = useMemo(
    () =>
      scene.nodes.map((n) => ({
        id: n.id,
        type: 'narrative',
        position: { x: n.x, y: n.y },
        selected: n.id === selectedNodeId,
        data: {
          nnode: n,
          isEntry: scene.entryNodeId === n.id,
          speaker: speakerName(project, n),
          checkMissingFailure:
            n.type === 'check' &&
            !scene.connections.some(
              (c) => c.sourceNodeId === n.id && c.checkResult === 'failure',
            ),
        },
      })),
    [scene, project, selectedNodeId],
  )

  const edges: Edge[] = useMemo(
    () =>
      scene.connections.map((c) => {
        const source = scene.nodes.find((n) => n.id === c.sourceNodeId)
        const labelParts = []
        if (c.label) labelParts.push(c.label)
        if (c.checkResult) labelParts.push(c.checkResult.toUpperCase())
        return {
          id: c.id,
          source: c.sourceNodeId,
          target: c.targetNodeId,
          label: labelParts.join(' · ') || undefined,
          selected: c.id === selectedConnectionId,
          animated: c.conditions.length > 0,
          style:
            c.checkResult === 'success'
              ? { stroke: '#34d399' }
              : c.checkResult === 'failure'
                ? { stroke: '#fb7185' }
                : source?.type === 'choice'
                  ? { stroke: '#fbbf24' }
                  : undefined,
        }
      }),
    [scene, selectedConnectionId],
  )

  const onConnect = useCallback(
    (params: FlowConnection) => {
      if (!params.source || !params.target) return
      update([`scene:${scene.id}`], (draft) => {
        const s = draft.scenes.find((x) => x.id === scene.id)
        if (!s) return
        const conn = createConnection(scene.id, params.source, params.target)
        // Auto-tag success/failure for connections leaving a check node.
        const sourceNode = s.nodes.find((n) => n.id === params.source)
        if (sourceNode?.type === 'check') {
          const hasSuccess = s.connections.some(
            (c) => c.sourceNodeId === params.source && c.checkResult === 'success',
          )
          conn.checkResult = hasSuccess ? 'failure' : 'success'
        }
        s.connections.push(conn)
      })
    },
    [scene.id, update],
  )

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onConnect={onConnect}
      onNodeClick={(_, node) => selectNode(node.id)}
      onNodeDoubleClick={(_, node) => props.onOpenInWriter?.(node.id)}
      onEdgeClick={(_, edge) => selectConnection(edge.id)}
      onPaneClick={() => selectNode(null)}
      onNodeDragStop={(_, node) => {
        update([`scene:${scene.id}`], (draft) => {
          const s = draft.scenes.find((x) => x.id === scene.id)
          const n = s?.nodes.find((x) => x.id === node.id)
          if (n) {
            n.x = node.position.x
            n.y = node.position.y
          }
        })
      }}
      deleteKeyCode={null}
      fitView
      minZoom={0.15}
      proOptions={{ hideAttribution: true }}
    >
      <Background color="#27272a" gap={24} />
      <Controls showInteractive={false} />
      <MiniMap
        pannable
        zoomable
        className="!bg-zinc-900"
        nodeColor={(n) => NODE_COLORS[(n.data as FlowData).nnode.type]}
        maskColor="rgba(9, 9, 11, 0.7)"
      />
    </ReactFlow>
  )
}

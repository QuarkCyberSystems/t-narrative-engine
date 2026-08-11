import { useEffect, useState } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import type { NodeType } from '../engine/types'
import { createBeatContent, createNode, createScene } from '../engine/factories'
import { findReferences } from '../engine/references'
import { useProject, useProjectStore } from '../store/projectStore'
import { ConfirmDelete } from '../components/ui'
import { GraphCanvas, NODE_COLORS } from './GraphCanvas'
import { WriterView } from './WriterView'
import { pathToNode } from './branch'
import { Inspector } from './Inspector'

/** Structural node types offered in the graph toolbar. Content (dialogue,
 *  thought, description) lives inside beats and is written in Writer view. */
const NODE_TYPES: NodeType[] = ['beat', 'check', 'choice', 'outcome', 'jump']

export function StoryView() {
  const project = useProject()
  const update = useProjectStore((s) => s.update)
  const updateWithDeletes = useProjectStore((s) => s.updateWithDeletes)
  const selectedSceneId = useProjectStore((s) => s.selectedSceneId)
  const selectedNodeId = useProjectStore((s) => s.selectedNodeId)
  const selectedConnectionId = useProjectStore((s) => s.selectedConnectionId)
  const selectScene = useProjectStore((s) => s.selectScene)
  const selectNode = useProjectStore((s) => s.selectNode)
  const setView = useProjectStore((s) => s.setView)

  const [mode, setMode] = useState<'writer' | 'graph'>('writer')
  // Branch Focus path (connection ids picked at branch points). Transient UI
  // state only — the canonical topology stays in Scene.connections.
  const [branchPath, setBranchPath] = useState<string[]>([])
  const [confirm, setConfirm] = useState<{
    title: string
    message: string
    references: string[]
    action: () => void
  } | null>(null)

  const scene = project.scenes.find((s) => s.id === selectedSceneId) ?? null

  function switchScene(sceneId: string | null) {
    setBranchPath([])
    selectScene(sceneId)
  }

  function addScene() {
    const s = createScene(`New Scene ${project.scenes.length + 1}`)
    update([`scene:${s.id}`], (draft) => {
      draft.scenes.push(s)
    })
    switchScene(s.id)
  }

  function addNode(type: NodeType) {
    if (!scene) return
    // Place new nodes below the current lowest node so they don't stack.
    const maxY = scene.nodes.reduce((m, n) => Math.max(m, n.y), -160)
    const node = createNode(scene.id, type, 0, maxY + 160)
    if (type === 'beat') node.content = [createBeatContent('description')]
    update([`scene:${scene.id}`], (draft) => {
      const s = draft.scenes.find((x) => x.id === scene.id)
      if (!s) return
      s.nodes.push(node)
      if (!s.entryNodeId) s.entryNodeId = node.id
    })
    selectNode(node.id)
  }

  function requestDeleteNode(nodeId: string) {
    if (!scene) return
    const node = scene.nodes.find((n) => n.id === nodeId)
    if (!node) return
    // Choice-made conditions elsewhere may reference this node's outgoing
    // connections — surface that before deleting.
    const connIds = scene.connections
      .filter((c) => c.sourceNodeId === nodeId || c.targetNodeId === nodeId)
      .map((c) => c.id)
    const refs = project.scenes.flatMap((s) =>
      s.nodes
        .filter((n) =>
          n.conditions.some((c) => c.kind === 'choiceMade' && connIds.includes(c.connectionId)),
        )
        .map((n) => `Condition on node “${n.title || n.type}” in ${s.title}`),
    )
    setConfirm({
      title: 'Delete node',
      message: `Delete the ${node.type} node “${node.title || node.body.slice(0, 40) || 'untitled'}” and its connections?`,
      references: refs,
      action: () => {
        update([`scene:${scene.id}`], (draft) => {
          const s = draft.scenes.find((x) => x.id === scene.id)
          if (!s) return
          s.nodes = s.nodes.filter((n) => n.id !== nodeId)
          s.connections = s.connections.filter(
            (c) => c.sourceNodeId !== nodeId && c.targetNodeId !== nodeId,
          )
          if (s.entryNodeId === nodeId) s.entryNodeId = s.nodes[0]?.id ?? null
        })
        selectNode(null)
      },
    })
  }

  function requestDeleteScene(sceneId: string) {
    const target = project.scenes.find((s) => s.id === sceneId)
    if (!target) return
    const refs = findReferences(project, 'scene', sceneId).map((r) => r.description)
    setConfirm({
      title: 'Delete scene',
      message: `Delete “${target.title}” with its ${target.nodes.length} nodes? This cannot be undone.`,
      references: refs,
      action: () => {
        updateWithDeletes([], [`scene:${sceneId}`], (draft) => {
          draft.scenes = draft.scenes.filter((s) => s.id !== sceneId)
        })
        switchScene(project.scenes.find((s) => s.id !== sceneId)?.id ?? null)
      },
    })
  }

  // Delete key removes the selected node/connection (unless typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (selectedNodeId) requestDeleteNode(selectedNodeId)
      else if (selectedConnectionId && scene) {
        update([`scene:${scene.id}`], (draft) => {
          const s = draft.scenes.find((x) => x.id === scene.id)
          if (s) s.connections = s.connections.filter((c) => c.id !== selectedConnectionId)
        })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="flex h-full min-h-0">
      {/* Scene list */}
      <div className="flex w-56 shrink-0 flex-col border-r border-zinc-900">
        <div className="flex items-center justify-between border-b border-zinc-900 px-3 py-2">
          <span className="section-title">Scenes</span>
          <button className="btn btn-ghost px-1.5 py-0.5" onClick={addScene} title="New scene">
            +
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {project.scenes.map((s) => (
            <button
              key={s.id}
              onClick={() => switchScene(s.id)}
              className={`block w-full cursor-pointer border-b border-zinc-900/60 px-3 py-2 text-left hover:bg-zinc-900 ${
                s.id === selectedSceneId ? 'bg-zinc-900' : ''
              }`}
            >
              <div className="truncate text-sm text-zinc-200">{s.title}</div>
              <div className="truncate text-xs text-zinc-600">
                {s.location || `${s.nodes.length} nodes`}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {scene ? (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-zinc-900 px-3 py-1.5">
              <div className="flex overflow-hidden rounded border border-zinc-800">
                {(['writer', 'graph'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setMode(m)}
                    className={`cursor-pointer px-3 py-1 text-xs uppercase ${
                      mode === m ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              {mode === 'graph' && (
                <>
                  <div className="mx-2 h-4 w-px bg-zinc-800" />
                  {NODE_TYPES.map((t) => (
                    <button
                      key={t}
                      className="btn btn-ghost px-2 py-1 text-xs"
                      style={{ color: NODE_COLORS[t] }}
                      onClick={() => addNode(t)}
                      title={`Add ${t} node`}
                    >
                      + {t}
                    </button>
                  ))}
                </>
              )}
              <div className="flex-1" />
              <button
                className="btn btn-ghost text-xs text-zinc-400"
                onClick={() => requestDeleteScene(scene.id)}
              >
                Delete scene
              </button>
              <button className="btn text-xs" onClick={() => setView('play')}>
                ▶ Play
              </button>
            </div>
            <div className="min-h-0 flex-1">
              {mode === 'graph' ? (
                <ReactFlowProvider>
                  <GraphCanvas
                    scene={scene}
                    onOpenInWriter={(nodeId) => {
                      setBranchPath(pathToNode(scene, nodeId))
                      selectNode(nodeId)
                      setMode('writer')
                    }}
                  />
                </ReactFlowProvider>
              ) : (
                <WriterView
                  scene={scene}
                  onDeleteNode={requestDeleteNode}
                  branchPath={branchPath}
                  setBranchPath={setBranchPath}
                  onShowInGraph={(nodeId) => {
                    selectNode(nodeId)
                    setMode('graph')
                  }}
                />
              )}
            </div>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center">
            <button className="btn" onClick={addScene}>
              Create your first scene
            </button>
          </div>
        )}
      </div>

      {/* Context Inspector: selection-aware right panel */}
      {scene && (
        <div className="w-96 shrink-0 overflow-y-auto border-l border-zinc-900">
          <Inspector
            scene={scene}
            onDeleteNode={requestDeleteNode}
            onShowInGraph={(nodeId) => {
              selectNode(nodeId)
              setMode('graph')
            }}
          />
        </div>
      )}

      {confirm && (
        <ConfirmDelete
          title={confirm.title}
          message={confirm.message}
          references={confirm.references}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            confirm.action()
            setConfirm(null)
          }}
        />
      )}
    </div>
  )
}

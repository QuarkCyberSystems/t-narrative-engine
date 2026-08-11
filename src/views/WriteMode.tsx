import type { Scene } from '../engine/types'
import { now } from '../engine/factories'
import { speakerName } from '../engine/lookup'
import { useProject, useProjectStore } from '../store/projectStore'
import { NODE_COLORS } from './GraphCanvas'

/**
 * Focused writing environment: the scene's nodes as a continuous document,
 * ordered by graph position (top→bottom, then left→right). Click a block to
 * edit it in the inspector; type directly into any body.
 */
export function WriteMode(props: { scene: Scene }) {
  const { scene } = props
  const project = useProject()
  const update = useProjectStore((s) => s.update)
  const selectNode = useProjectStore((s) => s.selectNode)
  const selectedNodeId = useProjectStore((s) => s.selectedNodeId)

  const ordered = [...scene.nodes].sort((a, b) => a.y - b.y || a.x - b.x)

  function setBody(nodeId: string, body: string) {
    update([`scene:${scene.id}`], (draft) => {
      const s = draft.scenes.find((x) => x.id === scene.id)
      const n = s?.nodes.find((x) => x.id === nodeId)
      if (n) {
        n.body = body
        n.updatedAt = now()
      }
    })
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl px-8 py-10">
        <h2 className="font-serif text-2xl text-zinc-100">{scene.title}</h2>
        {scene.situation && <p className="mt-2 text-sm text-zinc-500 italic">{scene.situation}</p>}
        <div className="mt-8 space-y-6">
          {ordered.map((node) => {
            const speaker = speakerName(project, node)
            const selected = node.id === selectedNodeId
            return (
              <div
                key={node.id}
                className={`-mx-3 rounded border px-3 py-2 ${
                  selected ? 'border-zinc-700 bg-zinc-900/40' : 'border-transparent hover:border-zinc-900'
                }`}
                onClick={() => selectNode(node.id)}
              >
                <div className="mb-1 flex items-center gap-2">
                  <span
                    className="text-[9px] font-bold tracking-widest uppercase"
                    style={{ color: NODE_COLORS[node.type] }}
                  >
                    {node.type}
                  </span>
                  {speaker && (
                    <span className="text-xs font-medium tracking-wide text-zinc-400 uppercase">
                      {speaker}
                    </span>
                  )}
                  {node.title && <span className="text-xs text-zinc-600">{node.title}</span>}
                  {node.conditions.length > 0 && (
                    <span className="text-[10px] text-zinc-600">◇ conditional</span>
                  )}
                </div>
                {node.type === 'jump' ? (
                  <p className="text-sm text-zinc-500 italic">
                    → jumps to {project.scenes.find((s) => s.id === node.jumpToSceneId)?.title ?? '?'}
                  </p>
                ) : (
                  <textarea
                    className="w-full resize-none border-none bg-transparent font-serif text-[15px] leading-relaxed text-zinc-200 placeholder:text-zinc-700 focus:outline-none"
                    value={node.body}
                    placeholder="Write…"
                    rows={Math.max(2, Math.ceil(node.body.length / 70))}
                    onChange={(e) => setBody(node.id, e.target.value)}
                  />
                )}
              </div>
            )
          })}
          {ordered.length === 0 && (
            <p className="text-sm text-zinc-600">No nodes yet — add them from the toolbar above.</p>
          )}
        </div>
      </div>
    </div>
  )
}

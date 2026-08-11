import { useMemo, useState } from 'react'
import { findLinesBySpeaker, speakerStats } from '../engine/corpus'
import { useProject, useProjectStore } from '../store/projectStore'

/**
 * "Show all lines" (spec v0.2 §22-25): every line attributed to a voice or
 * character across the project, grouped by scene, each line jumping straight
 * to its beat. One component serves both entity kinds.
 */
export function CorpusPanel(props: { speakerType: 'voice' | 'character'; speakerId: string }) {
  const project = useProject()
  const setView = useProjectStore((s) => s.setView)
  const selectScene = useProjectStore((s) => s.selectScene)
  const selectNode = useProjectStore((s) => s.selectNode)
  const [open, setOpen] = useState(false)

  const stats = useMemo(
    () => speakerStats(project, props.speakerType, props.speakerId),
    [project, props.speakerType, props.speakerId],
  )
  const lines = useMemo(
    () => (open ? findLinesBySpeaker(project, props.speakerType, props.speakerId) : []),
    [open, project, props.speakerType, props.speakerId],
  )

  const byScene = useMemo(() => {
    const groups = new Map<string, typeof lines>()
    for (const line of lines) {
      groups.set(line.sceneId, [...(groups.get(line.sceneId) ?? []), line])
    }
    return groups
  }, [lines])

  return (
    <div className="rounded border border-zinc-900 p-3">
      <div className="flex items-center justify-between">
        <div className="text-xs text-zinc-500">
          {stats.lineCount} line{stats.lineCount === 1 ? '' : 's'} · {stats.sceneCount} scene
          {stats.sceneCount === 1 ? '' : 's'}
          {props.speakerType === 'voice' && stats.checkCount > 0 && ` · ${stats.checkCount} checks`}
        </div>
        <button className="btn px-2 py-1 text-xs" onClick={() => setOpen(!open)}>
          {open ? 'Hide lines' : 'Show all lines'}
        </button>
      </div>

      {open && (
        <div className="mt-3 max-h-96 space-y-4 overflow-y-auto">
          {[...byScene.entries()].map(([sceneId, sceneLines]) => (
            <div key={sceneId}>
              <div className="mb-1 text-[10px] font-bold tracking-widest text-zinc-600 uppercase">
                {sceneLines[0]!.sceneTitle}
              </div>
              <div className="space-y-1">
                {sceneLines.map((line, i) => (
                  <button
                    key={i}
                    className="block w-full cursor-pointer rounded px-2 py-1 text-left hover:bg-zinc-900"
                    title={`Open beat “${line.nodeTitle}”`}
                    onClick={() => {
                      setView('story')
                      selectScene(line.sceneId)
                      selectNode(line.nodeId)
                    }}
                  >
                    <span className="font-serif text-sm text-zinc-300">“{line.body}”</span>
                    <span className="ml-2 text-[10px] text-zinc-600">
                      {line.nodeTitle}
                      {line.conditional && ' · ◇'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {lines.length === 0 && <p className="text-xs text-zinc-600">No lines yet.</p>}
        </div>
      )}
    </div>
  )
}

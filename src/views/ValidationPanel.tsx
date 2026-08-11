import { useMemo } from 'react'
import { validateProject, type Severity } from '../engine/validate'
import { useProject, useProjectStore } from '../store/projectStore'
import { Modal } from '../components/ui'

const SEVERITY_STYLE: Record<Severity, string> = {
  error: 'text-rose-400 border-rose-900/50',
  warning: 'text-amber-400 border-amber-900/50',
  info: 'text-zinc-400 border-zinc-800',
}

export function ValidationPanel(props: { onClose: () => void }) {
  const project = useProject()
  const setView = useProjectStore((s) => s.setView)
  const selectScene = useProjectStore((s) => s.selectScene)
  const selectNode = useProjectStore((s) => s.selectNode)

  const issues = useMemo(() => validateProject(project), [project])
  const order: Severity[] = ['error', 'warning', 'info']
  const sorted = [...issues].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity))

  return (
    <Modal title={`Validation — ${issues.length} issue${issues.length === 1 ? '' : 's'}`} onClose={props.onClose} wide>
      {sorted.length === 0 && (
        <p className="py-6 text-center text-sm text-emerald-500">
          No issues found. The story structure looks sound.
        </p>
      )}
      <div className="space-y-1.5">
        {sorted.map((issue) => (
          <button
            key={issue.id}
            className={`flex w-full cursor-pointer items-baseline gap-3 rounded border px-3 py-2 text-left hover:bg-zinc-900 ${SEVERITY_STYLE[issue.severity]}`}
            onClick={() => {
              if (issue.sceneId) {
                setView('story')
                selectScene(issue.sceneId)
                if (issue.nodeId) selectNode(issue.nodeId)
                props.onClose()
              }
            }}
          >
            <span className="w-16 shrink-0 text-[10px] font-bold tracking-widest uppercase">
              {issue.severity}
            </span>
            <span className="text-sm text-zinc-300">{issue.message}</span>
          </button>
        ))}
      </div>
    </Modal>
  )
}

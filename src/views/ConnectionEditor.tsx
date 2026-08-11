import type { Connection, Scene } from '../engine/types'
import { useProjectStore } from '../store/projectStore'
import { ConditionsEditor } from '../components/ConditionsEditor'
import { Field, NumberInput, Select, TextInput } from '../components/ui'

export function ConnectionEditor(props: { scene: Scene; connection: Connection }) {
  const { scene, connection } = props
  const update = useProjectStore((s) => s.update)
  const selectNode = useProjectStore((s) => s.selectNode)
  const selectConnection = useProjectStore((s) => s.selectConnection)

  const source = scene.nodes.find((n) => n.id === connection.sourceNodeId)
  const target = scene.nodes.find((n) => n.id === connection.targetNodeId)

  function patch(recipe: (c: Connection) => void) {
    update([`scene:${scene.id}`], (draft) => {
      const s = draft.scenes.find((x) => x.id === scene.id)
      const c = s?.connections.find((x) => x.id === connection.id)
      if (c) recipe(c)
    })
  }

  return (
    <div className="space-y-5 p-4">
      <div className="flex items-center justify-between">
        <span className="section-title">Connection</span>
        <button
          className="btn btn-ghost btn-danger px-2 py-0.5 text-xs"
          onClick={() => {
            update([`scene:${scene.id}`], (draft) => {
              const s = draft.scenes.find((x) => x.id === scene.id)
              if (s) s.connections = s.connections.filter((c) => c.id !== connection.id)
            })
            selectConnection(null)
          }}
        >
          Delete
        </button>
      </div>

      <div className="flex items-center gap-2 text-xs text-zinc-400">
        <button className="btn btn-ghost px-1.5 py-0.5" onClick={() => selectNode(source?.id ?? null)}>
          {source?.title || source?.type || '?'}
        </button>
        <span className="text-zinc-600">→</span>
        <button className="btn btn-ghost px-1.5 py-0.5" onClick={() => selectNode(target?.id ?? null)}>
          {target?.title || target?.type || '?'}
        </button>
      </div>

      <Field
        label={connection.checkResult ? 'Narrative title' : 'Label'}
        hint={
          source?.type === 'choice'
            ? 'Shown to the player as the choice option.'
            : connection.checkResult
              ? `The dramatic name of this ${connection.checkResult} outcome — writer-only, never shown to the player.`
              : 'Optional.'
        }
      >
        <TextInput
          value={connection.label}
          onChange={(v) => patch((c) => (c.label = v))}
          placeholder={connection.checkResult ? 'e.g. “The Date Doesn\'t Fit”' : undefined}
        />
      </Field>

      {source?.type === 'check' && (
        <Field label="Check outcome">
          <Select
            value={connection.checkResult ?? ''}
            onChange={(v) => patch((c) => (c.checkResult = (v || null) as Connection['checkResult']))}
            options={[
              { value: 'success', label: 'On success' },
              { value: 'failure', label: 'On failure' },
            ]}
            placeholder="(always)"
          />
        </Field>
      )}

      <Field label="Priority" hint="Lower numbers are tried first when auto-advancing.">
        <NumberInput
          value={connection.priority}
          onChange={(v) => patch((c) => (c.priority = v))}
          className="w-24"
        />
      </Field>

      <Field
        label="Conditions"
        hint={
          source?.type === 'choice'
            ? 'This option only appears when these pass.'
            : 'This path can only be followed when these pass.'
        }
      >
        <ConditionsEditor
          conditions={connection.conditions}
          mode={connection.conditionMode}
          onChange={(conditions, mode) =>
            patch((c) => {
              c.conditions = conditions
              c.conditionMode = mode
            })
          }
        />
      </Field>
    </div>
  )
}

import type { NarrativeNode, NodeType, Scene, SpeakerType } from '../engine/types'
import { createConnection, createNode, now } from '../engine/factories'
import { useProject, useProjectStore } from '../store/projectStore'
import { ConditionsEditor } from '../components/ConditionsEditor'
import { EffectsEditor } from '../components/EffectsEditor'
import { ImageStrip } from '../components/ImageStrip'
import { Field, NumberInput, Select, TagEditor, TextArea, TextInput } from '../components/ui'
import { NODE_COLORS } from './GraphCanvas'

const NODE_TYPE_OPTIONS: { value: NodeType; label: string }[] = [
  { value: 'beat', label: 'Beat' },
  { value: 'description', label: 'Description (legacy)' },
  { value: 'dialogue', label: 'Dialogue (legacy)' },
  { value: 'thought', label: 'Thought (legacy)' },
  { value: 'choice', label: 'Choice' },
  { value: 'check', label: 'Check' },
  { value: 'outcome', label: 'Outcome' },
  { value: 'jump', label: 'Jump' },
]

export function NodeEditor(props: {
  scene: Scene
  node: NarrativeNode
  onDelete: () => void
  onShowInGraph?: (nodeId: string) => void
}) {
  const { scene, node } = props
  const project = useProject()
  const update = useProjectStore((s) => s.update)
  const selectConnection = useProjectStore((s) => s.selectConnection)

  function patch(recipe: (n: NarrativeNode) => void) {
    update([`scene:${scene.id}`], (draft) => {
      const s = draft.scenes.find((x) => x.id === scene.id)
      const n = s?.nodes.find((x) => x.id === node.id)
      if (n) {
        recipe(n)
        n.updatedAt = now()
      }
    })
  }

  const outgoing = scene.connections.filter((c) => c.sourceNodeId === node.id)
  const showSpeaker = node.type === 'dialogue' || node.type === 'thought' || node.type === 'outcome'

  function addChoiceOption() {
    update([`scene:${scene.id}`], (draft) => {
      const s = draft.scenes.find((x) => x.id === scene.id)
      if (!s) return
      const target = createNode(scene.id, 'outcome', node.x + outgoing.length * 260 - 260, node.y + 180)
      s.nodes.push(target)
      const conn = createConnection(scene.id, node.id, target.id)
      conn.label = `Option ${outgoing.length + 1}`
      s.connections.push(conn)
    })
  }

  return (
    <div className="space-y-5 p-4">
      <div className="flex items-center justify-between">
        <span
          className="text-[11px] font-bold tracking-widest uppercase"
          style={{ color: NODE_COLORS[node.type] }}
        >
          {node.type}
        </span>
        <div className="flex items-center gap-1">
          {scene.entryNodeId !== node.id && (
            <button
              className="btn btn-ghost px-2 py-0.5 text-xs text-zinc-500"
              onClick={() =>
                update([`scene:${scene.id}`], (draft) => {
                  const s = draft.scenes.find((x) => x.id === scene.id)
                  if (s) s.entryNodeId = node.id
                })
              }
            >
              Make entry
            </button>
          )}
          {scene.entryNodeId === node.id && (
            <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] tracking-wider text-zinc-400">
              ENTRY
            </span>
          )}
          {props.onShowInGraph && (
            <button
              className="btn btn-ghost px-2 py-0.5 text-xs text-zinc-500"
              title="Show in Graph"
              onClick={() => props.onShowInGraph!(node.id)}
            >
              ⌗ Graph
            </button>
          )}
          <button className="btn btn-ghost btn-danger px-2 py-0.5 text-xs" onClick={props.onDelete}>
            Delete
          </button>
        </div>
      </div>

      <Field label="Type">
        <Select
          value={node.type}
          onChange={(v) =>
            patch((n) => {
              n.type = v as NodeType
              if (n.type === 'check' && !n.check) n.check = { variableId: null, difficulty: 5 }
            })
          }
          options={NODE_TYPE_OPTIONS}
        />
      </Field>

      <Field label="Title" hint="Internal label shown on the graph.">
        <TextInput value={node.title} onChange={(v) => patch((n) => (n.title = v))} />
      </Field>

      {showSpeaker && (
        <Field label="Speaker">
          <div className="flex gap-2">
            <Select
              value={node.speakerType}
              onChange={(v) =>
                patch((n) => {
                  n.speakerType = v as SpeakerType
                  n.speakerId = null
                })
              }
              options={[
                { value: 'none', label: 'None' },
                { value: 'voice', label: 'Internal voice' },
                { value: 'character', label: 'Character' },
              ]}
            />
            {node.speakerType === 'voice' && (
              <Select
                value={node.speakerId ?? ''}
                onChange={(v) => patch((n) => (n.speakerId = v || null))}
                options={project.voices.map((x) => ({ value: x.id, label: x.name }))}
                placeholder="voice…"
              />
            )}
            {node.speakerType === 'character' && (
              <Select
                value={node.speakerId ?? ''}
                onChange={(v) => patch((n) => (n.speakerId = v || null))}
                options={project.characters.map((x) => ({ value: x.id, label: x.name }))}
                placeholder="character…"
              />
            )}
          </div>
        </Field>
      )}

      {node.type === 'beat' && (
        <p className="rounded border border-zinc-800 bg-zinc-900/40 p-2.5 text-xs text-zinc-500">
          {node.content.length} line{node.content.length === 1 ? '' : 's'}
          {(() => {
            const voices = [
              ...new Set(
                node.content
                  .filter((i) => i.type === 'thought' && i.speakerId)
                  .map((i) => project.voices.find((v) => v.id === i.speakerId)?.name)
                  .filter(Boolean),
              ),
            ]
            const choices = node.content.filter((i) => i.type === 'choice').length
            return `${voices.length ? ` · ${voices.join(', ')}` : ''}${choices ? ` · ${choices} choice` : ''}`
          })()}
          . Write and edit the lines in <span className="text-zinc-300">Writer</span> view — this
          panel edits the beat's own conditions, effects and metadata.
        </p>
      )}

      {node.type !== 'jump' && node.type !== 'beat' && (
        <Field label={node.type === 'choice' ? 'Prompt' : 'Body'}>
          <TextArea
            serif
            rows={6}
            value={node.body}
            onChange={(v) => patch((n) => (n.body = v))}
            placeholder="Write the narrative text…"
          />
        </Field>
      )}

      {node.type === 'check' && (
        <div className="space-y-3 rounded border border-emerald-900/40 bg-emerald-950/10 p-3">
          <span className="section-title text-emerald-600">Check</span>
          <Field label="Skill / variable">
            <Select
              value={node.check?.variableId ?? ''}
              onChange={(v) => patch((n) => (n.check = { variableId: v || null, difficulty: n.check?.difficulty ?? 5 }))}
              options={project.variables
                .filter((v) => v.type === 'number')
                .map((v) => ({ value: v.id, label: v.name }))}
              placeholder="variable…"
            />
          </Field>
          <Field label="Difficulty">
            <NumberInput
              value={node.check?.difficulty ?? 5}
              onChange={(v) => patch((n) => (n.check = { variableId: n.check?.variableId ?? null, difficulty: v }))}
              className="w-24"
            />
          </Field>
          <p className="text-xs text-zinc-500">
            Deterministic while writing: passes when the variable ≥ difficulty. Dice mode can be
            enabled in Play.
          </p>

          {/* Narrative branch titles (v0.4): the writer names what each
              outcome MEANS; success/failure stays the technical type. */}
          {outgoing
            .filter((c) => c.checkResult)
            .map((conn) => {
              const target = scene.nodes.find((n) => n.id === conn.targetNodeId)
              return (
                <div key={conn.id} className="rounded border border-zinc-800/70 p-2">
                  <div className="mb-1 flex items-baseline justify-between">
                    <span
                      className={`text-[10px] font-bold tracking-widest uppercase ${
                        conn.checkResult === 'success' ? 'text-emerald-600' : 'text-rose-500'
                      }`}
                    >
                      {conn.checkResult} branch
                    </span>
                    <button
                      className="cursor-pointer text-[10px] text-zinc-600 hover:text-zinc-300"
                      onClick={() => selectConnection(conn.id)}
                    >
                      leads to {target?.title || target?.type || '?'} →
                    </button>
                  </div>
                  <TextInput
                    value={conn.label}
                    placeholder="Add narrative title — e.g. “The Date Doesn't Fit”"
                    onChange={(v) =>
                      update([`scene:${scene.id}`], (draft) => {
                        const c = draft.scenes
                          .find((x) => x.id === scene.id)
                          ?.connections.find((x) => x.id === conn.id)
                        if (c) c.label = v
                      })
                    }
                  />
                </div>
              )
            })}
          {!outgoing.some((c) => c.checkResult === 'failure') && (
            <p className="text-xs text-amber-500">⚠ This check has no failure outcome.</p>
          )}
        </div>
      )}

      {node.type === 'jump' && (
        <Field label="Jump to scene">
          <Select
            value={node.jumpToSceneId ?? ''}
            onChange={(v) => patch((n) => (n.jumpToSceneId = v || null))}
            options={project.scenes
              .filter((s) => s.id !== scene.id)
              .map((s) => ({ value: s.id, label: s.title }))}
            placeholder="scene…"
          />
        </Field>
      )}

      <Field
        label="Conditions"
        hint="When do these lines appear? No conditions = always visible."
      >
        <ConditionsEditor
          conditions={node.conditions}
          mode={node.conditionMode}
          onChange={(conditions, mode) =>
            patch((n) => {
              n.conditions = conditions
              n.conditionMode = mode
            })
          }
        />
      </Field>

      <Field label="Effects" hint="Applied when this node is shown.">
        <EffectsEditor
          effects={node.effects}
          onChange={(effects) => patch((n) => (n.effects = effects))}
        />
      </Field>

      {/* Outgoing connections / choice options */}
      <div>
        <label className="label">{node.type === 'choice' ? 'Options' : 'Leads to'}</label>
        <div className="space-y-1.5">
          {outgoing.map((c) => {
            const target = scene.nodes.find((n) => n.id === c.targetNodeId)
            return (
              <button
                key={c.id}
                className="flex w-full cursor-pointer items-center justify-between rounded border border-zinc-800 bg-zinc-900/40 px-2 py-1.5 text-left hover:border-zinc-600"
                onClick={() => selectConnection(c.id)}
                title="Edit connection"
              >
                <span className="truncate text-xs text-zinc-300">
                  {c.label || '(no label)'}
                  {c.checkResult && (
                    <span className={c.checkResult === 'success' ? 'text-emerald-500' : 'text-rose-400'}>
                      {' '}
                      · {c.checkResult}
                    </span>
                  )}
                  {c.conditions.length > 0 && <span className="text-zinc-500"> · ◇{c.conditions.length}</span>}
                </span>
                <span className="ml-2 shrink-0 text-xs text-zinc-600">
                  → {target?.title || target?.type || '?'}
                </span>
              </button>
            )
          })}
          {outgoing.length === 0 && (
            <p className="text-xs text-zinc-600">
              No outgoing connections — drag from this node's bottom handle in the graph.
            </p>
          )}
          {node.type === 'choice' && (
            <button className="btn w-full justify-center text-xs" onClick={addChoiceOption}>
              + Add option (creates a connected outcome)
            </button>
          )}
        </div>
      </div>

      <Field label="Images">
        <ImageStrip imageIds={node.imageIds} onChange={(ids) => patch((n) => (n.imageIds = ids))} />
      </Field>

      <Field label="Tags">
        <TagEditor tags={node.tags} onChange={(tags) => patch((n) => (n.tags = tags))} />
      </Field>

      <Field label="Writer notes">
        <TextArea rows={3} value={node.notes} onChange={(v) => patch((n) => (n.notes = v))} />
      </Field>

      {/* Jump straight into a playtest from this node */}
      <PlayFromHere sceneId={scene.id} nodeId={node.id} />
    </div>
  )
}

function PlayFromHere(props: { sceneId: string; nodeId: string }) {
  const setView = useProjectStore((s) => s.setView)
  const setPlayFrom = useProjectStore((s) => s.setPlayFrom)
  return (
    <button
      className="btn w-full justify-center"
      onClick={() => {
        setPlayFrom({ sceneId: props.sceneId, nodeId: props.nodeId })
        setView('play')
      }}
    >
      ▶ Play from here
    </button>
  )
}

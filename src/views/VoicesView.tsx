import { useState } from 'react'
import type { Voice } from '../engine/types'
import { createVoice } from '../engine/factories'
import { findReferences } from '../engine/references'
import { useProject, useProjectStore } from '../store/projectStore'
import { ConfirmDelete, Field, ListDetail, Select, TextArea, TextInput } from '../components/ui'
import { CorpusPanel } from '../components/CorpusPanel'

export function VoicesView() {
  const project = useProject()
  const update = useProjectStore((s) => s.update)
  const updateWithDeletes = useProjectStore((s) => s.updateWithDeletes)
  const [selectedId, setSelectedId] = useState<string | null>(project.voices[0]?.id ?? null)
  const [deleting, setDeleting] = useState<Voice | null>(null)

  const voice = project.voices.find((v) => v.id === selectedId) ?? null

  function patch(id: string, recipe: (v: Voice) => void) {
    update([`voice:${id}`], (draft) => {
      const v = draft.voices.find((x) => x.id === id)
      if (v) recipe(v)
    })
  }

  const textFields: [keyof Voice & string, string, number, string][] = [
    ['voiceFunction', 'Function', 2, 'What this voice does, e.g. "Reads physical evidence."'],
    ['personality', 'Personality', 2, ''],
    ['worldview', 'Worldview', 3, ''],
    ['writingRules', 'Writing rules', 4, 'What this voice does and does not say.'],
    ['forbiddenBehaviors', 'Forbidden behaviors', 3, ''],
    ['notes', 'Writer notes', 3, ''],
  ]

  return (
    <>
      <ListDetail
        items={project.voices.map((v) => ({ id: v.id, title: v.name, subtitle: v.shortDescription }))}
        selectedId={selectedId}
        onSelect={setSelectedId}
        addLabel="Voice"
        onAdd={() => {
          const v = createVoice('New Voice')
          update([`voice:${v.id}`], (draft) => {
            draft.voices.push(v)
          })
          setSelectedId(v.id)
        }}
      >
        {voice ? (
          <div className="mx-auto max-w-2xl space-y-5 p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 space-y-4">
                <Field label="Name">
                  <TextInput value={voice.name} onChange={(v) => patch(voice.id, (x) => (x.name = v))} />
                </Field>
                <Field label="Short description">
                  <TextInput
                    value={voice.shortDescription}
                    onChange={(v) => patch(voice.id, (x) => (x.shortDescription = v))}
                  />
                </Field>
              </div>
              <button className="btn btn-danger shrink-0" onClick={() => setDeleting(voice)}>
                Delete
              </button>
            </div>

            <CorpusPanel speakerType="voice" speakerId={voice.id} />

            <Field
              label="Associated variable"
              hint="The skill whose value gates this voice's checks."
            >
              <Select
                value={voice.associatedVariableId ?? ''}
                onChange={(v) => patch(voice.id, (x) => (x.associatedVariableId = v || null))}
                options={project.variables
                  .filter((v) => v.type === 'number')
                  .map((v) => ({ value: v.id, label: v.name }))}
                placeholder="(none)"
              />
            </Field>

            {textFields.map(([key, label, rows, hint]) => (
              <Field key={key} label={label} hint={hint || undefined}>
                <TextArea
                  rows={rows}
                  value={voice[key] as string}
                  onChange={(v) => patch(voice.id, (x) => ((x as unknown as Record<string, unknown>)[key] = v))}
                />
              </Field>
            ))}

            <Field label="Examples" hint="One per line. GOOD / BAD lines help future writers.">
              <TextArea
                rows={4}
                value={voice.examples.join('\n')}
                onChange={(v) =>
                  patch(voice.id, (x) => (x.examples = v.split('\n').filter((l) => l.trim() !== '')))
                }
              />
            </Field>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-zinc-600">
            Select or create an internal voice.
          </div>
        )}
      </ListDetail>

      {deleting && (
        <ConfirmDelete
          title="Delete voice"
          message={`Delete “${deleting.name}”?`}
          references={findReferences(project, 'voice', deleting.id).map((r) => r.description)}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            updateWithDeletes([], [`voice:${deleting.id}`], (draft) => {
              draft.voices = draft.voices.filter((v) => v.id !== deleting.id)
            })
            setSelectedId(project.voices.find((v) => v.id !== deleting.id)?.id ?? null)
            setDeleting(null)
          }}
        />
      )}
    </>
  )
}

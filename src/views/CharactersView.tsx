import { useState } from 'react'
import type { Character } from '../engine/types'
import { createCharacter } from '../engine/factories'
import { findReferences } from '../engine/references'
import { useProject, useProjectStore } from '../store/projectStore'
import { ImageStrip } from '../components/ImageStrip'
import { ConfirmDelete, Field, ListDetail, Select, TagEditor, TextArea, TextInput } from '../components/ui'
import { CorpusPanel } from '../components/CorpusPanel'
import { KnowledgePanel } from './Inspector'
import { createKnowledgeEntry } from '../engine/factories'
import type { KnowledgeType } from '../engine/types'

export function CharactersView() {
  const project = useProject()
  const update = useProjectStore((s) => s.update)
  const updateWithDeletes = useProjectStore((s) => s.updateWithDeletes)
  const [selectedId, setSelectedId] = useState<string | null>(project.characters[0]?.id ?? null)
  const [deleting, setDeleting] = useState<Character | null>(null)

  const character = project.characters.find((c) => c.id === selectedId) ?? null

  function patch(id: string, recipe: (c: Character) => void) {
    update([`character:${id}`], (draft) => {
      const c = draft.characters.find((x) => x.id === id)
      if (c) recipe(c)
    })
  }

  const textFields: [keyof Character & string, string, number][] = [
    ['shortDescription', 'Short description', 2],
    ['biography', 'Biography', 5],
    ['worldview', 'Worldview', 3],
    ['motivations', 'Motivations', 3],
    ['fears', 'Fears', 2],
    ['secrets', 'Secrets', 3],
    ['speakingStyle', 'Speaking style', 3],
    ['notes', 'Writer notes', 3],
  ]

  return (
    <>
      <ListDetail
        items={project.characters.map((c) => ({ id: c.id, title: c.name, subtitle: c.role }))}
        selectedId={selectedId}
        onSelect={setSelectedId}
        addLabel="Character"
        onAdd={() => {
          const c = createCharacter('New Character')
          update([`character:${c.id}`], (draft) => {
            draft.characters.push(c)
          })
          setSelectedId(c.id)
        }}
      >
        {character ? (
          <div className="mx-auto max-w-2xl space-y-5 p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 space-y-4">
                <Field label="Name">
                  <TextInput value={character.name} onChange={(v) => patch(character.id, (c) => (c.name = v))} />
                </Field>
                <Field label="Role">
                  <TextInput value={character.role} onChange={(v) => patch(character.id, (c) => (c.role = v))} />
                </Field>
              </div>
              <button className="btn btn-danger shrink-0" onClick={() => setDeleting(character)}>
                Delete
              </button>
            </div>

            <CorpusPanel speakerType="character" speakerId={character.id} />

            {/* Story memory registry: what this character CAN know/believe.
                Effects grant these during the story; conditions test them. */}
            <div className="rounded border border-zinc-900 p-3">
              <div className="mb-1 flex items-center justify-between">
                <span className="section-title">Knowledge & beliefs</span>
                <button
                  className="btn px-2 py-0.5 text-xs"
                  onClick={() =>
                    patch(character.id, (c) => {
                      c.knowledge.push(createKnowledgeEntry())
                    })
                  }
                >
                  + Add entry
                </button>
              </div>
              <p className="mb-2 text-[11px] text-zinc-600">
                Grant these with the “Character learns” effect; test them with the “Character knows”
                condition. Knowledge is per-character — it never leaks between characters.
              </p>
              <div className="space-y-2">
                {character.knowledge.map((entry, idx) => (
                  <div key={entry.id} className="space-y-1.5 rounded border border-zinc-900 p-2">
                    <div className="flex items-center gap-1.5">
                      <Select
                        value={entry.type}
                        onChange={(v) =>
                          patch(character.id, (c) => (c.knowledge[idx]!.type = v as KnowledgeType))
                        }
                        options={[
                          { value: 'knowledge', label: 'Knows' },
                          { value: 'belief', label: 'Believes' },
                          { value: 'secret', label: 'Secret' },
                          { value: 'witnessed', label: 'Witnessed' },
                        ]}
                      />
                      <label className="flex shrink-0 items-center gap-1 text-[11px] text-zinc-500">
                        <input
                          type="checkbox"
                          checked={entry.initiallyKnown}
                          onChange={(e) =>
                            patch(character.id, (c) => (c.knowledge[idx]!.initiallyKnown = e.target.checked))
                          }
                        />
                        from the start
                      </label>
                      <button
                        className="ml-auto cursor-pointer px-1 text-xs text-zinc-700 hover:text-red-400"
                        title="Delete entry"
                        onClick={() => patch(character.id, (c) => c.knowledge.splice(idx, 1))}
                      >
                        ×
                      </button>
                    </div>
                    <input
                      className="input px-2 py-1 text-xs"
                      placeholder="What they know / believe…"
                      value={entry.text}
                      onChange={(e) => patch(character.id, (c) => (c.knowledge[idx]!.text = e.target.value))}
                    />
                    <div className="flex items-center gap-1.5">
                      <Select
                        value={entry.evidenceIds[0] ?? ''}
                        onChange={(v) =>
                          patch(character.id, (c) => (c.knowledge[idx]!.evidenceIds = v ? [v] : []))
                        }
                        options={project.evidence.map((e) => ({ value: e.id, label: `Evidence: ${e.title}` }))}
                        placeholder="(no linked evidence)"
                      />
                      <input
                        className="input px-2 py-1 text-[11px]"
                        placeholder="Source note — where this is usually learned…"
                        value={entry.sourceNote}
                        onChange={(e) =>
                          patch(character.id, (c) => (c.knowledge[idx]!.sourceNote = e.target.value))
                        }
                      />
                    </div>
                  </div>
                ))}
                {character.knowledge.length === 0 && (
                  <p className="text-xs text-zinc-700">No entries yet.</p>
                )}
              </div>
            </div>

            {character.knowledge.length > 0 && <KnowledgePanel character={character} scene={null} />}

            <Field label="Portraits / reference images">
              <ImageStrip
                large
                imageIds={character.imageIds}
                onChange={(ids) => patch(character.id, (c) => (c.imageIds = ids))}
              />
            </Field>

            {textFields.map(([key, label, rows]) => (
              <Field key={key} label={label}>
                <TextArea
                  rows={rows}
                  value={character[key] as string}
                  onChange={(v) => patch(character.id, (c) => ((c as unknown as Record<string, unknown>)[key] = v))}
                />
              </Field>
            ))}

            <Field label="Tags">
              <TagEditor tags={character.tags} onChange={(tags) => patch(character.id, (c) => (c.tags = tags))} />
            </Field>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-zinc-600">
            Select or create a character.
          </div>
        )}
      </ListDetail>

      {deleting && (
        <ConfirmDelete
          title="Delete character"
          message={`Delete “${deleting.name}”?`}
          references={findReferences(project, 'character', deleting.id).map((r) => r.description)}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            updateWithDeletes([], [`character:${deleting.id}`], (draft) => {
              draft.characters = draft.characters.filter((c) => c.id !== deleting.id)
            })
            setSelectedId(project.characters.find((c) => c.id !== deleting.id)?.id ?? null)
            setDeleting(null)
          }}
        />
      )}
    </>
  )
}

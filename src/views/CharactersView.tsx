import { useState } from 'react'
import type { Character } from '../engine/types'
import { createCharacter } from '../engine/factories'
import { findReferences } from '../engine/references'
import { useProject, useProjectStore } from '../store/projectStore'
import { ImageStrip } from '../components/ImageStrip'
import { ConfirmDelete, Field, ListDetail, TagEditor, TextArea, TextInput } from '../components/ui'
import { CorpusPanel } from '../components/CorpusPanel'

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

import { useState } from 'react'
import type {
  AttachmentKind,
  Evidence,
  EvidenceStatus,
  KnowledgeCard,
  PerspectiveType,
} from '../engine/types'
import { createCard, createEvidence, uuid } from '../engine/factories'
import { findReferences } from '../engine/references'
import { useProject, useProjectStore } from '../store/projectStore'
import { ImageStrip } from '../components/ImageStrip'
import {
  ConfirmDelete,
  Field,
  ListDetail,
  Select,
  TagEditor,
  TextArea,
  TextInput,
} from '../components/ui'

const STATUS_OPTIONS: { value: EvidenceStatus; label: string }[] = [
  { value: 'unknown', label: 'Unknown' },
  { value: 'observed', label: 'Observed' },
  { value: 'disputed', label: 'Disputed' },
  { value: 'corroborated', label: 'Corroborated' },
  { value: 'contradicted', label: 'Contradicted' },
  { value: 'resolved', label: 'Resolved' },
]

const PERSPECTIVE_OPTIONS: { value: PerspectiveType; label: string }[] = [
  { value: 'convention', label: 'Conventional view' },
  { value: 'character', label: 'Character' },
  { value: 'voice', label: 'Internal voice' },
  { value: 'other', label: 'Other' },
]

export function EvidenceView() {
  const project = useProject()
  const update = useProjectStore((s) => s.update)
  const updateWithDeletes = useProjectStore((s) => s.updateWithDeletes)
  const [selectedId, setSelectedId] = useState<string | null>(project.evidence[0]?.id ?? null)
  const [deleting, setDeleting] = useState<Evidence | null>(null)

  const evidence = project.evidence.find((e) => e.id === selectedId) ?? null
  const linkedCard = evidence ? project.cards.find((c) => c.evidenceId === evidence.id) : null

  function patch(id: string, recipe: (e: Evidence) => void) {
    update([`evidence:${id}`], (draft) => {
      const e = draft.evidence.find((x) => x.id === id)
      if (e) recipe(e)
    })
  }

  function patchCard(id: string, recipe: (c: KnowledgeCard) => void) {
    update([`card:${id}`], (draft) => {
      const c = draft.cards.find((x) => x.id === id)
      if (c) recipe(c)
    })
  }

  return (
    <>
      <ListDetail
        items={project.evidence.map((e) => ({
          id: e.id,
          title: e.title,
          subtitle: `${e.evidenceType || 'evidence'} · ${e.status}`,
        }))}
        selectedId={selectedId}
        onSelect={setSelectedId}
        addLabel="Evidence"
        onAdd={() => {
          const e = createEvidence('New Evidence')
          update([`evidence:${e.id}`], (draft) => {
            draft.evidence.push(e)
          })
          setSelectedId(e.id)
        }}
      >
        {evidence ? (
          <div className="mx-auto max-w-2xl space-y-5 p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="grid flex-1 grid-cols-2 gap-4">
                <Field label="Title">
                  <TextInput value={evidence.title} onChange={(v) => patch(evidence.id, (e) => (e.title = v))} />
                </Field>
                <Field label="Type">
                  <TextInput
                    value={evidence.evidenceType}
                    onChange={(v) => patch(evidence.id, (e) => (e.evidenceType = v))}
                    placeholder="Physical / Inscription / Document…"
                  />
                </Field>
                <Field label="Status">
                  <Select
                    value={evidence.status}
                    onChange={(v) => patch(evidence.id, (e) => (e.status = v as EvidenceStatus))}
                    options={STATUS_OPTIONS}
                  />
                </Field>
                <Field label="Discovery scene">
                  <Select
                    value={evidence.discoverySceneId ?? ''}
                    onChange={(v) => patch(evidence.id, (e) => (e.discoverySceneId = v || null))}
                    options={project.scenes.map((s) => ({ value: s.id, label: s.title }))}
                    placeholder="(anywhere)"
                  />
                </Field>
              </div>
              <button className="btn btn-danger shrink-0" onClick={() => setDeleting(evidence)}>
                Delete
              </button>
            </div>

            <Field label="Description" hint="What the player encounters — not what it means.">
              <TextArea
                serif
                rows={3}
                value={evidence.description}
                onChange={(v) => patch(evidence.id, (e) => (e.description = v))}
              />
            </Field>

            <Field label="Images">
              <ImageStrip
                large
                imageIds={evidence.imageIds}
                onChange={(ids) => patch(evidence.id, (e) => (e.imageIds = ids))}
              />
            </Field>

            {/* Interpretations: evidence never equals objective truth. */}
            <div>
              <label className="label">Interpretations</label>
              <p className="mb-2 text-xs text-zinc-600">
                Evidence is what the player encountered — each perspective reads it differently.
              </p>
              <div className="space-y-3">
                {evidence.interpretations.map((interp, idx) => (
                  <div key={interp.id} className="space-y-2 rounded border border-zinc-800 p-3">
                    <div className="flex items-center gap-2">
                      <TextInput
                        value={interp.title}
                        placeholder="Interpretation title"
                        onChange={(v) =>
                          patch(evidence.id, (e) => (e.interpretations[idx]!.title = v))
                        }
                      />
                      <Select
                        value={interp.perspectiveType}
                        onChange={(v) =>
                          patch(evidence.id, (e) => {
                            e.interpretations[idx]!.perspectiveType = v as PerspectiveType
                            e.interpretations[idx]!.perspectiveId = null
                          })
                        }
                        options={PERSPECTIVE_OPTIONS}
                      />
                      {interp.perspectiveType === 'character' && (
                        <Select
                          value={interp.perspectiveId ?? ''}
                          onChange={(v) =>
                            patch(evidence.id, (e) => (e.interpretations[idx]!.perspectiveId = v || null))
                          }
                          options={project.characters.map((c) => ({ value: c.id, label: c.name }))}
                          placeholder="who…"
                        />
                      )}
                      {interp.perspectiveType === 'voice' && (
                        <Select
                          value={interp.perspectiveId ?? ''}
                          onChange={(v) =>
                            patch(evidence.id, (e) => (e.interpretations[idx]!.perspectiveId = v || null))
                          }
                          options={project.voices.map((c) => ({ value: c.id, label: c.name }))}
                          placeholder="voice…"
                        />
                      )}
                      <button
                        className="btn btn-ghost px-1.5 py-0.5 text-zinc-600"
                        onClick={() =>
                          patch(evidence.id, (e) => e.interpretations.splice(idx, 1))
                        }
                      >
                        ×
                      </button>
                    </div>
                    <TextArea
                      serif
                      rows={2}
                      value={interp.text}
                      placeholder="What this perspective believes the evidence means…"
                      onChange={(v) => patch(evidence.id, (e) => (e.interpretations[idx]!.text = v))}
                    />
                  </div>
                ))}
                <button
                  className="btn text-xs"
                  onClick={() =>
                    patch(evidence.id, (e) =>
                      e.interpretations.push({
                        id: uuid(),
                        title: '',
                        perspectiveType: 'convention',
                        perspectiveId: null,
                        text: '',
                        notes: '',
                      }),
                    )
                  }
                >
                  + Add interpretation
                </button>
              </div>
            </div>

            {/* Research attachments */}
            <div>
              <label className="label">Research attachments</label>
              <div className="space-y-1.5">
                {evidence.attachments.map((att, idx) => (
                  <div key={att.id} className="flex items-center gap-1.5">
                    <Select
                      value={att.kind}
                      onChange={(v) =>
                        patch(evidence.id, (e) => (e.attachments[idx]!.kind = v as AttachmentKind))
                      }
                      options={[
                        { value: 'url', label: 'URL' },
                        { value: 'note', label: 'Note' },
                        { value: 'citation', label: 'Citation' },
                      ]}
                    />
                    <TextInput
                      value={att.value}
                      placeholder={att.kind === 'url' ? 'https://…' : 'text…'}
                      onChange={(v) => patch(evidence.id, (e) => (e.attachments[idx]!.value = v))}
                    />
                    <button
                      className="btn btn-ghost px-1.5 py-0.5 text-zinc-600"
                      onClick={() => patch(evidence.id, (e) => e.attachments.splice(idx, 1))}
                    >
                      ×
                    </button>
                  </div>
                ))}
                <button
                  className="btn text-xs"
                  onClick={() =>
                    patch(evidence.id, (e) =>
                      e.attachments.push({ id: uuid(), kind: 'url', label: '', value: '' }),
                    )
                  }
                >
                  + Add attachment
                </button>
              </div>
            </div>

            <Field label="Historical context">
              <TextArea
                rows={3}
                value={evidence.historicalContext}
                onChange={(v) => patch(evidence.id, (e) => (e.historicalContext = v))}
              />
            </Field>

            <Field label="Source notes">
              <TextArea
                rows={2}
                value={evidence.sourceNotes}
                onChange={(v) => patch(evidence.id, (e) => (e.sourceNotes = v))}
              />
            </Field>

            {/* Knowledge card */}
            <div className="rounded border border-zinc-800 p-3">
              <div className="flex items-center justify-between">
                <span className="section-title">Knowledge card</span>
                {!linkedCard && (
                  <button
                    className="btn text-xs"
                    onClick={() => {
                      const c = createCard(evidence.title)
                      c.evidenceId = evidence.id
                      update([`card:${c.id}`], (draft) => {
                        draft.cards.push(c)
                      })
                    }}
                  >
                    Create card from this evidence
                  </button>
                )}
              </div>
              {linkedCard && (
                <div className="mt-3 space-y-3">
                  <Field label="Card title">
                    <TextInput
                      value={linkedCard.title}
                      onChange={(v) => patchCard(linkedCard.id, (c) => (c.title = v))}
                    />
                  </Field>
                  <Field label="Card text" hint="Usable in conditions: “player has card …”.">
                    <TextArea
                      serif
                      rows={2}
                      value={linkedCard.description}
                      onChange={(v) => patchCard(linkedCard.id, (c) => (c.description = v))}
                    />
                  </Field>
                  <button
                    className="btn btn-danger text-xs"
                    onClick={() =>
                      updateWithDeletes([], [`card:${linkedCard.id}`], (draft) => {
                        draft.cards = draft.cards.filter((c) => c.id !== linkedCard.id)
                      })
                    }
                  >
                    Delete card
                  </button>
                </div>
              )}
            </div>

            <Field label="Tags">
              <TagEditor tags={evidence.tags} onChange={(tags) => patch(evidence.id, (e) => (e.tags = tags))} />
            </Field>

            <Field label="Writer notes">
              <TextArea rows={2} value={evidence.notes} onChange={(v) => patch(evidence.id, (e) => (e.notes = v))} />
            </Field>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-zinc-600">
            Select or create evidence.
          </div>
        )}
      </ListDetail>

      {deleting && (
        <ConfirmDelete
          title="Delete evidence"
          message={`Delete “${deleting.title}”?`}
          references={findReferences(project, 'evidence', deleting.id).map((r) => r.description)}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            updateWithDeletes([], [`evidence:${deleting.id}`], (draft) => {
              draft.evidence = draft.evidence.filter((e) => e.id !== deleting.id)
            })
            setSelectedId(project.evidence.find((e) => e.id !== deleting.id)?.id ?? null)
            setDeleting(null)
          }}
        />
      )}
    </>
  )
}

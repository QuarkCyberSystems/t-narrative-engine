import type { ReferenceCategory, Scene } from '../engine/types'
import { slugify } from '../engine/factories'
import { useProject, useProjectStore } from '../store/projectStore'
import { ImageStrip } from '../components/ImageStrip'
import { EpistemicEditor } from '../components/EpistemicEditor'
import { Field, Select, TagEditor, TextArea, TextInput } from '../components/ui'
import { Disclosure } from './Inspector'

const REFERENCE_CATEGORIES: { value: ReferenceCategory; label: string }[] = [
  { value: 'mood', label: 'Mood' },
  { value: 'location', label: 'Location' },
  { value: 'object', label: 'Object' },
  { value: 'character', label: 'Character' },
  { value: 'document', label: 'Document' },
  { value: 'inscription', label: 'Inscription' },
  { value: 'architecture', label: 'Architecture' },
  { value: 'other', label: 'Other' },
]

/** Right-panel editor for the scene itself (shown when nothing is selected). */
export function ScenePanel(props: { scene: Scene }) {
  const { scene } = props
  const project = useProject()
  const update = useProjectStore((s) => s.update)

  function patch(recipe: (s: Scene) => void) {
    update([`scene:${scene.id}`], (draft) => {
      const s = draft.scenes.find((x) => x.id === scene.id)
      if (s) recipe(s)
    })
  }

  const referencedAssets = scene.imageIds
    .map((id) => project.assets.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => !!a)

  return (
    <div className="space-y-3 p-4">
      <div>
        <span className="section-title">Scene</span>
        <input
          className="mt-1 w-full border-none bg-transparent font-serif text-lg text-zinc-100 placeholder:text-zinc-700 focus:outline-none"
          value={scene.title}
          placeholder="Scene title…"
          onChange={(e) =>
            patch((s) => {
              s.title = e.target.value
              s.slug = slugify(e.target.value)
            })
          }
        />
        {scene.location && <span className="text-xs text-zinc-600">{scene.location}</span>}
      </div>

      <Disclosure title="Context">
        <div className="space-y-4 pt-1">
          <Field label="Location">
            <TextInput
              value={scene.location}
              onChange={(v) => patch((s) => (s.location = v))}
              placeholder="Elephanta — Cave 1"
            />
          </Field>
          <Field label="Situation">
            <TextArea rows={3} value={scene.situation} onChange={(v) => patch((s) => (s.situation = v))} />
          </Field>
          <Field label="Summary">
            <TextArea rows={2} value={scene.summary} onChange={(v) => patch((s) => (s.summary = v))} />
          </Field>
          <Field label="Player objective">
            <TextArea
              rows={2}
              value={scene.playerObjective}
              onChange={(v) => patch((s) => (s.playerObjective = v))}
            />
          </Field>
        </div>
      </Disclosure>

      <Disclosure title="Dramatic question" open={Boolean(scene.dramaticQuestion)}>
        <TextArea
          rows={2}
          value={scene.dramaticQuestion}
          onChange={(v) => patch((s) => (s.dramaticQuestion = v))}
          placeholder="Was the damage really caused when Ved was told it was?"
        />
        <p className="mt-1 text-[10px] text-zinc-700">Also shown under the scene title while writing.</p>
      </Disclosure>

      <Disclosure title="Secrets (writer-only)">
        <div className="space-y-4 pt-1">
          <Field
            label="Scene secret"
            hint="Present in the scene; the player may or may not find it."
          >
            <TextArea rows={2} value={scene.sceneSecret} onChange={(v) => patch((s) => (s.sceneSecret = v))} />
          </Field>
          <Field label="Hidden truth" hint="What is actually going on. Never shown to the player.">
            <TextArea rows={2} value={scene.hiddenTruth} onChange={(v) => patch((s) => (s.hiddenTruth = v))} />
          </Field>
        </div>
      </Disclosure>

      {/* Epistemic state: observation ≠ claim ≠ belief ≠ truth */}
      <Disclosure title="Epistemic state">
        <p className="mt-1 mb-3 text-[11px] text-zinc-600">
          Keep what was observed, what is claimed, what characters believe and what is true
          separate. Never shown to the player.
        </p>
        <EpistemicEditor
          scene={scene}
          onChange={(recipe) => patch((s) => recipe(s.epistemic))}
        />
      </Disclosure>

      {/* References stay easy to reach — they actively support writing */}
      <Disclosure title="References" open>
        <p className="mb-2 text-xs text-zinc-600">
          Research material visible while writing. Scene mood images also show in Play mode.
        </p>
        <ImageStrip
          large
          imageIds={scene.imageIds}
          onChange={(ids) => patch((s) => (s.imageIds = ids))}
        />
        {referencedAssets.length > 0 && (
          <div className="mt-2 space-y-2">
            {referencedAssets.map((asset) => (
              <div key={asset.id} className="space-y-1 rounded border border-zinc-900 p-2">
                <div className="flex items-center gap-1.5">
                  <input
                    className="flex-1 border-none bg-transparent text-xs text-zinc-300 focus:outline-none"
                    value={asset.title}
                    placeholder="Title…"
                    onChange={(e) =>
                      update(['assets'], (draft) => {
                        const a = draft.assets.find((x) => x.id === asset.id)
                        if (a) a.title = e.target.value
                      })
                    }
                  />
                  <select
                    className="input w-28 px-1.5 py-0.5 text-[11px]"
                    value={asset.category}
                    onChange={(e) =>
                      update(['assets'], (draft) => {
                        const a = draft.assets.find((x) => x.id === asset.id)
                        if (a) a.category = e.target.value as ReferenceCategory
                      })
                    }
                  >
                    {REFERENCE_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  className="w-full border-none bg-transparent text-[11px] text-zinc-500 placeholder:text-zinc-700 focus:outline-none"
                  value={asset.caption}
                  placeholder="Caption…"
                  onChange={(e) =>
                    update(['assets'], (draft) => {
                      const a = draft.assets.find((x) => x.id === asset.id)
                      if (a) a.caption = e.target.value
                    })
                  }
                />
                <input
                  className="w-full border-none bg-transparent text-[11px] text-zinc-600 placeholder:text-zinc-800 focus:outline-none"
                  value={asset.source || asset.url}
                  placeholder="Source / URL…"
                  onChange={(e) =>
                    update(['assets'], (draft) => {
                      const a = draft.assets.find((x) => x.id === asset.id)
                      if (a) a.source = e.target.value
                    })
                  }
                />
              </div>
            ))}
          </div>
        )}
      </Disclosure>

      <Disclosure title="Notes & setup">
        <div className="space-y-4 pt-1">
          <Field label="Entry node" hint="Where the scene starts when played.">
            <Select
              value={scene.entryNodeId ?? ''}
              onChange={(v) => patch((s) => (s.entryNodeId = v || null))}
              options={scene.nodes.map((n) => ({
                value: n.id,
                label: n.title || `${n.type}: ${n.body.slice(0, 30)}`,
              }))}
              placeholder="select node…"
            />
          </Field>
          <Field label="Tags">
            <TagEditor tags={scene.tags} onChange={(tags) => patch((s) => (s.tags = tags))} />
          </Field>
          <Field label="Writer notes">
            <TextArea rows={3} value={scene.notes} onChange={(v) => patch((s) => (s.notes = v))} />
          </Field>
          <p className="text-xs text-zinc-700">
            Slug: {scene.slug} · Updated {new Date(scene.updatedAt).toLocaleString()}
          </p>
        </div>
      </Disclosure>
    </div>
  )
}

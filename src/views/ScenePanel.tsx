import type { Scene } from '../engine/types'
import { slugify } from '../engine/factories'
import { useProjectStore } from '../store/projectStore'
import { ImageStrip } from '../components/ImageStrip'
import { Field, Select, TagEditor, TextArea, TextInput } from '../components/ui'

/** Right-panel editor for the scene itself (shown when nothing is selected). */
export function ScenePanel(props: { scene: Scene }) {
  const { scene } = props
  const update = useProjectStore((s) => s.update)

  function patch(recipe: (s: Scene) => void) {
    update([`scene:${scene.id}`], (draft) => {
      const s = draft.scenes.find((x) => x.id === scene.id)
      if (s) recipe(s)
    })
  }

  return (
    <div className="space-y-5 p-4">
      <span className="section-title">Scene</span>

      <Field label="Title">
        <TextInput
          value={scene.title}
          onChange={(v) =>
            patch((s) => {
              s.title = v
              s.slug = slugify(v)
            })
          }
        />
      </Field>

      <Field label="Location">
        <TextInput
          value={scene.location}
          onChange={(v) => patch((s) => (s.location = v))}
          placeholder="Elephanta — Cave 1"
        />
      </Field>

      <Field label="Mood images" hint="Shown when the scene opens in Play mode.">
        <ImageStrip
          large
          imageIds={scene.imageIds}
          onChange={(ids) => patch((s) => (s.imageIds = ids))}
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

      <Field label="Hidden truth" hint="What is actually going on. Never shown to the player.">
        <TextArea rows={2} value={scene.hiddenTruth} onChange={(v) => patch((s) => (s.hiddenTruth = v))} />
      </Field>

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
  )
}

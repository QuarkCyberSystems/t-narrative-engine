import type { EpistemicState, Scene } from '../engine/types'
import { uuid } from '../engine/factories'
import { useProject } from '../store/projectStore'
import { Select } from './ui'

type ListKey = 'observations' | 'institutionalClaims' | 'playerKnowledge' | 'worldTruth'

const LISTS: { key: ListKey; label: string; hint: string }[] = [
  { key: 'observations', label: 'Observed', hint: 'What is physically present / seen.' },
  { key: 'institutionalClaims', label: 'Institutional claims', hint: 'The official story.' },
  { key: 'playerKnowledge', label: 'Player knowledge', hint: 'What the player can know here.' },
  { key: 'worldTruth', label: 'World truth', hint: 'Writer-only. May stay unresolved.' },
]

/**
 * Epistemic bookkeeping for a scene (spec v0.2 §16-18): observation, claim,
 * belief and truth are kept as distinct lists so "I saw this" never silently
 * becomes "this proves this". Writer-only; stripped from the runtime export.
 */
export function EpistemicEditor(props: {
  scene: Scene
  onChange: (recipe: (e: EpistemicState) => void) => void
}) {
  const project = useProject()
  const epistemic = props.scene.epistemic

  return (
    <div className="space-y-4">
      {LISTS.map(({ key, label, hint }) => (
        <div key={key}>
          <div className="flex items-baseline justify-between">
            <span className="text-[10px] font-bold tracking-widest text-zinc-500 uppercase">
              {label}
            </span>
            <span className="text-[10px] text-zinc-700">{hint}</span>
          </div>
          <div className="mt-1 space-y-1">
            {epistemic[key].map((entry, idx) => (
              <div key={entry.id} className="flex items-start gap-1.5">
                <textarea
                  className="input min-h-0 resize-none py-1 text-xs"
                  rows={Math.max(1, Math.ceil(entry.text.length / 45))}
                  value={entry.text}
                  onChange={(e) => props.onChange((s) => (s[key][idx]!.text = e.target.value))}
                />
                <button
                  className="cursor-pointer pt-1 text-xs text-zinc-700 hover:text-red-400"
                  onClick={() => props.onChange((s) => s[key].splice(idx, 1))}
                >
                  ×
                </button>
              </div>
            ))}
            <button
              className="cursor-pointer text-[11px] text-zinc-600 hover:text-zinc-300"
              onClick={() =>
                props.onChange((s) => s[key].push({ id: uuid(), text: '', evidenceIds: [], notes: '' }))
              }
            >
              + add
            </button>
          </div>
        </div>
      ))}

      {/* Character beliefs get a who-believes-it selector */}
      <div>
        <span className="text-[10px] font-bold tracking-widest text-zinc-500 uppercase">
          Character beliefs
        </span>
        <div className="mt-1 space-y-1.5">
          {epistemic.characterBeliefs.map((belief, idx) => (
            <div key={belief.id} className="space-y-1 rounded border border-zinc-900 p-1.5">
              <div className="flex items-center gap-1.5">
                <Select
                  value={belief.characterId ?? ''}
                  onChange={(v) =>
                    props.onChange((s) => (s.characterBeliefs[idx]!.characterId = v || null))
                  }
                  options={project.characters.map((c) => ({ value: c.id, label: c.name }))}
                  placeholder="who…"
                />
                <button
                  className="cursor-pointer text-xs text-zinc-700 hover:text-red-400"
                  onClick={() => props.onChange((s) => s.characterBeliefs.splice(idx, 1))}
                >
                  ×
                </button>
              </div>
              <textarea
                className="input min-h-0 resize-none py-1 text-xs"
                rows={Math.max(1, Math.ceil(belief.text.length / 45))}
                placeholder="believes…"
                value={belief.text}
                onChange={(e) => props.onChange((s) => (s.characterBeliefs[idx]!.text = e.target.value))}
              />
            </div>
          ))}
          <button
            className="cursor-pointer text-[11px] text-zinc-600 hover:text-zinc-300"
            onClick={() =>
              props.onChange((s) =>
                s.characterBeliefs.push({ id: uuid(), characterId: null, text: '', evidenceIds: [] }),
              )
            }
          >
            + add belief
          </button>
        </div>
      </div>
    </div>
  )
}

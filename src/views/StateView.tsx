import { useState } from 'react'
import type { Variable, VariableCategory, VariableType } from '../engine/types'
import { createVariable } from '../engine/factories'
import { findReferences } from '../engine/references'
import { useProject, useProjectStore } from '../store/projectStore'
import { ConfirmDelete } from '../components/ui'

const CATEGORIES: { value: VariableCategory; label: string }[] = [
  { value: 'skill', label: 'Skills' },
  { value: 'relationship', label: 'Relationships' },
  { value: 'world', label: 'World' },
  { value: 'knowledge', label: 'Knowledge' },
  { value: 'player', label: 'Player' },
  { value: 'flag', label: 'Story Flags' },
]

/** Central variable manager: every number and boolean the narrative can read
 *  or change, grouped by category. */
export function StateView() {
  const project = useProject()
  const update = useProjectStore((s) => s.update)
  const [deleting, setDeleting] = useState<Variable | null>(null)

  function patch(id: string, recipe: (v: Variable) => void) {
    update(['variables'], (draft) => {
      const v = draft.variables.find((x) => x.id === id)
      if (v) recipe(v)
    })
  }

  function addVariable(category: VariableCategory) {
    const v = createVariable('New Variable', category === 'flag' ? 'boolean' : 'number', category)
    update(['variables'], (draft) => {
      draft.variables.push(v)
    })
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-8 p-6">
        {CATEGORIES.map((cat) => {
          const vars = project.variables.filter((v) => v.category === cat.value)
          return (
            <section key={cat.value}>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="section-title">{cat.label}</h2>
                <button className="btn btn-ghost px-2 py-0.5 text-xs" onClick={() => addVariable(cat.value)}>
                  + Add
                </button>
              </div>
              <div className="overflow-hidden rounded border border-zinc-900">
                {vars.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center gap-3 border-b border-zinc-900/60 bg-zinc-950 px-3 py-2 last:border-b-0 hover:bg-zinc-900/30"
                  >
                    <input
                      className="w-44 border-none bg-transparent text-sm text-zinc-200 focus:outline-none"
                      value={v.name}
                      onChange={(e) => patch(v.id, (x) => (x.name = e.target.value))}
                    />
                    <select
                      className="input w-24 px-1.5 py-0.5 text-xs"
                      value={v.type}
                      onChange={(e) =>
                        patch(v.id, (x) => {
                          x.type = e.target.value as VariableType
                          x.initial = x.type === 'number' ? 0 : false
                        })
                      }
                    >
                      <option value="number">number</option>
                      <option value="boolean">boolean</option>
                    </select>
                    <span className="text-xs text-zinc-600">starts at</span>
                    {v.type === 'number' ? (
                      <input
                        type="number"
                        className="input w-20 px-1.5 py-0.5 text-xs"
                        value={Number(v.initial)}
                        onChange={(e) => patch(v.id, (x) => (x.initial = Number(e.target.value)))}
                      />
                    ) : (
                      <select
                        className="input w-20 px-1.5 py-0.5 text-xs"
                        value={String(v.initial)}
                        onChange={(e) => patch(v.id, (x) => (x.initial = e.target.value === 'true'))}
                      >
                        <option value="false">false</option>
                        <option value="true">true</option>
                      </select>
                    )}
                    <input
                      className="flex-1 border-none bg-transparent text-xs text-zinc-500 placeholder:text-zinc-700 focus:outline-none"
                      value={v.description}
                      placeholder="description…"
                      onChange={(e) => patch(v.id, (x) => (x.description = e.target.value))}
                    />
                    <button
                      className="btn btn-ghost px-1.5 py-0.5 text-xs text-zinc-600"
                      title="Delete variable"
                      onClick={() => setDeleting(v)}
                    >
                      ×
                    </button>
                  </div>
                ))}
                {vars.length === 0 && (
                  <p className="px-3 py-2 text-xs text-zinc-700">No variables in this category.</p>
                )}
              </div>
            </section>
          )
        })}
      </div>

      {deleting && (
        <ConfirmDelete
          title="Delete variable"
          message={`Delete “${deleting.name}”?`}
          references={findReferences(project, 'variable', deleting.id).map((r) => r.description)}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            update(['variables'], (draft) => {
              draft.variables = draft.variables.filter((v) => v.id !== deleting.id)
            })
            setDeleting(null)
          }}
        />
      )}
    </div>
  )
}

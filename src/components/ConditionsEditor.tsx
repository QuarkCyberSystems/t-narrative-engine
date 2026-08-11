import type { Condition, ConditionMode, NumericOp } from '../engine/types'
import { uuid } from '../engine/factories'
import { useProject } from '../store/projectStore'
import { Select } from './ui'

const OP_OPTIONS: { value: NumericOp; label: string }[] = [
  { value: 'gt', label: 'is greater than' },
  { value: 'gte', label: 'is at least' },
  { value: 'lt', label: 'is less than' },
  { value: 'lte', label: 'is at most' },
  { value: 'eq', label: 'equals' },
  { value: 'neq', label: 'does not equal' },
]

const KIND_LABELS: { value: Condition['kind']; label: string }[] = [
  { value: 'variable', label: 'Variable' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'evidence', label: 'Evidence' },
  { value: 'card', label: 'Knowledge card' },
  { value: 'flag', label: 'Story flag' },
  { value: 'sceneVisited', label: 'Scene visited' },
  { value: 'choiceMade', label: 'Previous choice' },
  { value: 'characterKnows', label: 'Character knows' },
  { value: 'characterSeenEvidence', label: 'Character saw evidence' },
]

/** Visual condition builder. Writers never see expressions — every condition
 *  is a row of dropdowns reading like a sentence. */
export function ConditionsEditor(props: {
  conditions: Condition[]
  mode: ConditionMode
  onChange: (conditions: Condition[], mode: ConditionMode) => void
}) {
  const project = useProject()
  const numericVars = project.variables.filter((v) => v.type === 'number')
  const booleanVars = project.variables.filter((v) => v.type === 'boolean')
  const allConnections = project.scenes.flatMap((s) =>
    s.connections.filter((c) => c.label).map((c) => ({ ...c, sceneTitle: s.title })),
  )

  function replace(index: number, next: Condition) {
    const list = [...props.conditions]
    list[index] = next
    props.onChange(list, props.mode)
  }

  function remove(index: number) {
    props.onChange(
      props.conditions.filter((_, i) => i !== index),
      props.mode,
    )
  }

  function add(kind: Condition['kind']) {
    let next: Condition
    const id = uuid()
    switch (kind) {
      case 'variable':
        next = { id, kind, variableId: numericVars[0]?.id ?? '', op: 'gt', value: 0 }
        break
      case 'boolean':
        next = { id, kind, variableId: booleanVars[0]?.id ?? '', value: true }
        break
      case 'evidence':
        next = { id, kind, evidenceId: project.evidence[0]?.id ?? '', discovered: true }
        break
      case 'card':
        next = { id, kind, cardId: project.cards[0]?.id ?? '', unlocked: true }
        break
      case 'flag':
        next = { id, kind, flag: '', present: true }
        break
      case 'sceneVisited':
        next = { id, kind, sceneId: project.scenes[0]?.id ?? '', visited: true }
        break
      case 'choiceMade':
        next = { id, kind, connectionId: allConnections[0]?.id ?? '', made: true }
        break
      case 'characterKnows': {
        const first = project.characters.find((c) => c.knowledge.length > 0) ?? project.characters[0]
        next = {
          id,
          kind,
          characterId: first?.id ?? '',
          knowledgeId: first?.knowledge[0]?.id ?? '',
          knows: true,
        }
        break
      }
      case 'characterSeenEvidence':
        next = {
          id,
          kind,
          characterId: project.characters[0]?.id ?? '',
          evidenceId: project.evidence[0]?.id ?? '',
          seen: true,
        }
        break
    }
    props.onChange([...props.conditions, next], props.mode)
  }

  function renderRow(c: Condition, i: number) {
    switch (c.kind) {
      case 'variable':
        return (
          <>
            <Select
              value={c.variableId}
              onChange={(v) => replace(i, { ...c, variableId: v })}
              options={numericVars.map((v) => ({ value: v.id, label: v.name }))}
              placeholder="variable…"
            />
            <Select
              value={c.op}
              onChange={(v) => replace(i, { ...c, op: v as NumericOp })}
              options={OP_OPTIONS}
            />
            <input
              type="number"
              className="input w-20"
              value={c.value}
              onChange={(e) => replace(i, { ...c, value: Number(e.target.value) })}
            />
          </>
        )
      case 'boolean':
        return (
          <>
            <Select
              value={c.variableId}
              onChange={(v) => replace(i, { ...c, variableId: v })}
              options={booleanVars.map((v) => ({ value: v.id, label: v.name }))}
              placeholder="variable…"
            />
            <Select
              value={String(c.value)}
              onChange={(v) => replace(i, { ...c, value: v === 'true' })}
              options={[
                { value: 'true', label: 'is true' },
                { value: 'false', label: 'is false' },
              ]}
            />
          </>
        )
      case 'evidence':
        return (
          <>
            <Select
              value={c.evidenceId}
              onChange={(v) => replace(i, { ...c, evidenceId: v })}
              options={project.evidence.map((e) => ({ value: e.id, label: e.title }))}
              placeholder="evidence…"
            />
            <Select
              value={String(c.discovered)}
              onChange={(v) => replace(i, { ...c, discovered: v === 'true' })}
              options={[
                { value: 'true', label: 'has been discovered' },
                { value: 'false', label: 'has not been discovered' },
              ]}
            />
          </>
        )
      case 'card':
        return (
          <>
            <Select
              value={c.cardId}
              onChange={(v) => replace(i, { ...c, cardId: v })}
              options={project.cards.map((k) => ({ value: k.id, label: k.title }))}
              placeholder="card…"
            />
            <Select
              value={String(c.unlocked)}
              onChange={(v) => replace(i, { ...c, unlocked: v === 'true' })}
              options={[
                { value: 'true', label: 'is unlocked' },
                { value: 'false', label: 'is not unlocked' },
              ]}
            />
          </>
        )
      case 'flag':
        return (
          <>
            <input
              type="text"
              className="input"
              placeholder="flag name"
              value={c.flag}
              onChange={(e) => replace(i, { ...c, flag: e.target.value })}
            />
            <Select
              value={String(c.present)}
              onChange={(v) => replace(i, { ...c, present: v === 'true' })}
              options={[
                { value: 'true', label: 'is set' },
                { value: 'false', label: 'is not set' },
              ]}
            />
          </>
        )
      case 'sceneVisited':
        return (
          <>
            <Select
              value={c.sceneId}
              onChange={(v) => replace(i, { ...c, sceneId: v })}
              options={project.scenes.map((s) => ({ value: s.id, label: s.title }))}
              placeholder="scene…"
            />
            <Select
              value={String(c.visited)}
              onChange={(v) => replace(i, { ...c, visited: v === 'true' })}
              options={[
                { value: 'true', label: 'has been visited' },
                { value: 'false', label: 'has not been visited' },
              ]}
            />
          </>
        )
      case 'choiceMade':
        return (
          <>
            <Select
              value={c.connectionId}
              onChange={(v) => replace(i, { ...c, connectionId: v })}
              options={allConnections.map((x) => ({
                value: x.id,
                label: `${x.label} (${x.sceneTitle})`,
              }))}
              placeholder="choice…"
            />
            <Select
              value={String(c.made)}
              onChange={(v) => replace(i, { ...c, made: v === 'true' })}
              options={[
                { value: 'true', label: 'was chosen' },
                { value: 'false', label: 'was not chosen' },
              ]}
            />
          </>
        )
      case 'characterKnows': {
        const character = project.characters.find((x) => x.id === c.characterId)
        return (
          <>
            <Select
              value={c.characterId}
              onChange={(v) => {
                const target = project.characters.find((x) => x.id === v)
                replace(i, { ...c, characterId: v, knowledgeId: target?.knowledge[0]?.id ?? '' })
              }}
              options={project.characters.map((x) => ({ value: x.id, label: x.name }))}
              placeholder="character…"
            />
            <Select
              value={String(c.knows)}
              onChange={(v) => replace(i, { ...c, knows: v === 'true' })}
              options={[
                { value: 'true', label: 'knows / believes' },
                { value: 'false', label: 'does not know' },
              ]}
            />
            <Select
              value={c.knowledgeId}
              onChange={(v) => replace(i, { ...c, knowledgeId: v })}
              options={(character?.knowledge ?? []).map((k) => ({
                value: k.id,
                label: `${k.type === 'belief' ? '☁' : '✓'} ${k.text.slice(0, 40)}`,
              }))}
              placeholder={character?.knowledge.length ? 'entry…' : 'no entries — add on character'}
            />
          </>
        )
      }
      case 'characterSeenEvidence':
        return (
          <>
            <Select
              value={c.characterId}
              onChange={(v) => replace(i, { ...c, characterId: v })}
              options={project.characters.map((x) => ({ value: x.id, label: x.name }))}
              placeholder="character…"
            />
            <Select
              value={String(c.seen)}
              onChange={(v) => replace(i, { ...c, seen: v === 'true' })}
              options={[
                { value: 'true', label: 'has seen' },
                { value: 'false', label: 'has not seen' },
              ]}
            />
            <Select
              value={c.evidenceId}
              onChange={(v) => replace(i, { ...c, evidenceId: v })}
              options={project.evidence.map((e) => ({ value: e.id, label: e.title }))}
              placeholder="evidence…"
            />
          </>
        )
    }
  }

  return (
    <div className="space-y-2">
      {props.conditions.length > 1 && (
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <span>Show when</span>
          <select
            className="input w-auto px-1.5 py-0.5 text-xs"
            value={props.mode}
            onChange={(e) => props.onChange(props.conditions, e.target.value as ConditionMode)}
          >
            <option value="all">ALL conditions pass</option>
            <option value="any">ANY condition passes</option>
          </select>
        </div>
      )}
      {props.conditions.map((c, i) => (
        <div key={c.id}>
          {i > 0 && (
            <div className="py-0.5 text-center text-[10px] tracking-widest text-zinc-600">
              {props.mode === 'all' ? 'AND' : 'OR'}
            </div>
          )}
          <div className="flex items-center gap-1.5 rounded border border-zinc-800/70 bg-zinc-900/40 p-1.5">
            <span className="w-16 shrink-0 text-[10px] tracking-wider text-zinc-600 uppercase">
              {KIND_LABELS.find((k) => k.value === c.kind)?.label}
            </span>
            {renderRow(c, i)}
            <button
              className="btn btn-ghost shrink-0 px-1.5 py-0.5 text-zinc-600"
              title="Remove condition"
              onClick={() => remove(i)}
            >
              ×
            </button>
          </div>
        </div>
      ))}
      <AddMenu label="+ Add condition" options={KIND_LABELS} onPick={(k) => add(k)} />
    </div>
  )
}

export function AddMenu<T extends string>(props: {
  label: string
  options: { value: T; label: string }[]
  onPick: (value: T) => void
}) {
  return (
    <select
      className="btn cursor-pointer appearance-none"
      value=""
      onChange={(e) => {
        if (e.target.value) props.onPick(e.target.value as T)
        e.target.value = ''
      }}
    >
      <option value="">{props.label}</option>
      {props.options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

import type { Effect } from '../engine/types'
import { uuid } from '../engine/factories'
import { useProject } from '../store/projectStore'
import { AddMenu } from './ConditionsEditor'
import { Select } from './ui'

type EffectChoice =
  | 'increase'
  | 'decrease'
  | 'setNumber'
  | 'setBoolean'
  | 'discoverEvidence'
  | 'unlockCard'
  | 'addFlag'
  | 'removeFlag'
  | 'grantKnowledge'
  | 'characterSeesEvidence'

const EFFECT_OPTIONS: { value: EffectChoice; label: string }[] = [
  { value: 'increase', label: 'Increase variable' },
  { value: 'decrease', label: 'Decrease variable' },
  { value: 'setNumber', label: 'Set variable to number' },
  { value: 'setBoolean', label: 'Set boolean' },
  { value: 'discoverEvidence', label: 'Discover evidence' },
  { value: 'unlockCard', label: 'Unlock knowledge card' },
  { value: 'addFlag', label: 'Set story flag' },
  { value: 'removeFlag', label: 'Remove story flag' },
  { value: 'grantKnowledge', label: 'Character learns / believes' },
  { value: 'characterSeesEvidence', label: 'Character sees evidence' },
]

/** Visual effect builder — same sentence-style rows as conditions. */
export function EffectsEditor(props: { effects: Effect[]; onChange: (effects: Effect[]) => void }) {
  const project = useProject()
  const numericVars = project.variables.filter((v) => v.type === 'number')
  const booleanVars = project.variables.filter((v) => v.type === 'boolean')

  function replace(index: number, next: Effect) {
    const list = [...props.effects]
    list[index] = next
    props.onChange(list)
  }

  function remove(index: number) {
    props.onChange(props.effects.filter((_, i) => i !== index))
  }

  function add(choice: EffectChoice) {
    const id = uuid()
    const firstNum = numericVars[0]?.id ?? ''
    let next: Effect
    switch (choice) {
      case 'increase':
        next = { id, type: 'increment', variableId: firstNum, amount: 1 }
        break
      case 'decrease':
        next = { id, type: 'increment', variableId: firstNum, amount: -1 }
        break
      case 'setNumber':
        next = { id, type: 'setNumber', variableId: firstNum, value: 0 }
        break
      case 'setBoolean':
        next = { id, type: 'setBoolean', variableId: booleanVars[0]?.id ?? '', value: true }
        break
      case 'discoverEvidence':
        next = { id, type: 'discoverEvidence', evidenceId: project.evidence[0]?.id ?? '' }
        break
      case 'unlockCard':
        next = { id, type: 'unlockCard', cardId: project.cards[0]?.id ?? '' }
        break
      case 'addFlag':
        next = { id, type: 'addFlag', flag: '' }
        break
      case 'removeFlag':
        next = { id, type: 'removeFlag', flag: '' }
        break
      case 'grantKnowledge': {
        const first = project.characters.find((c) => c.knowledge.length > 0) ?? project.characters[0]
        next = {
          id,
          type: 'grantKnowledge',
          characterId: first?.id ?? '',
          knowledgeId: first?.knowledge[0]?.id ?? '',
        }
        break
      }
      case 'characterSeesEvidence':
        next = {
          id,
          type: 'characterSeesEvidence',
          characterId: project.characters[0]?.id ?? '',
          evidenceId: project.evidence[0]?.id ?? '',
        }
        break
    }
    props.onChange([...props.effects, next])
  }

  function renderRow(e: Effect, i: number) {
    switch (e.type) {
      case 'increment':
        return (
          <>
            <Select
              value={e.variableId}
              onChange={(v) => replace(i, { ...e, variableId: v })}
              options={numericVars.map((v) => ({ value: v.id, label: v.name }))}
              placeholder="variable…"
            />
            <Select
              value={e.amount >= 0 ? 'up' : 'down'}
              onChange={(v) =>
                replace(i, { ...e, amount: Math.abs(e.amount) * (v === 'up' ? 1 : -1) })
              }
              options={[
                { value: 'up', label: 'increases by' },
                { value: 'down', label: 'decreases by' },
              ]}
            />
            <input
              type="number"
              min={0}
              className="input w-20"
              value={Math.abs(e.amount)}
              onChange={(ev) =>
                replace(i, { ...e, amount: Math.abs(Number(ev.target.value)) * Math.sign(e.amount || 1) })
              }
            />
          </>
        )
      case 'setNumber':
        return (
          <>
            <Select
              value={e.variableId}
              onChange={(v) => replace(i, { ...e, variableId: v })}
              options={numericVars.map((v) => ({ value: v.id, label: v.name }))}
              placeholder="variable…"
            />
            <span className="text-xs text-zinc-500">is set to</span>
            <input
              type="number"
              className="input w-20"
              value={e.value}
              onChange={(ev) => replace(i, { ...e, value: Number(ev.target.value) })}
            />
          </>
        )
      case 'setBoolean':
        return (
          <>
            <Select
              value={e.variableId}
              onChange={(v) => replace(i, { ...e, variableId: v })}
              options={booleanVars.map((v) => ({ value: v.id, label: v.name }))}
              placeholder="variable…"
            />
            <Select
              value={String(e.value)}
              onChange={(v) => replace(i, { ...e, value: v === 'true' })}
              options={[
                { value: 'true', label: 'becomes true' },
                { value: 'false', label: 'becomes false' },
              ]}
            />
          </>
        )
      case 'discoverEvidence':
        return (
          <Select
            value={e.evidenceId}
            onChange={(v) => replace(i, { ...e, evidenceId: v })}
            options={project.evidence.map((x) => ({ value: x.id, label: x.title }))}
            placeholder="evidence…"
          />
        )
      case 'unlockCard':
        return (
          <Select
            value={e.cardId}
            onChange={(v) => replace(i, { ...e, cardId: v })}
            options={project.cards.map((x) => ({ value: x.id, label: x.title }))}
            placeholder="card…"
          />
        )
      case 'addFlag':
      case 'removeFlag':
        return (
          <input
            type="text"
            className="input"
            placeholder="flag name"
            value={e.flag}
            onChange={(ev) => replace(i, { ...e, flag: ev.target.value })}
          />
        )
      case 'grantKnowledge': {
        const character = project.characters.find((x) => x.id === e.characterId)
        return (
          <>
            <Select
              value={e.characterId}
              onChange={(v) => {
                const target = project.characters.find((x) => x.id === v)
                replace(i, { ...e, characterId: v, knowledgeId: target?.knowledge[0]?.id ?? '' })
              }}
              options={project.characters.map((x) => ({ value: x.id, label: x.name }))}
              placeholder="character…"
            />
            <span className="shrink-0 text-xs text-zinc-500">learns</span>
            <Select
              value={e.knowledgeId}
              onChange={(v) => replace(i, { ...e, knowledgeId: v })}
              options={(character?.knowledge ?? []).map((k) => ({
                value: k.id,
                label: `${k.type === 'belief' ? '☁' : '✓'} ${k.text.slice(0, 40)}`,
              }))}
              placeholder={character?.knowledge.length ? 'entry…' : 'no entries — add on character'}
            />
          </>
        )
      }
      case 'characterSeesEvidence':
        return (
          <>
            <Select
              value={e.characterId}
              onChange={(v) => replace(i, { ...e, characterId: v })}
              options={project.characters.map((x) => ({ value: x.id, label: x.name }))}
              placeholder="character…"
            />
            <span className="shrink-0 text-xs text-zinc-500">sees</span>
            <Select
              value={e.evidenceId}
              onChange={(v) => replace(i, { ...e, evidenceId: v })}
              options={project.evidence.map((x) => ({ value: x.id, label: x.title }))}
              placeholder="evidence…"
            />
          </>
        )
    }
  }

  const rowLabel = (e: Effect) => {
    switch (e.type) {
      case 'increment':
        return 'Change'
      case 'setNumber':
        return 'Set'
      case 'setBoolean':
        return 'Boolean'
      case 'discoverEvidence':
        return 'Discover'
      case 'unlockCard':
        return 'Card'
      case 'addFlag':
        return 'Set flag'
      case 'removeFlag':
        return 'Unset flag'
      case 'grantKnowledge':
        return 'Learns'
      case 'characterSeesEvidence':
        return 'Sees'
    }
  }

  return (
    <div className="space-y-2">
      {props.effects.map((e, i) => (
        <div
          key={e.id}
          className="flex items-center gap-1.5 rounded border border-zinc-800/70 bg-zinc-900/40 p-1.5"
        >
          <span className="w-16 shrink-0 text-[10px] tracking-wider text-zinc-600 uppercase">
            {rowLabel(e)}
          </span>
          {renderRow(e, i)}
          <button
            className="btn btn-ghost shrink-0 px-1.5 py-0.5 text-zinc-600"
            title="Remove effect"
            onClick={() => remove(i)}
          >
            ×
          </button>
        </div>
      ))}
      <AddMenu label="+ Add effect" options={EFFECT_OPTIONS} onPick={(v) => add(v)} />
    </div>
  )
}

import { useMemo, useState } from 'react'
import type { BeatContentItem, Character, NarrativeNode, Scene } from '../engine/types'
import { now } from '../engine/factories'
import { getCharacter, getVoice } from '../engine/lookup'
import { useProject, useProjectStore } from '../store/projectStore'
import { ConditionsEditor } from '../components/ConditionsEditor'
import { EffectsEditor } from '../components/EffectsEditor'
import { Field, TextArea } from '../components/ui'
import { NodeEditor } from './NodeEditor'
import { ConnectionEditor } from './ConnectionEditor'
import { ScenePanel } from './ScenePanel'

/**
 * Context Inspector (spec v0.3 §18-25): the right sidebar shows what the
 * writer selected — a line's voice or character context, a node's
 * configuration, a connection, or the scene. One panel, selection-aware.
 */
export function Inspector(props: {
  scene: Scene
  onDeleteNode: (nodeId: string) => void
  onShowInGraph?: (nodeId: string) => void
}) {
  const { scene } = props
  const selectedNodeId = useProjectStore((s) => s.selectedNodeId)
  const selectedContentId = useProjectStore((s) => s.selectedContentId)
  const selectedConnectionId = useProjectStore((s) => s.selectedConnectionId)
  const inspectorEvidenceId = useProjectStore((s) => s.inspectorEvidenceId)

  const node = scene.nodes.find((n) => n.id === selectedNodeId) ?? null
  const item = node?.content.find((i) => i.id === selectedContentId) ?? null
  const connection = scene.connections.find((c) => c.id === selectedConnectionId) ?? null

  if (inspectorEvidenceId) return <EvidenceInspector evidenceId={inspectorEvidenceId} />
  if (node && item) return <LineInspector scene={scene} node={node} item={item} />
  if (node)
    return (
      <NodeEditor
        scene={scene}
        node={node}
        onDelete={() => props.onDeleteNode(node.id)}
        onShowInGraph={props.onShowInGraph}
      />
    )
  if (connection) return <ConnectionEditor scene={scene} connection={connection} />
  return <ScenePanel scene={scene} />
}

// ---------------------------------------------------------------------------
// A selected line: voice bible or character context + the line's metadata
// ---------------------------------------------------------------------------

function LineInspector(props: { scene: Scene; node: NarrativeNode; item: BeatContentItem }) {
  const { scene, node, item } = props
  const project = useProject()
  const update = useProjectStore((s) => s.update)

  function patchItem(recipe: (i: BeatContentItem) => void) {
    update([`scene:${scene.id}`], (draft) => {
      const n = draft.scenes.find((x) => x.id === scene.id)?.nodes.find((x) => x.id === node.id)
      const target = n?.content.find((x) => x.id === item.id)
      if (target && n) {
        recipe(target)
        n.updatedAt = now()
      }
    })
  }

  const voice = item.type === 'thought' ? getVoice(project, item.speakerId) : null
  const character = item.type === 'dialogue' ? getCharacter(project, item.speakerId) : null

  return (
    <div className="space-y-4 p-4">
      {/* Context: who is speaking */}
      {voice && <VoiceBible voiceId={voice.id} />}
      {character && <CharacterContext scene={scene} character={character} />}
      {!voice && !character && (
        <span className="section-title">
          {item.type === 'choice' ? 'Choice line' : 'Description'}
        </span>
      )}

      {/* The selected line's own metadata */}
      <Disclosure title="Conditions" open={item.conditions.length > 0}>
        <ConditionsEditor
          conditions={item.conditions}
          mode={item.conditionMode}
          onChange={(conditions, mode) =>
            patchItem((i) => {
              i.conditions = conditions
              i.conditionMode = mode
            })
          }
        />
      </Disclosure>
      <Disclosure title="Effects" open={item.effects.length > 0}>
        <EffectsEditor effects={item.effects} onChange={(effects) => patchItem((i) => (i.effects = effects))} />
      </Disclosure>
      <Disclosure title="Notes" open={false}>
        <TextArea rows={3} value={item.notes} onChange={(v) => patchItem((i) => (i.notes = v))} />
      </Disclosure>

      <EvidenceChips conditions={item.conditions} effects={item.effects} />
    </div>
  )
}

/** Quick links to evidence this line touches — clicking opens the Evidence
 *  Inspector in place (spec v0.4 §35). */
function EvidenceChips(props: {
  conditions: BeatContentItem['conditions']
  effects: BeatContentItem['effects']
}) {
  const project = useProject()
  const openEvidence = useProjectStore((s) => s.openEvidence)
  const ids = new Set<string>()
  for (const c of props.conditions) {
    if (c.kind === 'evidence' || c.kind === 'characterSeenEvidence') ids.add(c.evidenceId)
  }
  for (const e of props.effects) {
    if (e.type === 'discoverEvidence' || e.type === 'characterSeesEvidence') ids.add(e.evidenceId)
  }
  if (ids.size === 0) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {[...ids].map((id) => {
        const ev = project.evidence.find((x) => x.id === id)
        if (!ev) return null
        return (
          <button
            key={id}
            className="tag-chip cursor-pointer hover:border-zinc-600 hover:text-zinc-200"
            onClick={() => openEvidence(id)}
          >
            Evidence: {ev.title} →
          </button>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Evidence inspector: what it is, and WHO currently knows of it
// ---------------------------------------------------------------------------

function EvidenceInspector(props: { evidenceId: string }) {
  const project = useProject()
  const openEvidence = useProjectStore((s) => s.openEvidence)
  const setView = useProjectStore((s) => s.setView)
  const evidence = project.evidence.find((e) => e.id === props.evidenceId)
  if (!evidence) return null

  // Authoring-time "who knows": linked knowledge entries + sees-evidence
  // effects anywhere in the story.
  const whoKnows = project.characters.map((c) => {
    const viaKnowledge = c.knowledge.some(
      (k) => k.evidenceIds.includes(evidence.id) && k.initiallyKnown,
    )
    let viaEffect = false
    for (const s of project.scenes) {
      const effects = [
        ...s.nodes.flatMap((n) => [...n.effects, ...n.content.flatMap((i) => i.effects)]),
        ...s.connections.flatMap((conn) => conn.effects),
      ]
      if (
        effects.some(
          (e) => e.type === 'characterSeesEvidence' && e.characterId === c.id && e.evidenceId === evidence.id,
        ) ||
        effects.some(
          (e) =>
            e.type === 'grantKnowledge' &&
            e.characterId === c.id &&
            c.knowledge.some((k) => k.id === e.knowledgeId && k.evidenceIds.includes(evidence.id)),
        )
      )
        viaEffect = true
    }
    return { character: c, knows: viaKnowledge, canLearn: viaEffect }
  })

  const discoveryScene = project.scenes.find((s) => s.id === evidence.discoverySceneId)

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between">
        <button className="cursor-pointer text-[11px] text-zinc-600 hover:text-zinc-300" onClick={() => openEvidence(null)}>
          ‹ back
        </button>
        <button className="cursor-pointer text-[10px] text-zinc-600 hover:text-zinc-300" onClick={() => setView('evidence')}>
          open in Evidence →
        </button>
      </div>
      <div>
        <span className="section-title">Evidence</span>
        <h3 className="mt-1 font-serif text-lg text-zinc-100">{evidence.title}</h3>
        <span className="text-xs text-zinc-500 capitalize">{evidence.status}</span>
      </div>
      {evidence.description && (
        <p className="font-serif text-sm text-zinc-300">{evidence.description}</p>
      )}
      {discoveryScene && (
        <p className="text-xs text-zinc-500">
          Discovered at: <span className="text-zinc-300">{discoveryScene.title}</span>
        </p>
      )}
      {evidence.interpretations.length > 0 && (
        <Disclosure title="Interpretations" open>
          <div className="space-y-2">
            {evidence.interpretations.map((i) => (
              <div key={i.id}>
                <div className="text-[10px] font-bold tracking-widest text-zinc-600 uppercase">
                  {i.title || i.perspectiveType}
                </div>
                <p className="font-serif text-xs text-zinc-300">{i.text}</p>
              </div>
            ))}
          </div>
        </Disclosure>
      )}
      <div>
        <span className="section-title">Who knows of it</span>
        <div className="mt-1.5 space-y-1">
          {whoKnows.map(({ character, knows, canLearn }) => (
            <div key={character.id} className="flex items-baseline justify-between text-xs">
              <span className="text-zinc-300">{character.name}</span>
              <span className={knows ? 'text-emerald-500' : canLearn ? 'text-amber-500' : 'text-zinc-600'}>
                {knows ? '✓ knows' : canLearn ? '◐ can learn' : '✕ unaware'}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-1 text-[10px] text-zinc-700">
          Authoring view — actual play state depends on the path taken.
        </p>
      </div>
    </div>
  )
}

export function Disclosure(props: { title: string; open?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(props.open ?? false)
  return (
    <div className="rounded border border-zinc-900">
      <button
        className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left"
        onClick={() => setOpen(!open)}
      >
        <span className="text-xs text-zinc-600">{open ? '▾' : '▸'}</span>
        <span className="section-title">{props.title}</span>
      </button>
      {open && <div className="px-3 pb-3">{props.children}</div>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Voice bible (Thought inspector)
// ---------------------------------------------------------------------------

function VoiceBible(props: { voiceId: string }) {
  const project = useProject()
  const setView = useProjectStore((s) => s.setView)
  const voice = getVoice(project, props.voiceId)
  if (!voice) return null
  const variable = project.variables.find((v) => v.id === voice.associatedVariableId)
  const rows: [string, string][] = [
    ['Function', voice.voiceFunction],
    ['Personality', voice.personality],
    ['Writing rules', voice.writingRules],
    ['Forbidden', voice.forbiddenBehaviors],
  ]
  return (
    <div className="space-y-2.5 rounded border border-violet-900/30 bg-violet-950/10 p-3">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-bold tracking-widest text-violet-400 uppercase">
          {voice.name}
        </span>
        <span className="flex items-baseline gap-2">
          {variable && (
            <span className="text-[10px] text-zinc-500" title="Authoring default, not play state">
              default {String(variable.initial)}
            </span>
          )}
          <button
            className="cursor-pointer text-[10px] text-zinc-600 hover:text-zinc-300"
            onClick={() => setView('voices')}
          >
            all {voice.name} lines →
          </button>
        </span>
      </div>
      {rows
        .filter(([, v]) => v)
        .map(([label, value]) => (
          <div key={label}>
            <div className="text-[9px] font-bold tracking-widest text-zinc-600 uppercase">{label}</div>
            <div className="text-xs whitespace-pre-wrap text-zinc-300">{value}</div>
          </div>
        ))}
      {voice.examples.length > 0 && (
        <div>
          <div className="text-[9px] font-bold tracking-widest text-zinc-600 uppercase">Examples</div>
          {voice.examples.map((ex, i) => (
            <div key={i} className="text-xs text-zinc-400 italic">
              {ex}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Character context (Dialogue inspector): bible + continuity
// ---------------------------------------------------------------------------

function CharacterContext(props: { scene: Scene; character: Character }) {
  const { scene, character } = props
  const project = useProject()
  const setView = useProjectStore((s) => s.setView)

  // Relationship variables mentioning this character by name.
  const relationshipVars = project.variables.filter(
    (v) => v.category === 'relationship' && v.name.toLowerCase().includes(character.name.toLowerCase()),
  )

  return (
    <div className="space-y-3">
      <div className="space-y-2.5 rounded border border-sky-900/30 bg-sky-950/10 p-3">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-bold tracking-widest text-sky-300 uppercase">
            {character.name}
          </span>
          <button
            className="cursor-pointer text-[10px] text-zinc-600 hover:text-zinc-300"
            onClick={() => setView('characters')}
          >
            open →
          </button>
        </div>
        {character.motivations && (
          <ContextRow label="Motivation" value={character.motivations} />
        )}
        {character.speakingStyle && (
          <ContextRow label="Speaking style" value={character.speakingStyle} />
        )}
        {character.worldview && <ContextRow label="Worldview" value={character.worldview} />}
        {relationshipVars.length > 0 && (
          <div>
            <div className="text-[9px] font-bold tracking-widest text-zinc-600 uppercase">
              Relationship
            </div>
            {relationshipVars.map((v) => (
              <div key={v.id} className="flex justify-between text-xs text-zinc-300">
                <span>{v.name}</span>
                <span className="font-mono text-zinc-400">{String(v.initial)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <KnowledgePanel character={character} scene={scene} />
    </div>
  )
}

function ContextRow(props: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[9px] font-bold tracking-widest text-zinc-600 uppercase">{props.label}</div>
      <div className="text-xs whitespace-pre-wrap text-zinc-300">{props.value}</div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// "What does this character know?" (spec v0.3 §26-38)
// ---------------------------------------------------------------------------

export function KnowledgePanel(props: { character: Character; scene: Scene | null }) {
  const { character, scene } = props
  const project = useProject()
  const [tab, setTab] = useState<'relevant' | 'all' | 'beliefs'>(scene ? 'relevant' : 'all')
  const [query, setQuery] = useState('')

  // Where in the story is each entry granted? (authoring-time source view)
  const grantSources = useMemo(() => {
    const sources = new Map<string, string[]>()
    for (const s of project.scenes) {
      const grantsHere = new Set<string>()
      for (const n of s.nodes) {
        for (const e of [...n.effects, ...n.content.flatMap((i) => i.effects)]) {
          if (e.type === 'grantKnowledge' && e.characterId === character.id) grantsHere.add(e.knowledgeId)
        }
      }
      for (const c of s.connections) {
        for (const e of c.effects) {
          if (e.type === 'grantKnowledge' && e.characterId === character.id) grantsHere.add(e.knowledgeId)
        }
      }
      for (const id of grantsHere) sources.set(id, [...(sources.get(id) ?? []), s.title])
    }
    return sources
  }, [project, character.id])

  // "Relevant here": entries tied to evidence this scene touches, or granted
  // in this scene. Deliberately simple and deterministic (spec §37).
  const relevantIds = useMemo(() => {
    if (!scene) return new Set<string>()
    const sceneEvidence = new Set<string>()
    for (const ev of project.evidence) {
      if (ev.discoverySceneId === scene.id) sceneEvidence.add(ev.id)
    }
    const collect = (things: { conditions?: unknown[]; effects?: unknown[] }[]) => things
    void collect
    for (const n of scene.nodes) {
      for (const c of [...n.conditions, ...n.content.flatMap((i) => i.conditions)]) {
        if (c.kind === 'evidence' || c.kind === 'characterSeenEvidence') sceneEvidence.add(c.evidenceId)
      }
      for (const e of [...n.effects, ...n.content.flatMap((i) => i.effects)]) {
        if (e.type === 'discoverEvidence' || e.type === 'characterSeesEvidence') sceneEvidence.add(e.evidenceId)
      }
    }
    const ids = new Set<string>()
    for (const entry of character.knowledge) {
      if (entry.evidenceIds.some((id) => sceneEvidence.has(id))) ids.add(entry.id)
      if (grantSources.get(entry.id)?.includes(scene.title)) ids.add(entry.id)
    }
    return ids
  }, [scene, project, character.knowledge, grantSources])

  const q = query.trim().toLowerCase()
  const entries = character.knowledge.filter((entry) => {
    if (q && !entry.text.toLowerCase().includes(q)) return false
    if (tab === 'beliefs') return entry.type === 'belief'
    if (tab === 'relevant') return relevantIds.size === 0 || relevantIds.has(entry.id)
    return true
  })

  return (
    <div className="rounded border border-zinc-900 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="section-title">What does {character.name} know?</span>
      </div>
      <div className="mb-2 flex gap-1">
        {(scene ? (['relevant', 'all', 'beliefs'] as const) : (['all', 'beliefs'] as const)).map((t) => (
          <button
            key={t}
            className={`cursor-pointer rounded px-2 py-0.5 text-[10px] tracking-wider uppercase ${
              tab === t ? 'bg-zinc-800 text-zinc-200' : 'text-zinc-600 hover:text-zinc-400'
            }`}
            onClick={() => setTab(t)}
          >
            {t === 'relevant' ? 'Relevant here' : t}
          </button>
        ))}
      </div>
      <input
        className="input mb-2 px-2 py-1 text-xs"
        placeholder={`Search ${character.name}'s knowledge…`}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="max-h-64 space-y-1.5 overflow-y-auto">
        {entries.map((entry) => {
          const sources = grantSources.get(entry.id) ?? []
          return (
            <div key={entry.id} className="text-xs">
              <div className="flex items-start gap-1.5">
                <span
                  className={
                    entry.type === 'belief'
                      ? 'text-violet-400'
                      : entry.initiallyKnown || sources.length > 0
                        ? 'text-emerald-500'
                        : 'text-zinc-600'
                  }
                >
                  {entry.type === 'belief' ? '☁' : entry.initiallyKnown ? '✓' : sources.length > 0 ? '◐' : '✕'}
                </span>
                <div className="min-w-0 flex-1">
                  <span className="text-zinc-300">{entry.text}</span>
                  {entry.type === 'secret' && <span className="ml-1 text-amber-600">(secret)</span>}
                  <div className="text-[10px] text-zinc-600">
                    {entry.initiallyKnown
                      ? 'known from the start'
                      : sources.length > 0
                        ? `learned in: ${sources.join(', ')}`
                        : entry.sourceNote || 'not yet granted anywhere'}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
        {entries.length === 0 && (
          <p className="text-xs text-zinc-600">
            {character.knowledge.length === 0
              ? 'No knowledge entries yet — add them on the character page.'
              : 'Nothing matches.'}
          </p>
        )}
      </div>
      <Field label="">
        <span className="text-[10px] text-zinc-700">
          ✓ initially known · ◐ granted during story · ✕ never granted · ☁ belief
        </span>
      </Field>
    </div>
  )
}

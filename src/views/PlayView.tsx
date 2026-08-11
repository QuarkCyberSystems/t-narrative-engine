import { useEffect, useRef, useState } from 'react'
import type { ContentExecution, EffectResult, EntityId, NodeExecution } from '../engine/types'
import { getCharacter, getVoice } from '../engine/lookup'
import { createProfile } from '../engine/factories'
import { createInitialState } from '../engine/interpreter'
import {
  chooseOption,
  startSession,
  summarizeSession,
  type PlaySession,
  type TranscriptEntry,
} from '../engine/playthrough'
import { speakerName } from '../engine/lookup'
import { assetUrl } from '../api'
import { useProject, useProjectStore } from '../store/projectStore'
import { Field, Select } from '../components/ui'
import { NODE_COLORS } from './GraphCanvas'

export function PlayView() {
  const project = useProject()
  const playFrom = useProjectStore((s) => s.playFrom)
  const setPlayFrom = useProjectStore((s) => s.setPlayFrom)
  const selectedSceneId = useProjectStore((s) => s.selectedSceneId)

  const [sceneId, setSceneId] = useState<string>(
    playFrom?.sceneId ?? selectedSceneId ?? project.scenes[0]?.id ?? '',
  )
  const [overrides, setOverrides] = useState<Record<EntityId, number | boolean>>({})
  const [evidenceIds, setEvidenceIds] = useState<EntityId[]>([])
  const [visitedIds, setVisitedIds] = useState<EntityId[]>([])
  const [diceMode, setDiceMode] = useState(false)
  const [session, setSession] = useState<PlaySession | null>(null)
  const [debug, setDebug] = useState(false)

  function begin(fromNodeId?: string) {
    const state = createInitialState(project, {
      variables: overrides,
      evidence: evidenceIds,
      scenesVisited: visitedIds,
    })
    setSession({ ...startSession(project, sceneId, state, { diceMode }, fromNodeId) })
    setPlayFrom(null)
  }

  // "Play from here" arrives with a node preselected — start immediately.
  const autoStarted = useRef(false)
  useEffect(() => {
    if (playFrom && !autoStarted.current) {
      autoStarted.current = true
      setSceneId(playFrom.sceneId)
      const state = createInitialState(project, {
        variables: overrides,
        evidence: evidenceIds,
        scenesVisited: visitedIds,
      })
      setSession({
        ...startSession(project, playFrom.sceneId, state, { diceMode }, playFrom.nodeId),
      })
      setPlayFrom(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playFrom])

  if (!session) {
    return (
      <SetupScreen
        sceneId={sceneId}
        setSceneId={setSceneId}
        overrides={overrides}
        setOverrides={setOverrides}
        evidenceIds={evidenceIds}
        setEvidenceIds={setEvidenceIds}
        visitedIds={visitedIds}
        setVisitedIds={setVisitedIds}
        diceMode={diceMode}
        setDiceMode={setDiceMode}
        onPlay={() => begin()}
      />
    )
  }

  return (
    <PlayScreen
      session={session}
      debug={debug}
      setDebug={setDebug}
      onChoose={(connectionId) => setSession({ ...chooseOption(session, project, connectionId) })}
      onRestart={() => begin()}
      onBackToSetup={() => setSession(null)}
    />
  )
}

// ---------------------------------------------------------------------------
// Setup: configure the test player state before playing
// ---------------------------------------------------------------------------

function SetupScreen(props: {
  sceneId: string
  setSceneId: (id: string) => void
  overrides: Record<EntityId, number | boolean>
  setOverrides: (o: Record<EntityId, number | boolean>) => void
  evidenceIds: EntityId[]
  setEvidenceIds: (ids: EntityId[]) => void
  visitedIds: EntityId[]
  setVisitedIds: (ids: EntityId[]) => void
  diceMode: boolean
  setDiceMode: (v: boolean) => void
  onPlay: () => void
}) {
  const project = useProject()
  const update = useProjectStore((s) => s.update)
  const updateWithDeletes = useProjectStore((s) => s.updateWithDeletes)
  const [profileName, setProfileName] = useState('')

  const effective = (id: EntityId) =>
    props.overrides[id] ?? project.variables.find((v) => v.id === id)?.initial ?? 0

  function loadProfile(profileId: string) {
    const p = project.profiles.find((x) => x.id === profileId)
    if (!p) return
    props.setOverrides({ ...p.variables })
    props.setEvidenceIds([...p.evidence])
    props.setVisitedIds([...p.scenesVisited])
  }

  function saveProfile() {
    const name = profileName.trim()
    if (!name) return
    const p = createProfile(name)
    p.variables = { ...props.overrides }
    p.evidence = [...props.evidenceIds]
    p.scenesVisited = [...props.visitedIds]
    update([`profile:${p.id}`], (draft) => {
      draft.profiles.push(p)
    })
    setProfileName('')
  }

  const categories: [string, string][] = [
    ['skill', 'Skills'],
    ['relationship', 'Relationships'],
    ['world', 'World'],
    ['knowledge', 'Knowledge'],
    ['player', 'Player'],
    ['flag', 'Story Flags'],
  ]

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-6 p-6">
        <div className="flex items-end justify-between gap-4">
          <div className="flex-1">
            <Field label="Play scene">
              <Select
                value={props.sceneId}
                onChange={props.setSceneId}
                options={project.scenes.map((s) => ({ value: s.id, label: s.title }))}
              />
            </Field>
          </div>
          <label className="flex items-center gap-2 pb-1.5 text-sm text-zinc-400">
            <input
              type="checkbox"
              checked={props.diceMode}
              onChange={(e) => props.setDiceMode(e.target.checked)}
            />
            Dice mode (skill + d6)
          </label>
          <button className="btn btn-primary" onClick={props.onPlay}>
            ▶ Play
          </button>
        </div>

        {/* Test profiles */}
        <div className="rounded border border-zinc-900 p-3">
          <span className="section-title">Test profiles</span>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {project.profiles.map((p) => (
              <span key={p.id} className="tag-chip">
                <button className="cursor-pointer hover:text-zinc-100" onClick={() => loadProfile(p.id)}>
                  {p.name}
                </button>
                <button
                  className="cursor-pointer text-zinc-600 hover:text-red-400"
                  title="Delete profile"
                  onClick={() =>
                    updateWithDeletes([], [`profile:${p.id}`], (draft) => {
                      draft.profiles = draft.profiles.filter((x) => x.id !== p.id)
                    })
                  }
                >
                  ×
                </button>
              </span>
            ))}
            <input
              className="input w-40 px-2 py-1 text-xs"
              placeholder="save current as…"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && saveProfile()}
            />
            <button className="btn px-2 py-1 text-xs" onClick={saveProfile}>
              Save
            </button>
          </div>
        </div>

        {/* Variables */}
        {categories.map(([cat, label]) => {
          const vars = project.variables.filter((v) => v.category === cat)
          if (vars.length === 0) return null
          return (
            <div key={cat}>
              <span className="section-title">{label}</span>
              <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5">
                {vars.map((v) => (
                  <div key={v.id} className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm text-zinc-300">{v.name}</span>
                    {v.type === 'number' ? (
                      <input
                        type="number"
                        className="input w-20 px-1.5 py-0.5 text-sm"
                        value={Number(effective(v.id))}
                        onChange={(e) =>
                          props.setOverrides({ ...props.overrides, [v.id]: Number(e.target.value) })
                        }
                      />
                    ) : (
                      <input
                        type="checkbox"
                        checked={Boolean(effective(v.id))}
                        onChange={(e) =>
                          props.setOverrides({ ...props.overrides, [v.id]: e.target.checked })
                        }
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )
        })}

        {/* Evidence already discovered */}
        <div>
          <span className="section-title">Evidence already discovered</span>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {project.evidence.map((e) => (
              <label key={e.id} className="flex items-center gap-2 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  checked={props.evidenceIds.includes(e.id)}
                  onChange={(ev) =>
                    props.setEvidenceIds(
                      ev.target.checked
                        ? [...props.evidenceIds, e.id]
                        : props.evidenceIds.filter((x) => x !== e.id),
                    )
                  }
                />
                {e.title}
              </label>
            ))}
          </div>
        </div>

        {/* Scenes already visited */}
        <div>
          <span className="section-title">Scenes already visited</span>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {project.scenes.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  checked={props.visitedIds.includes(s.id)}
                  onChange={(ev) =>
                    props.setVisitedIds(
                      ev.target.checked
                        ? [...props.visitedIds, s.id]
                        : props.visitedIds.filter((x) => x !== s.id),
                    )
                  }
                />
                {s.title}
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Playing: the narrative transcript
// ---------------------------------------------------------------------------

function PlayScreen(props: {
  session: PlaySession
  debug: boolean
  setDebug: (v: boolean) => void
  onChoose: (connectionId: string) => void
  onRestart: () => void
  onBackToSetup: () => void
}) {
  const { session, debug } = props
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [session.transcript.length, session.ended])

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-zinc-900 px-4 py-2">
        <span className="section-title">Playtest</span>
        {session.settings.diceMode && <span className="text-xs text-zinc-600">dice mode</span>}
        <div className="flex-1" />
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-400">
          <input type="checkbox" checked={debug} onChange={(e) => props.setDebug(e.target.checked)} />
          Debug
        </label>
        <button className="btn btn-ghost text-xs" onClick={props.onRestart}>
          ↺ Restart
        </button>
        <button className="btn btn-ghost text-xs" onClick={props.onBackToSetup}>
          Configure
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-xl px-6 py-10">
          {session.transcript.map((entry) => (
            <Entry key={entry.id} entry={entry} debug={debug} />
          ))}

          {session.awaiting && (
            <div className="mt-6 space-y-2">
              {session.awaiting.evals
                .filter((e) => e.passed || debug)
                .map((e) => (
                  <div key={e.connection.id}>
                    <button
                      className={`w-full rounded border px-4 py-2.5 text-left font-serif text-[15px] ${
                        e.passed
                          ? 'cursor-pointer border-zinc-700 text-zinc-200 hover:border-zinc-400 hover:bg-zinc-900'
                          : 'cursor-default border-zinc-900 text-zinc-700 line-through'
                      }`}
                      disabled={!e.passed}
                      onClick={() => props.onChoose(e.connection.id)}
                    >
                      {e.connection.label || '(unlabeled option)'}
                    </button>
                    {debug && !e.passed && (
                      <ConditionDebug
                        title="WHY IS THIS UNAVAILABLE?"
                        results={e.conditions.results}
                        mode={e.conditions.mode}
                      />
                    )}
                  </div>
                ))}
            </div>
          )}

          {session.warning && <p className="mt-6 text-sm text-amber-500">⚠ {session.warning}</p>}

          {session.ended && <Summary session={session} onRestart={props.onRestart} />}
          <div ref={bottomRef} />
        </div>
      </div>
    </div>
  )
}

function Entry(props: { entry: TranscriptEntry; debug: boolean }) {
  const { entry, debug } = props
  const project = useProject()

  if (entry.kind === 'scene') {
    const scene = project.scenes.find((s) => s.id === entry.sceneId)
    const images = (scene?.imageIds ?? [])
      .map((id) => project.assets.find((a) => a.id === id))
      .filter((a): a is NonNullable<typeof a> => !!a)
    return (
      <div className="mt-10 mb-6 first:mt-0">
        <h2 className="text-center text-xs font-semibold tracking-[0.3em] text-zinc-500 uppercase">
          {entry.sceneTitle}
        </h2>
        {images.length > 0 && (
          <div className={`mt-4 grid gap-2 ${images.length > 1 ? 'grid-cols-2' : ''}`}>
            {images.map((a) => (
              <img
                key={a.id}
                src={assetUrl(a.filename)}
                alt={a.title}
                className="max-h-64 w-full rounded border border-zinc-900 object-cover"
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  const exec = entry.execution
  if (!exec) return null
  const node = exec.node

  // Hidden nodes appear only in debug mode, dimmed, with the reason.
  if (!exec.visible) {
    if (!debug) return null
    return (
      <div className="my-4 rounded border border-dashed border-zinc-800 p-3 opacity-70">
        <div className="text-[10px] font-bold tracking-widest text-zinc-600 uppercase">
          hidden {node.type}
          {node.title ? ` — ${node.title}` : ''}
        </div>
        {node.body && <p className="mt-1 font-serif text-sm text-zinc-600 line-through">{node.body}</p>}
        <ConditionDebug
          title="WHY DID THIS NOT APPEAR?"
          results={exec.conditions.results}
          mode={exec.conditions.mode}
        />
      </div>
    )
  }

  const speaker = speakerName(project, node)
  const images = node.imageIds
    .map((id) => project.assets.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => !!a)

  // Beat nodes render their content items as flowing narrative.
  if (node.type === 'beat') {
    return (
      <div className="my-6">
        {entry.viaEffects && debug && <EffectsDebug title="VIA CONNECTION" effects={entry.viaEffects} />}
        {exec.content.map((c) => (
          <ContentLine key={c.item.id} content={c} debug={debug} />
        ))}
        {images.length > 0 && (
          <div className="mt-2 flex gap-2">
            {images.map((a) => (
              <img key={a.id} src={assetUrl(a.filename)} alt={a.title} className="max-h-48 rounded border border-zinc-900 object-cover" />
            ))}
          </div>
        )}
        {entry.chosenLabel && (
          <p className="mt-3 text-sm text-zinc-500 italic">→ {entry.chosenLabel}</p>
        )}
        {entry.chosenEffects && debug && <EffectsDebug title="CHOICE EFFECTS" effects={entry.chosenEffects} />}
        {debug && exec.conditions.results.length > 0 && (
          <ConditionDebug
            title="WHY DID THIS BEAT APPEAR?"
            results={exec.conditions.results}
            mode={exec.conditions.mode}
          />
        )}
      </div>
    )
  }

  return (
    <div className="my-5">
      {entry.viaEffects && debug && <EffectsDebug title="VIA CONNECTION" effects={entry.viaEffects} />}
      {speaker && (
        <div
          className="mb-1 text-xs font-bold tracking-[0.2em] uppercase"
          style={{ color: NODE_COLORS[node.type] }}
        >
          {speaker}
        </div>
      )}
      {node.type === 'choice' && node.body && (
        <p className="mb-1 text-sm text-zinc-500 italic">{node.body}</p>
      )}
      {node.type !== 'choice' && node.body && (
        <p className="font-serif text-[16px] leading-relaxed text-zinc-200">{node.body}</p>
      )}
      {images.length > 0 && (
        <div className="mt-2 flex gap-2">
          {images.map((a) => (
            <img
              key={a.id}
              src={assetUrl(a.filename)}
              alt={a.title}
              className="max-h-48 rounded border border-zinc-900 object-cover"
            />
          ))}
        </div>
      )}

      {entry.check && (
        <div
          className={`mt-2 inline-block rounded border px-2.5 py-1 text-xs ${
            entry.check.passed
              ? 'border-emerald-900 bg-emerald-950/30 text-emerald-400'
              : 'border-rose-900 bg-rose-950/30 text-rose-400'
          }`}
        >
          {entry.check.variableName} check · {entry.check.value}
          {entry.check.roll !== null && ` + 🎲${entry.check.roll}`} vs {entry.check.difficulty} —{' '}
          {entry.check.passed ? 'SUCCESS' : 'FAILURE'}
        </div>
      )}

      {entry.chosenLabel && (
        <p className="mt-2 text-sm text-zinc-500 italic">→ {entry.chosenLabel}</p>
      )}

      {debug && <ExecutionDebug exec={exec} />}
    </div>
  )
}

/** One line of beat content in the play transcript. Voices read distinctly
 *  from dialogue (spec v0.2 §26): centered small-caps name, italic serif. */
function ContentLine(props: { content: ContentExecution; debug: boolean }) {
  const { content, debug } = props
  const project = useProject()
  const { item } = content

  if (!content.visible) {
    if (!debug) return null
    return (
      <div className="my-3 rounded border border-dashed border-zinc-800 p-2.5 opacity-70">
        <span className="text-[9px] font-bold tracking-widest text-zinc-600 uppercase">
          hidden {item.type}
        </span>
        {item.body && <p className="mt-0.5 font-serif text-sm text-zinc-600 line-through">{item.body}</p>}
        <ConditionDebug
          title="WHY DID THIS NOT APPEAR?"
          results={content.conditions.results}
          mode={content.conditions.mode}
        />
      </div>
    )
  }

  const debugPanel = debug && (content.conditions.results.length > 0 || content.effects.length > 0) && (
    <div className="mt-1">
      {content.conditions.results.length > 0 && (
        <ConditionDebug
          title="VISIBLE BECAUSE"
          results={content.conditions.results}
          mode={content.conditions.mode}
        />
      )}
      {content.effects.length > 0 && <EffectsDebug title="AFTER THIS LINE" effects={content.effects} />}
    </div>
  )

  switch (item.type) {
    case 'description':
      return (
        <div className="my-4">
          <p className="font-serif text-[16px] leading-relaxed text-zinc-200">{item.body}</p>
          {debugPanel}
        </div>
      )
    case 'dialogue': {
      const name = getCharacter(project, item.speakerId)?.name ?? '???'
      return (
        <div className="my-4">
          <div className="mb-0.5 text-xs font-bold tracking-[0.25em] text-sky-300 uppercase">{name}</div>
          <p className="font-serif text-[16px] leading-relaxed text-zinc-200">{item.body}</p>
          {debugPanel}
        </div>
      )
    }
    case 'thought': {
      const name = getVoice(project, item.speakerId)?.name ?? '???'
      return (
        <div className="my-5 pl-6">
          <div className="mb-0.5 text-xs font-bold tracking-[0.25em] text-violet-400 uppercase">{name}</div>
          <p className="font-serif text-[15px] leading-relaxed text-violet-100/80 italic">{item.body}</p>
          {debugPanel}
        </div>
      )
    }
    case 'choice':
      return (
        <div className="my-4">
          {item.body && <p className="text-sm text-zinc-500 italic">{item.body}</p>}
          {debugPanel}
        </div>
      )
  }
}

function EffectsDebug(props: { title: string; effects: EffectResult[] }) {
  if (props.effects.length === 0) return null
  return (
    <div className="mt-1.5 rounded bg-zinc-900/70 p-2.5 font-mono text-[11px]">
      <div className="mb-1.5 text-[9px] font-bold tracking-widest text-zinc-500">{props.title}</div>
      {props.effects.map((e, i) => (
        <div key={i} className="flex items-baseline justify-between gap-3 py-0.5">
          <span className="text-zinc-400">{e.description}</span>
          <span className="shrink-0 text-sky-400">
            {e.before} → {e.after}
          </span>
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Debug: WHY DID THIS APPEAR? + state changes
// ---------------------------------------------------------------------------

function ConditionDebug(props: {
  title: string
  results: NodeExecution['conditions']['results']
  mode: 'all' | 'any'
}) {
  if (props.results.length === 0) return null
  return (
    <div className="mt-2 rounded bg-zinc-900/70 p-2.5 font-mono text-[11px]">
      <div className="mb-1.5 text-[9px] font-bold tracking-widest text-zinc-500">
        {props.title} ({props.mode === 'all' ? 'ALL required' : 'ANY suffices'})
      </div>
      {props.results.map((r, i) => (
        <div key={i} className="flex items-baseline justify-between gap-3 py-0.5">
          <span className="text-zinc-400">{r.description}</span>
          <span className={`shrink-0 ${r.passed ? 'text-emerald-500' : 'text-rose-400'}`}>
            {r.actual} · {r.passed ? 'PASS' : 'FAIL'}
          </span>
        </div>
      ))}
    </div>
  )
}

function ExecutionDebug(props: { exec: NodeExecution }) {
  const { exec } = props
  const [open, setOpen] = useState(false)
  if (exec.conditions.results.length === 0 && exec.effects.length === 0) return null
  return (
    <div className="mt-1.5">
      <button
        className="cursor-pointer font-mono text-[10px] tracking-wider text-zinc-600 hover:text-zinc-400"
        onClick={() => setOpen(!open)}
      >
        {open ? '▾' : '▸'} why did this appear?
      </button>
      {open && (
        <>
          <ConditionDebug
            title="WHY DID THIS APPEAR?"
            results={exec.conditions.results}
            mode={exec.conditions.mode}
          />
          {exec.effects.length > 0 && (
            <div className="mt-1.5 rounded bg-zinc-900/70 p-2.5 font-mono text-[11px]">
              <div className="mb-1.5 text-[9px] font-bold tracking-widest text-zinc-500">
                AFTER THIS NODE
              </div>
              {exec.effects.map((e, i) => (
                <div key={i} className="flex items-baseline justify-between gap-3 py-0.5">
                  <span className="text-zinc-400">{e.description}</span>
                  <span className="shrink-0 text-sky-400">
                    {e.before} → {e.after}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Playthrough summary
// ---------------------------------------------------------------------------

function Summary(props: { session: PlaySession; onRestart: () => void }) {
  const project = useProject()
  const summary = summarizeSession(props.session, project)
  const varName = (id: string) => project.variables.find((v) => v.id === id)?.name ?? id
  const evName = (id: string) => project.evidence.find((e) => e.id === id)?.title ?? id

  return (
    <div className="mt-10 rounded border border-zinc-800 bg-zinc-900/40 p-5">
      <h3 className="section-title">Playthrough summary</h3>
      <dl className="mt-3 space-y-2 text-sm">
        <Row label="Started">{summary.startSceneTitle}</Row>
        <Row label="Ended at">{summary.endNodeTitle ?? '—'}</Row>
        <Row label="Nodes shown">{String(summary.nodesVisited)}</Row>
        <Row label="Choices">{summary.choices.length > 0 ? summary.choices.join(' · ') : 'none'}</Row>
        <Row label="Evidence found">
          {summary.evidenceDiscovered.length > 0
            ? summary.evidenceDiscovered.map(evName).join(', ')
            : 'none'}
        </Row>
        <Row label="Scenes visited">
          {summary.scenesVisited
            .map((id) => project.scenes.find((s) => s.id === id)?.title ?? '?')
            .join(' → ')}
        </Row>
      </dl>
      {summary.variableChanges.length > 0 && (
        <div className="mt-3 border-t border-zinc-800 pt-3">
          <div className="mb-1.5 text-[10px] font-bold tracking-widest text-zinc-500 uppercase">
            State changes
          </div>
          <div className="space-y-1 font-mono text-xs">
            {summary.variableChanges.map((c) => (
              <div key={c.variableId} className="flex justify-between">
                <span className="text-zinc-400">{varName(c.variableId)}</span>
                <span className="text-sky-400">
                  {String(c.from)} → {String(c.to)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      <button className="btn mt-4" onClick={props.onRestart}>
        ↺ Play again
      </button>
    </div>
  )
}

function Row(props: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-28 shrink-0 text-zinc-500">{props.label}</dt>
      <dd className="text-zinc-300">{props.children}</dd>
    </div>
  )
}

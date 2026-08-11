import { useMemo, useRef, useState } from 'react'
import type {
  BeatContentItem,
  BeatContentType,
  Connection,
  NarrativeNode,
  NodeType,
  Scene,
} from '../engine/types'
import { createBeatContent, createConnection, createNode, now } from '../engine/factories'
import { getCharacter, getVoice } from '../engine/lookup'
import { useProject, useProjectStore } from '../store/projectStore'
import { ConditionsEditor } from '../components/ConditionsEditor'
import { EffectsEditor } from '../components/EffectsEditor'
import { Popover } from '../components/ui'
import { NODE_COLORS } from './GraphCanvas'

/**
 * Writer View: the scene as a continuous script-like document. Beats display
 * their lines vertically; metadata (conditions, effects, speakers) appears as
 * small chips that expand into popovers. Writer View and Graph View edit the
 * same Scene.nodes/connections — there is one canonical model.
 */

/** Order structural nodes for linear reading: main path first (depth-first
 *  from the entry node, priority order), then any unreached nodes by y. */
function orderStructural(scene: Scene): NarrativeNode[] {
  const byId = new Map(scene.nodes.map((n) => [n.id, n]))
  const visited = new Set<string>()
  const result: NarrativeNode[] = []
  const walk = (id: string | null) => {
    if (!id || visited.has(id)) return
    const node = byId.get(id)
    if (!node) return
    visited.add(id)
    result.push(node)
    const outs = scene.connections
      .filter((c) => c.sourceNodeId === id)
      .sort((a, b) => a.priority - b.priority)
    for (const c of outs) walk(c.targetNodeId)
  }
  walk(scene.entryNodeId)
  for (const n of [...scene.nodes].sort((a, b) => a.y - b.y || a.x - b.x)) walk(n.id)
  return result
}

const SLASH_OPTIONS: { key: string; label: string; kind: 'content' | 'structural'; type: string }[] = [
  { key: 'description', label: 'Description', kind: 'content', type: 'description' },
  { key: 'dialogue', label: 'Dialogue', kind: 'content', type: 'dialogue' },
  { key: 'thought', label: 'Thought (internal voice)', kind: 'content', type: 'thought' },
  { key: 'choice', label: 'Choice', kind: 'content', type: 'choice' },
  { key: 'beat', label: 'New beat', kind: 'structural', type: 'beat' },
  { key: 'check', label: 'Check', kind: 'structural', type: 'check' },
  { key: 'outcome', label: 'Outcome', kind: 'structural', type: 'outcome' },
  { key: 'jump', label: 'Jump to scene', kind: 'structural', type: 'jump' },
]

export function WriterView(props: { scene: Scene; onDeleteNode: (nodeId: string) => void }) {
  const { scene } = props
  const update = useProjectStore((s) => s.update)
  const selectNode = useProjectStore((s) => s.selectNode)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [focusId, setFocusId] = useState<string | null>(null)

  const ordered = useMemo(() => orderStructural(scene), [scene])

  function patchNode(nodeId: string, recipe: (n: NarrativeNode) => void) {
    update([`scene:${scene.id}`], (draft) => {
      const s = draft.scenes.find((x) => x.id === scene.id)
      const n = s?.nodes.find((x) => x.id === nodeId)
      if (n) {
        recipe(n)
        n.updatedAt = now()
      }
    })
  }

  /** Insert a structural node after `afterId`, auto-linking when the previous
   *  node has no outgoing connection yet (the common linear-writing case). */
  function insertStructural(type: NodeType, afterId: string | null) {
    const after = afterId ? scene.nodes.find((n) => n.id === afterId) : null
    const y = after ? after.y + 180 : scene.nodes.reduce((m, n) => Math.max(m, n.y), -180) + 180
    const node = createNode(scene.id, type, after?.x ?? 0, y)
    if (type === 'beat') node.content = [createBeatContent('description')]
    update([`scene:${scene.id}`], (draft) => {
      const s = draft.scenes.find((x) => x.id === scene.id)
      if (!s) return
      s.nodes.push(node)
      if (!s.entryNodeId) s.entryNodeId = node.id
      if (after && !s.connections.some((c) => c.sourceNodeId === after.id)) {
        s.connections.push(createConnection(scene.id, after.id, node.id))
      }
    })
    if (type === 'beat') setFocusId(node.content[0]!.id)
    else selectNode(node.id)
  }

  function duplicateBeat(nodeId: string) {
    const source = scene.nodes.find((n) => n.id === nodeId)
    if (!source) return
    const copy = createNode(scene.id, 'beat', source.x + 40, source.y + 40)
    copy.title = `${source.title} (copy)`
    copy.conditions = structuredClone(source.conditions)
    copy.effects = structuredClone(source.effects)
    copy.content = source.content.map((item) => ({
      ...structuredClone(item),
      id: crypto.randomUUID(),
    }))
    update([`scene:${scene.id}`], (draft) => {
      draft.scenes.find((x) => x.id === scene.id)?.nodes.push(copy)
    })
  }

  /** Swap this beat with the previous structural node — only supported when
   *  both sit on a simple linear chain (single unconditioned links). */
  function moveBeat(nodeId: string, direction: -1 | 1) {
    const idx = ordered.findIndex((n) => n.id === nodeId)
    const other = ordered[idx + direction]
    if (!other) return
    const a = direction === -1 ? other : ordered[idx]!
    const b = direction === -1 ? ordered[idx]! : other
    // Pattern: X? → a → b → Y?, all plain single links.
    const link = scene.connections.filter((c) => c.sourceNodeId === a.id)
    const inA = scene.connections.filter((c) => c.targetNodeId === a.id)
    const outB = scene.connections.filter((c) => c.sourceNodeId === b.id)
    const inB = scene.connections.filter((c) => c.targetNodeId === b.id)
    const simple =
      link.length === 1 &&
      link[0]!.targetNodeId === b.id &&
      inB.length === 1 &&
      inA.length <= 1 &&
      outB.length <= 1
    if (!simple) {
      alert('Reordering here would change branching — rearrange these beats in Graph view instead.')
      return
    }
    update([`scene:${scene.id}`], (draft) => {
      const s = draft.scenes.find((x) => x.id === scene.id)
      if (!s) return
      const cLink = s.connections.find((c) => c.id === link[0]!.id)!
      const cInA = inA[0] ? s.connections.find((c) => c.id === inA[0]!.id) : undefined
      const cOutB = outB[0] ? s.connections.find((c) => c.id === outB[0]!.id) : undefined
      // X → b, b → a, a → Y
      if (cInA) cInA.targetNodeId = b.id
      cLink.sourceNodeId = b.id
      cLink.targetNodeId = a.id
      if (cOutB) cOutB.sourceNodeId = a.id
      if (s.entryNodeId === a.id) s.entryNodeId = b.id
      // Swap graph positions so Graph view mirrors the new order.
      const na = s.nodes.find((n) => n.id === a.id)!
      const nb = s.nodes.find((n) => n.id === b.id)!
      const [ax, ay] = [na.x, na.y]
      na.x = nb.x
      na.y = nb.y
      nb.x = ax
      nb.y = ay
    })
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-10 py-10">
        <h2 className="font-serif text-2xl text-zinc-100">{scene.title}</h2>
        {scene.dramaticQuestion && (
          <p className="mt-1.5 text-sm text-zinc-500 italic">? {scene.dramaticQuestion}</p>
        )}
        {scene.situation && <p className="mt-1.5 text-sm text-zinc-600">{scene.situation}</p>}

        <div className="mt-8 space-y-2">
          {ordered.map((node) =>
            node.type === 'beat' ? (
              <BeatBlock
                key={node.id}
                scene={scene}
                node={node}
                collapsed={collapsed.has(node.id)}
                onToggleCollapse={() =>
                  setCollapsed((prev) => {
                    const next = new Set(prev)
                    if (next.has(node.id)) next.delete(node.id)
                    else next.add(node.id)
                    return next
                  })
                }
                patchNode={patchNode}
                insertStructural={insertStructural}
                onDelete={() => props.onDeleteNode(node.id)}
                onDuplicate={() => duplicateBeat(node.id)}
                onMove={(dir) => moveBeat(node.id, dir)}
                focusId={focusId}
                setFocusId={setFocusId}
              />
            ) : (
              <StructuralBlock key={node.id} scene={scene} node={node} patchNode={patchNode} />
            ),
          )}
        </div>

        <div className="mt-8 flex gap-2">
          <button
            className="btn"
            onClick={() => insertStructural('beat', ordered[ordered.length - 1]?.id ?? null)}
          >
            + Add beat
          </button>
          <button
            className="btn btn-ghost text-zinc-500"
            onClick={() => insertStructural('check', ordered[ordered.length - 1]?.id ?? null)}
          >
            + Check
          </button>
          <button
            className="btn btn-ghost text-zinc-500"
            onClick={() => insertStructural('jump', ordered[ordered.length - 1]?.id ?? null)}
          >
            + Jump
          </button>
        </div>
        <p className="mt-3 text-xs text-zinc-700">
          Tip: type <kbd className="rounded border border-zinc-800 px-1">/</kbd> at the start of an
          empty line to change its type — /dialogue, /thought, /choice, /beat, /check…
        </p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Beat
// ---------------------------------------------------------------------------

function BeatBlock(props: {
  scene: Scene
  node: NarrativeNode
  collapsed: boolean
  onToggleCollapse: () => void
  patchNode: (nodeId: string, recipe: (n: NarrativeNode) => void) => void
  insertStructural: (type: NodeType, afterId: string | null) => void
  onDelete: () => void
  onDuplicate: () => void
  onMove: (dir: -1 | 1) => void
  focusId: string | null
  setFocusId: (id: string | null) => void
}) {
  const { scene, node, patchNode } = props
  const update = useProjectStore((s) => s.update)
  const selectNode = useProjectStore((s) => s.selectNode)
  const selectedNodeId = useProjectStore((s) => s.selectedNodeId)

  const options = scene.connections
    .filter((c) => c.sourceNodeId === node.id)
    .sort((a, b) => a.priority - b.priority)
  const hasChoice = node.content.some((i) => i.type === 'choice')
  const voiceCount = new Set(
    node.content.filter((i) => i.type === 'thought' && i.speakerId).map((i) => i.speakerId),
  ).size
  const conditionalCount = node.content.filter((i) => i.conditions.length > 0).length

  function addItem(type: BeatContentType, afterItemId?: string) {
    const item = createBeatContent(type)
    // Dialogue keeps the previous dialogue's speaker for rapid exchanges.
    if (type === 'dialogue' && afterItemId) {
      const prev = node.content.find((i) => i.id === afterItemId)
      if (prev?.type === 'dialogue') item.speakerId = prev.speakerId
    }
    patchNode(node.id, (n) => {
      const idx = afterItemId ? n.content.findIndex((i) => i.id === afterItemId) : -1
      if (idx >= 0) n.content.splice(idx + 1, 0, item)
      else n.content.push(item)
    })
    props.setFocusId(item.id)
  }

  function addOption() {
    const target = createNode(scene.id, 'beat', node.x + options.length * 260 - 130, node.y + 200)
    target.content = [createBeatContent('description')]
    update([`scene:${scene.id}`], (draft) => {
      const s = draft.scenes.find((x) => x.id === scene.id)
      if (!s) return
      s.nodes.push(target)
      const conn = createConnection(scene.id, node.id, target.id)
      conn.label = `Option ${options.length + 1}`
      conn.priority = options.length
      s.connections.push(conn)
    })
  }

  return (
    <div
      className={`group/beat rounded border ${
        selectedNodeId === node.id ? 'border-zinc-700' : 'border-transparent hover:border-zinc-900'
      }`}
    >
      {/* Beat header */}
      <div className="flex items-center gap-2 border-t border-zinc-800/80 px-2 pt-2 pb-1">
        <button
          className="cursor-pointer text-xs text-zinc-600 hover:text-zinc-300"
          onClick={props.onToggleCollapse}
          title={props.collapsed ? 'Expand beat' : 'Collapse beat'}
        >
          {props.collapsed ? '▸' : '▾'}
        </button>
        <span className="text-[9px] font-bold tracking-widest text-zinc-600">BEAT</span>
        <input
          className="flex-1 border-none bg-transparent text-sm font-medium text-zinc-200 placeholder:text-zinc-700 focus:outline-none"
          value={node.title}
          placeholder="Beat title…"
          onChange={(e) => patchNode(node.id, (n) => (n.title = e.target.value))}
          onFocus={() => selectNode(node.id)}
        />
        {node.conditions.length > 0 && (
          <span className="text-[10px] text-zinc-600" title="This beat has conditions">
            ◇{node.conditions.length}
          </span>
        )}
        <div className="hidden items-center gap-0.5 group-hover/beat:flex">
          <button className="btn btn-ghost px-1.5 py-0.5 text-xs" title="Move up" onClick={() => props.onMove(-1)}>
            ↑
          </button>
          <button className="btn btn-ghost px-1.5 py-0.5 text-xs" title="Move down" onClick={() => props.onMove(1)}>
            ↓
          </button>
          <button className="btn btn-ghost px-1.5 py-0.5 text-xs" title="Duplicate beat" onClick={props.onDuplicate}>
            ⧉
          </button>
          <button
            className="btn btn-ghost px-1.5 py-0.5 text-xs"
            title="Edit beat conditions/effects"
            onClick={() => selectNode(node.id)}
          >
            ⚙
          </button>
          <button className="btn btn-ghost btn-danger px-1.5 py-0.5 text-xs" title="Delete beat" onClick={props.onDelete}>
            ×
          </button>
        </div>
      </div>

      {props.collapsed ? (
        <button
          className="w-full cursor-pointer px-8 pb-2 text-left text-xs text-zinc-600 hover:text-zinc-400"
          onClick={props.onToggleCollapse}
        >
          {node.content.length} line{node.content.length === 1 ? '' : 's'}
          {voiceCount > 0 && ` · ${voiceCount} voice${voiceCount === 1 ? '' : 's'}`}
          {conditionalCount > 0 && ` · ${conditionalCount} conditional`}
        </button>
      ) : (
        <div className="space-y-1 px-8 pb-2">
          {node.content.map((item) => (
            <ContentBlock
              key={item.id}
              scene={scene}
              node={node}
              item={item}
              patchNode={patchNode}
              addItem={addItem}
              insertStructural={props.insertStructural}
              autoFocus={props.focusId === item.id}
            />
          ))}
          {node.content.length === 0 && (
            <button
              className="cursor-pointer py-1 text-sm text-zinc-700 italic hover:text-zinc-500"
              onClick={() => addItem('description')}
            >
              Write…
            </button>
          )}

          {/* Choice options (the beat's outgoing connections) */}
          {hasChoice && (
            <div className="mt-2 space-y-1.5">
              {options.map((conn) => (
                <OptionRow key={conn.id} scene={scene} connection={conn} />
              ))}
              <button className="btn px-2 py-1 text-xs" onClick={addOption}>
                + Add option
              </button>
            </div>
          )}

          <AddLineMenu
            onContent={(t) => addItem(t, node.content[node.content.length - 1]?.id)}
            onStructural={(t) => props.insertStructural(t, node.id)}
          />
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// One line inside a beat
// ---------------------------------------------------------------------------

function ContentBlock(props: {
  scene: Scene
  node: NarrativeNode
  item: BeatContentItem
  patchNode: (nodeId: string, recipe: (n: NarrativeNode) => void) => void
  addItem: (type: BeatContentType, afterItemId?: string) => void
  insertStructural: (type: NodeType, afterId: string | null) => void
  autoFocus: boolean
}) {
  const { node, item, patchNode } = props
  const project = useProject()
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  function patchItem(recipe: (i: BeatContentItem) => void) {
    patchNode(node.id, (n) => {
      const target = n.content.find((x) => x.id === item.id)
      if (target) recipe(target)
    })
  }

  function removeItem() {
    patchNode(node.id, (n) => {
      n.content = n.content.filter((x) => x.id !== item.id)
    })
  }

  const slashActive = item.body.startsWith('/')
  const slashQuery = slashActive ? item.body.slice(1).toLowerCase() : ''
  const slashMatches = SLASH_OPTIONS.filter((o) => o.key.startsWith(slashQuery))

  function applySlash(option: (typeof SLASH_OPTIONS)[number]) {
    if (option.kind === 'content') {
      patchItem((i) => {
        i.type = option.type as BeatContentType
        i.body = ''
        i.speakerId = null
      })
      textareaRef.current?.focus()
    } else {
      removeItem()
      props.insertStructural(option.type as NodeType, node.id)
    }
  }

  const speaker =
    item.type === 'dialogue'
      ? getCharacter(project, item.speakerId)
      : item.type === 'thought'
        ? getVoice(project, item.speakerId)
        : null

  return (
    <div className="group/line relative -mx-2 rounded px-2 py-1 hover:bg-zinc-900/30">
      {/* Line header: speaker / type */}
      {item.type !== 'description' && (
        <div className="flex items-center gap-2 pb-0.5">
          {item.type === 'choice' ? (
            <span className="text-[10px] font-bold tracking-widest text-amber-400">CHOICE</span>
          ) : (
            <SpeakerChip item={item} onPick={(id) => patchItem((i) => (i.speakerId = id))} />
          )}
          {item.type === 'thought' && speaker && <VoiceQuickRef voiceId={speaker.id} />}
        </div>
      )}

      <div className="flex items-start gap-2">
        <textarea
          ref={textareaRef}
          className={`w-full resize-none border-none bg-transparent font-serif text-[15px] leading-relaxed focus:outline-none ${
            item.type === 'thought'
              ? 'text-violet-200/90 italic'
              : item.type === 'choice'
                ? 'text-amber-100/90'
                : 'text-zinc-200'
          } placeholder:text-zinc-700`}
          value={item.body}
          autoFocus={props.autoFocus}
          placeholder={item.type === 'choice' ? 'Choice prompt…' : 'Write, or / to change type…'}
          rows={Math.max(1, item.body.split('\n').length + Math.floor(item.body.length / 80))}
          onChange={(e) => patchItem((i) => (i.body = e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !slashActive) {
              e.preventDefault()
              props.addItem(item.type === 'choice' ? 'description' : item.type, item.id)
            }
            if (e.key === 'Enter' && slashActive && slashMatches[0]) {
              e.preventDefault()
              applySlash(slashMatches[0])
            }
            if (e.key === 'Backspace' && item.body === '' && node.content.length > 1) {
              e.preventDefault()
              removeItem()
            }
          }}
        />

        {/* Hover chips: conditions / effects / delete */}
        <div className="hidden shrink-0 items-center gap-1 group-hover/line:flex">
          <MetaChip
            symbol="◇"
            count={item.conditions.length}
            title="Conditions — when does this line appear?"
          >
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
          </MetaChip>
          <MetaChip symbol="Δ" count={item.effects.length} title="Effects — what does this line change?">
            <EffectsEditor
              effects={item.effects}
              onChange={(effects) => patchItem((i) => (i.effects = effects))}
            />
          </MetaChip>
          <button
            className="cursor-pointer px-1 text-xs text-zinc-700 hover:text-red-400"
            title="Delete line"
            onClick={removeItem}
          >
            ×
          </button>
        </div>
        {/* Persistent indicators when not hovering */}
        {(item.conditions.length > 0 || item.effects.length > 0) && (
          <div className="flex shrink-0 items-center gap-1 text-[10px] text-zinc-600 group-hover/line:hidden">
            {item.conditions.length > 0 && <span>◇{item.conditions.length}</span>}
            {item.effects.length > 0 && <span>Δ{item.effects.length}</span>}
          </div>
        )}
      </div>

      {/* Slash menu */}
      {slashActive && slashMatches.length > 0 && (
        <div className="absolute z-30 mt-1 w-56 rounded border border-zinc-700 bg-zinc-950 py-1 shadow-2xl">
          {slashMatches.map((o) => (
            <button
              key={o.key}
              className="block w-full cursor-pointer px-3 py-1.5 text-left text-sm text-zinc-300 hover:bg-zinc-900"
              onClick={() => applySlash(o)}
            >
              /{o.key} <span className="text-xs text-zinc-600">— {o.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function SpeakerChip(props: { item: BeatContentItem; onPick: (id: string | null) => void }) {
  const project = useProject()
  const { item } = props
  const list = item.type === 'dialogue' ? project.characters : project.voices
  const current = list.find((x) => x.id === item.speakerId)
  const tone = item.type === 'thought' ? 'text-violet-400' : 'text-sky-300'
  return (
    <Popover
      width="w-56"
      trigger={() => (
        <button
          className={`cursor-pointer text-xs font-bold tracking-[0.15em] uppercase ${
            current ? tone : 'text-zinc-600'
          } hover:underline`}
        >
          {current?.name ?? (item.type === 'dialogue' ? 'choose character' : 'choose voice')}
        </button>
      )}
    >
      <div className="space-y-0.5">
        {list.map((x) => (
          <button
            key={x.id}
            className={`block w-full cursor-pointer rounded px-2 py-1 text-left text-sm hover:bg-zinc-900 ${
              x.id === item.speakerId ? 'text-zinc-100' : 'text-zinc-400'
            }`}
            onClick={() => props.onPick(x.id)}
          >
            {x.name}
          </button>
        ))}
      </div>
    </Popover>
  )
}

function MetaChip(props: {
  symbol: string
  count: number
  title: string
  children: React.ReactNode
}) {
  return (
    <Popover
      align="right"
      trigger={() => (
        <button
          className={`cursor-pointer px-1 text-[11px] ${
            props.count > 0 ? 'text-zinc-400' : 'text-zinc-700'
          } hover:text-zinc-200`}
          title={props.title}
        >
          {props.symbol}
          {props.count > 0 ? props.count : '+'}
        </button>
      )}
    >
      {props.children}
    </Popover>
  )
}

/** Voice writing rules at the point of writing (spec v0.2 §21). */
export function VoiceQuickRef(props: { voiceId: string }) {
  const project = useProject()
  const setView = useProjectStore((s) => s.setView)
  const voice = getVoice(project, props.voiceId)
  if (!voice) return null
  const rows: [string, string][] = [
    ['Function', voice.voiceFunction],
    ['Personality', voice.personality],
    ['Rules', voice.writingRules],
    ['Forbidden', voice.forbiddenBehaviors],
  ]
  return (
    <Popover
      width="w-80"
      trigger={() => (
        <button
          className="cursor-pointer text-[10px] text-zinc-600 hover:text-zinc-300"
          title={`${voice.name}: writing rules`}
        >
          ⓘ
        </button>
      )}
    >
      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-bold tracking-widest text-violet-400 uppercase">
            {voice.name}
          </span>
          <button
            className="cursor-pointer text-[10px] text-zinc-600 hover:text-zinc-300"
            onClick={() => setView('voices')}
          >
            open in Voices →
          </button>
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
    </Popover>
  )
}

// ---------------------------------------------------------------------------
// Choice option row (a connection)
// ---------------------------------------------------------------------------

function OptionRow(props: { scene: Scene; connection: Connection }) {
  const { scene, connection } = props
  const update = useProjectStore((s) => s.update)
  const selectNode = useProjectStore((s) => s.selectNode)
  const target = scene.nodes.find((n) => n.id === connection.targetNodeId)

  function patchConn(recipe: (c: Connection) => void) {
    update([`scene:${scene.id}`], (draft) => {
      const c = draft.scenes.find((x) => x.id === scene.id)?.connections.find((x) => x.id === connection.id)
      if (c) recipe(c)
    })
  }

  return (
    <div className="group/opt flex items-center gap-2 rounded border border-zinc-800/60 bg-zinc-900/30 px-2 py-1">
      <span className="text-amber-400">›</span>
      <input
        className="flex-1 border-none bg-transparent font-serif text-sm text-zinc-200 placeholder:text-zinc-700 focus:outline-none"
        value={connection.label}
        placeholder="Option text…"
        onChange={(e) => patchConn((c) => (c.label = e.target.value))}
      />
      <MetaChip symbol="◇" count={connection.conditions.length} title="When is this option available?">
        <ConditionsEditor
          conditions={connection.conditions}
          mode={connection.conditionMode}
          onChange={(conditions, mode) =>
            patchConn((c) => {
              c.conditions = conditions
              c.conditionMode = mode
            })
          }
        />
      </MetaChip>
      <MetaChip symbol="Δ" count={connection.effects.length} title="Effects of picking this option">
        <EffectsEditor effects={connection.effects} onChange={(effects) => patchConn((c) => (c.effects = effects))} />
      </MetaChip>
      <button
        className="max-w-40 shrink-0 cursor-pointer truncate text-xs text-zinc-600 hover:text-zinc-300"
        title="Go to target"
        onClick={() => selectNode(connection.targetNodeId)}
      >
        → {target?.title || target?.type || '?'}
      </button>
      <button
        className="hidden cursor-pointer px-1 text-xs text-zinc-700 group-hover/opt:block hover:text-red-400"
        title="Remove option (keeps the target beat)"
        onClick={() =>
          update([`scene:${scene.id}`], (draft) => {
            const s = draft.scenes.find((x) => x.id === scene.id)
            if (s) s.connections = s.connections.filter((c) => c.id !== connection.id)
          })
        }
      >
        ×
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Structural nodes rendered inline (check / choice / outcome / jump / legacy)
// ---------------------------------------------------------------------------

function StructuralBlock(props: {
  scene: Scene
  node: NarrativeNode
  patchNode: (nodeId: string, recipe: (n: NarrativeNode) => void) => void
}) {
  const { scene, node, patchNode } = props
  const project = useProject()
  const selectNode = useProjectStore((s) => s.selectNode)
  const selectedNodeId = useProjectStore((s) => s.selectedNodeId)
  const color = NODE_COLORS[node.type]

  const outs = scene.connections
    .filter((c) => c.sourceNodeId === node.id)
    .sort((a, b) => a.priority - b.priority)

  return (
    <div
      className={`rounded border px-3 py-2 ${
        selectedNodeId === node.id
          ? 'border-zinc-700 bg-zinc-900/40'
          : 'border-zinc-900 hover:border-zinc-800'
      }`}
      onClick={() => selectNode(node.id)}
    >
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-bold tracking-widest uppercase" style={{ color }}>
          {node.type}
        </span>
        {node.type === 'check' && node.check && (
          <span className="text-xs text-zinc-400">
            {project.variables.find((v) => v.id === node.check?.variableId)?.name ?? '?'} vs{' '}
            {node.check.difficulty}
          </span>
        )}
        {node.type === 'jump' && (
          <span className="text-xs text-zinc-400">
            → {project.scenes.find((s) => s.id === node.jumpToSceneId)?.title ?? '(no target)'}
          </span>
        )}
        {node.title && <span className="text-xs text-zinc-500">{node.title}</span>}
      </div>
      {(node.type === 'outcome' || node.type === 'description' || node.type === 'dialogue' || node.type === 'thought') && (
        <textarea
          className="mt-1 w-full resize-none border-none bg-transparent font-serif text-[15px] leading-relaxed text-zinc-200 placeholder:text-zinc-700 focus:outline-none"
          value={node.body}
          placeholder="Write…"
          rows={Math.max(1, node.body.split('\n').length)}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => patchNode(node.id, (n) => (n.body = e.target.value))}
        />
      )}
      {node.type === 'check' && outs.length > 0 && (
        <div className="mt-1 space-y-0.5 text-xs text-zinc-500">
          {outs.map((c) => {
            const target = scene.nodes.find((n) => n.id === c.targetNodeId)
            return (
              <div key={c.id}>
                <span className={c.checkResult === 'success' ? 'text-emerald-500' : c.checkResult === 'failure' ? 'text-rose-400' : ''}>
                  {c.checkResult ?? 'then'}
                </span>{' '}
                → {target?.title || target?.type}
              </div>
            )
          })}
        </div>
      )}
      {node.type === 'choice' && (
        <div className="mt-1 space-y-1">
          {outs.map((c) => (
            <OptionRow key={c.id} scene={scene} connection={c} />
          ))}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------

function AddLineMenu(props: {
  onContent: (type: BeatContentType) => void
  onStructural: (type: NodeType) => void
}) {
  return (
    <div className="flex items-center gap-1 pt-1 opacity-0 transition-opacity group-hover/beat:opacity-100">
      {(['description', 'dialogue', 'thought', 'choice'] as const).map((t) => (
        <button
          key={t}
          className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] text-zinc-600 hover:bg-zinc-900 hover:text-zinc-300"
          onClick={() => props.onContent(t)}
        >
          + {t}
        </button>
      ))}
      <span className="px-1 text-zinc-800">|</span>
      {(['beat', 'check', 'outcome', 'jump'] as const).map((t) => (
        <button
          key={t}
          className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] text-zinc-700 hover:bg-zinc-900 hover:text-zinc-400"
          onClick={() => props.onStructural(t)}
        >
          + {t}
        </button>
      ))}
    </div>
  )
}

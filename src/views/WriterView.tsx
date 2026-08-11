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
import { branchHint, branchLabel, walkScene, type WalkStep } from './branch'

/**
 * Writer View: the scene as a script-like document, focused on ONE branch at
 * a time (spec v0.3). Linear runs of nodes render automatically; at a branch
 * point the writer picks a continuation, and only that path renders — with
 * breadcrumbs to climb back out. All of it is presentation over the single
 * canonical Scene.nodes/connections model.
 */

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

export function WriterView(props: {
  scene: Scene
  onDeleteNode: (nodeId: string) => void
  branchPath: string[]
  setBranchPath: (path: string[]) => void
  onShowInGraph: (nodeId: string) => void
}) {
  const { scene, branchPath, setBranchPath } = props
  const project = useProject()
  const update = useProjectStore((s) => s.update)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [focusId, setFocusId] = useState<string | null>(null)

  const walk = useMemo(() => walkScene(scene, branchPath), [scene, branchPath])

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

  /** Swap this beat with its neighbor — only on a simple linear chain. */
  function moveBeat(nodeId: string, direction: -1 | 1) {
    const ordered = walk.steps.map((s) => s.node)
    const idx = ordered.findIndex((n) => n.id === nodeId)
    const other = ordered[idx + direction]
    if (!other) return
    const a = direction === -1 ? other : ordered[idx]!
    const b = direction === -1 ? ordered[idx]! : other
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
      if (cInA) cInA.targetNodeId = b.id
      cLink.sourceNodeId = b.id
      cLink.targetNodeId = a.id
      if (cOutB) cOutB.sourceNodeId = a.id
      if (s.entryNodeId === a.id) s.entryNodeId = b.id
      const na = s.nodes.find((n) => n.id === a.id)!
      const nb = s.nodes.find((n) => n.id === b.id)!
      const [ax, ay] = [na.x, na.y]
      na.x = nb.x
      na.y = nb.y
      nb.x = ax
      nb.y = ay
    })
  }

  function enterBranchAt(nodeId: string, connectionId: string) {
    // The branch picks taken before reaching `nodeId`, plus the new pick.
    const upTo: string[] = []
    for (const step of walk.steps) {
      if (step.node.id === nodeId) break
      if (step.chosenConnectionId) upTo.push(step.chosenConnectionId)
    }
    setBranchPath([...upTo, connectionId])
  }

  /** Return to a branch point: keep the picks made before it, drop the rest. */
  function backTo(nodeId: string) {
    const upTo: string[] = []
    for (const step of walk.steps) {
      if (step.node.id === nodeId) break
      if (step.chosenConnectionId) upTo.push(step.chosenConnectionId)
    }
    setBranchPath(upTo)
  }

  const beatIds = scene.nodes.filter((n) => n.type === 'beat').map((n) => n.id)
  const lastOnPath = walk.steps[walk.steps.length - 1]?.node

  // Breadcrumbs: scene root + each branch choice taken.
  const crumbs: { label: string; pathLength: number }[] = []
  {
    let taken = 0
    for (const step of walk.steps) {
      if (step.viaBranch && step.via) {
        taken += 1
        crumbs.push({ label: branchLabel(scene, step.via), pathLength: taken })
      }
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Breadcrumbs / branch navigation bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-zinc-900 px-4 py-1.5 text-xs">
        <button
          className={`cursor-pointer ${crumbs.length === 0 ? 'text-zinc-300' : 'text-zinc-500 hover:text-zinc-200'}`}
          onClick={() => setBranchPath([])}
        >
          {scene.title}
        </button>
        {crumbs.map((crumb, i) => (
          <span key={i} className="flex items-center gap-1">
            <span className="text-zinc-700">›</span>
            <button
              className={`cursor-pointer ${
                i === crumbs.length - 1 ? 'text-amber-300' : 'text-zinc-500 hover:text-zinc-200'
              }`}
              title={i === crumbs.length - 1 ? 'Current branch' : 'Return to this level'}
              onClick={() => setBranchPath(walk.usedPath.slice(0, crumb.pathLength))}
            >
              {crumb.label}
            </button>
          </span>
        ))}
        <div className="flex-1" />
        {branchPath.length > 0 && (
          <button
            className="btn btn-ghost px-2 py-0.5 text-[11px] text-zinc-500"
            title="Return to the nearest branch point"
            onClick={() => setBranchPath(walk.usedPath.slice(0, -1))}
          >
            ↩ branch point
          </button>
        )}
        <button
          className="btn btn-ghost px-2 py-0.5 text-[11px] text-zinc-500"
          onClick={() => setCollapsed(new Set(beatIds))}
        >
          Collapse all
        </button>
        <button
          className="btn btn-ghost px-2 py-0.5 text-[11px] text-zinc-500"
          onClick={() => setCollapsed(new Set())}
        >
          Expand all
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-10 py-10">
          <h2 className="font-serif text-2xl text-zinc-100">{scene.title}</h2>
          {scene.dramaticQuestion && (
            <p className="mt-1.5 text-sm text-zinc-500 italic">? {scene.dramaticQuestion}</p>
          )}

          <div className="mt-8">
            {walk.steps.map((step) => (
              <PathStep
                key={step.node.id}
                scene={scene}
                step={step}
                collapsed={collapsed.has(step.node.id)}
                onToggleCollapse={() =>
                  setCollapsed((prev) => {
                    const next = new Set(prev)
                    if (next.has(step.node.id)) next.delete(step.node.id)
                    else next.add(step.node.id)
                    return next
                  })
                }
                patchNode={patchNode}
                insertStructural={insertStructural}
                onDelete={() => props.onDeleteNode(step.node.id)}
                onDuplicate={() => duplicateBeat(step.node.id)}
                onMove={(dir) => moveBeat(step.node.id, dir)}
                onEnterBranchAt={enterBranchAt}
                onBackTo={backTo}
                onShowInGraph={() => props.onShowInGraph(step.node.id)}
                focusId={focusId}
                setFocusId={setFocusId}
              />
            ))}
          </div>

          {/* Unresolved branch point: pick a continuation (manuscript style) */}
          {walk.pendingBranch && (
            <div className="mt-5">
              <div className="mb-2 text-[10px] font-bold tracking-[0.25em] text-zinc-500 uppercase">
                Where does this lead?
              </div>
              <div className="space-y-1">
                {walk.pendingBranch.options.map((conn) => {
                  const hint = branchHint(scene, conn, (id) =>
                    project.variables.find((v) => v.id === id)?.name,
                  )
                  return (
                    <button
                      key={conn.id}
                      className="block w-full cursor-pointer rounded px-3 py-2 text-left hover:bg-zinc-900"
                      onClick={() => enterBranchAt(walk.pendingBranch!.node.id, conn.id)}
                    >
                      <span className="font-serif text-[15px] text-zinc-200">
                        {branchLabel(scene, conn)}
                      </span>
                      {hint && <span className="ml-3 text-xs text-zinc-600">{hint}</span>}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="mt-8 flex gap-2">
            <button className="btn" onClick={() => insertStructural('beat', lastOnPath?.id ?? null)}>
              + Add beat
            </button>
            <button
              className="btn btn-ghost text-zinc-500"
              onClick={() => insertStructural('check', lastOnPath?.id ?? null)}
            >
              + Check
            </button>
            <button
              className="btn btn-ghost text-zinc-500"
              onClick={() => insertStructural('jump', lastOnPath?.id ?? null)}
            >
              + Jump
            </button>
          </div>

          {walk.offPathCount > 0 && (
            <p className="mt-4 text-xs text-zinc-700">
              {walk.offPathCount} node{walk.offPathCount === 1 ? '' : 's'} on other branches — switch
              branch above, or open Graph to see everything.
            </p>
          )}
          <p className="mt-2 text-xs text-zinc-800">
            Type <kbd className="rounded border border-zinc-900 px-1">/</kbd> on an empty line to
            change its type.
          </p>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// One step on the focused path
// ---------------------------------------------------------------------------

function PathStep(props: {
  scene: Scene
  step: WalkStep
  collapsed: boolean
  onToggleCollapse: () => void
  patchNode: (nodeId: string, recipe: (n: NarrativeNode) => void) => void
  insertStructural: (type: NodeType, afterId: string | null) => void
  onDelete: () => void
  onDuplicate: () => void
  onMove: (dir: -1 | 1) => void
  onEnterBranchAt: (nodeId: string, connectionId: string) => void
  onBackTo: (nodeId: string) => void
  onShowInGraph: () => void
  focusId: string | null
  setFocusId: (id: string | null) => void
}) {
  const { scene, step } = props
  const { node } = step

  return (
    <div>
      {/* Branch entry header: which continuation we're inside, with siblings */}
      {step.viaBranch && step.via && (
        <BranchMarker
          scene={scene}
          step={step}
          onEnterSibling={(connId) => props.onEnterBranchAt(step.via!.sourceNodeId, connId)}
          onBackToBranchPoint={() => props.onBackTo(step.via!.sourceNodeId)}
        />
      )}
      {node.type === 'beat' ? (
        <BeatBlock
          {...props}
          node={node}
          onEnterBranch={(connId) => props.onEnterBranchAt(node.id, connId)}
        />
      ) : (
        <StructuralBlock
          scene={scene}
          node={node}
          patchNode={props.patchNode}
          chosenConnectionId={step.chosenConnectionId}
          onEnterBranch={(connId) => props.onEnterBranchAt(node.id, connId)}
          onShowInGraph={props.onShowInGraph}
        />
      )}
    </div>
  )
}

/**
 * Branch entry header (spec v0.4 §12-13): entering a branch reads like opening
 * a manuscript continuation — a quiet back-link to the branch point, the
 * dramatic title, its technical hint, and a compact "other path" switcher.
 */
function BranchMarker(props: {
  scene: Scene
  step: WalkStep
  onEnterSibling: (connectionId: string) => void
  onBackToBranchPoint: () => void
}) {
  const { scene, step } = props
  const project = useProject()
  const via = step.via!
  const source = scene.nodes.find((n) => n.id === via.sourceNodeId)
  const sourceName =
    source?.title ||
    (source?.type === 'check'
      ? `${project.variables.find((v) => v.id === source.check?.variableId)?.name ?? ''} check`.trim()
      : (source?.type ?? 'branch point'))
  const siblings = scene.connections
    .filter((c) => c.sourceNodeId === via.sourceNodeId && c.id !== via.id)
    .sort((a, b) => a.priority - b.priority)
  const hint = branchHint(scene, via, (id) => project.variables.find((v) => v.id === id)?.name)

  return (
    <div className="mt-7 mb-1">
      <div className="flex items-baseline justify-between gap-3">
        <button
          className="cursor-pointer text-[11px] text-zinc-600 hover:text-zinc-300"
          title="Back to this branch point"
          onClick={props.onBackToBranchPoint}
        >
          ‹ {sourceName}
        </button>
        {siblings.length > 0 && (
          <span className="truncate text-[11px] text-zinc-600">
            Other path:{' '}
            {siblings.map((conn, i) => (
              <button
                key={conn.id}
                className="cursor-pointer text-zinc-500 hover:text-amber-300"
                onClick={() => props.onEnterSibling(conn.id)}
              >
                {i > 0 && ' · '}
                {branchLabel(scene, conn)}
              </button>
            ))}
          </span>
        )}
      </div>
      <div className="mt-1 text-[13px] font-semibold tracking-[0.25em] text-amber-200/90 uppercase">
        {branchLabel(scene, via)}
      </div>
      {hint && <div className="text-[11px] text-zinc-600">{hint}</div>}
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
  onEnterBranch: (connectionId: string) => void
  onShowInGraph: () => void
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
  const project = useProject()
  // Collapsed summary uses names, not counts, so the outline reads as drama:
  // "6 lines · Stone, Doubt · 2 paths" (spec v0.4 §38).
  const voiceNames = [
    ...new Set(
      node.content
        .filter((i) => i.type === 'thought' && i.speakerId)
        .map((i) => project.voices.find((v) => v.id === i.speakerId)?.name)
        .filter((n): n is string => !!n),
    ),
  ]
  const conditionalCount = node.content.filter((i) => i.conditions.length > 0).length
  const branchCount = options.length > 1 ? options.length : 0

  function addItem(type: BeatContentType, afterItemId?: string) {
    const item = createBeatContent(type)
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
      className={`group/beat mt-6 rounded ${selectedNodeId === node.id ? 'ring-1 ring-zinc-800' : ''}`}
    >
      {/* Beat header: a small dramatic chapter heading */}
      <div className="flex items-center gap-3">
        <button
          className="cursor-pointer text-xs text-zinc-600 hover:text-zinc-300"
          onClick={props.onToggleCollapse}
          title={props.collapsed ? 'Expand beat' : 'Collapse beat'}
        >
          {props.collapsed ? '▸' : '▾'}
        </button>
        <div className="h-px w-6 bg-zinc-800" />
        <input
          className="min-w-0 flex-1 border-none bg-transparent text-[13px] font-semibold tracking-[0.25em] text-zinc-100 uppercase placeholder:text-zinc-700 focus:outline-none"
          value={node.title}
          placeholder="BEAT TITLE…"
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
          <button className="btn btn-ghost px-1.5 py-0.5 text-xs" title="Show in Graph" onClick={props.onShowInGraph}>
            ⌗
          </button>
          <button className="btn btn-ghost btn-danger px-1.5 py-0.5 text-xs" title="Delete beat" onClick={props.onDelete}>
            ×
          </button>
        </div>
        <div className="h-px flex-1 bg-zinc-800" />
      </div>

      {props.collapsed ? (
        <button
          className="w-full cursor-pointer px-10 py-1 text-left text-xs text-zinc-600 hover:text-zinc-400"
          onClick={props.onToggleCollapse}
        >
          {node.content.length} line{node.content.length === 1 ? '' : 's'}
          {voiceNames.length > 0 && ` · ${voiceNames.slice(0, 3).join(', ')}`}
          {conditionalCount > 0 && ` · ${conditionalCount} conditional`}
          {branchCount > 0 && ` · ${branchCount} paths`}
        </button>
      ) : (
        <div className="space-y-1 px-6 pt-2 pb-1">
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

          {hasChoice && (
            <div className="mt-2 space-y-1.5">
              {options.map((conn) => (
                <OptionRow
                  key={conn.id}
                  scene={scene}
                  connection={conn}
                  onEnterBranch={() => props.onEnterBranch(conn.id)}
                />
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
  const selectContent = useProjectStore((s) => s.selectContent)
  const selectedContentId = useProjectStore((s) => s.selectedContentId)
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
  const selected = selectedContentId === item.id

  return (
    <div
      className={`group/line relative -mx-2 rounded px-2 py-1 ${
        selected ? 'bg-zinc-900/50' : 'hover:bg-zinc-900/30'
      }`}
      onClick={() => selectContent(node.id, item.id)}
    >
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
          onFocus={() => selectContent(node.id, item.id)}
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

        <div className="hidden shrink-0 items-center gap-1 group-hover/line:flex">
          <MetaChip symbol="◇" count={item.conditions.length} title="Conditions — when does this line appear?">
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
          <MetaChip symbol="↗" count={item.effects.length} title="Effects — what does this line change?">
            <EffectsEditor
              effects={item.effects}
              onChange={(effects) => patchItem((i) => (i.effects = effects))}
            />
          </MetaChip>
          <button
            className="cursor-pointer px-1 text-xs text-zinc-700 hover:text-red-400"
            title="Delete line"
            onClick={(e) => {
              e.stopPropagation()
              removeItem()
            }}
          >
            ×
          </button>
        </div>
        {(item.conditions.length > 0 || item.effects.length > 0) && (
          <div className="flex shrink-0 items-center gap-1 text-[10px] text-zinc-600 group-hover/line:hidden">
            {item.conditions.length > 0 && <span>◇{item.conditions.length}</span>}
            {item.effects.length > 0 && <span>↗{item.effects.length}</span>}
          </div>
        )}
      </div>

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

function MetaChip(props: { symbol: string; count: number; title: string; children: React.ReactNode }) {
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
          <span className="text-xs font-bold tracking-widest text-violet-400 uppercase">{voice.name}</span>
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

function OptionRow(props: { scene: Scene; connection: Connection; onEnterBranch: () => void }) {
  const { scene, connection } = props
  const update = useProjectStore((s) => s.update)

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
      <MetaChip symbol="↗" count={connection.effects.length} title="Effects of picking this option">
        <EffectsEditor effects={connection.effects} onChange={(effects) => patchConn((c) => (c.effects = effects))} />
      </MetaChip>
      <button
        className="shrink-0 cursor-pointer text-xs text-amber-500/70 hover:text-amber-300"
        title="Focus this branch and write it"
        onClick={props.onEnterBranch}
      >
        write →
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
// Structural nodes: quiet, compact rendering (spec v0.3 §10-14)
// ---------------------------------------------------------------------------

function StructuralBlock(props: {
  scene: Scene
  node: NarrativeNode
  patchNode: (nodeId: string, recipe: (n: NarrativeNode) => void) => void
  chosenConnectionId?: string
  onEnterBranch: (connectionId: string) => void
  onShowInGraph: () => void
}) {
  const { scene, node, patchNode } = props
  const project = useProject()
  const selectNode = useProjectStore((s) => s.selectNode)
  const selectedNodeId = useProjectStore((s) => s.selectedNodeId)
  const color = NODE_COLORS[node.type]
  const selected = selectedNodeId === node.id

  const outs = scene.connections
    .filter((c) => c.sourceNodeId === node.id)
    .sort((a, b) => a.priority - b.priority)

  // Checks: a single quiet rule line, destinations as compact ✓/✕ rows.
  if (node.type === 'check') {
    const variable = project.variables.find((v) => v.id === node.check?.variableId)
    return (
      <div
        className={`group/struct my-3 cursor-pointer rounded px-2 py-1 ${selected ? 'bg-zinc-900/50' : 'hover:bg-zinc-900/30'}`}
        onClick={() => selectNode(node.id)}
      >
        <div className="flex items-center gap-3">
          <div className="h-px flex-1 bg-zinc-900" />
          <span className="text-xs text-emerald-600">
            ◇ {variable?.name ?? '?'} {node.check?.difficulty ?? '?'}
          </span>
          <GraphJump onClick={props.onShowInGraph} />
          <div className="h-px flex-1 bg-zinc-900" />
        </div>
        <div className="mt-1 flex justify-center gap-6 text-xs">
          {outs.map((c) => {
            const target = scene.nodes.find((n) => n.id === c.targetNodeId)
            const current = c.id === props.chosenConnectionId
            // Dramatic name first; the ✓/✕ carries the technical meaning.
            const label = c.label || target?.title || c.checkResult || target?.type
            return (
              <button
                key={c.id}
                className={`cursor-pointer ${
                  current ? 'text-zinc-200' : 'text-zinc-600 hover:text-zinc-300'
                }`}
                title="Focus this branch"
                onClick={(e) => {
                  e.stopPropagation()
                  props.onEnterBranch(c.id)
                }}
              >
                <span className={c.checkResult === 'failure' ? 'text-rose-500' : 'text-emerald-500'}>
                  {c.checkResult === 'failure' ? '✕' : '✓'}
                </span>{' '}
                {label}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  // Jump: one quiet line.
  if (node.type === 'jump') {
    return (
      <div
        className={`my-3 cursor-pointer rounded px-2 py-1 text-xs ${selected ? 'bg-zinc-900/50' : 'hover:bg-zinc-900/30'}`}
        style={{ color }}
        onClick={() => selectNode(node.id)}
      >
        ⇢ continues in{' '}
        <span className="text-zinc-300">
          {project.scenes.find((s) => s.id === node.jumpToSceneId)?.title ?? '(no target)'}
        </span>
      </div>
    )
  }

  // Outcome with no prose: a compact structural marker. With prose: prose.
  if (node.type === 'outcome' && !node.body.trim()) {
    return (
      <div
        className={`my-2 cursor-pointer rounded px-2 py-1 text-xs text-zinc-500 ${selected ? 'bg-zinc-900/50' : 'hover:bg-zinc-900/30'}`}
        onClick={() => selectNode(node.id)}
      >
        → {node.title || 'outcome'}
        {node.effects.length > 0 && <span className="ml-2 text-zinc-600">↗{node.effects.length}</span>}
      </div>
    )
  }

  return (
    <div
      className={`group/struct my-3 rounded px-2 py-1.5 ${
        selected ? 'bg-zinc-900/50' : 'hover:bg-zinc-900/30'
      }`}
      onClick={() => selectNode(node.id)}
    >
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-bold tracking-widest uppercase" style={{ color }}>
          {node.type}
        </span>
        {node.title && <span className="text-xs text-zinc-500">{node.title}</span>}
        {node.effects.length > 0 && <span className="text-[10px] text-zinc-600">↗{node.effects.length}</span>}
        <GraphJump onClick={props.onShowInGraph} />
      </div>
      {(node.type === 'outcome' || node.type === 'description' || node.type === 'dialogue' || node.type === 'thought') && (
        <textarea
          className="mt-0.5 w-full resize-none border-none bg-transparent font-serif text-[15px] leading-relaxed text-zinc-200 placeholder:text-zinc-700 focus:outline-none"
          value={node.body}
          placeholder="Write…"
          rows={Math.max(1, node.body.split('\n').length)}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => patchNode(node.id, (n) => (n.body = e.target.value))}
        />
      )}
      {node.type === 'choice' && (
        <div className="mt-1 space-y-1">
          {outs.map((c) => (
            <OptionRow key={c.id} scene={scene} connection={c} onEnterBranch={() => props.onEnterBranch(c.id)} />
          ))}
        </div>
      )}
    </div>
  )
}

function GraphJump(props: { onClick: () => void }) {
  return (
    <button
      className="hidden cursor-pointer text-[10px] text-zinc-700 group-hover/struct:inline hover:text-zinc-400"
      title="Show in Graph"
      onClick={(e) => {
        e.stopPropagation()
        props.onClick()
      }}
    >
      ⌗
    </button>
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

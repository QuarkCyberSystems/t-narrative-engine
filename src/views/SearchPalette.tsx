import { useMemo, useState } from 'react'
import { useProject, useProjectStore, type MainView } from '../store/projectStore'
import { Modal } from '../components/ui'

interface Hit {
  kind: string
  title: string
  context: string
  view: MainView
  sceneId?: string
  nodeId?: string
}

/** Global search across all narrative text, entities, tags and notes. */
export function SearchPalette(props: { onClose: () => void }) {
  const project = useProject()
  const setView = useProjectStore((s) => s.setView)
  const selectScene = useProjectStore((s) => s.selectScene)
  const selectNode = useProjectStore((s) => s.selectNode)
  const [query, setQuery] = useState('')

  const hits = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q.length < 2) return []
    const results: Hit[] = []
    const match = (...fields: (string | string[] | undefined)[]) =>
      fields.some((f) =>
        Array.isArray(f) ? f.some((x) => x.toLowerCase().includes(q)) : f?.toLowerCase().includes(q),
      )
    const excerpt = (text: string) => {
      const idx = text.toLowerCase().indexOf(q)
      if (idx < 0) return text.slice(0, 80)
      return (idx > 20 ? '…' : '') + text.slice(Math.max(0, idx - 20), idx + 60)
    }

    for (const scene of project.scenes) {
      if (match(scene.title, scene.summary, scene.situation, scene.notes, scene.tags, scene.location))
        results.push({
          kind: 'scene',
          title: scene.title,
          context: excerpt(scene.summary || scene.situation || scene.location),
          view: 'story',
          sceneId: scene.id,
        })
      for (const node of scene.nodes) {
        if (match(node.title, node.body, node.notes, node.tags))
          results.push({
            kind: node.type,
            title: node.title || `${node.type} in ${scene.title}`,
            context: excerpt(node.body || node.notes),
            view: 'story',
            sceneId: scene.id,
            nodeId: node.id,
          })
        // Lines inside beats — result identifies scene → beat context.
        for (const item of node.content) {
          if (match(item.body, item.notes))
            results.push({
              kind: item.type,
              title: `${scene.title} → ${node.title || 'beat'}`,
              context: excerpt(item.body),
              view: 'story',
              sceneId: scene.id,
              nodeId: node.id,
            })
        }
      }
      // Epistemic state entries
      const epistemicTexts = [
        ...scene.epistemic.observations,
        ...scene.epistemic.institutionalClaims,
        ...scene.epistemic.playerKnowledge,
        ...scene.epistemic.worldTruth,
        ...scene.epistemic.characterBeliefs,
      ]
      for (const entry of epistemicTexts) {
        if (match(entry.text))
          results.push({
            kind: 'epistemic',
            title: `Epistemic — ${scene.title}`,
            context: excerpt(entry.text),
            view: 'story',
            sceneId: scene.id,
          })
      }
      if (match(scene.dramaticQuestion, scene.sceneSecret))
        results.push({
          kind: 'scene meta',
          title: scene.title,
          context: excerpt(scene.dramaticQuestion || scene.sceneSecret),
          view: 'story',
          sceneId: scene.id,
        })
      for (const conn of scene.connections) {
        if (match(conn.label))
          results.push({
            // Narrative branch titles (check outcomes) vs choice options.
            kind: conn.checkResult ? 'branch' : 'choice option',
            title: conn.label,
            context: conn.checkResult
              ? `${conn.checkResult} outcome in ${scene.title}`
              : `in ${scene.title}`,
            view: 'story',
            sceneId: scene.id,
            nodeId: conn.sourceNodeId,
          })
      }
    }
    for (const c of project.characters) {
      if (match(c.name, c.shortDescription, c.biography, c.notes, c.secrets, c.tags))
        results.push({ kind: 'character', title: c.name, context: excerpt(c.shortDescription || c.biography), view: 'characters' })
      for (const entry of c.knowledge) {
        if (match(entry.text, entry.sourceNote))
          results.push({
            kind: entry.type === 'belief' ? 'belief' : 'knowledge',
            title: `${c.name} — ${entry.type}`,
            context: excerpt(entry.text),
            view: 'characters',
          })
      }
    }
    for (const v of project.voices) {
      if (match(v.name, v.shortDescription, v.writingRules, v.notes))
        results.push({ kind: 'voice', title: v.name, context: excerpt(v.shortDescription || v.writingRules), view: 'voices' })
    }
    for (const e of project.evidence) {
      if (
        match(e.title, e.description, e.historicalContext, e.notes, e.tags) ||
        e.interpretations.some((i) => match(i.title, i.text))
      )
        results.push({ kind: 'evidence', title: e.title, context: excerpt(e.description), view: 'evidence' })
    }
    for (const card of project.cards) {
      if (match(card.title, card.description, card.tags))
        results.push({ kind: 'card', title: card.title, context: excerpt(card.description), view: 'evidence' })
    }
    for (const v of project.variables) {
      if (match(v.name, v.description))
        results.push({ kind: 'variable', title: v.name, context: v.description, view: 'state' })
    }
    return results.slice(0, 50)
  }, [query, project])

  function open(hit: Hit) {
    setView(hit.view)
    if (hit.sceneId) selectScene(hit.sceneId)
    if (hit.nodeId) selectNode(hit.nodeId)
    props.onClose()
  }

  return (
    <Modal title="Search" onClose={props.onClose} wide>
      <input
        autoFocus
        className="input text-base"
        placeholder="Search dialogue, thoughts, scenes, characters, evidence, tags, notes…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && hits[0]) open(hits[0])
        }}
      />
      <div className="mt-3 space-y-0.5">
        {hits.map((hit, i) => (
          <button
            key={i}
            className="flex w-full cursor-pointer items-baseline gap-3 rounded px-2 py-1.5 text-left hover:bg-zinc-900"
            onClick={() => open(hit)}
          >
            <span className="w-24 shrink-0 text-[10px] tracking-wider text-zinc-500 uppercase">
              {hit.kind}
            </span>
            <span className="shrink-0 text-sm text-zinc-200">{hit.title}</span>
            <span className="truncate text-xs text-zinc-500">{hit.context}</span>
          </button>
        ))}
        {query.length >= 2 && hits.length === 0 && (
          <p className="px-2 py-4 text-sm text-zinc-600">No results for “{query}”.</p>
        )}
      </div>
    </Modal>
  )
}

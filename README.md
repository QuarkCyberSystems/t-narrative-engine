# T Narrative Engine

![T Narrative Engine — story graph editor](docs/t_narrative_engine.jpeg)

A local-first authoring tool for reactive narrative games (built for **Agastya Statis**).
Writers work in a script-like **Writer View** — beats of prose, dialogue and internal
voices with conditions and effects as unobtrusive chips — while a **Graph View** of the
same data shows the dramatic architecture: beats, checks, choices, consequences. Then
they play-test the story with full "why did this appear?" debugging and export
structured JSON for a game engine.

This is the authoring tool, not the game.

**Writers: start with the [User Manual](docs/USER-MANUAL.md).** The rest of this README
is for developers.

## How to run

```bash
npm install
npm run seed     # creates the sample project in ./story (skips if one exists)
npm run dev      # starts the file server (:4747) and the app (:5173)
```

Open http://localhost:5173.

Other commands:

```bash
npm run test     # narrative-engine test suite (vitest)
npm run build    # typecheck + production build into dist/
npm start        # serve the production build + API from :4747
```

## Architecture

Three cleanly separated layers (spec §46):

```
AUTHORING DATA        ./story — a folder of small JSON files + assets/
      ↓
NARRATIVE INTERPRETER src/engine — plain TypeScript, zero React/browser deps
      ↓
PLAYER STATE          created per play-test run, never persisted with the story
```

| Layer | Where | Notes |
|---|---|---|
| Engine | `src/engine/` | Types, conditions, effects, interpreter, playthrough runner, validation, serialization. Portable to any JS runtime. |
| UI | `src/views/`, `src/components/` | React + Tailwind + React Flow graph editor. |
| State | `src/store/projectStore.ts` | Zustand store; every mutation marks the touched files dirty and autosaves (debounced, atomic writes). |
| Server | `server/index.ts` | ~200-line Express file server: reads/writes the story folder, stores uploaded images, keeps backup snapshots. |

## The story folder ("database")

There is deliberately no database. A project is a plain folder — sync it with
Dropbox/iCloud, or make it a git repo:

```
story/
  project.json          # title, description, schemaVersion
  variables.json        # all world-state variable definitions
  assets.json           # image metadata (files live in assets/)
  scenes/<id>.json      # one file per scene: scene + its nodes + connections
  characters/<id>.json
  voices/<id>.json
  evidence/<id>.json
  cards/<id>.json
  profiles/<id>.json    # saved play-test profiles
  assets/               # attached images
  .backups/             # automatic snapshots (last 10 server runs)
```

One scene = one file, so edits touch only what changed, git diffs are per-scene, and a
sync conflict is limited to a single scene. Concurrent edits from two windows/machines
are detected via a revision check — the app pauses saving and offers "reload from disk"
instead of silently overwriting (HTTP 409).

**Multiple projects:** the ▾ menu next to the project title (top-left) lists every
project, switches between them, and creates new ones. New projects live under
`./projects/<slug>/` (gitignored by default — they're your work, not this repo's);
the original `./story` folder remains the default. Renaming a project is just editing
its title in the header — it's an ordinary autosaved field. Env overrides:
`STORY_DIR` (default project folder), `PROJECTS_DIR` (where new projects are created).

**Migrations:** `project.json` carries a `schemaVersion`. `migrateProject()` in
`src/engine/serialize.ts` upgrades older folders on load; add stepwise migrations there
when the format changes.

## Narrative interpreter

All narrative logic lives in `src/engine` and is UI-independent:

- `evaluateCondition / evaluateConditionGroup` — with per-condition debug results
  (description, current value, pass/fail) that power the "why did this appear?" panel.
- `applyEffect / applyEffects` — immutable player-state updates with before/after records.
- `executeNode` — evaluates a node's conditions; applies effects only if visible.
  Invisible nodes are skipped over (the story continues) but recorded for debug mode.
- `getAvailableConnections` — outgoing connections whose conditions pass, by priority.
- `resolveCheck` — deterministic (`skill >= difficulty`) or dice (`skill + d6`), with an
  injectable RNG for tests.
- `startSession / chooseOption / summarizeSession` (`playthrough.ts`) — the play-mode
  loop: advance until a choice or the end, resolve checks via success/failure
  connections (fail-forward: a check with one path follows it either way), handle
  cross-scene jumps, produce the playthrough summary.

## Beats (v0.2)

The primary structural node is the **beat** — a continuous dramatic unit whose
`content[]` holds the actual lines (description / dialogue / thought / choice), each
with its own conditions and effects. The graph shows one node per beat; Writer View
edits the lines. Both views operate on the same `Scene.nodes` + `connections` — one
canonical model, two presentations. Choice options are the beat's outgoing connections;
connections carry `effects[]` applied when followed.

Projects written before beats (schemaVersion 1) are migrated on load: linear chains of
standalone content nodes collapse into beats, preserving all text, conditions, effects
and connections (`migrateProject` in `src/engine/serialize.ts`).

Scenes also carry writer-only narrative metadata: `dramaticQuestion`, `sceneSecret`,
and an `epistemic` state separating observations, institutional claims, character
beliefs, player knowledge and world truth. All of it is stripped from the runtime
export.

## Branch Focus & Context Inspector (v0.3)

Writer View focuses **one branch at a time**: linear runs render automatically, and at
a branch point (a node with 2+ outgoing connections) the writer picks a continuation.
The picked path is transient UI state (`src/views/branch.ts` — a list of connection
ids); the canonical topology never changes. Breadcrumbs climb back out; sibling
branches switch instantly; Graph double-click opens Writer focused on that node, and
every structural block offers "Show in Graph".

The right sidebar is a **Context Inspector**: selecting a thought line shows the
voice's writing rules; a dialogue line shows the speaking character's context and
knowledge; a check/choice/beat shows its configuration; nothing selected shows the
scene (with progressive disclosure).

## Character knowledge (v0.3)

Continuity is tracked per character, never as global booleans. Each character carries a
registry of `CharacterKnowledgeEntry` (knowledge / belief / secret, optionally linked
to evidence, optionally `initiallyKnown`). At runtime, `PlayerState.characters` holds
what each character currently knows and which evidence they have personally seen, with
source-scene tracking.

New effects: `grantKnowledge`, `characterSeesEvidence`.
New conditions: `characterKnows`, `characterSeenEvidence`.

Player evidence discovery, character knowledge, character belief, epistemic state and
world truth all remain distinct — that separation is a core design rule of the story.

## Condition format

Stored as tagged JSON unions (see `src/engine/types.ts`):

```json
{ "id": "…", "kind": "variable", "variableId": "…", "op": "gt", "value": 5 }
{ "id": "…", "kind": "boolean", "variableId": "…", "value": true }
{ "id": "…", "kind": "evidence", "evidenceId": "…", "discovered": true }
{ "id": "…", "kind": "card", "cardId": "…", "unlocked": true }
{ "id": "…", "kind": "flag", "flag": "told-sam", "present": true }
{ "id": "…", "kind": "sceneVisited", "sceneId": "…", "visited": true }
{ "id": "…", "kind": "choiceMade", "connectionId": "…", "made": true }
```

Each node/connection has `conditions[]` plus `conditionMode: "all" | "any"` (AND / OR).
An empty list always passes. Nesting is intentionally not supported (MVP).

## Effect format

```json
{ "id": "…", "type": "increment", "variableId": "…", "amount": -1 }
{ "id": "…", "type": "setNumber", "variableId": "…", "value": 5 }
{ "id": "…", "type": "setBoolean", "variableId": "…", "value": true }
{ "id": "…", "type": "discoverEvidence", "evidenceId": "…" }
{ "id": "…", "type": "unlockCard", "cardId": "…" }
{ "id": "…", "type": "addFlag", "flag": "…" }
{ "id": "…", "type": "removeFlag", "flag": "…" }
```

`increment` with a negative amount is a decrement — the editor presents
increase/decrease separately.

## Import / export

- **Export project** — the entire assembled project as one JSON document; importing it
  reconstructs the story folder exactly (round-trip covered by tests).
- **Export runtime narrative** — the same narrative stripped of authoring-only data
  (writer notes, research notes, editor coordinates). All ids, text, conditions,
  effects, connections and variables are preserved for a game engine to consume.

## Directory structure

```
server/index.ts        file server (project folder, assets, snapshots, rev check)
scripts/seed.ts        generates the sample project into ./story
src/engine/            the portable narrative engine + tests
src/store/             zustand store, dirty-tracking, autosave
src/components/        shared UI (form primitives, condition/effect editors, images)
src/views/             app views (story graph, node editor, play mode, …)
story/                 the sample project (committed as seed data)
```

## How to add a new node type

1. Add the literal to `NodeType` in `src/engine/types.ts`.
2. Handle any special traversal in `run()` in `src/engine/playthrough.ts`
   (see how `check` and `jump` are handled); plain content types need nothing.
3. Add a color in `NODE_COLORS` (`src/views/GraphCanvas.tsx`) and, if the type has
   extra fields, editor UI in `src/views/NodeEditor.tsx` and rendering in
   `src/views/PlayView.tsx`.
4. Add engine tests for its traversal behavior.

## Future game-engine integration

The runtime export (`*-runtime.json`) is the contract: a game engine (Unity, Godot,
Unreal, custom) re-implements or embeds the interpreter semantics — evaluate conditions
against its own player state, apply effects, follow connections. Because `src/engine`
has no React or browser dependencies, it can also be compiled and reused directly in any
JS-capable runtime. The authoring tool assumes nothing about cameras, animation or 3D —
it manages narrative only.

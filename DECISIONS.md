# Design decisions

Decisions made while building MVP v0.1, with the reasoning — so future contributors
don't re-litigate them. The product spec lives with the project owner; this file
records where and why the implementation deviates from or refines it.

## 1. No database (spec preferred SQLite + Drizzle)

The data is one document, one user, always fully in memory (graph editor, play mode and
validation all need the whole project). SQLite would add an ORM, a second schema and
migrations for no query we actually run. Instead the **story folder is the database**
(see below). If multi-project search or very large stories arrive later, swap the
persistence layer behind `server/index.ts` + `src/engine/serialize.ts`.

## 2. Many small JSON files, not one project.json

A single JSON blob rewrites everything on each autosave, makes git diffs useless and
turns any sync conflict into all-or-nothing. So: `scenes/<id>.json` (a scene owns its
nodes + connections — the writer's unit of work), `characters/<id>.json`, etc.
Autosave writes only dirty files, atomically (tmp + rename).

## 3. Thin Node file server (not browser-only IndexedDB)

Images and a writer's project should be real files — backupable, syncable
(Dropbox/iCloud/git), visible in Finder — not browser storage that "Clear browsing
data" wipes. The server is ~200 lines: read folder, write batch, store image, serve
image. No framework beyond Express, no auth (local tool).

## 4. Sync safety: revision check + snapshots

Two windows or two machines (via cloud sync) must not silently clobber each other.
Every save carries the `rev` it loaded; mismatch → HTTP 409 → the UI pauses saving and
offers "Reload from disk". The server also snapshots all JSON files into
`story/.backups/` before the first write of each run (last 10 kept).

## 5. Engine is plain TypeScript (spec §46, kept strictly)

`src/engine/` imports nothing from React or the DOM. Debug information ("why did this
appear?") is produced by the engine itself as data, not computed in the UI — so a future
game runtime gets the same explainability for free.

## 6. Conditions/effects as tagged JSON unions (spec §40's suggestion, adopted)

No expression language, no parser. The visual editors construct the same structures the
engine evaluates. `increment` with negative amount covers decrement.

## 7. Invisible nodes are pass-through

If a node's conditions fail, the story does not stop — traversal continues through its
outgoing connections, and the execution is recorded so debug mode can show the failed
conditions. This matches the spec's acceptance test (hidden Stone thought, story goes on).

## 8. Fail-forward checks

A check follows the connection tagged with its outcome (`success`/`failure`); if the
writer authored only one path, any passing untagged connection is followed rather than
dead-ending. The editor and validation both warn about checks with no failure path.

## 9. Choice options are connections

A choice node's options are its outgoing connections (label = option text, conditions =
availability). No separate "option" entity; "previous choice" conditions reference
connection ids.

## 10. Images are project assets

Uploads land in `story/assets/`; `assets.json` maps stable asset ids to filenames.
Scenes, nodes, characters and evidence reference asset ids (never filenames), same as
every other cross-reference in the project.

## v0.2 — Writer-first authoring

### 11. Beats are nodes, not a parallel structure

A beat is `NodeType 'beat'` with `content: BeatContentItem[]` — it reuses the entire
existing graph/connection/traversal machinery instead of introducing a second tree.
Writer View and Graph View are two renderers over the same `Scene.nodes`; there is no
`writerViewData` to synchronize.

### 12. Choice options are connections; connections gained effects

A beat ending in a choice line waits on its outgoing connections as options. Option
costs ("Sam Trust -1") live as `effects[]` on the connection, applied when followed —
uniformly for choices, checks and auto-advance.

### 13. Migration reuses the chain head's id

Collapsing a v1 content chain into a beat keeps the head node's id for the beat (and
each line keeps its old node id), so entry pointers and incoming connections survive
untouched and the migration is deterministic across repeated loads.

### 14. Inline checks deferred

The spec sketches `InlineCheckContent`; v0.2 keeps checks structural (spec §6 lists
them as structural anyway). Revisit if beats prove too coarse for passive checks.

### 15. Epistemic state is data, not prose

Five distinct lists per scene (observed / claims / beliefs / player knowledge / world
truth) rather than free-form notes — the point is preventing category collapse, and
structure is what enforces it. Stripped from runtime export along with sceneSecret.

## Deferred (deliberately)

Undo/redo (spec marks optional), nested condition groups, per-entity file locking,
multi-project management, dice formulas beyond d6, asset garbage collection
(detached images stay in `assets/` — harmless, reclaimable later).

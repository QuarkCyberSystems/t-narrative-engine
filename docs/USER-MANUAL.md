# T Narrative Engine — User Manual

A guide for writers. No programming knowledge required — that's the point of the tool.

---

## 1. What this tool is

T Narrative Engine is a writing environment for **reactive narrative**: stories that
notice what the player knows, believes, and has done, and change accordingly. You write
scenes made of connected nodes — descriptions, dialogue, internal thoughts, choices,
skill checks — and attach **conditions** ("only show this if…") and **effects** ("after
this, change…") to them. Then you play-test your story inside the tool and export it
for a game engine when you're ready.

Everything is stored locally on your computer, in a plain folder of files you own.

---

## 2. Getting started

```bash
npm install
npm run seed     # creates the sample project (skips if you already have one)
npm run dev
```

Open **http://localhost:5173**. You'll see the sample project — one scene from
*Agastya Statis* with a conditional thought, a skill check and a three-way choice. It
exists so every feature has a working example; delete or overwrite it whenever you like.

### The layout

```
┌──────────────────────────────────────────────────────────┐
│ T NARRATIVE ENGINE   <story title>   Search Validate Export │
├──────────┬───────────────────────────────┬───────────────┤
│ Story    │                               │               │
│ Characters│         workspace            │   inspector   │
│ Voices   │   (graph, lists, play…)       │ (edit whatever│
│ Evidence │                               │  is selected) │
│ World St.│                               │               │
│ Play     │                               │               │
└──────────┴───────────────────────────────┴───────────────┘
```

Your work **saves automatically** — watch the small "Saving… / Saved" indicator in the
header. There is no save button to forget.

### Projects: rename, switch, create

The project title sits in the header next to "T NARRATIVE ENGINE" — **click it and
type to rename** (it autosaves like everything else). The **▾** button beside it opens
the project menu: switch to any other project on disk, or type a title and **Create**
to start a fresh one. Each project is its own folder (`story/` for the original,
`projects/<name>/` for new ones) with its own scenes, characters, images and backups —
nothing is shared between projects.

---

## 3. Story: scenes and the graph

**Story** is where you'll spend most of your time. The left column lists your scenes;
the center shows the selected scene as a **graph** of connected nodes; the right panel
edits whatever you've selected.

### Scenes

A scene is a location or narrative sequence ("Elephanta — Trimurti Chamber"). Click
**+** above the scene list to create one. With nothing selected, the right panel edits
the scene itself: location, situation, player objective, **dramatic question** (the
tension that drives the scene — stays visible while you write), **scene secret** and
**hidden truth** (writer-only), the epistemic state (§ below), references, tags, notes.

Every scene has an **entry node** — where playback starts.

### Writer and Graph: two views of one story

The **WRITER / GRAPH** toggle switches between two representations of the same scene.
Writer View is where you write; Graph View is where you think structurally. Anything
you do in one appears immediately in the other — there is only one story underneath.

### Beats — the unit of drama

Prose doesn't live directly in the graph. It lives inside **beats**: continuous
dramatic units ("Ved Notices the Damage") that contain any number of **lines** —
descriptions, dialogue, thoughts, and optionally a closing choice. The graph shows one
node per beat, so a ten-minute scene is 8–20 meaningful nodes instead of 300 draggable
sentences.

Structural nodes in the graph:

| Type | Use for | Color |
|---|---|---|
| **beat** | A dramatic unit full of prose and dialogue | white |
| **check** | A skill / state test | green |
| **choice** | A standalone player decision (beats can also end in one) | amber |
| **outcome** | A consequence | rose |
| **jump** | Continue in another scene | cyan |

### Writing in Writer View

Select a scene and its beats appear vertically, like a script. Inside a beat:

- **Just type.** Enter finishes a line and starts the next one (same type — dialogue
  keeps the current speaker, for rapid exchanges). Shift+Enter makes a paragraph break.
- **`/` changes a line's type**: on an empty line type `/dialogue`, `/thought`,
  `/description`, `/choice` — or `/beat`, `/check`, `/outcome`, `/jump` to insert a new
  structural node after the current beat.
- **Speakers** are the small name above a line — click to pick a character or voice.
  Next to a voice's name, **ⓘ** opens that voice's writing rules without leaving the page.
- **Conditions (◇) and effects (Δ)** appear as small chips when you hover a line; click
  to edit in a popover. The prose stays visually dominant — metadata only shows when
  you ask for it.
- **Choices**: a beat ending in a choice line lists its **options** below — each option
  is a labeled connection with its own conditions ("when is this offered?") and effects
  ("what does picking it change?"). "+ Add option" creates a connected follow-up beat.
- Beat headers collapse (▸), rename inline, and offer move/duplicate/delete on hover.
  Collapsed beats show just "4 lines · 2 voices · 1 conditional".

### Naming branches — dramatic titles, not "success/failure"

A check's outcomes are technically *success* and *failure*, but you never have to think
in those terms. Select the check and give each branch a **narrative title** in the
Inspector: *success* becomes "The Date Doesn't Fit", *failure* becomes "The Plaque
Holds". Those titles then appear everywhere — the branch chooser, breadcrumbs, the
graph, search — with the technical meaning kept as small secondary text ("Chronology
succeeds"). Titles are writer-only metadata: they never render in Play mode, and
renaming never changes how the check behaves. Validation gently suggests titles for
unnamed branches that lead to real beats.

### Branch Focus — writing one path at a time

When your story branches, Writer View doesn't dump every continuation into one long
column. It follows the scene until it reaches a **branch point** (a choice's options, a
check's success/failure), then asks you to pick one. Only that path renders; siblings
stay intact and one click away.

- **Breadcrumbs** at the top read as a manuscript path: `Trimurti Chamber › Examine the
  damaged face › The Date Doesn't Fit`. Click any crumb to climb back to that level.
- Entering a branch shows a quiet **branch header**: its dramatic title, the technical
  hint underneath, a `‹ back` link to the branch point by name, and **Other path:** —
  the sibling branches, one click away.
- **↩ branch point** in the top bar returns to the nearest split. Nested choices work
  naturally: each pick adds a crumb.
- On a choice's options, **write →** jumps straight into that option's continuation.
- A footer note counts nodes on other branches, so nothing is ever "lost".

Branch focus is pure navigation — it never copies or moves narrative data.

### The Context Inspector

The right panel always shows what you need for the thing you selected:

- **A thought line** → the voice's bible (function, personality, rules, forbidden
  behaviours, examples) plus that line's conditions/effects/notes.
- **A dialogue line** → the character's motivation, speaking style, relationships, and
  **What does this character know?** — their knowledge and beliefs, filtered to what's
  relevant in this scene, searchable.
- **A check / choice / beat** → its full configuration.
- **Nothing selected** → the scene, with collapsible sections so it stays scannable.

### Character knowledge — continuity you can check

Every character has a **Knowledge & beliefs** registry (on their page): entries like
*"Ved found tool marks"* (knowledge), *"Ved is drawing conclusions too quickly"*
(belief), or secrets. Mark entries **from the start** or grant them mid-story with the
**Character learns** / **Character sees evidence** effects. Later dialogue can then
require **Character knows …** or **Character has seen …** conditions.

Knowledge is strictly per character. The player discovering evidence doesn't mean Sam
knows it; Sam learning it doesn't mean Meghana does. The knowledge panel shows each
entry's status (✓ from the start · ◐ granted during the story · ✕ never granted ·
☁ belief) and *where* it gets learned — so "does Sam know this yet?" is a glance, not
an archaeology dig.

### Graph View

Drag from a node's **bottom handle** to another's **top handle** to connect. Beat nodes
show their title, line counts and a preview — never the full dialogue. Click a
connection to edit its label, priority, conditions and effects; press **Delete** to
remove a selected node or connection (with a reference warning first). Use Graph View
for branching surgery; use Writer View for everything else.

---

## 4. Conditions — "when does this appear?"

Any node, and any connection, can carry conditions. A node whose conditions fail is
silently skipped during play — the story flows on through it. A choice option whose
conditions fail simply isn't offered.

You build conditions from dropdowns; they read like sentences:

> **Stone** · *is greater than* · **5**
> AND
> **Evidence: J Inscription** · *has been discovered*

Available condition types:

- **Variable** — compare any numeric variable (skills, relationships, world state)
- **Boolean** — a true/false variable
- **Evidence** — has (not) been discovered
- **Knowledge card** — is (not) unlocked
- **Story flag** — a free-form named flag is (not) set
- **Scene visited** — the player has (not) been to a scene
- **Previous choice** — the player did (not) pick a specific option earlier

With several conditions you choose **ALL must pass** (AND) or **ANY suffices** (OR).

---

## 5. Effects — "what does this change?"

Effects run when a node is actually shown. Also dropdown-built:

- Increase / decrease a variable (`Sam Trust decreases by 1`)
- Set a variable to a number, or a boolean to true/false
- **Discover evidence**
- **Unlock a knowledge card**
- Set / remove a story flag

Typical pattern: a choice node's options each connect to an **outcome** node, and the
outcome carries the effects ("Examine the damage" → outcome that discovers *Tool Marks*).

---

## 6. Checks and fail-forward

A **check** node tests a numeric variable against a difficulty:

> Skill: **Stone** · Difficulty: **5**

Mark the connections leaving the check as **success** or **failure** (the first two you
draw are tagged automatically). While writing, checks are **deterministic** — skill ≥
difficulty passes — so play-tests are repeatable. In Play setup you can enable **dice
mode** (skill + d6) to feel the randomness.

**Failure must never stop the story.** Give every check a failure path that's
interesting rather than a dead end. The editor and the Validate panel both warn you
about checks with no failure outcome.

---

## 7. World State

The **World State** section is the registry of everything the story can measure:
skills, relationships, world counters, knowledge, and boolean story flags — each with a
starting value. Conditions and effects can only use variables that exist here, so this
is where a new stat begins its life.

Deleting a variable that's still used somewhere shows you every place that would break
before you commit to it.

---

## 7b. Epistemic state — what happened vs. what is believed

This story is about contested knowledge, so the tool refuses to collapse it. Each scene
carries an **epistemic state** panel with five distinct lists:

- **Observed** — what is physically present ("several grooves appear parallel")
- **Institutional claims** — the official story ("damage attributed to Portuguese soldiers")
- **Character beliefs** — who believes what, per character
- **Player knowledge** — what the player can come to know here
- **World truth** — writer-only; may deliberately stay unresolved

Nothing here ever reaches the player automatically. An observation is not proof; a
belief is not a fact; the world truth is yours. The panel exists to keep those
categories honest across a long project. (Searchable via ⌘K; stripped from the runtime
export along with the scene secret.)

## 8. Characters and Voices

**Characters** are people in the world (Ved, Sam…). **Voices** are the internal
faculties that interject in thought nodes (Stone, Chronology, Doubt…). Both are plain
editable data — nothing is hard-coded.

Both support portraits/reference images and detailed writing guidance. For voices
especially, fill in **writing rules** and **examples** — e.g. Stone's rule: *"Stone
describes physical facts. Stone should NOT automatically infer motive."* Future-you (or
a co-writer) will rely on these.

Dialogue lines pick a character as speaker; thought lines pick a voice.

**Voice consistency tools:** every voice (and character) page shows usage stats and a
**Show all lines** button — every line attributed to them across the whole project,
grouped by scene. Read Stone's 200 lines in a row and you'll hear immediately where the
voice drifted. Click any line to jump straight to its beat. While writing, the **ⓘ**
next to a voice's name shows its rules and GOOD/BAD examples in place.

---

## 9. Evidence and Knowledge Cards

**Evidence** is something the player encounters — and *encountering is not the same as
truth*. Each evidence item holds multiple **interpretations** from different
perspectives (the conventional reading, a voice's hypothesis, a character's skepticism).
The tool never marks one interpretation as objectively correct; that ambiguity is the
point.

Evidence supports images, research attachments (URLs, notes, citations), status
(observed / disputed / corroborated / …), and tags.

A **knowledge card** is an optional distillation of evidence ("The J That Looks Like
One") that conditions can test — create one from the evidence editor. Use cards for the
moments where *understanding*, not just discovery, should unlock new lines.

---

## 10. References and images

Scenes, beats, characters and evidence all accept attached images — click **+** in any
Images strip. Files are copied into your project's `assets/` folder. On a scene, each
image is a **reference** with a category (Mood / Location / Object / Document /
Inscription / Architecture…), caption and source — your research wall, visible while
writing. Scene images are also shown as a mood board when the scene opens in Play mode.

---

## 11. Play mode — testing your story

**Play** runs your story exactly as the engine will.

### Setup

Pick a scene, then shape the test player:

- Set any variable's value (e.g. `Stone = 7`)
- Tick evidence already discovered and scenes already visited
- Optionally enable dice mode

Save a configuration as a named **test profile** ("High Stone Ved", "Skeptical Ved")
and reload it with one click — you'll be testing the same story from many minds, often.

You can also jump straight into a test with **▶ Play from here** on any node.

### Playing

The story renders sequentially; choices wait for you. Checks show their outcome inline.
When the run ends you get a **playthrough summary**: path taken, choices made, evidence
found, and every variable change from start to end. **↺ Restart** replays with the same
setup; **Configure** returns to setup.

### Debug mode — "why did this appear?"

Toggle **Debug** in the play header to see through the engine's eyes:

- Hidden nodes appear dimmed and struck through, with each failed condition and its
  current value (`Stone is greater than 5 · 2 · FAIL`)
- Visible nodes get an expandable "why did this appear?" panel — every condition with
  its pass/fail, and every effect with before → after values
- Unavailable choice options are shown with the reasons they're locked

When a line you expected doesn't show up, debug mode answers it in one click.

---

## 12. Validate

**Validate** (header button) checks the whole project: unreachable nodes, dead ends,
checks without failure paths, connections to deleted nodes, missing speakers,
conditions or effects referencing deleted variables/evidence, duplicate scene slugs,
and condition groups that can never pass (`Stone > 5 AND Stone < 3`). Click an issue to
jump to it. Errors break play; warnings are judgment calls; info is housekeeping.

---

## 13. Search

**⌘K** (Ctrl+K) searches everything — dialogue, thoughts, scene text, characters,
voices, evidence, interpretations, variables, tags, notes. Enter opens the top hit.

---

## 14. Your project on disk, backups, and syncing

Your project is the `story/` folder (or wherever `STORY_DIR` points): small JSON files —
one per scene, character, evidence item — plus your images in `assets/`. This means:

- **Backup** = copy the folder. The app also snapshots it into `story/.backups/`
  automatically (the last 10 sessions).
- **Sync between machines** = put the folder in Dropbox / iCloud / Google Drive, or
  make it a git repository. One file per scene keeps diffs and conflicts small.
- **Don't edit on two machines simultaneously.** If the app detects the folder changed
  underneath it (another window, a sync update), it pauses saving and offers
  "Reload from disk" instead of overwriting anything.

---

## 15. Export and import

From the **Export** menu:

- **Export project (JSON)** — the complete project, including writer notes, as a single
  file. Re-importable anywhere: a full-fidelity interchange and backup format.
- **Export runtime narrative** — the stripped version for a game engine: all narrative,
  ids, conditions, effects and connections, minus your notes, research and editor
  layout.
- **Import project…** — replace the current project from an exported JSON (with
  confirmation; a backup snapshot is kept).

---

## 16. Keyboard shortcuts

| Keys | Action |
|---|---|
| ⌘K / Ctrl+K | Search |
| ⌘S / Ctrl+S | Force-save now (autosave runs anyway) |
| Delete / Backspace | Delete selected node or connection |
| Scroll / pinch | Zoom graph |
| Drag empty canvas | Pan graph |
| Esc | Close any dialog |

---

## 17. A worked example (5 minutes, no graph required)

The full loop, entirely in Writer View:

1. **Story → +** — create scene "The Broken Face". Add a beat, title it *"Ved Notices
   the Damage"*.
2. Type the first line: *"The torch beam catches the damaged cheek."*
3. Enter, then `/thought` — pick voice **Stone**, write *"Those aren't erosion marks."*
   Hover the line, click **◇**, add condition **Stone · is greater than · 4**.
4. Enter, `/dialogue` — Ved: *"Sam."* Enter — Sam: *"What?"* (the speaker chip carries
   over; click it to switch to Sam).
5. Type `/beat` to start *"Ved Questions Sam"*, then `/choice` inside it. Add two
   options: *"Tell Sam about the plaque"* (Δ effects: **Sam Trust decreases by 1**, set
   flag **VED_SHARED_DATE**) and *"Say nothing"* (set flag **VED_HID_DATE**).
6. Switch to **GRAPH** — you see two beat nodes and two option branches, not eight
   dialogue boxes. Switch back: all text intact.
7. **Play** → set **Stone = 7** → ▶. The Stone thought appears; pick an option; the
   summary shows the trust change and flags. Replay with **Stone = 2** and **Debug**
   on — the thought shows dimmed: `Stone is greater than 4 · 2 · FAIL`.

That's the whole grammar of the tool: write → condition → effect → play → understand why.

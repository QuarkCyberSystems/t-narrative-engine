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

---

## 3. Story: scenes and the graph

**Story** is where you'll spend most of your time. The left column lists your scenes;
the center shows the selected scene as a **graph** of connected nodes; the right panel
edits whatever you've selected.

### Scenes

A scene is a location or narrative sequence ("Elephanta — Trimurti Chamber"). Click
**+** above the scene list to create one. With nothing selected in the graph, the right
panel edits the scene itself: location, situation, player objective, **hidden truth**
(what's really going on — never shown to the player), mood images, tags, notes.

Every scene has an **entry node** — where playback starts. The first node you create
becomes the entry automatically; change it later with "Make entry" on any node.

### Node types

Add nodes from the toolbar above the graph:

| Type | Use for | Color |
|---|---|---|
| **description** | Narration, scene-setting | gray |
| **dialogue** | A character speaking | blue |
| **thought** | An internal voice interjecting | violet |
| **choice** | A player decision | amber |
| **check** | A skill / state test | green |
| **outcome** | A consequence beat | rose |
| **jump** | Continue in another scene | cyan |

### Connecting nodes

Drag from the **bottom handle** of one node to the **top handle** of another. The story
flows along these connections. When several connections leave the same node, the first
one whose conditions pass (lowest **priority** number first) is followed.

Click a connection (edge) to edit its label, priority, and conditions. Click a node to
edit everything about it. Press **Delete** to remove the selected node or connection —
the tool warns you first if anything else references it.

### Graph vs. Write mode

The **Graph / Write** toggle above the canvas switches between the structural view and
a focused writing view: the scene as a continuous document, ordered top-to-bottom, where
you can type straight into each node's text. Use Graph to build structure, Write to
actually write.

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

## 8. Characters and Voices

**Characters** are people in the world (Ved, Sam…). **Voices** are the internal
faculties that interject in thought nodes (Stone, Chronology, Doubt…). Both are plain
editable data — nothing is hard-coded.

Both support portraits/reference images and detailed writing guidance. For voices
especially, fill in **writing rules** and **examples** — e.g. Stone's rule: *"Stone
describes physical facts. Stone should NOT automatically infer motive."* Future-you (or
a co-writer) will rely on these.

Dialogue nodes pick a character as speaker; thought nodes pick a voice.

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

## 10. Images

Scenes, nodes, characters and evidence all accept attached images — click **+** in any
Images strip. Files are copied into your project's `assets/` folder. Scene images are
shown as a mood board when the scene opens in Play mode; node images appear alongside
their text.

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

## 17. A worked example (5 minutes)

The full loop, from nothing to a reactive beat:

1. **Story → +** — create scene "Trimurti Chamber".
2. Add a **description** node: *"Ved enters the chamber."*
3. Add a **thought** node, speaker = voice **Stone**, body *"These aren't erosion
   marks."* Add condition: **Stone · is greater than · 5**.
4. Add a **choice** node; connect description → thought → choice.
5. Use **+ Add option** on the choice three times: "Examine damage", "Call Sam",
   "Leave". On the "Examine damage" outcome add effect **Discover evidence → Tool
   Marks**; on "Call Sam" add **Sam Trust increases by 1**.
6. **Play** → set **Stone = 7** → ▶. The thought appears. Pick *Examine damage* — the
   summary shows Tool Marks discovered.
7. **Configure** → set **Stone = 2** → ▶. The thought is gone. Toggle **Debug** — it's
   shown dimmed: `Stone is greater than 5 · 2 · FAIL`.

That's the whole grammar of the tool: write → connect → condition → effect → play →
understand why.

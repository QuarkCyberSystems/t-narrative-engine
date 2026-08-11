import { describe, expect, it } from 'vitest'
import type { BeatContentType, Condition, DistributiveOmit, Effect } from './types'
import {
  createBeatContent,
  createCharacter,
  createConnection,
  createEvidence,
  createKnowledgeEntry,
  createNode,
  createProject,
  createScene,
  createVariable,
  createVoice,
  uuid,
} from './factories'
import { findLinesBySpeaker, speakerStats } from './corpus'
import { evaluateCondition, evaluateConditionGroup } from './conditions'
import { applyEffect } from './effects'
import {
  createInitialState,
  executeNode,
  getAvailableConnections,
  resolveCheck,
} from './interpreter'
import { chooseOption, startSession, summarizeSession } from './playthrough'
import { assembleProject, exportProjectJson, importProjectJson, splitProject } from './serialize'
import { validateProject } from './validate'
import { findReferences } from './references'

// ---------------------------------------------------------------------------
// Fixture: a small project mirroring the spec's seed shape
// ---------------------------------------------------------------------------

function fixture() {
  const project = createProject('Test Story')

  const stone = createVariable('Stone', 'number', 'skill')
  const chronology = createVariable('Chronology', 'number', 'skill')
  const samTrust = createVariable('Sam Trust', 'number', 'relationship')
  const foundToolMarks = createVariable('Found Tool Marks', 'boolean', 'flag')
  stone.initial = 3
  chronology.initial = 7
  samTrust.initial = 3
  project.variables.push(stone, chronology, samTrust, foundToolMarks)

  const toolMarks = createEvidence('Tool Marks')
  const jInscription = createEvidence('J Inscription')
  project.evidence.push(toolMarks, jInscription)

  const voiceStone = createVoice('Stone')
  voiceStone.associatedVariableId = stone.id
  project.voices.push(voiceStone)

  const scene = createScene('Trimurti Chamber')
  project.scenes.push(scene)

  return { project, scene, stone, chronology, samTrust, foundToolMarks, toolMarks, jInscription, voiceStone }
}

function cond(partial: DistributiveOmit<Condition, 'id'>): Condition {
  return { id: uuid(), ...partial } as Condition
}

function eff(partial: DistributiveOmit<Effect, 'id'>): Effect {
  return { id: uuid(), ...partial } as Effect
}

// ---------------------------------------------------------------------------
// Condition evaluation
// ---------------------------------------------------------------------------

describe('condition evaluation', () => {
  it('evaluates numeric operators against the current value', () => {
    const { project, chronology } = fixture()
    const state = createInitialState(project) // Chronology = 7

    const gt = cond({ kind: 'variable', variableId: chronology.id, op: 'gt', value: 5 })
    const lt = cond({ kind: 'variable', variableId: chronology.id, op: 'lt', value: 5 })
    expect(evaluateCondition(gt, state, project).passed).toBe(true)
    expect(evaluateCondition(lt, state, project).passed).toBe(false)
    expect(evaluateCondition(gt, state, project).actual).toBe('7')
  })

  it('fails safely when a condition references a missing variable', () => {
    const { project } = fixture()
    const state = createInitialState(project)
    const c = cond({ kind: 'variable', variableId: 'deleted-id', op: 'gt', value: 1 })
    expect(evaluateCondition(c, state, project).passed).toBe(false)
  })

  it('evaluates evidence, flag, scene-visited and choice-made conditions', () => {
    const { project, jInscription } = fixture()
    const state = createInitialState(project, { evidence: [jInscription.id], flags: ['met-sam'] })
    state.scenesVisited.push('scene-x')
    state.choicesMade.push('conn-y')

    expect(evaluateCondition(cond({ kind: 'evidence', evidenceId: jInscription.id, discovered: true }), state, project).passed).toBe(true)
    expect(evaluateCondition(cond({ kind: 'evidence', evidenceId: 'other', discovered: true }), state, project).passed).toBe(false)
    expect(evaluateCondition(cond({ kind: 'flag', flag: 'met-sam', present: true }), state, project).passed).toBe(true)
    expect(evaluateCondition(cond({ kind: 'sceneVisited', sceneId: 'scene-x', visited: true }), state, project).passed).toBe(true)
    expect(evaluateCondition(cond({ kind: 'choiceMade', connectionId: 'conn-y', made: true }), state, project).passed).toBe(true)
    expect(evaluateCondition(cond({ kind: 'choiceMade', connectionId: 'conn-z', made: false }), state, project).passed).toBe(true)
  })

  it('combines conditions with ALL and ANY', () => {
    const { project, chronology, jInscription } = fixture()
    const state = createInitialState(project, { evidence: [jInscription.id] })

    const passing = cond({ kind: 'variable', variableId: chronology.id, op: 'gt', value: 5 })
    const failing = cond({ kind: 'variable', variableId: chronology.id, op: 'gt', value: 10 })
    const evidenceCond = cond({ kind: 'evidence', evidenceId: jInscription.id, discovered: true })

    expect(evaluateConditionGroup([passing, evidenceCond], 'all', state, project).passed).toBe(true)
    expect(evaluateConditionGroup([passing, failing], 'all', state, project).passed).toBe(false)
    expect(evaluateConditionGroup([passing, failing], 'any', state, project).passed).toBe(true)
    expect(evaluateConditionGroup([failing], 'any', state, project).passed).toBe(false)
    expect(evaluateConditionGroup([], 'all', state, project).passed).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------

describe('effects', () => {
  it('increments and decrements numeric variables', () => {
    const { project, samTrust } = fixture()
    const state = createInitialState(project) // Sam Trust = 3

    const dec = applyEffect(eff({ type: 'increment', variableId: samTrust.id, amount: -1 }), state, project)
    expect(dec.state.variables[samTrust.id]).toBe(2)
    expect(dec.result.before).toBe('3')
    expect(dec.result.after).toBe('2')
    // Original state untouched (immutability).
    expect(state.variables[samTrust.id]).toBe(3)
  })

  it('sets numbers, booleans, discovers evidence, manages flags', () => {
    const { project, chronology, foundToolMarks, toolMarks } = fixture()
    let state = createInitialState(project)

    state = applyEffect(eff({ type: 'setNumber', variableId: chronology.id, value: 5 }), state, project).state
    expect(state.variables[chronology.id]).toBe(5)

    state = applyEffect(eff({ type: 'setBoolean', variableId: foundToolMarks.id, value: true }), state, project).state
    expect(state.variables[foundToolMarks.id]).toBe(true)

    state = applyEffect(eff({ type: 'discoverEvidence', evidenceId: toolMarks.id }), state, project).state
    state = applyEffect(eff({ type: 'discoverEvidence', evidenceId: toolMarks.id }), state, project).state
    expect(state.evidence).toEqual([toolMarks.id]) // no duplicates

    state = applyEffect(eff({ type: 'addFlag', flag: 'told-sam' }), state, project).state
    expect(state.flags).toContain('told-sam')
    state = applyEffect(eff({ type: 'removeFlag', flag: 'told-sam' }), state, project).state
    expect(state.flags).not.toContain('told-sam')
  })
})

// ---------------------------------------------------------------------------
// Node execution & connections
// ---------------------------------------------------------------------------

describe('node execution', () => {
  it('hides a node whose conditions fail and applies no effects', () => {
    const { project, scene, stone, samTrust } = fixture()
    const node = createNode(scene.id, 'thought')
    node.conditions = [cond({ kind: 'variable', variableId: stone.id, op: 'gt', value: 5 })]
    node.effects = [eff({ type: 'increment', variableId: samTrust.id, amount: 1 })]
    scene.nodes.push(node)

    const state = createInitialState(project) // Stone = 3
    const exec = executeNode(node.id, state, project)!
    expect(exec.visible).toBe(false)
    expect(exec.stateAfter.variables[samTrust.id]).toBe(3) // effect NOT applied
    expect(exec.conditions.results[0]?.actual).toBe('3')
  })

  it('filters connections by their conditions', () => {
    const { project, scene, jInscription } = fixture()
    const a = createNode(scene.id, 'choice')
    const b = createNode(scene.id, 'outcome')
    const c = createNode(scene.id, 'outcome')
    scene.nodes.push(a, b, c)
    const toB = createConnection(scene.id, a.id, b.id)
    const toC = createConnection(scene.id, a.id, c.id)
    toC.conditions = [cond({ kind: 'evidence', evidenceId: jInscription.id, discovered: true })]
    scene.connections.push(toB, toC)

    const without = createInitialState(project)
    expect(getAvailableConnections(a.id, without, project).map((e) => e.connection.id)).toEqual([toB.id])

    const withEv = createInitialState(project, { evidence: [jInscription.id] })
    expect(getAvailableConnections(a.id, withEv, project)).toHaveLength(2)
  })
})

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

describe('checks', () => {
  it('resolves deterministic checks by comparing skill to difficulty', () => {
    const { project, scene, stone } = fixture()
    const node = createNode(scene.id, 'check')
    node.check = { variableId: stone.id, difficulty: 5 }
    scene.nodes.push(node)

    const low = createInitialState(project) // Stone = 3
    expect(resolveCheck(node, low, project, { diceMode: false }).passed).toBe(false)

    const high = createInitialState(project, { variables: { [stone.id]: 7 } })
    expect(resolveCheck(node, high, project, { diceMode: false }).passed).toBe(true)
  })

  it('adds a die roll in dice mode', () => {
    const { project, scene, stone } = fixture()
    const node = createNode(scene.id, 'check')
    node.check = { variableId: stone.id, difficulty: 5 }
    scene.nodes.push(node)

    const state = createInitialState(project) // Stone = 3
    // rng → 0.99 gives roll 6 → total 9 ≥ 5.
    const win = resolveCheck(node, state, project, { diceMode: true, rng: () => 0.99 })
    expect(win.roll).toBe(6)
    expect(win.passed).toBe(true)
    // rng → 0 gives roll 1 → total 4 < 5.
    const lose = resolveCheck(node, state, project, { diceMode: true, rng: () => 0 })
    expect(lose.passed).toBe(false)
  })

  it('follows success and failure connections during play', () => {
    const { project, scene, stone } = fixture()
    const check = createNode(scene.id, 'check')
    check.check = { variableId: stone.id, difficulty: 5 }
    const success = createNode(scene.id, 'outcome')
    success.body = 'Tool marks found.'
    const failure = createNode(scene.id, 'outcome')
    failure.body = 'Ved misreads the damage.'
    scene.nodes.push(check, success, failure)
    scene.entryNodeId = check.id
    const sConn = createConnection(scene.id, check.id, success.id)
    sConn.checkResult = 'success'
    const fConn = createConnection(scene.id, check.id, failure.id)
    fConn.checkResult = 'failure'
    scene.connections.push(sConn, fConn)

    const passState = createInitialState(project, { variables: { [stone.id]: 7 } })
    const passRun = startSession(project, scene.id, passState)
    expect(passRun.transcript.some((e) => e.execution?.node.id === success.id)).toBe(true)
    expect(passRun.transcript.some((e) => e.execution?.node.id === failure.id)).toBe(false)

    const failState = createInitialState(project) // Stone = 3
    const failRun = startSession(project, scene.id, failState)
    expect(failRun.transcript.some((e) => e.execution?.node.id === failure.id)).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Scene transitions
// ---------------------------------------------------------------------------

describe('scene transitions', () => {
  it('jump nodes move to another scene and record the visit', () => {
    const { project, scene } = fixture()
    const second = createScene('Hidden Chamber')
    const arrival = createNode(second.id, 'description')
    arrival.body = 'A hidden chamber.'
    second.nodes.push(arrival)
    second.entryNodeId = arrival.id
    project.scenes.push(second)

    const jump = createNode(scene.id, 'jump')
    jump.jumpToSceneId = second.id
    scene.nodes.push(jump)
    scene.entryNodeId = jump.id

    const run = startSession(project, scene.id, createInitialState(project))
    expect(run.state.scenesVisited).toEqual([scene.id, second.id])
    expect(run.transcript.some((e) => e.execution?.node.id === arrival.id)).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// End-to-end: the section 49 acceptance scenario at engine level
// ---------------------------------------------------------------------------

describe('acceptance scenario (spec §49)', () => {
  function buildAcceptanceProject() {
    const f = fixture()
    const { scene, stone, samTrust, toolMarks } = f

    const desc = createNode(scene.id, 'description')
    desc.body = 'Ved enters the chamber.'

    const thought = createNode(scene.id, 'thought')
    thought.speakerType = 'voice'
    thought.speakerId = f.voiceStone.id
    thought.body = "These aren't erosion marks."
    thought.conditions = [cond({ kind: 'variable', variableId: stone.id, op: 'gt', value: 5 })]

    const choice = createNode(scene.id, 'choice')
    choice.title = 'What does Ved do?'

    const examine = createNode(scene.id, 'outcome')
    examine.body = 'Ved finds tool marks.'
    examine.effects = [eff({ type: 'discoverEvidence', evidenceId: toolMarks.id })]

    const callSam = createNode(scene.id, 'outcome')
    callSam.body = 'Sam steps inside.'
    callSam.effects = [eff({ type: 'increment', variableId: samTrust.id, amount: 1 })]

    const leave = createNode(scene.id, 'outcome')
    leave.body = 'Ved leaves.'

    scene.nodes.push(desc, thought, choice, examine, callSam, leave)
    scene.entryNodeId = desc.id
    scene.connections.push(createConnection(scene.id, desc.id, thought.id))
    scene.connections.push(createConnection(scene.id, thought.id, choice.id))
    const oExamine = createConnection(scene.id, choice.id, examine.id)
    oExamine.label = 'Examine damage'
    const oCall = createConnection(scene.id, choice.id, callSam.id)
    oCall.label = 'Call Sam'
    const oLeave = createConnection(scene.id, choice.id, leave.id)
    oLeave.label = 'Leave'
    scene.connections.push(oExamine, oCall, oLeave)

    return { ...f, thought, oExamine, oCall }
  }

  it('with Stone = 7 the thought appears, Examine discovers Tool Marks', () => {
    const { project, scene, stone, thought, toolMarks, oExamine } = buildAcceptanceProject()
    const state = createInitialState(project, { variables: { [stone.id]: 7 } })

    let session = startSession(project, scene.id, state)
    const thoughtEntry = session.transcript.find((e) => e.execution?.node.id === thought.id)
    expect(thoughtEntry?.execution?.visible).toBe(true)
    expect(session.awaiting).not.toBeNull()
    expect(session.awaiting!.evals.filter((e) => e.passed)).toHaveLength(3)

    session = chooseOption(session, project, oExamine.id)
    expect(session.state.evidence).toContain(toolMarks.id)
    expect(session.ended).toBe(true)

    const summary = summarizeSession(session, project)
    expect(summary.choices).toEqual(['Examine damage'])
    expect(summary.evidenceDiscovered).toEqual([toolMarks.id])
  })

  it('with Stone = 2 the thought is hidden, and debug explains why', () => {
    const { project, scene, stone, thought } = buildAcceptanceProject()
    const state = createInitialState(project, { variables: { [stone.id]: 2 } })

    const session = startSession(project, scene.id, state)
    const thoughtEntry = session.transcript.find((e) => e.execution?.node.id === thought.id)
    expect(thoughtEntry?.execution?.visible).toBe(false)
    // Debug information: the failed condition with its current value.
    const result = thoughtEntry!.execution!.conditions.results[0]!
    expect(result.passed).toBe(false)
    expect(result.actual).toBe('2')
    expect(result.description).toContain('Stone')
    // Story still continues past the hidden node to the choice.
    expect(session.awaiting).not.toBeNull()
  })

  it('Call Sam raises Sam Trust by 1', () => {
    const { project, scene, samTrust, oCall } = buildAcceptanceProject()
    let session = startSession(project, scene.id, createInitialState(project))
    session = chooseOption(session, project, oCall.id)
    expect(session.state.variables[samTrust.id]).toBe(4)
  })
})

// ---------------------------------------------------------------------------
// v0.2 — Beats
// ---------------------------------------------------------------------------

function beatItem(
  type: BeatContentType,
  body: string,
  opts?: { speakerId?: string; conditions?: Condition[]; effects?: Effect[] },
) {
  const item = createBeatContent(type)
  item.body = body
  item.speakerId = opts?.speakerId ?? null
  item.conditions = opts?.conditions ?? []
  item.effects = opts?.effects ?? []
  return item
}

describe('beats', () => {
  it('evaluates content lines individually; hidden lines apply no effects', () => {
    const { project, scene, stone, samTrust } = fixture()
    const beat = createNode(scene.id, 'beat')
    beat.content = [
      beatItem('description', 'The torch beam climbs the Trimurti.'),
      beatItem('thought', "These aren't erosion marks.", {
        conditions: [cond({ kind: 'variable', variableId: stone.id, op: 'gt', value: 5 })],
        effects: [eff({ type: 'increment', variableId: samTrust.id, amount: 1 })],
      }),
    ]
    scene.nodes.push(beat)
    scene.entryNodeId = beat.id

    const low = startSession(project, scene.id, createInitialState(project)) // Stone = 3
    const exec = low.transcript.find((e) => e.execution?.node.id === beat.id)!.execution!
    expect(exec.visible).toBe(true)
    expect(exec.content[0]!.visible).toBe(true)
    expect(exec.content[1]!.visible).toBe(false)
    expect(low.state.variables[samTrust.id]).toBe(3) // hidden line's effect skipped
    expect(exec.content[1]!.conditions.results[0]!.actual).toBe('3')

    const high = startSession(
      project,
      scene.id,
      createInitialState(project, { variables: { [stone.id]: 7 } }),
    )
    expect(high.state.variables[samTrust.id]).toBe(4)
  })

  it('earlier line effects can satisfy later line conditions within one beat', () => {
    const { project, scene, foundToolMarks } = fixture()
    const beat = createNode(scene.id, 'beat')
    beat.content = [
      beatItem('description', 'Ved wipes away the dust.', {
        effects: [eff({ type: 'setBoolean', variableId: foundToolMarks.id, value: true })],
      }),
      beatItem('description', 'The grooves are unmistakable.', {
        conditions: [cond({ kind: 'boolean', variableId: foundToolMarks.id, value: true })],
      }),
    ]
    scene.nodes.push(beat)
    scene.entryNodeId = beat.id

    const run = startSession(project, scene.id, createInitialState(project))
    const exec = run.transcript.find((e) => e.execution?.node.id === beat.id)!.execution!
    expect(exec.content[1]!.visible).toBe(true)
  })

  it('a beat ending in a choice waits, and option connections apply their effects', () => {
    const { project, scene, samTrust } = fixture()
    const beat = createNode(scene.id, 'beat')
    beat.content = [
      beatItem('dialogue', 'Sam. Come look at this.'),
      beatItem('choice', 'Tell him about the plaque?'),
    ]
    const shareTarget = createNode(scene.id, 'beat')
    shareTarget.content = [beatItem('description', 'Ved explains the date.')]
    const hideTarget = createNode(scene.id, 'beat')
    hideTarget.content = [beatItem('description', 'Ved says nothing.')]
    scene.nodes.push(beat, shareTarget, hideTarget)
    scene.entryNodeId = beat.id

    const share = createConnection(scene.id, beat.id, shareTarget.id)
    share.label = 'Tell him about the plaque'
    share.effects = [
      eff({ type: 'increment', variableId: samTrust.id, amount: -1 }),
      eff({ type: 'addFlag', flag: 'VED_SHARED_DATE' }),
    ]
    const hide = createConnection(scene.id, beat.id, hideTarget.id)
    hide.label = 'Say nothing'
    hide.effects = [eff({ type: 'addFlag', flag: 'VED_HID_DATE' })]
    scene.connections.push(share, hide)

    let session = startSession(project, scene.id, createInitialState(project))
    expect(session.awaiting).not.toBeNull()
    expect(session.awaiting!.evals).toHaveLength(2)

    session = chooseOption(session, project, share.id)
    expect(session.state.variables[samTrust.id]).toBe(2) // 3 - 1
    expect(session.state.flags).toContain('VED_SHARED_DATE')
    expect(session.state.flags).not.toContain('VED_HID_DATE')
    expect(session.transcript.some((e) => e.execution?.node.id === shareTarget.id)).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// v0.2 — Migration of v1 projects to beats
// ---------------------------------------------------------------------------

describe('v1 → v2 migration', () => {
  it('collapses linear content chains into beats and rewires connections', () => {
    const { project, scene, stone } = fixture()
    project.meta.schemaVersion = 1

    const desc = createNode(scene.id, 'description')
    desc.body = 'Ved enters the chamber.'
    const thought = createNode(scene.id, 'thought')
    thought.body = "These aren't erosion marks."
    thought.conditions = [cond({ kind: 'variable', variableId: stone.id, op: 'gt', value: 5 })]
    const check = createNode(scene.id, 'check')
    check.check = { variableId: stone.id, difficulty: 5 }
    const outcome = createNode(scene.id, 'outcome')
    outcome.body = 'Tool marks found.'
    scene.nodes.push(desc, thought, check, outcome)
    scene.entryNodeId = desc.id
    scene.connections.push(createConnection(scene.id, desc.id, thought.id))
    scene.connections.push(createConnection(scene.id, thought.id, check.id))
    const success = createConnection(scene.id, check.id, outcome.id)
    success.checkResult = 'success'
    scene.connections.push(success)

    const migrated = importProjectJson(exportProjectJson(project))
    const s = migrated.scenes[0]!
    const beats = s.nodes.filter((n) => n.type === 'beat')
    expect(beats).toHaveLength(1)
    const beat = beats[0]!
    expect(beat.content.map((c) => c.type)).toEqual(['description', 'thought'])
    expect(beat.content[1]!.conditions).toHaveLength(1)
    expect(s.entryNodeId).toBe(beat.id)
    // beat → check → outcome remain connected
    expect(s.connections.some((c) => c.sourceNodeId === beat.id && c.targetNodeId === check.id)).toBe(true)
    expect(s.nodes.some((n) => n.type === 'check')).toBe(true)
    expect(migrated.meta.schemaVersion).toBe(2)

    // The migrated project still plays: high Stone shows the thought line.
    const run = startSession(
      migrated,
      s.id,
      createInitialState(migrated, { variables: { [stone.id]: 7 } }),
    )
    const exec = run.transcript.find((e) => e.execution?.node.id === beat.id)!.execution!
    expect(exec.content[1]!.visible).toBe(true)
  })

  it('does not touch already-v2 projects', () => {
    const { project, scene } = fixture()
    const beat = createNode(scene.id, 'beat')
    beat.content = [beatItem('description', 'Already migrated.')]
    scene.nodes.push(beat)
    scene.entryNodeId = beat.id
    const roundTripped = importProjectJson(exportProjectJson(project))
    expect(roundTripped.scenes[0]!.nodes).toHaveLength(1)
    expect(roundTripped.scenes[0]!.nodes[0]!.type).toBe('beat')
  })
})

// ---------------------------------------------------------------------------
// v0.2 — Voice / character corpus
// ---------------------------------------------------------------------------

describe('corpus', () => {
  it('finds every line for a voice across beats and legacy nodes', () => {
    const { project, scene, voiceStone, stone } = fixture()
    const sam = createCharacter('Sam')
    project.characters.push(sam)

    const beat = createNode(scene.id, 'beat')
    beat.title = 'Ved Notices the Damage'
    beat.content = [
      beatItem('thought', 'The grooves are parallel.', { speakerId: voiceStone.id }),
      beatItem('dialogue', 'What?', { speakerId: sam.id }),
    ]
    const legacy = createNode(scene.id, 'thought')
    legacy.speakerType = 'voice'
    legacy.speakerId = voiceStone.id
    legacy.body = 'The mortar changes here.'
    const check = createNode(scene.id, 'check')
    check.check = { variableId: stone.id, difficulty: 5 }
    scene.nodes.push(beat, legacy, check)

    const stoneLines = findLinesBySpeaker(project, 'voice', voiceStone.id)
    expect(stoneLines.map((l) => l.body)).toEqual([
      'The grooves are parallel.',
      'The mortar changes here.',
    ])
    expect(stoneLines[0]!.nodeTitle).toBe('Ved Notices the Damage')

    const samLines = findLinesBySpeaker(project, 'character', sam.id)
    expect(samLines).toHaveLength(1)

    const stats = speakerStats(project, 'voice', voiceStone.id)
    expect(stats.lineCount).toBe(2)
    expect(stats.sceneCount).toBe(1)
    expect(stats.checkCount).toBe(1) // Stone's associated variable is checked once
  })
})

// ---------------------------------------------------------------------------
// v0.2 — §39 acceptance: write beats without touching the graph model shape
// ---------------------------------------------------------------------------

describe('acceptance scenario (spec v0.2 §39)', () => {
  it('two beats + a choice: graph stays small, text intact, play works', () => {
    const { project, scene, samTrust, voiceStone, stone } = fixture()
    const doubt = createVoice('Doubt')
    const doubtVar = createVariable('Doubt', 'number', 'skill')
    doubtVar.initial = 5
    project.variables.push(doubtVar)
    doubt.associatedVariableId = doubtVar.id
    project.voices.push(doubt)
    const ved = createCharacter('Ved')
    const sam = createCharacter('Sam')
    project.characters.push(ved, sam)

    const beat1 = createNode(scene.id, 'beat')
    beat1.title = 'Ved Notices the Damage'
    beat1.content = [
      beatItem('description', 'The torch beam catches the damaged cheek.'),
      beatItem('thought', "Those aren't erosion marks. The grooves are parallel.", {
        speakerId: voiceStone.id,
        conditions: [cond({ kind: 'variable', variableId: stone.id, op: 'gt', value: 4 })],
      }),
      beatItem('dialogue', 'Sam.', { speakerId: ved.id }),
      beatItem('dialogue', 'What?', { speakerId: sam.id }),
      beatItem('thought', 'There you go again.', {
        speakerId: doubt.id,
        conditions: [cond({ kind: 'variable', variableId: doubtVar.id, op: 'gt', value: 3 })],
      }),
    ]

    const beat2 = createNode(scene.id, 'beat')
    beat2.title = 'Ved Questions Sam'
    beat2.content = [beatItem('choice', 'Tell Sam about the plaque?')]

    const shareBeat = createNode(scene.id, 'beat')
    shareBeat.title = 'Share Date'
    const hideBeat = createNode(scene.id, 'beat')
    hideBeat.title = 'Hide Date'
    scene.nodes.push(beat1, beat2, shareBeat, hideBeat)
    scene.entryNodeId = beat1.id
    scene.connections.push(createConnection(scene.id, beat1.id, beat2.id))
    const share = createConnection(scene.id, beat2.id, shareBeat.id)
    share.label = 'Tell Sam about the plaque'
    share.effects = [
      eff({ type: 'increment', variableId: samTrust.id, amount: -1 }),
      eff({ type: 'addFlag', flag: 'VED_SHARED_DATE' }),
    ]
    const hide = createConnection(scene.id, beat2.id, hideBeat.id)
    hide.label = 'Say nothing'
    hide.effects = [eff({ type: 'addFlag', flag: 'VED_HID_DATE' })]
    scene.connections.push(share, hide)

    // Graph stays structural: 4 beats, not 6+ content boxes.
    expect(scene.nodes).toHaveLength(4)
    expect(scene.nodes.every((n) => n.type === 'beat')).toBe(true)

    // Round-trip preserves every line of text.
    const reimported = importProjectJson(exportProjectJson(project))
    expect(reimported).toEqual(project)

    // Play: with Stone 7, Doubt 5 both conditional thoughts show; choice works.
    let session = startSession(
      project,
      scene.id,
      createInitialState(project, { variables: { [stone.id]: 7 } }),
    )
    const exec1 = session.transcript.find((e) => e.execution?.node.id === beat1.id)!.execution!
    expect(exec1.content.filter((c) => c.visible)).toHaveLength(5)
    expect(session.awaiting).not.toBeNull()
    session = chooseOption(session, project, share.id)
    expect(session.state.variables[samTrust.id]).toBe(2)
    expect(session.state.flags).toContain('VED_SHARED_DATE')
    expect(session.ended).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// v0.3 — Character knowledge (spec §53, §54)
// ---------------------------------------------------------------------------

describe('character knowledge', () => {
  function knowledgeFixture() {
    const f = fixture()
    const sam = createCharacter('Sam')
    const meghana = createCharacter('Meghana')
    f.project.characters.push(sam, meghana)

    const toolMarksKnown = createKnowledgeEntry('Ved found Tool Marks')
    toolMarksKnown.evidenceIds = [f.toolMarks.id]
    sam.knowledge.push(toolMarksKnown)

    const obsessive = createKnowledgeEntry('Ved is becoming obsessive')
    obsessive.type = 'belief'
    obsessive.initiallyKnown = true
    sam.knowledge.push(obsessive)

    return { ...f, sam, meghana, toolMarksKnown, obsessive }
  }

  it('grantKnowledge is character-specific and records its source scene', () => {
    const { project, scene, sam, meghana, toolMarksKnown } = knowledgeFixture()

    const beat = createNode(scene.id, 'beat')
    beat.content = [
      beatItem('description', 'Ved shows Sam the damage.', {
        effects: [
          eff({ type: 'grantKnowledge', characterId: sam.id, knowledgeId: toolMarksKnown.id }),
        ],
      }),
    ]
    scene.nodes.push(beat)
    scene.entryNodeId = beat.id

    const state = createInitialState(project)
    // Baseline: initiallyKnown seeds the state; the rest is unknown.
    expect(state.characters[sam.id]!.known).not.toContain(toolMarksKnown.id)

    const run = startSession(project, scene.id, state)
    expect(run.state.characters[sam.id]!.known).toContain(toolMarksKnown.id)
    expect(run.state.characters[sam.id]!.sources[toolMarksKnown.id]).toBe(scene.id)
    // Meghana learned nothing (§53: no global boolean).
    expect(run.state.characters[meghana.id]!.known).not.toContain(toolMarksKnown.id)
  })

  it('characterKnows and characterSeenEvidence conditions stay separate per character (§54)', () => {
    const { project, sam, meghana, toolMarksKnown, jInscription } = knowledgeFixture()
    let state = createInitialState(project)

    // Player discovers evidence; Meghana sees it; Sam neither.
    state = applyEffect(eff({ type: 'discoverEvidence', evidenceId: jInscription.id }), state, project).state
    state = applyEffect(
      eff({ type: 'characterSeesEvidence', characterId: meghana.id, evidenceId: jInscription.id }),
      state,
      project,
    ).state

    const samKnows = cond({
      kind: 'characterKnows',
      characterId: sam.id,
      knowledgeId: toolMarksKnown.id,
      knows: true,
    })
    const meghanaSeen = cond({
      kind: 'characterSeenEvidence',
      characterId: meghana.id,
      evidenceId: jInscription.id,
      seen: true,
    })
    const samSeen = cond({
      kind: 'characterSeenEvidence',
      characterId: sam.id,
      evidenceId: jInscription.id,
      seen: true,
    })

    expect(evaluateCondition(samKnows, state, project).passed).toBe(false)
    expect(evaluateCondition(meghanaSeen, state, project).passed).toBe(true)
    expect(evaluateCondition(samSeen, state, project).passed).toBe(false)
    // Player evidence discovery did NOT leak into any character's knowledge.
    expect(state.evidence).toContain(jInscription.id)
    expect(state.characters[sam.id]!.seenEvidence).toHaveLength(0)
  })

  it('beliefs seeded by initiallyKnown evaluate true from the start', () => {
    const { project, sam, obsessive } = knowledgeFixture()
    const state = createInitialState(project)
    const believes = cond({
      kind: 'characterKnows',
      characterId: sam.id,
      knowledgeId: obsessive.id,
      knows: true,
    })
    const result = evaluateCondition(believes, state, project)
    expect(result.passed).toBe(true)
    expect(result.description).toContain('believes')
  })

  it('later dialogue can depend on granted knowledge (§53 end-to-end)', () => {
    const { project, scene, sam, toolMarksKnown } = knowledgeFixture()

    const show = createNode(scene.id, 'beat')
    show.title = 'Show Sam the damage'
    show.content = [
      beatItem('description', 'Ved angles the torch at the grooves.', {
        effects: [eff({ type: 'grantKnowledge', characterId: sam.id, knowledgeId: toolMarksKnown.id })],
      }),
    ]
    const react = createNode(scene.id, 'beat')
    react.content = [
      beatItem('dialogue', 'Those are chisel marks. Who else has seen this?', {
        speakerId: sam.id,
        conditions: [
          cond({ kind: 'characterKnows', characterId: sam.id, knowledgeId: toolMarksKnown.id, knows: true }),
        ],
      }),
    ]
    scene.nodes.push(show, react)
    scene.entryNodeId = show.id
    scene.connections.push(createConnection(scene.id, show.id, react.id))

    const run = startSession(project, scene.id, createInitialState(project))
    const reactExec = run.transcript.find((e) => e.execution?.node.id === react.id)!.execution!
    expect(reactExec.content[0]!.visible).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Serialization round-trips
// ---------------------------------------------------------------------------

describe('serialization', () => {
  it('export → import preserves the project structure exactly', () => {
    const { project } = fixture()
    const reimported = importProjectJson(exportProjectJson(project))
    expect(reimported).toEqual(project)
  })

  it('split → assemble round-trips the file map', () => {
    const { project } = fixture()
    const assembled = assembleProject(splitProject(project))
    expect(assembled).toEqual(project)
  })

  it('rejects invalid project JSON', () => {
    expect(() => importProjectJson('{"hello": 1}')).toThrow()
  })
})

// ---------------------------------------------------------------------------
// Validation & references
// ---------------------------------------------------------------------------

describe('validation', () => {
  it('flags checks without failure paths and missing references', () => {
    const { project, scene, stone } = fixture()
    const check = createNode(scene.id, 'check')
    check.check = { variableId: stone.id, difficulty: 5 }
    const next = createNode(scene.id, 'outcome')
    next.conditions = [cond({ kind: 'variable', variableId: 'ghost-variable', op: 'gt', value: 1 })]
    scene.nodes.push(check, next)
    scene.entryNodeId = check.id
    const conn = createConnection(scene.id, check.id, next.id)
    conn.checkResult = 'success'
    scene.connections.push(conn)

    const issues = validateProject(project)
    expect(issues.some((i) => i.message.includes('no failure outcome'))).toBe(true)
    expect(issues.some((i) => i.severity === 'error' && i.message.includes('deleted variable'))).toBe(true)
  })

  it('detects impossible ALL condition groups', () => {
    const { project, scene, stone } = fixture()
    const node = createNode(scene.id, 'thought')
    node.conditions = [
      cond({ kind: 'variable', variableId: stone.id, op: 'gt', value: 5 }),
      cond({ kind: 'variable', variableId: stone.id, op: 'lt', value: 3 }),
    ]
    scene.nodes.push(node)
    scene.entryNodeId = node.id

    const issues = validateProject(project)
    expect(issues.some((i) => i.message.includes('can never pass'))).toBe(true)
  })

  it('finds references for deletion safety', () => {
    const { project, scene, stone } = fixture()
    const node = createNode(scene.id, 'thought')
    node.conditions = [cond({ kind: 'variable', variableId: stone.id, op: 'gt', value: 5 })]
    node.effects = [eff({ type: 'increment', variableId: stone.id, amount: 1 })]
    scene.nodes.push(node)

    const refs = findReferences(project, 'variable', stone.id)
    // condition + effect + the Stone voice's associated variable
    expect(refs).toHaveLength(3)
  })
})

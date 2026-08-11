import { describe, expect, it } from 'vitest'
import type { Condition, DistributiveOmit, Effect } from './types'
import {
  createConnection,
  createEvidence,
  createNode,
  createProject,
  createScene,
  createVariable,
  createVoice,
  uuid,
} from './factories'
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

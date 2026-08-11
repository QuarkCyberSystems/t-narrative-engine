import { describe, expect, it } from 'vitest'
import { createBeatContent, createConnection, createNode, createScene } from '../engine/factories'
import { branchHint, branchLabel, pathToNode, walkScene } from './branch'

/** Acceptance §51: a beat with three option branches; focus shows one path. */
function branchFixture() {
  const scene = createScene('Trimurti Chamber')

  const notice = createNode(scene.id, 'beat')
  notice.title = 'Ved Notices Damage'
  notice.content = [createBeatContent('description'), createBeatContent('choice')]

  const examine = createNode(scene.id, 'beat')
  examine.title = 'Tool Marks Found'
  const callSam = createNode(scene.id, 'beat')
  callSam.title = 'Sam Comes In'
  const leave = createNode(scene.id, 'beat')
  leave.title = 'Ved Leaves'
  const deeper = createNode(scene.id, 'beat')
  deeper.title = 'The Second Inscription'

  scene.nodes.push(notice, examine, callSam, leave, deeper)
  scene.entryNodeId = notice.id

  const oExamine = createConnection(scene.id, notice.id, examine.id)
  oExamine.label = 'Examine damaged face'
  const oCall = createConnection(scene.id, notice.id, callSam.id)
  oCall.label = 'Call Sam inside'
  oCall.priority = 1
  const oLeave = createConnection(scene.id, notice.id, leave.id)
  oLeave.label = 'Leave'
  oLeave.priority = 2
  const onward = createConnection(scene.id, examine.id, deeper.id)
  scene.connections.push(oExamine, oCall, oLeave, onward)

  return { scene, notice, examine, callSam, leave, deeper, oExamine, oCall, oLeave }
}

describe('branch focus walk', () => {
  it('stops at an unresolved branch point and lists the options', () => {
    const { scene, notice } = branchFixture()
    const walk = walkScene(scene, [])
    expect(walk.steps.map((s) => s.node.id)).toEqual([notice.id])
    expect(walk.pendingBranch?.node.id).toBe(notice.id)
    expect(walk.pendingBranch?.options.map((o) => o.label)).toEqual([
      'Examine damaged face',
      'Call Sam inside',
      'Leave',
    ])
  })

  it('focuses one branch and follows linear continuations automatically', () => {
    const { scene, notice, examine, deeper, oExamine } = branchFixture()
    const walk = walkScene(scene, [oExamine.id])
    expect(walk.steps.map((s) => s.node.id)).toEqual([notice.id, examine.id, deeper.id])
    expect(walk.pendingBranch).toBeNull()
    expect(walk.usedPath).toEqual([oExamine.id])
    // Sibling branches are intact but off-path.
    expect(walk.offPathCount).toBe(2)
  })

  it('switching branch shows the sibling continuation without touching data', () => {
    const { scene, notice, callSam, oCall } = branchFixture()
    const before = JSON.stringify(scene)
    const walk = walkScene(scene, [oCall.id])
    expect(walk.steps.map((s) => s.node.id)).toEqual([notice.id, callSam.id])
    expect(JSON.stringify(scene)).toBe(before) // navigation only — no data change
  })

  it('a stale path entry (after edits) degrades to an unresolved branch point', () => {
    const { scene, notice } = branchFixture()
    const walk = walkScene(scene, ['deleted-connection-id'])
    expect(walk.pendingBranch?.node.id).toBe(notice.id)
    expect(walk.usedPath).toEqual([])
  })

  it('supports nested branch points (choice → choice)', () => {
    const { scene, examine, deeper, oExamine } = branchFixture()
    // Give the deeper beat its own two-way branch.
    const left = createNode(scene.id, 'beat')
    const right = createNode(scene.id, 'beat')
    scene.nodes.push(left, right)
    const oLeft = createConnection(scene.id, deeper.id, left.id)
    oLeft.label = 'Photograph it'
    const oRight = createConnection(scene.id, deeper.id, right.id)
    oRight.label = 'Cover it back up'
    scene.connections.push(oLeft, oRight)

    const shallow = walkScene(scene, [oExamine.id])
    expect(shallow.pendingBranch?.node.id).toBe(deeper.id)

    const deep = walkScene(scene, [oExamine.id, oRight.id])
    expect(deep.steps.map((s) => s.node.id)).toContain(right.id)
    expect(deep.steps.find((s) => s.node.id === right.id)?.viaBranch).toBe(true)
    void examine
  })

  it('pathToNode computes the branch picks needed to reach a node', () => {
    const { scene, deeper, oExamine, callSam, oCall } = branchFixture()
    expect(pathToNode(scene, deeper.id)).toEqual([oExamine.id])
    expect(pathToNode(scene, callSam.id)).toEqual([oCall.id])
    expect(pathToNode(scene, scene.entryNodeId!)).toEqual([])
  })

  it('labels branches by choice label, check result, then target title', () => {
    const { scene, oExamine } = branchFixture()
    expect(branchLabel(scene, oExamine)).toBe('Examine damaged face')
    const check = createNode(scene.id, 'check')
    const win = createNode(scene.id, 'outcome')
    scene.nodes.push(check, win)
    const success = createConnection(scene.id, check.id, win.id)
    success.checkResult = 'success'
    expect(branchLabel(scene, success)).toBe('Success')
  })

  // v0.4 §52: writer labels are primary; technical type stays intact.
  it('a writer label on a check branch overrides the technical name without changing semantics', () => {
    const { scene } = branchFixture()
    const check = createNode(scene.id, 'check')
    check.check = { variableId: 'var-chronology', difficulty: 5 }
    const win = createNode(scene.id, 'beat')
    scene.nodes.push(check, win)
    const success = createConnection(scene.id, check.id, win.id)
    success.checkResult = 'success'
    scene.connections.push(success)

    expect(branchLabel(scene, success)).toBe('Success')
    success.label = "The Date Doesn't Fit"
    expect(branchLabel(scene, success)).toBe("The Date Doesn't Fit")
    expect(success.checkResult).toBe('success') // semantics untouched
    expect(branchHint(scene, success, () => 'Chronology')).toBe('Chronology succeeds')
  })
})

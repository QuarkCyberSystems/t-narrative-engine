/**
 * Generates the sample story project in ./story (or STORY_DIR).
 * Run with: npm run seed          (refuses to overwrite an existing project)
 *          npm run seed -- --force
 */
import fs from 'node:fs'
import path from 'node:path'
import {
  createBeatContent,
  createCard,
  createCharacter,
  createConnection,
  createEvidence,
  createKnowledgeEntry,
  createNode,
  createProfile,
  createProject,
  createScene,
  createVariable,
  createVoice,
  uuid,
} from '../src/engine/factories'
import { splitProject } from '../src/engine/serialize'
import type { Condition, DistributiveOmit, Effect } from '../src/engine/types'

const STORY_DIR = process.env.STORY_DIR ?? path.resolve(process.cwd(), 'story')

const force = process.argv.includes('--force')
if (fs.existsSync(path.join(STORY_DIR, 'project.json')) && !force) {
  console.log(`Project already exists at ${STORY_DIR} — pass --force to overwrite.`)
  process.exit(0)
}

const cond = (c: DistributiveOmit<Condition, 'id'>): Condition => ({ id: uuid(), ...c }) as Condition
const eff = (e: DistributiveOmit<Effect, 'id'>): Effect => ({ id: uuid(), ...e }) as Effect

const project = createProject('Agastya Statis')
project.meta.description =
  'A reactive narrative investigation. Sample project verifying all core systems.'

// --- Variables --------------------------------------------------------------

const mkVar = (
  name: string,
  category: Parameters<typeof createVariable>[2],
  initial: number,
  description = '',
) => {
  const v = createVariable(name, 'number', category)
  v.initial = initial
  v.description = description
  project.variables.push(v)
  return v
}

const stone = mkVar('Stone', 'skill', 3, 'Reads physical evidence.')
const chronology = mkVar('Chronology', 'skill', 4, 'Senses when dates do not line up.')
mkVar('Ritual', 'skill', 2, 'Understands ceremonial logic.')
mkVar('Empire', 'skill', 5, 'Knows how power organizes the past.')
mkVar('Memory', 'skill', 3, 'Retrieves what Ved has read and seen.')
mkVar('Pattern', 'skill', 4, 'Connects distant details.')
mkVar('Doubt', 'skill', 5, 'Resists convenient conclusions.')
mkVar('Instinct', 'skill', 3, 'Acts before reasoning finishes.')
mkVar('Agastya', 'skill', 0, 'The oldest voice. Rarely speaks.')

const samTrust = mkVar('Sam Trust', 'relationship', 5)
mkVar('Meghana Trust', 'relationship', 3)
mkVar('Aghori Trust', 'relationship', 0)

mkVar('Empire Awareness', 'world', 1, 'How aware Empire Corp is of Ved.')
mkVar('Police Attention', 'world', 0)

const timelineSuspicion = mkVar('Timeline Suspicion', 'knowledge', 2, 'How wrong the official chronology feels.')
mkVar('Ritual Technology', 'knowledge', 0)

const foundToolMarks = createVariable('Found Tool Marks', 'boolean', 'flag')
foundToolMarks.description = 'Ved has personally seen the tool marks.'
project.variables.push(foundToolMarks)

// --- Characters -------------------------------------------------------------

const ved = createCharacter('Ved')
ved.role = 'Protagonist'
ved.shortDescription = 'An epigraphist losing faith in the official chronology.'
const sam = createCharacter('Sam')
sam.role = 'Colleague'
sam.shortDescription = 'A careful archaeologist. Trusts method over intuition.'
sam.motivations = 'Get Ved off the island safely, with his reputation intact.'
sam.speakingStyle = 'Direct. Understated. Avoids abstract language.'

const samKnowsInvestigation = createKnowledgeEntry('Ved has been investigating inscriptions')
samKnowsInvestigation.initiallyKnown = true
const samBelievesObsessive = createKnowledgeEntry('Ved is drawing conclusions too quickly')
samBelievesObsessive.type = 'belief'
samBelievesObsessive.initiallyKnown = true
const samKnowsToolMarks = createKnowledgeEntry('Ved found tool marks on the Trimurti')
samKnowsToolMarks.sourceNote = 'Learned when Ved calls him into the chamber.'
sam.knowledge.push(samKnowsInvestigation, samBelievesObsessive, samKnowsToolMarks)
const meghana = createCharacter('Meghana')
meghana.role = 'Historian'
meghana.shortDescription = 'Studies colonial-era restoration records.'
const aghori = createCharacter('Aghori')
aghori.role = 'Unknown'
aghori.shortDescription = 'Appears near the caves at night. Speaks in questions.'
project.characters.push(ved, sam, meghana, aghori)

// --- Voices -----------------------------------------------------------------

const voiceDefs: [string, string, string][] = [
  ['Stone', 'Reads physical evidence.', 'Slow, observational, confident.'],
  ['Chronology', 'Senses when dates do not line up.', 'Precise, restless, a little obsessive.'],
  ['Ritual', 'Understands ceremonial logic.', 'Reverent, associative.'],
  ['Empire', 'Knows how power organizes the past.', 'Cold, structural, cynical.'],
  ['Memory', 'Retrieves what Ved has read and seen.', 'Bookish, digressive.'],
  ['Pattern', 'Connects distant details.', 'Eager, sometimes premature.'],
  ['Doubt', 'Resists convenient conclusions.', 'Dry, skeptical, protective.'],
  ['Instinct', 'Acts before reasoning finishes.', 'Terse, physical.'],
  ['Agastya', 'The oldest voice. Rarely speaks.', 'Vast, patient, unsettling.'],
]
const voices = voiceDefs.map(([name, fn, personality]) => {
  const v = createVoice(name)
  v.shortDescription = fn
  v.voiceFunction = fn
  v.personality = personality
  v.associatedVariableId = project.variables.find((x) => x.name === name)?.id ?? null
  project.voices.push(v)
  return v
})
const voiceStone = voices[0]!
const voiceChronology = voices[1]!
voiceStone.writingRules = 'Stone describes physical facts. Stone should NOT automatically infer motive.'
voiceStone.examples = [
  'GOOD: "The cut continues beneath the plaster."',
  'BAD: "The colonisers deliberately covered this."',
]

// --- Evidence & cards -------------------------------------------------------

const toolMarks = createEvidence('Tool Marks')
toolMarks.evidenceType = 'Physical'
toolMarks.description = 'Regular parallel grooves on the damaged cheek of the Trimurti. Not erosion.'
toolMarks.status = 'observed'

const jInscription = createEvidence('J Inscription')
jInscription.evidenceType = 'Inscription'
jInscription.description = 'A carved marking read conventionally as "J709".'
jInscription.status = 'disputed'
jInscription.interpretations = [
  {
    id: uuid(),
    title: 'Conventional reading',
    perspectiveType: 'convention',
    perspectiveId: null,
    text: 'A Portuguese-era survey mark, catalogued as J709.',
    notes: '',
  },
  {
    id: uuid(),
    title: "Ved's chronology hypothesis",
    perspectiveType: 'voice',
    perspectiveId: voiceChronology.id,
    text: 'The stroke order is wrong for a Latin J. It predates the survey.',
    notes: '',
  },
  {
    id: uuid(),
    title: 'Sam: insufficient evidence',
    perspectiveType: 'character',
    perspectiveId: sam.id,
    text: 'One inscription proves nothing. Find a second occurrence.',
    notes: '',
  },
]
project.evidence.push(toolMarks, jInscription)
samKnowsToolMarks.evidenceIds = [toolMarks.id]

const card = createCard('The J That Looks Like One')
card.description = 'You have seen this notation before — and it is not a J.'
card.evidenceId = jInscription.id
project.cards.push(card)

// --- Scene: Elephanta — Trimurti Chamber ------------------------------------

const scene = createScene('Elephanta — Trimurti Chamber')
scene.location = 'Elephanta — Cave 1'
scene.summary = 'Ved enters the Trimurti chamber after hours.'
scene.situation = 'The site is closed. The evening ferry has left. Ved has a torch and one hour.'
scene.playerObjective = 'Understand what caused the visible damage to the Trimurti.'
scene.hiddenTruth = 'Configurable by writers.'
scene.dramaticQuestion = 'Was the damage really caused during the period Ved has been told?'
scene.sceneSecret = 'The restoration crew found another inscription beneath the plaster.'
scene.epistemic = {
  observations: [
    { id: uuid(), text: 'The left face is damaged; several grooves appear parallel.', evidenceIds: [], notes: '' },
    { id: uuid(), text: 'The plaque mentions restoration in 1914.', evidenceIds: [], notes: '' },
  ],
  institutionalClaims: [
    { id: uuid(), text: 'Damage is attributed to Portuguese soldiers.', evidenceIds: [], notes: '' },
  ],
  characterBeliefs: [
    { id: uuid(), characterId: sam.id, text: 'Ved is drawing conclusions too quickly.', evidenceIds: [] },
  ],
  playerKnowledge: [],
  worldTruth: [{ id: uuid(), text: 'Intentionally unresolved.', evidenceIds: [], notes: '' }],
}
scene.tags = ['Elephanta', 'Chronology', 'Main Investigation']
project.scenes.push(scene)

// Beat: entering the chamber (description + conditional Stone thought)
const enterBeat = createNode(scene.id, 'beat', 0, 0)
enterBeat.title = 'Ved Enters the Chamber'
const enterLine = createBeatContent('description')
enterLine.body =
  'The torch beam climbs the Trimurti. Three faces, six metres of basalt. The left cheek of the western face is broken — a wound the guidebooks call "Portuguese target practice."'
const stoneLine = createBeatContent('thought')
stoneLine.speakerId = voiceStone.id
stoneLine.body = "These aren't erosion marks. The grooves are parallel. Cut, not weathered."
stoneLine.conditions = [cond({ kind: 'variable', variableId: stone.id, op: 'gt', value: 5 })]
stoneLine.notes = 'Only appears for a Ved with high Stone. Acceptance-test line.'
enterBeat.content = [enterLine, stoneLine]

const check = createNode(scene.id, 'check', 0, 320)
check.title = 'Chronology check'
check.check = { variableId: chronology.id, difficulty: 5 }
check.body = 'Does the restoration date on the plaque line up?'

const checkSuccess = createNode(scene.id, 'outcome', -220, 480)
checkSuccess.title = 'The date is wrong'
checkSuccess.speakerType = 'voice'
checkSuccess.speakerId = voiceChronology.id
checkSuccess.body = 'The plaque says restored 1914. The plaster in the wound is older than that. Someone is off by decades — or lying.'
checkSuccess.effects = [eff({ type: 'increment', variableId: timelineSuspicion.id, amount: 1 })]

const checkFailure = createNode(scene.id, 'outcome', 220, 480)
checkFailure.title = 'It looks ordinary'
checkFailure.body = 'A plaque, a date, a broken face. Ved files it away and moves on.'

// Beat ending in a choice: options are the beat's outgoing connections.
const choice = createNode(scene.id, 'beat', 0, 640)
choice.title = 'What Does Ved Do?'
const choicePrompt = createBeatContent('choice')
choicePrompt.body = 'The chamber holds its silence. The torch is getting warm in his hand.'
choice.content = [choicePrompt]

const examine = createNode(scene.id, 'outcome', -300, 820)
examine.title = 'Tool marks found'
examine.body =
  'Up close there is no ambiguity. Regular parallel grooves, a chisel width apart. Ved photographs them with shaking hands.'
examine.effects = [
  eff({ type: 'discoverEvidence', evidenceId: toolMarks.id }),
  eff({ type: 'setBoolean', variableId: foundToolMarks.id, value: true }),
]

const callSam = createNode(scene.id, 'outcome', 0, 820)
callSam.title = 'Sam steps inside'
callSam.speakerType = 'character'
callSam.speakerId = sam.id
callSam.body = '"You could have just said you found something." Sam sets down the tripod and looks up at the face. "Okay. Show me."'
callSam.effects = [
  eff({ type: 'increment', variableId: samTrust.id, amount: 1 }),
  eff({ type: 'grantKnowledge', characterId: sam.id, knowledgeId: samKnowsToolMarks.id }),
  eff({ type: 'characterSeesEvidence', characterId: sam.id, evidenceId: toolMarks.id }),
]

const leave = createNode(scene.id, 'outcome', 300, 820)
leave.title = 'Ved leaves'
leave.body = 'The last ferry horn sounds across the water. Whatever the stone is holding, it has held it a long time. It can hold it one more night.'

scene.nodes.push(enterBeat, check, checkSuccess, checkFailure, choice, examine, callSam, leave)
scene.entryNodeId = enterBeat.id

const c2 = createConnection(scene.id, enterBeat.id, check.id)
const cS = createConnection(scene.id, check.id, checkSuccess.id)
cS.checkResult = 'success'
cS.label = "The Date Doesn't Fit"
const cF = createConnection(scene.id, check.id, checkFailure.id)
cF.checkResult = 'failure'
cF.label = 'The Plaque Holds'
const c3 = createConnection(scene.id, checkSuccess.id, choice.id)
const c4 = createConnection(scene.id, checkFailure.id, choice.id)
const oExamine = createConnection(scene.id, choice.id, examine.id)
oExamine.label = 'Examine the damaged face'
const oCall = createConnection(scene.id, choice.id, callSam.id)
oCall.label = 'Call Sam inside'
const oLeave = createConnection(scene.id, choice.id, leave.id)
oLeave.label = 'Leave'
oLeave.priority = 2
scene.connections.push(c2, cS, cF, c3, c4, oExamine, oCall, oLeave)

// --- Test profiles ----------------------------------------------------------

const highStone = createProfile('High Stone Ved')
highStone.variables = { [stone.id]: 7 }
const skeptical = createProfile('Skeptical Ved')
skeptical.variables = { [stone.id]: 2, [chronology.id]: 2 }
project.profiles.push(highStone, skeptical)

// --- Write files ------------------------------------------------------------

fs.rmSync(STORY_DIR, { recursive: true, force: true })
fs.mkdirSync(path.join(STORY_DIR, 'assets'), { recursive: true })
const files = splitProject(project)
for (const [rel, data] of Object.entries(files)) {
  const abs = path.join(STORY_DIR, rel)
  fs.mkdirSync(path.dirname(abs), { recursive: true })
  fs.writeFileSync(abs, JSON.stringify(data, null, 2) + '\n')
}
console.log(`Seeded sample project (${Object.keys(files).length} files) into ${STORY_DIR}`)

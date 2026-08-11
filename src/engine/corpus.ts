import type { EntityId, Project } from './types'
import { getVoice } from './lookup'

/**
 * Text-corpus queries for editorial consistency: every line spoken by a voice
 * or character across the whole project, with enough context to jump to it.
 * One generic implementation serves both voices and characters (spec §25).
 */

export interface SpeakerLine {
  sceneId: EntityId
  sceneTitle: string
  /** The graph node containing the line (beat or legacy content node). */
  nodeId: EntityId
  nodeTitle: string
  /** Beat content item id, when the line lives inside a beat. */
  contentId: EntityId | null
  body: string
  conditional: boolean
}

export function findLinesBySpeaker(
  project: Project,
  speakerType: 'voice' | 'character',
  speakerId: EntityId,
): SpeakerLine[] {
  const contentType = speakerType === 'voice' ? 'thought' : 'dialogue'
  const lines: SpeakerLine[] = []

  for (const scene of project.scenes) {
    for (const node of scene.nodes) {
      // Lines inside beats.
      for (const item of node.content) {
        if (item.type === contentType && item.speakerId === speakerId && item.body.trim()) {
          lines.push({
            sceneId: scene.id,
            sceneTitle: scene.title,
            nodeId: node.id,
            nodeTitle: node.title || node.type,
            contentId: item.id,
            body: item.body,
            conditional: item.conditions.length > 0,
          })
        }
      }
      // Legacy standalone content nodes.
      if (node.speakerType === speakerType && node.speakerId === speakerId && node.body.trim()) {
        lines.push({
          sceneId: scene.id,
          sceneTitle: scene.title,
          nodeId: node.id,
          nodeTitle: node.title || node.type,
          contentId: null,
          body: node.body,
          conditional: node.conditions.length > 0,
        })
      }
    }
  }
  return lines
}

export interface SpeakerStats {
  lineCount: number
  sceneCount: number
  /** Checks testing this voice's associated variable (voices only). */
  checkCount: number
}

export function speakerStats(
  project: Project,
  speakerType: 'voice' | 'character',
  speakerId: EntityId,
): SpeakerStats {
  const lines = findLinesBySpeaker(project, speakerType, speakerId)
  const sceneIds = new Set(lines.map((l) => l.sceneId))

  let checkCount = 0
  if (speakerType === 'voice') {
    const variableId = getVoice(project, speakerId)?.associatedVariableId
    if (variableId) {
      for (const scene of project.scenes) {
        for (const node of scene.nodes) {
          if (node.type === 'check' && node.check?.variableId === variableId) checkCount++
        }
      }
    }
  }
  return { lineCount: lines.length, sceneCount: sceneIds.size, checkCount }
}

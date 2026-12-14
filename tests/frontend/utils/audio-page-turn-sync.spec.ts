import { describe, expect, it } from 'vitest'
import {
	removeAudioPageTurnCue,
	resolveActivePageTurnCueIndex,
	sanitizeAudioPageTurnCueList,
	upsertAudioPageTurnCue,
	withUpdatedSourceCues,
} from '../../../src/utils/audio-page-turn-sync'

describe('audio-page-turn-sync utils', () => {
	it('sanitizes, sorts, and deduplicates cues by timestamp', () => {
		const result = sanitizeAudioPageTurnCueList([
			{ time: 45.2, page: 3 },
			{ time: -5, page: 1 },
			{ time: 18.0, page: 2 },
			{ time: 18.004, page: 4 },
		])
		expect(result).toEqual([
			{ time: 0, page: 1 },
			{ time: 18, page: 4 },
			{ time: 45.2, page: 3 },
		])
	})

	it('upserts cues within merge window and keeps list sorted', () => {
		let cues = upsertAudioPageTurnCue([], 30.0, 2)
		cues = upsertAudioPageTurnCue(cues, 12.5, 1)
		cues = upsertAudioPageTurnCue(cues, 30.15, 3) // replaces 30.0 cue
		expect(cues).toEqual([
			{ time: 12.5, page: 1 },
			{ time: 30.15, page: 3 },
		])
	})

	it('removes cue at index safely', () => {
		const cues = [
			{ time: 10, page: 2 },
			{ time: 35, page: 3 },
		]
		expect(removeAudioPageTurnCue(cues, 0)).toEqual([{ time: 35, page: 3 }])
		expect(removeAudioPageTurnCue(cues, 99)).toEqual(cues)
	})

	it('resolves active cue index for playback position', () => {
		const cues = [
			{ time: 12, page: 2 },
			{ time: 40, page: 3 },
			{ time: 75, page: 4 },
		]
		expect(resolveActivePageTurnCueIndex(cues, 0)).toBe(-1)
		expect(resolveActivePageTurnCueIndex(cues, 11.9)).toBe(-1)
		expect(resolveActivePageTurnCueIndex(cues, 12.0)).toBe(0)
		expect(resolveActivePageTurnCueIndex(cues, 39.5)).toBe(0)
		expect(resolveActivePageTurnCueIndex(cues, 40.0)).toBe(1)
		expect(resolveActivePageTurnCueIndex(cues, 90.0)).toBe(2)
	})

	it('updates or deletes a source entry cleanly in a cues map', () => {
		const initial = {
			'10': [{ time: 20, page: 2 }],
			stems: [{ time: 15, page: 2 }],
		}
		const updated = withUpdatedSourceCues(initial, '10', [])
		expect(updated).toEqual({
			stems: [{ time: 15, page: 2 }],
		})
	})
})

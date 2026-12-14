import { describe, expect, it } from 'vitest'
import {
	buildRehearsalTakeFilename,
	formatRecordingDuration,
	recordingExtensionForMimeType,
} from '../../../src/utils/audio-recorder'

describe('audio-recorder utils', () => {
	it('maps MIME types to extensions', () => {
		expect(recordingExtensionForMimeType('audio/webm;codecs=opus')).toBe('.webm')
		expect(recordingExtensionForMimeType('audio/ogg;codecs=opus')).toBe('.ogg')
		expect(recordingExtensionForMimeType('audio/mp4')).toBe('.m4a')
		expect(recordingExtensionForMimeType('audio/wav')).toBe('.wav')
		expect(recordingExtensionForMimeType('')).toBe('.webm')
	})

	it('formats recording durations as M:SS', () => {
		expect(formatRecordingDuration(0)).toBe('0:00')
		expect(formatRecordingDuration(9.8)).toBe('0:09')
		expect(formatRecordingDuration(65)).toBe('1:05')
		expect(formatRecordingDuration(-4)).toBe('0:00')
		expect(formatRecordingDuration(Number.NaN)).toBe('0:00')
	})

	it('builds sanitized rehearsal take filenames with optional custom label', () => {
		const date = new Date(2026, 11, 14, 16, 5, 9) // 2026-12-14 16:05:09
		expect(buildRehearsalTakeFilename('Moonlight: Sonata/1', 'audio/webm;codecs=opus', date))
			.toBe('Moonlight Sonata 1 - Rehearsal Take 2026-12-14 16-05-09.webm')
		expect(buildRehearsalTakeFilename('Moonlight', 'audio/mp4', date, 'Slow Tempo? Run'))
			.toBe('Slow Tempo Run (2026-12-14 16-05-09).m4a')
		expect(buildRehearsalTakeFilename('', 'audio/ogg', date))
			.toBe('Rehearsal Take 2026-12-14 16-05-09.ogg')
	})
})

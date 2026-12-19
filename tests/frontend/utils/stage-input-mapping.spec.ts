/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from 'vitest'
import {
	DEFAULT_STAGE_INPUT_MAPPING,
	loadStageInputMapping,
	resolveKeyAction,
	resolveMidiTriggerAction,
	resolveTapZoneAction,
	saveStageInputMapping,
	validateStageInputMapping,
} from '../../../src/utils/stage-input-mapping'

describe('stage-input-mapping utilities', () => {
	beforeEach(() => {
		window.localStorage.clear()
	})

	it('validates and sanitizes malformed mappings with safe defaults', () => {
		const cleaned = validateStageInputMapping({
			tapZoneLayout: 'invalid-layout',
			pedalNext: 'next-song',
			pedalPrev: 'not-an-action',
			midiNextTrigger: '  cc:1:64  ',
			midiAuxAction: 'toggle-night-mode',
		})

		expect(cleaned.tapZoneLayout).toBe('left-right')
		expect(cleaned.pedalNext).toBe('next-song')
		expect(cleaned.pedalPrev).toBe(DEFAULT_STAGE_INPUT_MAPPING.pedalPrev)
		expect(cleaned.midiNextTrigger).toBe('cc:1:64')
		expect(cleaned.midiAuxAction).toBe('toggle-night-mode')
	})

	it('persists and reloads mappings via localStorage', () => {
		expect(loadStageInputMapping()).toEqual(DEFAULT_STAGE_INPUT_MAPPING)

		const custom = {
			...DEFAULT_STAGE_INPUT_MAPPING,
			tapZoneLayout: 'top-bottom' as const,
			pedalAux1: 'toggle-metronome' as const,
			midiPlaybackTrigger: 'note:1:60',
		}
		saveStageInputMapping(custom)
		expect(loadStageInputMapping()).toEqual(custom)
	})

	it('resolves tap zones across all layouts', () => {
		expect(resolveTapZoneAction('disabled', 0.1, 0.1)).toBe('toggle-hud')

		expect(resolveTapZoneAction('left-right', 0.1, 0.5)).toBe('prev-page')
		expect(resolveTapZoneAction('left-right', 0.5, 0.5)).toBe('toggle-hud')
		expect(resolveTapZoneAction('left-right', 0.9, 0.5)).toBe('next-page')

		expect(resolveTapZoneAction('top-bottom', 0.5, 0.1)).toBe('prev-page')
		expect(resolveTapZoneAction('top-bottom', 0.5, 0.5)).toBe('toggle-hud')
		expect(resolveTapZoneAction('top-bottom', 0.5, 0.9)).toBe('next-page')

		expect(resolveTapZoneAction('right-wide', 0.1, 0.5)).toBe('prev-page')
		expect(resolveTapZoneAction('right-wide', 0.3, 0.5)).toBe('toggle-hud')
		expect(resolveTapZoneAction('right-wide', 0.6, 0.5)).toBe('next-page')
	})

	it('resolves keyboard/pedal keys and MIDI triggers accurately', () => {
		const mapping = {
			...DEFAULT_STAGE_INPUT_MAPPING,
			pedalAux1: 'toggle-night-mode' as const,
			midiNextTrigger: 'cc:1:64',
			midiPrevTrigger: 'cc:1:65',
			midiPlaybackTrigger: 'note:1:60',
			midiAuxTrigger: 'pc:1:2',
			midiAuxAction: 'toggle-annotations' as const,
		}

		expect(resolveKeyAction('ArrowRight', mapping)).toBe('next-page')
		expect(resolveKeyAction('PageUp', mapping)).toBe('prev-page')
		expect(resolveKeyAction('ArrowUp', mapping)).toBe('toggle-night-mode')
		expect(resolveKeyAction(' ', mapping)).toBe('autoscroll-or-next-page')
		expect(resolveKeyAction('Enter', mapping)).toBe('next-page')
		expect(resolveKeyAction('Escape', mapping)).toBeNull()

		expect(resolveMidiTriggerAction('cc:1:64', mapping)).toBe('next-page')
		expect(resolveMidiTriggerAction('cc:1:65', mapping)).toBe('prev-page')
		expect(resolveMidiTriggerAction('note:1:60', mapping)).toBe('toggle-playback')
		expect(resolveMidiTriggerAction('pc:1:2', mapping)).toBe('toggle-annotations')
		expect(resolveMidiTriggerAction('', mapping)).toBeNull()
		expect(resolveMidiTriggerAction('cc:9:99', mapping)).toBeNull()
	})

	it('validates and resolves MIDI song navigation, PC song-select channel, and output port', () => {
		const cleaned = validateStageInputMapping({
			midiNextSongTrigger: 'cc:1:70',
			midiPrevSongTrigger: 'cc:1:71',
			midiSongSelectChannel: '3',
			midiOutputPortId: 'out-synth-1',
		})

		expect(cleaned.midiNextSongTrigger).toBe('cc:1:70')
		expect(cleaned.midiPrevSongTrigger).toBe('cc:1:71')
		expect(cleaned.midiSongSelectChannel).toBe('3')
		expect(cleaned.midiOutputPortId).toBe('out-synth-1')
		expect(resolveMidiTriggerAction('cc:1:70', cleaned)).toBe('next-song')
		expect(resolveMidiTriggerAction('cc:1:71', cleaned)).toBe('prev-song')

		// Invalid channels fall back to 'off'
		expect(validateStageInputMapping({ midiSongSelectChannel: '99' }).midiSongSelectChannel).toBe('off')
		expect(validateStageInputMapping({ midiSongSelectChannel: 'any' }).midiSongSelectChannel).toBe('any')
	})
})

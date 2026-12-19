import { describe, expect, it } from 'vitest'
import type { MidiCommand } from '../../../src/types/song'
import {
	encodeMidiCommandBytes,
	filterApplicableMidiCommands,
	formatMidiCommandTriggerLabel,
	formatMidiTriggerLabel,
	parseIncomingMidiTrigger,
	resolveMidiSongSelectIndex,
} from '../../../src/utils/web-midi'

describe('web-midi utilities', () => {
	it('parses Note On, CC press, and Program Change messages', () => {
		expect(parseIncomingMidiTrigger([0x90, 60, 100])).toBe('note:1:60')
		expect(parseIncomingMidiTrigger([0x90, 60, 0])).toBeNull() // Note Off via velocity 0
		expect(parseIncomingMidiTrigger([0xb1, 64, 127])).toBe('cc:2:64')
		expect(parseIncomingMidiTrigger([0xb1, 64, 0])).toBeNull() // CC release
		expect(parseIncomingMidiTrigger([0xc2, 5])).toBe('pc:3:5')
		expect(parseIncomingMidiTrigger([0xf8, 0])).toBeNull() // Clock
	})

	it('formats trigger tokens into musician-friendly labels', () => {
		expect(formatMidiTriggerLabel('cc:1:64')).toBe('Ch1 CC 64')
		expect(formatMidiTriggerLabel('note:2:60')).toBe('Ch2 Note 60')
		expect(formatMidiTriggerLabel('pc:3:5')).toBe('Ch3 PC 5')
		expect(formatMidiTriggerLabel(null)).toBe('Unassigned')
	})

	it('formats command trigger badges including on_page with/without page number', () => {
		expect(formatMidiCommandTriggerLabel({ trigger: 'on_load' })).toBe('On Load')
		expect(formatMidiCommandTriggerLabel({ trigger: 'on_page', pageNum: 3 })).toBe('On Page 3')
		expect(formatMidiCommandTriggerLabel({ trigger: 'on_page', pageNum: null })).toBe('On Page Turn')
		expect(formatMidiCommandTriggerLabel({ trigger: 'manual' })).toBe('Manual')
	})

	it('encodes Program Change, CC, Note On, and Raw Hex packets', () => {
		expect(encodeMidiCommandBytes({
			id: '1',
			label: 'Patch',
			type: 'pc',
			channel: 2,
			data1: 12,
			bankMsb: 1,
			bankLsb: 3,
			trigger: 'on_load',
		})).toEqual([
			[0xb1, 0x00, 1],
			[0xb1, 0x20, 3],
			[0xc1, 12],
		])

		expect(encodeMidiCommandBytes({
			id: '2',
			label: 'Volume',
			type: 'cc',
			channel: 1,
			data1: 7,
			data2: 110,
			trigger: 'on_page',
		})).toEqual([[0xb0, 7, 110]])

		expect(encodeMidiCommandBytes({
			id: '3',
			label: 'Cue',
			type: 'note',
			channel: 3,
			data1: 60,
			data2: 95,
			trigger: 'manual',
		})).toEqual([[0x92, 60, 95]])

		expect(encodeMidiCommandBytes({
			id: '4',
			label: 'Raw',
			type: 'raw',
			channel: 1,
			data1: 0,
			rawHex: 'C0 05, B0 07 7F',
			trigger: 'manual',
		})).toEqual([[0xc0, 0x05, 0xb0, 0x07, 0x7f]])
	})

	it('filters commands by trigger, pageNum, voiceId, and fileId', () => {
		const commands: MidiCommand[] = [
			{ id: 'load', label: 'Load', type: 'pc', channel: 1, data1: 1, trigger: 'on_load' },
			{ id: 'page-any', label: 'Any Page', type: 'cc', channel: 1, data1: 64, data2: 127, trigger: 'on_page', pageNum: null },
			{ id: 'page-2', label: 'Page 2', type: 'cc', channel: 1, data1: 7, data2: 120, trigger: 'on_page', pageNum: 2 },
			{ id: 'page-2-voice', label: 'Page 2 Piano', type: 'pc', channel: 1, data1: 8, trigger: 'on_page', pageNum: 2, voiceId: 9 },
			{ id: 'manual-file', label: 'Manual File', type: 'pc', channel: 1, data1: 9, trigger: 'manual', fileId: 42 },
		]

		expect(filterApplicableMidiCommands(commands, null, null, 'on_load').map((c) => c.id)).toEqual(['load'])
		expect(filterApplicableMidiCommands(commands, null, null, 'on_page', 2).map((c) => c.id)).toEqual(['page-any', 'page-2'])
		expect(filterApplicableMidiCommands(commands, 9, null, 'on_page', 2).map((c) => c.id)).toEqual(['page-any', 'page-2', 'page-2-voice'])
		expect(filterApplicableMidiCommands(commands, 9, null, 'on_page', 3).map((c) => c.id)).toEqual(['page-any'])
		expect(filterApplicableMidiCommands(commands, null, 42, 'manual').map((c) => c.id)).toEqual(['manual-file'])
		expect(filterApplicableMidiCommands(commands, null, 99, 'manual').map((c) => c.id)).toEqual([])
	})

	it('resolves setlist song index from incoming Program Change triggers', () => {
		expect(resolveMidiSongSelectIndex('pc:1:0', 'off')).toBeNull()
		expect(resolveMidiSongSelectIndex('pc:1:0', 'any')).toBe(0)
		expect(resolveMidiSongSelectIndex('pc:2:4', '2')).toBe(4)
		expect(resolveMidiSongSelectIndex('pc:2:4', '1')).toBeNull()
		expect(resolveMidiSongSelectIndex('cc:1:4', 'any')).toBeNull()
		expect(resolveMidiSongSelectIndex('note:1:60', 'any')).toBeNull()
	})
})

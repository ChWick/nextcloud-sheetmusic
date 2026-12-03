import { describe, expect, it } from 'vitest'
import {
	encodeMidiCommandBytes,
	formatMidiTriggerLabel,
	parseIncomingMidiTrigger,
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

	it('encodes Program Change with optional Bank MSB/LSB packets', () => {
		expect(encodeMidiCommandBytes({
			type: 'pc',
			channel: 2,
			data1: 12,
			bankMsb: 1,
			bankLsb: 3,
		})).toEqual([
			[0xb1, 0x00, 1],
			[0xb1, 0x20, 3],
			[0xc1, 12],
		])
	})
})

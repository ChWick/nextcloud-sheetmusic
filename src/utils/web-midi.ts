import type { MidiCommand } from '../types/song'

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

const COMMON_CC_NAMES: Record<number, string> = {
	0: 'Bank MSB',
	1: 'Modulation',
	2: 'Breath',
	4: 'Foot Ctrl',
	7: 'Volume',
	10: 'Pan',
	11: 'Expression',
	32: 'Bank LSB',
	64: 'Sustain',
	65: 'Portamento',
	66: 'Sostenuto',
	67: 'Soft Pedal',
	71: 'Resonance',
	74: 'Brightness',
	91: 'Reverb',
	93: 'Chorus',
	120: 'All Sound Off',
	121: 'Reset All',
	123: 'All Notes Off',
}

/**
 * Format a MIDI note number (0–127) into a pitch name (e.g. `60` -> `C4`).
 */
export function formatMidiNoteName(noteNum: number): string {
	if (!Number.isFinite(noteNum)) return ''
	const clamped = Math.max(0, Math.min(127, Math.round(noteNum)))
	const octave = Math.floor(clamped / 12) - 1
	return `${NOTE_NAMES[clamped % 12]}${octave}`
}

/**
 * Return a short human-readable label for common MIDI Control Change numbers (e.g. `7` -> `Volume`).
 */
export function getMidiCcName(ccNum: number): string | null {
	if (!Number.isFinite(ccNum)) return null
	return COMMON_CC_NAMES[Math.round(ccNum)] ?? null
}

/**
 * Format a concise musician-friendly summary for a MidiCommand (e.g. `Ch 2 · PC 12 (Bank 1/3)`).
 */
export function formatMidiCommandSummary(cmd: Pick<MidiCommand, 'type' | 'channel' | 'data1' | 'data2' | 'bankMsb' | 'bankLsb' | 'rawHex'>): string {
	if (cmd.type === 'raw') {
		return cmd.rawHex?.trim() ? `Raw: ${cmd.rawHex.trim()}` : 'Raw Hex'
	}
	const ch = `Ch ${cmd.channel}`
	if (cmd.type === 'pc') {
		const hasBank = (cmd.bankMsb !== undefined && cmd.bankMsb !== null)
			|| (cmd.bankLsb !== undefined && cmd.bankLsb !== null)
		const bankPart = hasBank ? ` (Bank ${cmd.bankMsb ?? 0}/${cmd.bankLsb ?? 0})` : ''
		return `${ch} · PC ${cmd.data1}${bankPart}`
	}
	if (cmd.type === 'cc') {
		const ccName = getMidiCcName(cmd.data1)
		const ccLabel = ccName ? `CC ${cmd.data1} (${ccName})` : `CC ${cmd.data1}`
		return `${ch} · ${ccLabel} = ${cmd.data2 ?? 127}`
	}
	if (cmd.type === 'note') {
		return `${ch} · Note ${cmd.data1} (${formatMidiNoteName(cmd.data1)})`
	}
	return ch
}

export interface LearnedMidiCommandPatch {
	type: 'pc' | 'cc' | 'note'
	channel: number
	data1: number
	data2?: number
	bankMsb?: number
	bankLsb?: number
}

export interface PendingBankSelect {
	channel: number
	msb?: number
	lsb?: number
	timestamp: number
}

export type ParsedIncomingMidiEvent =
	| { kind: 'bank_msb'; channel: number; value: number }
	| { kind: 'bank_lsb'; channel: number; value: number }
	| { kind: 'command'; patch: LearnedMidiCommandPatch }
	| null

/**
 * Parse raw incoming MIDI bytes for MIDI Learn in the command editor.
 * Distinguishes Bank Select MSB (CC 0) and LSB (CC 32) so a keyboard's
 * Bank MSB -> Bank LSB -> Program Change sequence can be captured as one command.
 */
export function parseIncomingMidiEventForLearn(
	data: Uint8Array | number[],
	pendingBank?: PendingBankSelect | null,
): ParsedIncomingMidiEvent {
	if (!data || data.length < 2) return null
	const status = data[0] & 0xff
	if (status >= 0xf0) return null

	const messageType = status & 0xf0
	const channel = (status & 0x0f) + 1
	const data1 = data[1] & 0x7f
	const data2 = data.length > 2 ? (data[2] & 0x7f) : 0

	if (messageType === 0xb0) {
		if (data1 === 0) return { kind: 'bank_msb', channel, value: data2 }
		if (data1 === 32) return { kind: 'bank_lsb', channel, value: data2 }
		return {
			kind: 'command',
			patch: { type: 'cc', channel, data1, data2 },
		}
	}
	if (messageType === 0xc0) {
		const matchingBank = pendingBank && pendingBank.channel === channel ? pendingBank : null
		return {
			kind: 'command',
			patch: {
				type: 'pc',
				channel,
				data1,
				bankMsb: matchingBank?.msb,
				bankLsb: matchingBank?.lsb,
			},
		}
	}
	if (messageType === 0x90) {
		if (data2 === 0) return null // Note Off via velocity 0
		return {
			kind: 'command',
			patch: { type: 'note', channel, data1, data2 },
		}
	}
	return null
}

/**
 * Parse a 2- or 3-byte MIDI message into a deterministic trigger key (e.g. `cc:1:64`, `note:1:60`, `pc:1:5`).
 * Ignores NoteOff, CC release (`val === 0`), and realtime clock/active-sensing messages.
 */
export function parseIncomingMidiTrigger(data: Uint8Array | number[]): string | null {
	if (!data || data.length < 2) return null
	const status = data[0] & 0xff
	if (status >= 0xf0) return null // System / clock messages

	const messageType = status & 0xf0
	const channel = (status & 0x0f) + 1
	const data1 = data[1] & 0x7f
	const data2 = data.length > 2 ? (data[2] & 0x7f) : 0

	if (messageType === 0x90) {
		// Note On (velocity > 0)
		if (data2 === 0) return null
		return `note:${channel}:${data1}`
	}
	if (messageType === 0xb0) {
		// Control Change (trigger on press >= 64)
		if (data2 < 64) return null
		return `cc:${channel}:${data1}`
	}
	if (messageType === 0xc0) {
		// Program Change
		return `pc:${channel}:${data1}`
	}
	return null
}

/**
 * Format a MIDI trigger token (`cc:1:64`) into a musician-friendly badge (`Ch1 CC 64`).
 */
export function formatMidiTriggerLabel(token?: string | null): string {
	if (!token) return 'Unassigned'
	const parts = token.split(':')
	if (parts.length !== 3) return token
	const [kind, ch, num] = parts
	if (kind === 'cc') return `Ch${ch} CC ${num}`
	if (kind === 'note') return `Ch${ch} Note ${num}`
	if (kind === 'pc') return `Ch${ch} PC ${num}`
	return token
}

/**
 * Encode a structured Song `MidiCommand` into raw MIDI byte packet(s).
 */
export function encodeMidiCommandBytes(cmd: MidiCommand): number[][] {
	const ch = Math.max(0, Math.min(15, (Number(cmd.channel) || 1) - 1))
	const d1 = Math.max(0, Math.min(127, Number(cmd.data1) || 0))
	const d2 = Math.max(0, Math.min(127, Number(cmd.data2 ?? 100)))

	if (cmd.type === 'pc') {
		const packets: number[][] = []
		if (cmd.bankMsb !== undefined && cmd.bankMsb !== null && Number.isFinite(Number(cmd.bankMsb))) {
			packets.push([0xb0 | ch, 0x00, Math.max(0, Math.min(127, Number(cmd.bankMsb)))])
		}
		if (cmd.bankLsb !== undefined && cmd.bankLsb !== null && Number.isFinite(Number(cmd.bankLsb))) {
			packets.push([0xb0 | ch, 0x20, Math.max(0, Math.min(127, Number(cmd.bankLsb)))])
		}
		packets.push([0xc0 | ch, d1])
		return packets
	}

	if (cmd.type === 'cc') {
		return [[0xb0 | ch, d1, d2]]
	}

	if (cmd.type === 'note') {
		return [[0x90 | ch, d1, d2]]
	}

	if (cmd.type === 'raw' && cmd.rawHex) {
		const bytes = cmd.rawHex
			.trim()
			.split(/[\s,]+/)
			.filter(Boolean)
			.map((tok) => Number.parseInt(tok.replace(/^0x/i, ''), 16))
			.filter((n) => Number.isFinite(n) && n >= 0 && n <= 255)
		return bytes.length > 0 ? [bytes] : []
	}

	return []
}

/**
 * Resolve a 0-based setlist song index from an incoming MIDI Program Change trigger token
 * (`pc:<channel>:<program>`) when Program Change song selection is enabled.
 */
export function resolveMidiSongSelectIndex(
	triggerToken: string | null | undefined,
	channelSetting?: string | null,
): number | null {
	if (!triggerToken || !channelSetting || channelSetting === 'off') return null
	const parts = triggerToken.split(':')
	if (parts.length !== 3 || parts[0] !== 'pc') return null
	const [, ch, progStr] = parts
	if (channelSetting !== 'any' && channelSetting !== ch) return null
	const prog = Number(progStr)
	if (!Number.isInteger(prog) || prog < 0 || prog > 127) return null
	return prog
}

/**
 * Format a MIDI command trigger for display badges.
 */
export function formatMidiCommandTriggerLabel(cmd: Pick<MidiCommand, 'trigger' | 'pageNum'>): string {
	if (cmd.trigger === 'on_load') return 'On Load'
	if (cmd.trigger === 'on_page') {
		return cmd.pageNum && Number(cmd.pageNum) >= 1
			? `On Page ${Number(cmd.pageNum)}`
			: 'On Page Turn'
	}
	return 'Manual'
}

/**
 * Filter a song's MIDI commands to those applicable for the active musician voice, score file,
 * trigger type, and (for `on_page`) destination page number.
 */
export function filterApplicableMidiCommands(
	commands: MidiCommand[] | undefined | null,
	activeVoiceId?: number | null,
	activeFileId?: number | null,
	trigger?: 'on_load' | 'on_page' | 'manual',
	pageNum?: number | null,
): MidiCommand[] {
	if (!commands || commands.length === 0) return []
	return commands.filter((cmd) => {
		if (trigger && cmd.trigger !== trigger) return false
		if (trigger === 'on_page') {
			if (cmd.pageNum !== undefined && cmd.pageNum !== null) {
				if (pageNum === undefined || pageNum === null || Number(cmd.pageNum) !== Number(pageNum)) {
					return false
				}
			}
		}
		if (cmd.fileId !== undefined && cmd.fileId !== null) {
			if (!activeFileId || Number(cmd.fileId) !== Number(activeFileId)) return false
		}
		if (cmd.voiceId !== undefined && cmd.voiceId !== null) {
			if (!activeVoiceId || Number(cmd.voiceId) !== Number(activeVoiceId)) return false
		}
		return true
	})
}

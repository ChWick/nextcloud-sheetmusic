import type { MidiCommand } from '../types/song'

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

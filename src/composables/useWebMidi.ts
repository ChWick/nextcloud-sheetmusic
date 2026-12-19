import { computed, onBeforeUnmount, ref } from 'vue'
import type { MidiCommand } from '../types/song'
import {
	encodeMidiCommandBytes,
	filterApplicableMidiCommands,
	parseIncomingMidiEventForLearn,
	parseIncomingMidiTrigger,
	type LearnedMidiCommandPatch,
	type PendingBankSelect,
} from '../utils/web-midi'

export interface MidiPortInfo {
	id: string
	name: string
}

/** Minimal subset of `useWebMidi()` needed for MIDI-learn and output port selection. */
export interface StageWebMidiHandle {
	isSupported: { value: boolean }
	isConnected: { value: boolean }
	learningSlot: { value: string | null }
	inputPorts: { value: Array<{ id: string, name: string }> }
	outputPorts: { value: Array<{ id: string, name: string }> }
	selectedOutputId: { value: string }
	connect: () => Promise<boolean>
	startLearn: (slot: string, onLearned: (token: string) => void) => void
	cancelLearn: () => void
}

export interface UseWebMidiOptions {
	onTrigger?: (triggerToken: string) => void
}

export function useWebMidi(options: UseWebMidiOptions = {}) {
	const isSupported = computed(
		() => typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function',
	)
	const isConnected = ref(false)
	const errorMessage = ref<string | null>(null)
	const inputPorts = ref<MidiPortInfo[]>([])
	const outputPorts = ref<MidiPortInfo[]>([])
	const selectedOutputId = ref<string>('') // '' = send to all outputs
	const learningSlot = ref<string | null>(null)
	const lastIncomingTrigger = ref<string | null>(null)

	let midiAccess: MIDIAccess | null = null
	let learnCallback: ((token: string) => void) | null = null
	let learnCommandCallback: ((patch: LearnedMidiCommandPatch) => void) | null = null
	let pendingBank: PendingBankSelect | null = null

	function refreshPorts() {
		if (!midiAccess) {
			inputPorts.value = []
			outputPorts.value = []
			return
		}
		const ins: MidiPortInfo[] = []
		midiAccess.inputs.forEach((port) => {
			ins.push({ id: port.id, name: port.name || `MIDI Input ${ins.length + 1}` })
			port.onmidimessage = handleMidiMessage
		})
		const outs: MidiPortInfo[] = []
		midiAccess.outputs.forEach((port) => {
			outs.push({ id: port.id, name: port.name || `MIDI Output ${outs.length + 1}` })
		})
		inputPorts.value = ins
		outputPorts.value = outs
	}

	function handleMidiMessage(event: MIDIMessageEvent) {
		if (!event.data) return

		if (learnCommandCallback) {
			const now = Date.now()
			if (pendingBank && now - pendingBank.timestamp > 1000) {
				pendingBank = null
			}
			const parsed = parseIncomingMidiEventForLearn(event.data, pendingBank)
			if (!parsed) return
			if (parsed.kind === 'bank_msb') {
				pendingBank = {
					channel: parsed.channel,
					msb: parsed.value,
					lsb: pendingBank?.channel === parsed.channel ? pendingBank.lsb : undefined,
					timestamp: now,
				}
				return
			}
			if (parsed.kind === 'bank_lsb') {
				pendingBank = {
					channel: parsed.channel,
					msb: pendingBank?.channel === parsed.channel ? pendingBank.msb : undefined,
					lsb: parsed.value,
					timestamp: now,
				}
				return
			}
			const cb = learnCommandCallback
			learnCommandCallback = null
			pendingBank = null
			learningSlot.value = null
			cb(parsed.patch)
			return
		}

		const token = parseIncomingMidiTrigger(event.data)
		if (!token) return
		lastIncomingTrigger.value = token

		if (learnCallback) {
			const cb = learnCallback
			learnCallback = null
			learningSlot.value = null
			cb(token)
			return
		}

		options.onTrigger?.(token)
	}

	async function connect(): Promise<boolean> {
		if (!isSupported.value) {
			errorMessage.value = 'Web MIDI is not supported in this browser.'
			return false
		}
		if (midiAccess) {
			refreshPorts()
			return true
		}
		try {
			midiAccess = await navigator.requestMIDIAccess({ sysex: false })
			isConnected.value = true
			errorMessage.value = null
			midiAccess.onstatechange = () => refreshPorts()
			refreshPorts()
			return true
		} catch (err) {
			errorMessage.value = err instanceof Error ? err.message : 'MIDI permission denied'
			isConnected.value = false
			return false
		}
	}

	function startLearn(slotKey: string, onLearned: (token: string) => void): void {
		learningSlot.value = slotKey
		learnCommandCallback = null
		pendingBank = null
		learnCallback = onLearned
		if (!isConnected.value && isSupported.value) {
			void connect()
		}
	}

	function startLearnCommand(slotKey: string, onLearned: (patch: LearnedMidiCommandPatch) => void): void {
		learningSlot.value = slotKey
		learnCallback = null
		pendingBank = null
		learnCommandCallback = onLearned
		if (!isConnected.value && isSupported.value) {
			void connect()
		}
	}

	function cancelLearn(): void {
		learningSlot.value = null
		learnCallback = null
		learnCommandCallback = null
		pendingBank = null
	}

	function sendCommand(cmd: MidiCommand): boolean {
		if (!midiAccess) return false
		const packets = encodeMidiCommandBytes(cmd)
		if (packets.length === 0) return false

		let sent = false
		midiAccess.outputs.forEach((output) => {
			if (selectedOutputId.value && output.id !== selectedOutputId.value) return
			for (const pkt of packets) {
				try {
					output.send(pkt)
					sent = true
				} catch {
					// Ignore port send error
				}
			}
		})
		return sent
	}

	function sendSongLoadCommands(
		commands: MidiCommand[] | undefined | null,
		activeVoiceId?: number | null,
		activeFileId?: number | null,
	): number {
		if (!midiAccess) return 0
		const matching = filterApplicableMidiCommands(commands, activeVoiceId, activeFileId, 'on_load')
		let count = 0
		for (const cmd of matching) {
			if (sendCommand(cmd)) count++
		}
		return count
	}

	function sendPageTurnCommands(
		commands: MidiCommand[] | undefined | null,
		pageNum: number,
		activeVoiceId?: number | null,
		activeFileId?: number | null,
	): number {
		if (!midiAccess) return 0
		const matching = filterApplicableMidiCommands(commands, activeVoiceId, activeFileId, 'on_page', pageNum)
		let count = 0
		for (const cmd of matching) {
			if (sendCommand(cmd)) count++
		}
		return count
	}

	onBeforeUnmount(() => {
		if (midiAccess) {
			midiAccess.inputs.forEach((port) => {
				port.onmidimessage = null
			})
			midiAccess.onstatechange = null
		}
		cancelLearn()
	})

	return {
		isSupported,
		isConnected,
		errorMessage,
		inputPorts,
		outputPorts,
		selectedOutputId,
		learningSlot,
		lastIncomingTrigger,
		connect,
		startLearn,
		startLearnCommand,
		cancelLearn,
		sendCommand,
		sendSongLoadCommands,
		sendPageTurnCommands,
	}
}

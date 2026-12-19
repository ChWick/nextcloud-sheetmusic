import type { Page } from '@playwright/test'

export interface CapturedMidiPacket {
	portId: string
	portName: string
	bytes: number[]
}

export interface VirtualMidiOptions {
	inputs?: Array<{ id: string; name: string }>
	outputs?: Array<{ id: string; name: string }>
}

/**
 * Installs a virtual Web MIDI API (`navigator.requestMIDIAccess`) in the browser context
 * before page scripts run, allowing E2E tests to simulate a physical MIDI foot controller
 * and capture outgoing MIDI packets sent to virtual synths/rigs.
 */
export async function installVirtualMidiDevice(
	page: Page,
	options: VirtualMidiOptions = {},
): Promise<void> {
	const inputDefs = options.inputs ?? [
		{ id: 'virtual-in-1', name: 'Virtual Foot Controller' },
	]
	const outputDefs = options.outputs ?? [
		{ id: 'virtual-out-synth', name: 'Virtual Synth' },
		{ id: 'virtual-out-rig', name: 'Virtual Rig' },
	]

	await page.addInitScript(({ inputsConfig, outputsConfig }) => {
		const sentPackets: Array<{ portId: string; portName: string; bytes: number[] }> = []

		const inputs = new Map<string, {
			id: string
			name: string
			manufacturer: string
			type: 'input'
			state: 'connected'
			connection: 'open'
			onmidimessage: ((event: { data: Uint8Array }) => void) | null
		}>()
		for (const def of inputsConfig) {
			inputs.set(def.id, {
				id: def.id,
				name: def.name,
				manufacturer: 'SheetMusic Virtual MIDI',
				type: 'input',
				state: 'connected',
				connection: 'open',
				onmidimessage: null,
			})
		}

		const outputs = new Map<string, {
			id: string
			name: string
			manufacturer: string
			type: 'output'
			state: 'connected'
			connection: 'open'
			send: (data: Uint8Array | number[]) => void
		}>()
		for (const def of outputsConfig) {
			outputs.set(def.id, {
				id: def.id,
				name: def.name,
				manufacturer: 'SheetMusic Virtual MIDI',
				type: 'output',
				state: 'connected',
				connection: 'open',
				send(data: Uint8Array | number[]) {
					sentPackets.push({
						portId: def.id,
						portName: def.name,
						bytes: Array.from(data),
					})
				},
			})
		}

		const midiAccess = {
			inputs,
			outputs,
			sysexEnabled: false,
			onstatechange: null as (() => void) | null,
		}

		Object.defineProperty(navigator, 'requestMIDIAccess', {
			configurable: true,
			writable: true,
			value: async () => midiAccess,
		})

		;(window as unknown as Record<string, unknown>).__virtualMidi = {
			sendIncoming(bytes: number[], inputId?: string) {
				const target = inputId ? inputs.get(inputId) : inputs.values().next().value
				if (!target || typeof target.onmidimessage !== 'function') {
					throw new Error(`Virtual MIDI input "${inputId ?? 'default'}" has no active listener`)
				}
				target.onmidimessage({ data: new Uint8Array(bytes) })
			},
			getSentPackets() {
				return sentPackets.slice()
			},
			clearSentPackets() {
				sentPackets.length = 0
			},
		}
	}, { inputsConfig: inputDefs, outputsConfig: outputDefs })
}

export async function emitVirtualMidiInput(
	page: Page,
	bytes: number[],
	inputId?: string,
): Promise<void> {
	await page.evaluate(({ rawBytes, id }) => {
		const api = (window as unknown as {
			__virtualMidi?: { sendIncoming: (b: number[], inputId?: string) => void }
		}).__virtualMidi
		if (!api) throw new Error('Virtual MIDI device not installed')
		api.sendIncoming(rawBytes, id)
	}, { rawBytes: bytes, id: inputId })
}

export async function getVirtualMidiSentPackets(page: Page): Promise<CapturedMidiPacket[]> {
	return page.evaluate(() => {
		const api = (window as unknown as {
			__virtualMidi?: { getSentPackets: () => CapturedMidiPacket[] }
		}).__virtualMidi
		return api ? api.getSentPackets() : []
	})
}

export async function clearVirtualMidiSentPackets(page: Page): Promise<void> {
	await page.evaluate(() => {
		const api = (window as unknown as {
			__virtualMidi?: { clearSentPackets: () => void }
		}).__virtualMidi
		api?.clearSentPackets()
	})
}

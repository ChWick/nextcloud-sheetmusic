/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { MidiCommand, MidiPreset } from '../types/song'
import { formatMidiCommandSummary } from '../utils/web-midi'
import { createSyncedCollectionStore } from './createSyncedCollectionStore'

const store = createSyncedCollectionStore<MidiPreset>({
	storageKey: 'sheetmusic:midi-presets:v1',
	endpoint: '/api/midi-presets',
	responseKey: 'presets',
})

export function createCommandFromPreset(
	preset: MidiPreset,
	trigger: MidiCommand['trigger'] = 'on_load',
): MidiCommand {
	return {
		id: `midi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
		label: preset.label,
		type: preset.type,
		channel: preset.channel,
		data1: preset.data1,
		...(preset.data2 !== undefined ? { data2: preset.data2 } : {}),
		...(preset.bankMsb !== undefined ? { bankMsb: preset.bankMsb } : {}),
		...(preset.bankLsb !== undefined ? { bankLsb: preset.bankLsb } : {}),
		...(preset.rawHex ? { rawHex: preset.rawHex } : {}),
		trigger,
		voiceId: null,
		fileId: null,
	}
}

export function resetMidiPresetsCacheForTests(): void {
	store.resetForTests()
}

export function useMidiPresets() {
	store.ensureLocalHydrated()

	async function savePresetFromCommand(cmd: MidiCommand): Promise<MidiPreset> {
		const trimmedLabel = cmd.label.trim() || formatMidiCommandSummary(cmd)
		const existingIdx = store.items.value.findIndex(
			(p) => p.label.toLowerCase() === trimmedLabel.toLowerCase(),
		)
		const preset: MidiPreset = {
			id: existingIdx >= 0
				? store.items.value[existingIdx].id
				: `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
			label: trimmedLabel,
			type: cmd.type,
			channel: cmd.channel,
			data1: cmd.data1,
			...(cmd.data2 !== undefined ? { data2: cmd.data2 } : {}),
			...(cmd.type === 'pc' && cmd.bankMsb !== undefined ? { bankMsb: cmd.bankMsb } : {}),
			...(cmd.type === 'pc' && cmd.bankLsb !== undefined ? { bankLsb: cmd.bankLsb } : {}),
			...(cmd.type === 'raw' && cmd.rawHex ? { rawHex: cmd.rawHex } : {}),
		}
		const next = existingIdx >= 0
			? store.items.value.map((p, idx) => (idx === existingIdx ? preset : p))
			: [...store.items.value, preset]
		await store.persist(next)
		return preset
	}

	async function deletePreset(presetId: string): Promise<void> {
		const next = store.items.value.filter((p) => p.id !== presetId)
		await store.persist(next)
	}

	async function saveAllPresets(next: MidiPreset[]): Promise<void> {
		await store.persist(next)
	}

	void store.syncFromServer()

	return {
		presets: store.items,
		syncFromServer: store.syncFromServer,
		savePresetFromCommand,
		saveAllPresets,
		deletePreset,
		createCommandFromPreset,
	}
}

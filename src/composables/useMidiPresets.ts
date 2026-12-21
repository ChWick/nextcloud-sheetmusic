/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { shallowRef } from 'vue'
import { ocsGet, ocsPut } from '../api/ocs'
import type { MidiCommand, MidiPreset } from '../types/song'
import { formatMidiCommandSummary } from '../utils/web-midi'
import { isEffectivelyOffline } from './useOnlineStatus'

const STORAGE_KEY = 'sheetmusic:midi-presets:v1'

const sharedPresets = shallowRef<MidiPreset[]>([])
let hasHydratedLocal = false
let hasSyncedRemote = false

function readLocalPresets(): MidiPreset[] {
	if (typeof window === 'undefined') return []
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY)
		if (!raw) return []
		const parsed = JSON.parse(raw)
		return Array.isArray(parsed) ? parsed : []
	} catch {
		return []
	}
}

function writeLocalPresets(presets: MidiPreset[]): void {
	if (typeof window === 'undefined') return
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(presets))
	} catch {
		// Ignore storage quota errors
	}
}

function ensureLocalHydrated(): void {
	if (hasHydratedLocal) return
	hasHydratedLocal = true
	sharedPresets.value = readLocalPresets()
}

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
	sharedPresets.value = []
	hasHydratedLocal = false
	hasSyncedRemote = false
}

export function useMidiPresets() {
	ensureLocalHydrated()

	async function syncFromServer(force = false): Promise<void> {
		if ((hasSyncedRemote && !force) || isEffectivelyOffline()) return
		hasSyncedRemote = true
		try {
			const res = await ocsGet<{ presets?: MidiPreset[] }>('/api/midi-presets')
			if (Array.isArray(res?.presets) && (res.presets.length > 0 || sharedPresets.value.length === 0)) {
				sharedPresets.value = res.presets
				writeLocalPresets(res.presets)
			}
		} catch {
			// Offline or endpoint unavailable; keep local presets
		}
	}

	async function persistPresets(next: MidiPreset[]): Promise<void> {
		sharedPresets.value = next
		writeLocalPresets(next)
		if (isEffectivelyOffline()) return
		try {
			const res = await ocsPut<{ presets?: MidiPreset[] }>('/api/midi-presets', { presets: next })
			if (Array.isArray(res?.presets)) {
				sharedPresets.value = res.presets
				writeLocalPresets(res.presets)
			}
		} catch {
			// Local cache already updated
		}
	}

	async function savePresetFromCommand(cmd: MidiCommand): Promise<MidiPreset> {
		const trimmedLabel = cmd.label.trim() || formatMidiCommandSummary(cmd)
		const existingIdx = sharedPresets.value.findIndex(
			(p) => p.label.toLowerCase() === trimmedLabel.toLowerCase(),
		)
		const preset: MidiPreset = {
			id: existingIdx >= 0
				? sharedPresets.value[existingIdx].id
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
			? sharedPresets.value.map((p, idx) => (idx === existingIdx ? preset : p))
			: [...sharedPresets.value, preset]
		await persistPresets(next)
		return preset
	}

	async function deletePreset(presetId: string): Promise<void> {
		const next = sharedPresets.value.filter((p) => p.id !== presetId)
		await persistPresets(next)
	}

	async function saveAllPresets(next: MidiPreset[]): Promise<void> {
		await persistPresets(next)
	}

	void syncFromServer()

	return {
		presets: sharedPresets,
		syncFromServer,
		savePresetFromCommand,
		saveAllPresets,
		deletePreset,
		createCommandFromPreset,
	}
}

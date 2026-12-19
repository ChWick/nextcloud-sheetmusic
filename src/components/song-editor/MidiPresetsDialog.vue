<!--
  SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import { useMidiPresets } from '../../composables/useMidiPresets'
import { useWebMidi } from '../../composables/useWebMidi'
import type { MidiCommand, MidiPreset } from '../../types/song'
import { formatMidiCommandSummary } from '../../utils/web-midi'
import SongMidiCommandCard from './SongMidiCommandCard.vue'

const props = defineProps<{
	open: boolean
}>()

const emit = defineEmits<{
	close: []
}>()

const { presets, saveAllPresets } = useMidiPresets()
const webMidi = useWebMidi()

const draftCommands = ref<MidiCommand[]>([])
const expandedIds = ref<Set<string>>(new Set())
const lastTestedId = ref<string | null>(null)
const isSaving = ref(false)
let testedTimer: ReturnType<typeof setTimeout> | null = null

function presetToCommand(preset: MidiPreset): MidiCommand {
	return {
		...preset,
		trigger: 'on_load',
		voiceId: null,
		fileId: null,
	}
}

watch(
	() => props.open,
	(isOpen) => {
		if (isOpen) {
			draftCommands.value = presets.value.map(presetToCommand)
			expandedIds.value = new Set()
			webMidi.cancelLearn()
		}
	},
	{ immediate: true },
)

function toggleExpanded(id: string) {
	const next = new Set(expandedIds.value)
	if (next.has(id)) {
		next.delete(id)
		if (webMidi.learningSlot.value === id) webMidi.cancelLearn()
	} else {
		next.add(id)
	}
	expandedIds.value = next
}

function addPreset() {
	const id = `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
	draftCommands.value = [
		...draftCommands.value,
		{
			id,
			label: '',
			type: 'pc',
			channel: 1,
			data1: 0,
			data2: 127,
			trigger: 'on_load',
			voiceId: null,
			fileId: null,
		},
	]
	const next = new Set(expandedIds.value)
	next.add(id)
	expandedIds.value = next
}

function updatePreset(index: number, patch: Partial<MidiCommand>) {
	draftCommands.value = draftCommands.value.map((cmd, idx) => (idx === index ? { ...cmd, ...patch } : cmd))
}

function removePreset(index: number) {
	const removed = draftCommands.value[index]
	if (removed && webMidi.learningSlot.value === removed.id) {
		webMidi.cancelLearn()
	}
	draftCommands.value = draftCommands.value.filter((_, idx) => idx !== index)
}

function toggleLearn(index: number, cmd: MidiCommand) {
	if (webMidi.learningSlot.value === cmd.id) {
		webMidi.cancelLearn()
		return
	}
	webMidi.startLearnCommand(cmd.id, (patch) => {
		updatePreset(index, {
			type: patch.type,
			channel: patch.channel,
			data1: patch.data1,
			...(patch.data2 !== undefined ? { data2: patch.data2 } : {}),
			bankMsb: patch.type === 'pc' ? patch.bankMsb : undefined,
			bankLsb: patch.type === 'pc' ? patch.bankLsb : undefined,
		})
	})
}

async function testSend(cmd: MidiCommand) {
	const connected = webMidi.isConnected.value || await webMidi.connect()
	if (!connected) return
	if (webMidi.sendCommand(cmd)) {
		lastTestedId.value = cmd.id
		if (testedTimer) clearTimeout(testedTimer)
		testedTimer = setTimeout(() => {
			if (lastTestedId.value === cmd.id) lastTestedId.value = null
		}, 1500)
	}
}

async function handleSave() {
	isSaving.value = true
	try {
		const nextPresets: MidiPreset[] = draftCommands.value.map((cmd) => ({
			id: cmd.id,
			label: cmd.label.trim() || formatMidiCommandSummary(cmd),
			type: cmd.type,
			channel: cmd.channel,
			data1: cmd.data1,
			...(cmd.data2 !== undefined ? { data2: cmd.data2 } : {}),
			...(cmd.type === 'pc' && cmd.bankMsb !== undefined ? { bankMsb: cmd.bankMsb } : {}),
			...(cmd.type === 'pc' && cmd.bankLsb !== undefined ? { bankLsb: cmd.bankLsb } : {}),
			...(cmd.type === 'raw' && cmd.rawHex ? { rawHex: cmd.rawHex } : {}),
		}))
		await saveAllPresets(nextPresets)
		emit('close')
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<NcDialog
		v-if="open"
		:name="t('sheetmusic', 'Manage MIDI Presets')"
		size="normal"
		@closing="emit('close')">
		<div :class="$style.body" data-test="midi-presets-dialog">
			<div :class="$style.topBar">
				<span :class="$style.hint">
					{{ t('sheetmusic', 'Personal hardware MIDI presets synced across your devices.') }}
				</span>
				<NcButton
					type="button"
					size="small"
					variant="secondary"
					data-test="midi-presets-add-btn"
					@click="addPreset">
					<template #icon><PlusIcon :size="16" /></template>
					{{ t('sheetmusic', 'Add Preset') }}
				</NcButton>
			</div>

			<div v-if="draftCommands.length === 0" :class="$style.empty">
				{{ t('sheetmusic', 'No saved MIDI presets yet.') }}
			</div>

			<div :class="$style.list">
				<SongMidiCommandCard
					v-for="(cmd, idx) in draftCommands"
					:key="cmd.id"
					:command="cmd"
					:index="idx"
					:expanded="expandedIds.has(cmd.id)"
					:is-midi-supported="webMidi.isSupported.value"
					:is-learning="webMidi.learningSlot.value === cmd.id"
					:is-tested="lastTestedId === cmd.id"
					:preset-mode="true"
					@update="updatePreset(idx, $event)"
					@remove="removePreset(idx)"
					@toggle-expand="toggleExpanded(cmd.id)"
					@toggle-learn="toggleLearn(idx, cmd)"
					@test-send="testSend(cmd)" />
			</div>

			<div :class="$style.footer">
				<NcButton
					type="button"
					variant="secondary"
					:disabled="isSaving"
					data-test="midi-presets-cancel-btn"
					@click="emit('close')">
					<template #icon><CloseIcon :size="18" /></template>
					{{ t('sheetmusic', 'Cancel') }}
				</NcButton>
				<NcButton
					type="button"
					variant="primary"
					:disabled="isSaving"
					data-test="midi-presets-save-btn"
					@click="handleSave">
					<template #icon><CheckIcon :size="18" /></template>
					{{ t('sheetmusic', 'Save') }}
				</NcButton>
			</div>
		</div>
	</NcDialog>
</template>

<style module>
.body {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 8px 4px 4px;
}

.topBar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	flex-wrap: wrap;
}

.hint {
	font-size: 0.84rem;
	color: var(--color-text-maxcontrast);
	flex: 1;
	min-width: 180px;
}

.empty {
	padding: 18px;
	text-align: center;
	border: 1px dashed var(--color-border);
	border-radius: 8px;
	color: var(--color-text-maxcontrast);
	font-size: 0.86rem;
}

.list {
	display: flex;
	flex-direction: column;
	gap: 8px;
	max-height: 55vh;
	overflow-y: auto;
}

.footer {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
	padding-top: 6px;
	border-top: 1px solid var(--color-border);
}
</style>

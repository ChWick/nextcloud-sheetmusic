<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import CogOutlineIcon from 'vue-material-design-icons/CogOutline.vue'
import DeleteOutlineIcon from 'vue-material-design-icons/DeleteOutline.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import { useMidiPresets } from '../../composables/useMidiPresets'
import { useWebMidi } from '../../composables/useWebMidi'
import type { MidiCommand, MidiPreset, SongFile, Voice } from '../../types/song'
import { formatMidiCommandSummary } from '../../utils/web-midi'
import SongMidiCommandCard from './SongMidiCommandCard.vue'

const MidiPresetsDialog = defineAsyncComponent(() => import('./MidiPresetsDialog.vue'))

const props = withDefaults(defineProps<{
	modelValue: MidiCommand[]
	voices?: Voice[]
	files?: SongFile[]
}>(), {
	voices: () => [],
	files: () => [],
})

const emit = defineEmits<{
	'update:modelValue': [commands: MidiCommand[]]
}>()

const webMidi = useWebMidi()
const { presets, savePresetFromCommand, deletePreset, createCommandFromPreset } = useMidiPresets()
const expandedIds = ref<Set<string>>(new Set())
const lastTestedId = ref<string | null>(null)
const lastSavedPresetId = ref<string | null>(null)
const isManagePresetsOpen = ref(false)
let testedTimer: ReturnType<typeof setTimeout> | null = null
let savedPresetTimer: ReturnType<typeof setTimeout> | null = null

interface PresetOption {
	preset: MidiPreset
	label: string
	summary: string
}

const presetOptions = computed<PresetOption[]>(() =>
	presets.value.map((preset) => ({
		preset,
		label: preset.label,
		summary: formatMidiCommandSummary(preset),
	})),
)

function toggleExpanded(id: string) {
	const next = new Set(expandedIds.value)
	if (next.has(id)) {
		next.delete(id)
		if (webMidi.learningSlot.value === id) {
			webMidi.cancelLearn()
		}
	} else {
		next.add(id)
	}
	expandedIds.value = next
}

function addCommand() {
	const id = `midi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
	const next: MidiCommand = {
		id,
		label: '',
		type: 'pc',
		channel: 1,
		data1: 0,
		data2: 127,
		trigger: 'on_load',
		voiceId: null,
		fileId: null,
	}
	const nextExpanded = new Set(expandedIds.value)
	nextExpanded.add(id)
	expandedIds.value = nextExpanded
	emit('update:modelValue', [...props.modelValue, next])
}

function addFromPreset(option: PresetOption | null) {
	if (!option) return
	const next = createCommandFromPreset(option.preset, 'on_load')
	emit('update:modelValue', [...props.modelValue, next])
}

async function handleSavePreset(cmd: MidiCommand) {
	await savePresetFromCommand(cmd)
	lastSavedPresetId.value = cmd.id
	if (savedPresetTimer) clearTimeout(savedPresetTimer)
	savedPresetTimer = setTimeout(() => {
		if (lastSavedPresetId.value === cmd.id) lastSavedPresetId.value = null
	}, 1500)
}

function updateCommand(index: number, patch: Partial<MidiCommand>) {
	const next = props.modelValue.map((cmd, idx) => (idx === index ? { ...cmd, ...patch } : cmd))
	emit('update:modelValue', next)
}

function removeCommand(index: number) {
	const removed = props.modelValue[index]
	if (removed) {
		if (webMidi.learningSlot.value === removed.id) {
			webMidi.cancelLearn()
		}
		const nextExpanded = new Set(expandedIds.value)
		nextExpanded.delete(removed.id)
		expandedIds.value = nextExpanded
	}
	emit('update:modelValue', props.modelValue.filter((_, idx) => idx !== index))
}

function toggleLearnCommand(index: number, cmd: MidiCommand) {
	if (webMidi.learningSlot.value === cmd.id) {
		webMidi.cancelLearn()
		return
	}
	webMidi.startLearnCommand(cmd.id, (patch) => {
		updateCommand(index, {
			type: patch.type,
			channel: patch.channel,
			data1: patch.data1,
			...(patch.data2 !== undefined ? { data2: patch.data2 } : {}),
			bankMsb: patch.type === 'pc' ? patch.bankMsb : undefined,
			bankLsb: patch.type === 'pc' ? patch.bankLsb : undefined,
		})
	})
}

async function testSendCommand(cmd: MidiCommand) {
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
</script>

<template>
	<div :class="$style.midiEditor" data-test="song-midi-commands-editor">
		<div :class="$style.headerRow">
			<span :class="$style.hint">
				{{ t('sheetmusic', 'Send Program Change, CC, or SysEx/Raw bytes to hardware MIDI devices when loading a song, turning pages, or manually from ScorePlayer.') }}
			</span>
			<div :class="$style.headerActions">
				<div v-if="presetOptions.length > 0" :class="$style.presetPicker" data-test="midi-preset-select">
					<NcSelect
						:model-value="null"
						:options="presetOptions"
						label="label"
						:clearable="false"
						:input-label="t('sheetmusic', 'Add from preset')"
						:placeholder="t('sheetmusic', 'Add from preset…')"
						:class="$style.presetSelect"
						@update:model-value="addFromPreset($event)">
						<template #option="opt">
							<div :class="$style.presetOptionRow">
								<div :class="$style.presetOptionText">
									<strong>{{ opt.label }}</strong>
									<span :class="$style.presetOptionMeta">{{ opt.summary }}</span>
								</div>
								<button
									type="button"
									:class="$style.presetDeleteBtn"
									:title="t('sheetmusic', 'Delete saved preset')"
									:aria-label="t('sheetmusic', 'Delete saved preset')"
									:data-test="`delete-midi-preset-${opt.preset.id}`"
									@mousedown.stop.prevent
									@click.stop.prevent="deletePreset(opt.preset.id)">
									<DeleteOutlineIcon :size="16" />
								</button>
							</div>
						</template>
					</NcSelect>
				</div>
				<NcButton
					v-if="presetOptions.length > 0"
					type="button"
					size="small"
					variant="tertiary"
					:class="$style.addCmdBtn"
					:title="t('sheetmusic', 'View & edit saved MIDI presets')"
					data-test="manage-midi-presets-btn"
					@click="isManagePresetsOpen = true">
					<template #icon><CogOutlineIcon :size="16" /></template>
					{{ t('sheetmusic', 'Manage presets') }}
				</NcButton>
				<NcButton
					type="button"
					size="small"
					variant="secondary"
					:class="$style.addCmdBtn"
					data-test="add-midi-command-btn"
					@click="addCommand">
					<template #icon><PlusIcon :size="16" /></template>
					{{ t('sheetmusic', 'Add MIDI Command') }}
				</NcButton>
			</div>
		</div>

		<div v-if="modelValue.length === 0" :class="$style.empty">
			{{ t('sheetmusic', 'No hardware MIDI commands configured.') }}
		</div>

		<SongMidiCommandCard
			v-for="(cmd, idx) in modelValue"
			:key="cmd.id"
			:command="cmd"
			:index="idx"
			:expanded="expandedIds.has(cmd.id)"
			:is-midi-supported="webMidi.isSupported.value"
			:is-learning="webMidi.learningSlot.value === cmd.id"
			:is-tested="lastTestedId === cmd.id"
			:is-preset-saved="lastSavedPresetId === cmd.id"
			:voices="voices"
			:files="files"
			@update="updateCommand(idx, $event)"
			@remove="removeCommand(idx)"
			@toggle-expand="toggleExpanded(cmd.id)"
			@toggle-learn="toggleLearnCommand(idx, cmd)"
			@test-send="testSendCommand(cmd)"
			@save-preset="handleSavePreset(cmd)" />

		<MidiPresetsDialog
			v-if="isManagePresetsOpen"
			:open="isManagePresetsOpen"
			@close="isManagePresetsOpen = false" />
	</div>
</template>

<style module>
.midiEditor {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.headerRow {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.headerActions {
	display: flex;
	align-items: center;
	gap: 10px;
	flex-wrap: wrap;
}

.presetPicker {
	flex: 1 1 240px;
	min-width: 200px;
	max-width: 340px;
}

.addCmdBtn {
	flex-shrink: 0;
}

.presetSelect {
	width: 100%;
	min-width: 0;
	max-width: 100%;
	margin: 0;
}

.presetSelect :deep(.v-select),
.presetSelect :deep(.input-field),
.presetSelect :deep(.input-field__main-wrapper),
.presetSelect :deep(.input-field__input),
.presetSelect :deep(.vs__dropdown-toggle) {
	margin: 0;
	min-width: 0;
	max-width: 100%;
	width: 100%;
	box-sizing: border-box;
}

.presetOptionRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	width: 100%;
}

.presetOptionText {
	display: flex;
	flex-direction: column;
	min-width: 0;
	flex: 1;
}

.presetOptionMeta {
	font-size: 0.74rem;
	color: var(--color-text-maxcontrast);
}

button[type='button'].presetDeleteBtn {
	width: 26px;
	height: 26px;
	min-height: 26px;
	padding: 0;
	margin: 0;
	border: none;
	border-radius: 4px;
	background: transparent;
	color: var(--color-error-text);
	display: inline-flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
	flex-shrink: 0;
}

button[type='button'].presetDeleteBtn:hover {
	background: var(--color-background-dark);
}

.hint {
	font-size: 0.82rem;
	color: var(--color-text-maxcontrast);
	flex: 1;
	min-width: 200px;
}

.empty {
	padding: 16px;
	text-align: center;
	border: 1px dashed var(--color-border);
	border-radius: 8px;
	color: var(--color-text-maxcontrast);
	font-size: 0.86rem;
}
</style>

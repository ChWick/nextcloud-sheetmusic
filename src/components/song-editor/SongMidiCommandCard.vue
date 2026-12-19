<script setup lang="ts">
import { computed, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import ChevronDownIcon from 'vue-material-design-icons/ChevronDown.vue'
import ChevronUpIcon from 'vue-material-design-icons/ChevronUp.vue'
import ContentSaveOutlineIcon from 'vue-material-design-icons/ContentSaveOutline.vue'
import DeleteOutlineIcon from 'vue-material-design-icons/DeleteOutline.vue'
import MidiPortIcon from 'vue-material-design-icons/MidiPort.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import type { MidiCommand, SongFile, Voice } from '../../types/song'
import { getFileName } from '../../utils/file'
import {
	formatMidiCommandSummary,
	formatMidiCommandTriggerLabel,
	formatMidiNoteName,
	getMidiCcName,
} from '../../utils/web-midi'

interface SelectOption<T> {
	value: T
	label: string
}

const props = withDefaults(defineProps<{
	command: MidiCommand
	index: number
	expanded: boolean
	isMidiSupported: boolean
	isLearning: boolean
	isTested: boolean
	isPresetSaved?: boolean
	presetMode?: boolean
	voices?: Voice[]
	files?: SongFile[]
}>(), {
	isPresetSaved: false,
	presetMode: false,
	voices: () => [],
	files: () => [],
})

const emit = defineEmits<{
	update: [patch: Partial<MidiCommand>]
	remove: []
	toggleExpand: []
	toggleLearn: []
	testSend: []
	savePreset: []
}>()

const isAdvancedOpen = ref(false)

const triggerOptions = computed<Array<SelectOption<MidiCommand['trigger']>>>(() => [
	{ value: 'on_load', label: t('sheetmusic', 'On Song Load') },
	{ value: 'on_page', label: t('sheetmusic', 'On Page Turn') },
	{ value: 'manual', label: t('sheetmusic', 'Manual Button') },
])

const typeOptions = computed<Array<SelectOption<MidiCommand['type']>>>(() => [
	{ value: 'pc', label: t('sheetmusic', 'Program Change (PC)') },
	{ value: 'cc', label: t('sheetmusic', 'Control Change (CC)') },
	{ value: 'note', label: t('sheetmusic', 'Note On') },
	{ value: 'raw', label: t('sheetmusic', 'Raw Hex') },
])

const voiceOptions = computed<Array<SelectOption<number | null>>>(() => [
	{ value: null, label: t('sheetmusic', 'Global (All Voices)') },
	...props.voices.map((v) => ({ value: v.id, label: v.name })),
])

const fileOptions = computed<Array<SelectOption<number | null>>>(() => [
	{ value: null, label: t('sheetmusic', 'Any Score File') },
	...props.files.map((f) => ({ value: Number(f.id), label: getFileName(f.path) })),
])

function findOption<T>(options: Array<SelectOption<T>>, value: T): SelectOption<T> {
	return options.find((opt) => opt.value === value) ?? options[0]
}

const data1FieldLabel = computed(() => {
	const cmd = props.command
	if (cmd.type === 'pc') return t('sheetmusic', 'Program')
	if (cmd.type === 'cc') {
		const ccName = getMidiCcName(cmd.data1)
		return ccName ? `${t('sheetmusic', 'CC #')} (${ccName})` : t('sheetmusic', 'CC #')
	}
	const noteName = formatMidiNoteName(cmd.data1)
	return noteName ? `${t('sheetmusic', 'Note')} (${noteName})` : t('sheetmusic', 'Note')
})

const advancedBadge = computed(() => {
	const cmd = props.command
	const parts: string[] = []
	if (
		cmd.type === 'pc'
		&& ((cmd.bankMsb !== undefined && cmd.bankMsb !== null) || (cmd.bankLsb !== undefined && cmd.bankLsb !== null))
	) {
		parts.push(`Bank ${cmd.bankMsb ?? 0}/${cmd.bankLsb ?? 0}`)
	}
	if (!props.presetMode && cmd.voiceId) {
		const v = props.voices.find((voice) => voice.id === cmd.voiceId)
		if (v) parts.push(v.name)
	}
	if (!props.presetMode && cmd.fileId) {
		const f = props.files.find((file) => Number(file.id) === Number(cmd.fileId))
		if (f) parts.push(getFileName(f.path))
	}
	return parts.join(' · ')
})

const hasAdvancedOptions = computed(
	() => props.command.type === 'pc' || (!props.presetMode && (props.voices.length > 0 || props.files.length > 0)),
)
</script>

<template>
	<div :class="$style.card" :data-test="`midi-command-row-${index}`">
		<div :class="$style.summaryRow">
			<button
				type="button"
				:class="$style.summaryMain"
				:aria-expanded="expanded"
				:data-test="`midi-command-toggle-${index}`"
				@click="emit('toggleExpand')">
				<span :class="$style.summaryTitle">
					{{ command.label || t('sheetmusic', 'Untitled MIDI Command') }}
				</span>
				<span :class="$style.summaryMeta">
					{{ formatMidiCommandSummary(command) }}<template v-if="!presetMode"> · {{ formatMidiCommandTriggerLabel(command) }}</template>
				</span>
			</button>
			<div :class="$style.summaryActions">
				<NcButton
					v-if="isMidiSupported"
					type="button"
					size="small"
					variant="tertiary"
					:class="[$style.testBtn, isTested && $style.testBtnSent]"
					:title="t('sheetmusic', 'Send test MIDI message now')"
					:data-test="`midi-command-test-${index}`"
					@click="emit('testSend')">
					<template #icon>
						<CheckIcon v-if="isTested" :size="16" :class="$style.sentIcon" />
						<PlayIcon v-else :size="16" />
					</template>
					{{ isTested ? t('sheetmusic', 'Sent') : t('sheetmusic', 'Test') }}
				</NcButton>
				<button
					type="button"
					:class="$style.iconBtn"
					:title="expanded ? t('sheetmusic', 'Collapse') : t('sheetmusic', 'Edit command')"
					:aria-label="expanded ? t('sheetmusic', 'Collapse') : t('sheetmusic', 'Edit command')"
					@click="emit('toggleExpand')">
					<ChevronUpIcon v-if="expanded" :size="18" />
					<ChevronDownIcon v-else :size="18" />
				</button>
				<button
					type="button"
					:class="$style.deleteBtn"
					:title="t('sheetmusic', 'Remove MIDI command')"
					:aria-label="t('sheetmusic', 'Remove MIDI command')"
					:data-test="`midi-command-delete-${index}`"
					@click="emit('remove')">
					<DeleteOutlineIcon :size="18" />
				</button>
			</div>
		</div>

		<div v-if="expanded" :class="$style.editBody">
			<div :class="$style.learnBar">
				<NcButton
					v-if="isMidiSupported"
					type="button"
					size="small"
					:variant="isLearning ? 'primary' : 'secondary'"
					:data-test="`midi-command-learn-${index}`"
					@click="emit('toggleLearn')">
					<template #icon><MidiPortIcon :size="16" /></template>
					{{ isLearning ? t('sheetmusic', 'Listening… press patch on device') : t('sheetmusic', 'Learn from MIDI') }}
				</NcButton>
				<NcButton
					v-if="!presetMode"
					type="button"
					size="small"
					:variant="isPresetSaved ? 'primary' : 'tertiary'"
					:data-test="`midi-command-save-preset-${index}`"
					@click="emit('savePreset')">
					<template #icon><ContentSaveOutlineIcon :size="16" /></template>
					{{ isPresetSaved ? t('sheetmusic', 'Saved as Preset') : t('sheetmusic', 'Save as Preset') }}
				</NcButton>
				<span v-if="isMidiSupported" :class="$style.learnHint">
					{{ t('sheetmusic', 'Captures Program Change (+ Bank MSB/LSB), CC, or Note directly from your hardware.') }}
				</span>
			</div>

			<div :class="$style.row">
				<label :class="[$style.fieldLabel, $style.fieldFlex]">
					<span>{{ t('sheetmusic', 'Label') }}</span>
					<input
						:value="command.label"
						type="text"
						:placeholder="t('sheetmusic', 'e.g. Rhodes Patch')"
						:class="$style.textInput"
						:data-test="`midi-command-label-${index}`"
						@input="emit('update', { label: ($event.target as HTMLInputElement).value })">
				</label>
				<div v-if="!presetMode" :class="$style.selectField" :data-test="`midi-command-trigger-${index}`">
					<NcSelect
						:model-value="findOption(triggerOptions, command.trigger)"
						:options="triggerOptions"
						label="label"
						:clearable="false"
						:input-label="t('sheetmusic', 'Trigger')"
						:class="$style.ncSelect"
						@update:model-value="$event && emit('update', { trigger: $event.value })" />
				</div>
				<label v-if="!presetMode && command.trigger === 'on_page'" :class="$style.fieldLabel">
					<span>{{ t('sheetmusic', 'Page #') }}</span>
					<input
						:value="command.pageNum ?? ''"
						type="number"
						min="1"
						:placeholder="t('sheetmusic', 'Any')"
						:title="t('sheetmusic', 'Leave blank to send on every page turn, or enter a specific page number')"
						:class="$style.numInput"
						:data-test="`midi-command-page-${index}`"
						@input="emit('update', { pageNum: ($event.target as HTMLInputElement).value === '' ? null : Math.max(1, Number(($event.target as HTMLInputElement).value) || 1) })">
				</label>
			</div>

			<div :class="$style.row">
				<div :class="$style.selectField" :data-test="`midi-command-type-${index}`">
					<NcSelect
						:model-value="findOption(typeOptions, command.type)"
						:options="typeOptions"
						label="label"
						:clearable="false"
						:input-label="t('sheetmusic', 'Type')"
						:class="$style.ncSelect"
						@update:model-value="$event && emit('update', { type: $event.value })" />
				</div>

				<template v-if="command.type !== 'raw'">
					<label :class="$style.fieldLabel">
						<span>{{ t('sheetmusic', 'Ch (1–16)') }}</span>
						<input
							:value="command.channel"
							type="number"
							min="1"
							max="16"
							:class="$style.numInput"
							:data-test="`midi-command-channel-${index}`"
							@input="emit('update', { channel: Number(($event.target as HTMLInputElement).value) || 1 })">
					</label>
					<label :class="$style.fieldLabel">
						<span>{{ data1FieldLabel }}</span>
						<input
							:value="command.data1"
							type="number"
							min="0"
							max="127"
							:class="$style.numInput"
							:data-test="`midi-command-data1-${index}`"
							@input="emit('update', { data1: Number(($event.target as HTMLInputElement).value) || 0 })">
					</label>
					<label v-if="command.type !== 'pc'" :class="$style.fieldLabel">
						<span>{{ command.type === 'cc' ? t('sheetmusic', 'Value') : t('sheetmusic', 'Velocity') }}</span>
						<input
							:value="command.data2 ?? 127"
							type="number"
							min="0"
							max="127"
							:class="$style.numInput"
							:data-test="`midi-command-data2-${index}`"
							@input="emit('update', { data2: Number(($event.target as HTMLInputElement).value) || 0 })">
					</label>
				</template>
				<label v-else :class="[$style.fieldLabel, $style.fieldFlex]">
					<span>{{ t('sheetmusic', 'Hex Bytes') }}</span>
					<input
						:value="command.rawHex ?? ''"
						type="text"
						placeholder="C0 05"
						:class="$style.textInput"
						:data-test="`midi-command-raw-${index}`"
						@input="emit('update', { rawHex: ($event.target as HTMLInputElement).value })">
				</label>
			</div>

			<div v-if="hasAdvancedOptions" :class="$style.advancedSection">
				<button
					type="button"
					:class="$style.advancedToggle"
					:aria-expanded="isAdvancedOpen"
					:data-test="`midi-command-advanced-${index}`"
					@click="isAdvancedOpen = !isAdvancedOpen">
					<ChevronUpIcon v-if="isAdvancedOpen" :size="16" />
					<ChevronDownIcon v-else :size="16" />
					<span>{{ presetMode ? t('sheetmusic', 'Bank Select') : t('sheetmusic', 'Bank & Scope') }}</span>
					<span v-if="advancedBadge" :class="$style.advancedBadge">
						{{ advancedBadge }}
					</span>
				</button>

				<div v-if="isAdvancedOpen" :class="$style.row">
					<template v-if="command.type === 'pc'">
						<label :class="$style.fieldLabel">
							<span>{{ t('sheetmusic', 'Bank MSB') }}</span>
							<input
								:value="command.bankMsb ?? ''"
								type="number"
								min="0"
								max="127"
								placeholder="—"
								:class="$style.numInput"
								:data-test="`midi-command-msb-${index}`"
								@input="emit('update', { bankMsb: ($event.target as HTMLInputElement).value === '' ? undefined : Number(($event.target as HTMLInputElement).value) })">
						</label>
						<label :class="$style.fieldLabel">
							<span>{{ t('sheetmusic', 'Bank LSB') }}</span>
							<input
								:value="command.bankLsb ?? ''"
								type="number"
								min="0"
								max="127"
								placeholder="—"
								:class="$style.numInput"
								:data-test="`midi-command-lsb-${index}`"
								@input="emit('update', { bankLsb: ($event.target as HTMLInputElement).value === '' ? undefined : Number(($event.target as HTMLInputElement).value) })">
						</label>
					</template>
					<div v-if="!presetMode && voices.length > 0" :class="[$style.selectField, $style.fieldFlex]">
						<NcSelect
							:model-value="findOption(voiceOptions, command.voiceId ?? null)"
							:options="voiceOptions"
							label="label"
							:clearable="false"
							:input-label="t('sheetmusic', 'Scope: Voice')"
							:class="$style.ncSelect"
							@update:model-value="$event && emit('update', { voiceId: $event.value })" />
					</div>
					<div v-if="!presetMode && files.length > 0" :class="[$style.selectField, $style.fieldFlex]">
						<NcSelect
							:model-value="findOption(fileOptions, command.fileId ?? null)"
							:options="fileOptions"
							label="label"
							:clearable="false"
							:input-label="t('sheetmusic', 'Scope: File')"
							:class="$style.ncSelect"
							@update:model-value="$event && emit('update', { fileId: $event.value })" />
					</div>
				</div>
			</div>
		</div>
	</div>
</template>

<style module>
.card {
	padding: 10px 12px;
	border: 1px solid var(--color-border);
	border-radius: 8px;
	background: var(--color-background-hover);
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.summaryRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

button[type='button'].summaryMain {
	flex: 1;
	min-width: 0;
	margin: 0;
	padding: 2px 4px;
	border: none;
	background: transparent;
	text-align: left;
	display: flex;
	flex-direction: column;
	gap: 2px;
	cursor: pointer;
	color: var(--color-main-text);
}

.summaryTitle {
	font-weight: 600;
	font-size: 0.88rem;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.summaryMeta {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
}

.summaryActions {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	flex-shrink: 0;
}

.editBody {
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding-top: 8px;
	border-top: 1px solid var(--color-border);
}

.learnBar {
	display: flex;
	align-items: center;
	gap: 10px;
	flex-wrap: wrap;
}

.learnHint {
	font-size: 0.76rem;
	color: var(--color-text-maxcontrast);
	flex: 1;
	min-width: 180px;
}

.row {
	display: flex;
	align-items: flex-end;
	gap: 8px;
	flex-wrap: wrap;
}

.fieldLabel {
	display: flex;
	flex-direction: column;
	gap: 4px;
	margin: 0;
	min-width: 0;
	font-size: 0.78rem;
	line-height: 1.2;
	color: var(--color-text-maxcontrast);
}

.fieldFlex {
	flex: 1 1 180px;
	min-width: 0;
}

.selectField {
	flex: 1 1 200px;
	min-width: 180px;
	max-width: 100%;
}

.ncSelect {
	width: 100%;
	min-width: 0;
	max-width: 100%;
	margin: 0;
}

.ncSelect :deep(.input-field),
.ncSelect :deep(.input-field__main-wrapper),
.ncSelect :deep(.vs__dropdown-toggle) {
	margin: 0;
	min-width: 0;
	max-width: 100%;
	width: 100%;
	box-sizing: border-box;
}

.ncSelect :deep(.vs__selected),
.ncSelect :deep(.vs__search) {
	color: var(--color-main-text);
}

.ncSelect :deep(.vs__open-indicator) {
	fill: var(--color-main-text);
}

input.textInput,
input.numInput {
	height: 44px;
	min-height: 44px;
	margin: 0;
	box-sizing: border-box;
	border: 1px solid var(--color-border-dark, var(--color-border));
	border-radius: var(--border-radius-large, 10px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.88rem;
}

input.textInput {
	width: 100%;
	padding: 0 10px;
}

input.numInput {
	width: 82px;
	padding: 0 8px;
}

.advancedSection {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

button[type='button'].advancedToggle {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	align-self: flex-start;
	margin: 0;
	padding: 4px 6px;
	min-height: 28px;
	border: none;
	border-radius: 6px;
	background: transparent;
	color: var(--color-text-maxcontrast);
	font-size: 0.8rem;
	font-weight: 500;
	cursor: pointer;
}

button[type='button'].advancedToggle:hover {
	background: var(--color-background-dark);
	color: var(--color-main-text);
}

.advancedBadge {
	padding: 1px 6px;
	border-radius: 999px;
	background: var(--color-main-background);
	border: 1px solid var(--color-border);
	font-size: 0.72rem;
	color: var(--color-main-text);
}

button[type='button'].iconBtn,
button[type='button'].deleteBtn {
	width: 34px;
	height: 34px;
	min-height: 34px;
	flex-shrink: 0;
	margin: 0;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
}

button[type='button'].deleteBtn {
	color: var(--color-error-text);
}

.testBtn {
	min-width: 74px;
	transition: background-color 180ms ease, color 180ms ease, border-color 180ms ease;
}

.testBtnSent {
	background-color: var(--color-success) !important;
	color: var(--color-success-text) !important;
	border: 1px solid var(--color-element-success) !important;
	animation: midiSendPulse 520ms cubic-bezier(0.22, 1, 0.36, 1);
}

.sentIcon {
	animation: midiCheckPop 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes midiSendPulse {
	0% {
		transform: scale(0.96);
		box-shadow: 0 0 0 0 var(--color-element-success);
	}

	45% {
		transform: scale(1.04);
		box-shadow: 0 0 0 6px transparent;
	}

	100% {
		transform: scale(1);
		box-shadow: 0 0 0 0 transparent;
	}
}

@keyframes midiCheckPop {
	0% {
		transform: scale(0.5);
		opacity: 0;
	}

	100% {
		transform: scale(1);
		opacity: 1;
	}
}

@media (prefers-reduced-motion: reduce) {
	.testBtnSent,
	.sentIcon {
		animation: none;
	}
}
</style>

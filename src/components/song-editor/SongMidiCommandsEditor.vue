<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import DeleteOutlineIcon from 'vue-material-design-icons/DeleteOutline.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import type { MidiCommand, SongFile, Voice } from '../../types/song'
import { getFileName } from '../../utils/file'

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

function addCommand() {
	const next: MidiCommand = {
		id: `midi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
		label: '',
		type: 'pc',
		channel: 1,
		data1: 0,
		data2: 127,
		trigger: 'on_load',
		voiceId: null,
		fileId: null,
	}
	emit('update:modelValue', [...props.modelValue, next])
}

function updateCommand(index: number, patch: Partial<MidiCommand>) {
	const next = props.modelValue.map((cmd, idx) => (idx === index ? { ...cmd, ...patch } : cmd))
	emit('update:modelValue', next)
}

function removeCommand(index: number) {
	emit('update:modelValue', props.modelValue.filter((_, idx) => idx !== index))
}
</script>

<template>
	<div :class="$style.midiEditor" data-test="song-midi-commands-editor">
		<div :class="$style.headerRow">
			<span :class="$style.hint">
				{{ t('sheetmusic', 'Send Program Change, CC, or SysEx/Raw bytes to hardware MIDI devices when loading a song, turning pages, or manually from ScorePlayer.') }}
			</span>
			<NcButton
				type="button"
				size="small"
				variant="secondary"
				data-test="add-midi-command-btn"
				@click="addCommand">
				<template #icon><PlusIcon :size="16" /></template>
				{{ t('sheetmusic', 'Add MIDI Command') }}
			</NcButton>
		</div>

		<div v-if="modelValue.length === 0" :class="$style.empty">
			{{ t('sheetmusic', 'No hardware MIDI commands configured.') }}
		</div>

		<div v-for="(cmd, idx) in modelValue" :key="cmd.id" :class="$style.card" :data-test="`midi-command-row-${idx}`">
			<div :class="$style.row">
				<input
					:value="cmd.label"
					type="text"
					:placeholder="t('sheetmusic', 'Label (e.g. Rhodes Patch)')"
					:class="$style.inputFlex"
					@input="updateCommand(idx, { label: ($event.target as HTMLInputElement).value })">
				<select
					:value="cmd.trigger"
					:class="$style.select"
					:aria-label="t('sheetmusic', 'Trigger')"
					:data-test="`midi-command-trigger-${idx}`"
					@change="updateCommand(idx, { trigger: ($event.target as HTMLSelectElement).value as MidiCommand['trigger'] })">
					<option value="on_load">{{ t('sheetmusic', 'On Song Load') }}</option>
					<option value="on_page">{{ t('sheetmusic', 'On Page Turn') }}</option>
					<option value="manual">{{ t('sheetmusic', 'Manual Button') }}</option>
				</select>
				<label v-if="cmd.trigger === 'on_page'" :class="$style.fieldLabel">
					<span>{{ t('sheetmusic', 'Page #') }}</span>
					<input
						:value="cmd.pageNum ?? ''"
						type="number"
						min="1"
						:placeholder="t('sheetmusic', 'Any')"
						:title="t('sheetmusic', 'Leave blank to send on every page turn, or enter a specific page number')"
						:class="$style.numInput"
						:data-test="`midi-command-page-${idx}`"
						@input="updateCommand(idx, { pageNum: ($event.target as HTMLInputElement).value === '' ? null : Math.max(1, Number(($event.target as HTMLInputElement).value) || 1) })">
				</label>
				<button
					type="button"
					:class="$style.deleteBtn"
					:title="t('sheetmusic', 'Remove MIDI command')"
					@click="removeCommand(idx)">
					<DeleteOutlineIcon :size="18" />
				</button>
			</div>

			<div :class="$style.row">
				<label :class="$style.fieldLabel">
					<span>{{ t('sheetmusic', 'Type') }}</span>
					<select
						:value="cmd.type"
						:class="$style.select"
						@change="updateCommand(idx, { type: ($event.target as HTMLSelectElement).value as MidiCommand['type'] })">
						<option value="pc">Program Change (PC)</option>
						<option value="cc">Control Change (CC)</option>
						<option value="note">Note On</option>
						<option value="raw">Raw Hex</option>
					</select>
				</label>

				<template v-if="cmd.type !== 'raw'">
					<label :class="$style.fieldLabel">
						<span>{{ t('sheetmusic', 'Ch (1–16)') }}</span>
						<input
							:value="cmd.channel"
							type="number"
							min="1"
							max="16"
							:class="$style.numInput"
							@input="updateCommand(idx, { channel: Number(($event.target as HTMLInputElement).value) || 1 })">
					</label>
					<label :class="$style.fieldLabel">
						<span>{{ cmd.type === 'pc' ? t('sheetmusic', 'Program') : (cmd.type === 'cc' ? t('sheetmusic', 'CC #') : t('sheetmusic', 'Note')) }}</span>
						<input
							:value="cmd.data1"
							type="number"
							min="0"
							max="127"
							:class="$style.numInput"
							@input="updateCommand(idx, { data1: Number(($event.target as HTMLInputElement).value) || 0 })">
					</label>
					<label v-if="cmd.type !== 'pc'" :class="$style.fieldLabel">
						<span>{{ cmd.type === 'cc' ? t('sheetmusic', 'Value') : t('sheetmusic', 'Velocity') }}</span>
						<input
							:value="cmd.data2 ?? 127"
							type="number"
							min="0"
							max="127"
							:class="$style.numInput"
							@input="updateCommand(idx, { data2: Number(($event.target as HTMLInputElement).value) || 0 })">
					</label>
					<template v-else>
						<label :class="$style.fieldLabel">
							<span>{{ t('sheetmusic', 'MSB') }}</span>
							<input
								:value="cmd.bankMsb ?? ''"
								type="number"
								min="0"
								max="127"
								placeholder="—"
								:class="$style.numInput"
								@input="updateCommand(idx, { bankMsb: ($event.target as HTMLInputElement).value === '' ? undefined : Number(($event.target as HTMLInputElement).value) })">
						</label>
						<label :class="$style.fieldLabel">
							<span>{{ t('sheetmusic', 'LSB') }}</span>
							<input
								:value="cmd.bankLsb ?? ''"
								type="number"
								min="0"
								max="127"
								placeholder="—"
								:class="$style.numInput"
								@input="updateCommand(idx, { bankLsb: ($event.target as HTMLInputElement).value === '' ? undefined : Number(($event.target as HTMLInputElement).value) })">
						</label>
					</template>
				</template>
				<label v-else :class="[$style.fieldLabel, $style.inputFlex]">
					<span>{{ t('sheetmusic', 'Hex Bytes') }}</span>
					<input
						:value="cmd.rawHex ?? ''"
						type="text"
						placeholder="C0 05"
						:class="$style.inputFlex"
						@input="updateCommand(idx, { rawHex: ($event.target as HTMLInputElement).value })">
				</label>
			</div>

			<div v-if="voices.length > 0 || files.length > 0" :class="$style.row">
				<label v-if="voices.length > 0" :class="[$style.fieldLabel, $style.inputFlex]">
					<span>{{ t('sheetmusic', 'Scope: Voice') }}</span>
					<select
						:value="cmd.voiceId ?? ''"
						:class="$style.select"
						@change="updateCommand(idx, { voiceId: ($event.target as HTMLSelectElement).value ? Number(($event.target as HTMLSelectElement).value) : null })">
						<option value="">{{ t('sheetmusic', 'Global (All Voices)') }}</option>
						<option v-for="v in voices" :key="v.id" :value="v.id">{{ v.name }}</option>
					</select>
				</label>
				<label v-if="files.length > 0" :class="[$style.fieldLabel, $style.inputFlex]">
					<span>{{ t('sheetmusic', 'Scope: File') }}</span>
					<select
						:value="cmd.fileId ?? ''"
						:class="$style.select"
						@change="updateCommand(idx, { fileId: ($event.target as HTMLSelectElement).value ? Number(($event.target as HTMLSelectElement).value) : null })">
						<option value="">{{ t('sheetmusic', 'Any Score File') }}</option>
						<option v-for="f in files" :key="f.id" :value="f.id">{{ getFileName(f.path) }}</option>
					</select>
				</label>
			</div>
		</div>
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
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	flex-wrap: wrap;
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

.card {
	padding: 10px;
	border: 1px solid var(--color-border);
	border-radius: 8px;
	background: var(--color-background-hover);
	display: flex;
	flex-direction: column;
	gap: 8px;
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
	gap: 3px;
	font-size: 0.74rem;
	color: var(--color-text-maxcontrast);
}

.inputFlex {
	flex: 1;
	min-width: 120px;
	height: 32px;
	padding: 0 8px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.86rem;
}

.select {
	height: 32px;
	padding: 0 8px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.84rem;
}

.numInput {
	width: 68px;
	height: 32px;
	padding: 0 6px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.86rem;
}

button[type='button'].deleteBtn {
	width: 32px;
	height: 32px;
	min-height: 32px;
	margin: 0;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-error-text);
	cursor: pointer;
}
</style>

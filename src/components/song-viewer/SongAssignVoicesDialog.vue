<script setup lang="ts">
import { ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import type { SongFile, Voice } from '../../types/song'
import { getFileName } from '../../utils/file'

defineProps<{
	file: SongFile | null
	voices: Voice[]
	isSaving?: boolean
}>()

const emit = defineEmits<{
	close: []
	clearVoices: [file: SongFile]
	toggleVoice: [file: SongFile, voiceId: number]
	createAndAssignVoice: [file: SongFile, name: string]
}>()

const newVoiceName = ref('')

function handleCreate(file: SongFile) {
	const name = newVoiceName.value.trim()
	if (!name) return
	emit('createAndAssignVoice', file, name)
	newVoiceName.value = ''
}
</script>

<template>
	<NcDialog
		v-if="file"
		:name="t('sheetmusic', 'Assign voices')"
		size="normal"
		data-test="assign-voices-dialog"
		@closing="emit('close')"
		@close="emit('close')">
		<div :class="$style.voiceDialogBody">
			<p :class="$style.voiceDialogFileName">{{ getFileName(file.path) }}</p>

			<NcCheckboxRadioSwitch
				type="checkbox"
				:model-value="!file.voiceIds?.length"
				:disabled="isSaving"
				data-test="assign-voice-global"
				@update:model-value="emit('clearVoices', file)">
				{{ t('sheetmusic', 'Global (All Voices)') }}
			</NcCheckboxRadioSwitch>

			<div :class="$style.voiceCheckboxList">
				<NcCheckboxRadioSwitch
					v-for="v in voices"
					:key="v.id"
					type="checkbox"
					:model-value="(file.voiceIds ?? []).includes(v.id)"
					:disabled="isSaving"
					:data-test="`assign-voice-${v.id}`"
					@update:model-value="emit('toggleVoice', file, v.id)">
					{{ v.name }}
				</NcCheckboxRadioSwitch>
			</div>

			<div :class="$style.newVoiceRow">
				<input
					v-model="newVoiceName"
					type="text"
					:placeholder="t('sheetmusic', 'New voice (e.g. Alto)…')"
					:class="$style.smallInput"
					:disabled="isSaving"
					data-test="assign-voice-new-input"
					@keydown.enter.prevent="handleCreate(file)">
				<NcButton
					size="small"
					variant="secondary"
					:disabled="!newVoiceName.trim() || isSaving"
					data-test="assign-voice-new-add"
					@click="handleCreate(file)">
					<template #icon><PlusIcon :size="16" /></template>
					{{ t('sheetmusic', 'Add') }}
				</NcButton>
			</div>
		</div>
		<template #actions>
			<NcButton variant="primary" data-test="assign-voice-done" @click="emit('close')">
				{{ t('sheetmusic', 'Done') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style module>
.voiceDialogBody {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 8px 4px;
}

.voiceDialogFileName {
	margin: 0;
	font-weight: 600;
	color: var(--color-text-light);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.voiceCheckboxList {
	display: flex;
	flex-direction: column;
	gap: 6px;
	max-height: 260px;
	overflow-y: auto;
	padding: 4px 0;
}

.newVoiceRow {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-top: 4px;
}

.smallInput {
	flex: 1;
	min-width: 0;
	padding: 6px 10px;
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.9rem;
}
</style>

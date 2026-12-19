<!--
  SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import MidiPortIcon from 'vue-material-design-icons/MidiPort.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import { apiPost } from '../../api/client'
import { useWebMidi } from '../../composables/useWebMidi'
import type { LibraryData, MidiCommand, Song, SongFile, Voice } from '../../types/song'
import { describeRequestFailure } from '../../utils/api'
import { formatMidiCommandTriggerLabel } from '../../utils/web-midi'
import SongMidiCommandsEditor from '../song-editor/SongMidiCommandsEditor.vue'

const props = withDefaults(defineProps<{
	song: Song
	libraryId: number
	voices?: Voice[]
	files?: SongFile[]
	canWrite?: boolean
}>(), {
	voices: () => [],
	files: () => [],
	canWrite: false,
})

const emit = defineEmits<{
	updated: [data: LibraryData]
}>()

const webMidi = useWebMidi()
const isEditing = ref(false)
const isSaving = ref(false)
const errorText = ref('')
const draftCommands = ref<MidiCommand[]>([])

watch(() => props.song.id, () => {
	isEditing.value = false
	errorText.value = ''
})

function startEditing() {
	draftCommands.value = (props.song.midiCommands ?? []).map((cmd) => ({ ...cmd }))
	errorText.value = ''
	isEditing.value = true
}

function cancelEditing() {
	isEditing.value = false
	errorText.value = ''
}

function buildSongSavePayload(nextCommands: MidiCommand[]) {
	const s = props.song
	const bookNumbers: Record<string, string> = {}
	for (const b of s.books ?? []) {
		if (b.songNumber) {
			bookNumbers[String(b.id)] = b.songNumber
		}
	}
	return {
		libraryId: props.libraryId,
		title: s.title,
		composerIds: (s.composers ?? []).map((c) => c.id),
		bookIds: (s.books ?? []).map((b) => b.id),
		collectionIds: (s.collections ?? []).map((c) => c.id),
		artistIds: (s.artists ?? []).map((a) => a.id),
		genreIds: (s.genres ?? []).map((g) => g.id),
		keyIds: (s.keys ?? []).map((k) => k.id),
		customGroupIds: (s.customGroups ?? []).map((g) => g.id),
		yearIds: (s.years ?? []).map((y) => y.id),
		signatureIds: (s.signatures ?? []).map((sig) => sig.id),
		sourceTypeIds: (s.sourceTypes ?? []).map((st) => st.id),
		instrumentIds: (s.voices ?? []).map((v) => v.id),
		arrangerIds: (s.arrangers ?? []).map((a) => a.id),
		stars: s.stars ?? null,
		difficulty: s.difficulty ?? null,
		duration: s.duration ?? null,
		keywords: s.keywords ?? '',
		custom: s.custom ?? '',
		custom2: s.custom2 ?? '',
		sortTitle: s.sortTitle ?? '',
		opus: s.opus ?? '',
		catalogNumber: s.catalogNumber ?? '',
		songNumber: s.songNumber ?? '',
		bookNumbers,
		publisher: s.publisher ?? '',
		proId: s.proId ?? '',
		medleyContents: s.medleyContents ?? '',
		notes: (s.notes ?? []).map((n) => ({ id: n.id, note: n.note, title: n.title ?? '' })),
		bookmarks: s.bookmarks ?? [],
		audioFiles: s.audioFiles ?? [],
		referenceAudioLinks: s.referenceAudioLinks ?? [],
		externalIds: s.externalIds ?? {},
		midiCommands: nextCommands,
	}
}

async function saveCommands() {
	isSaving.value = true
	errorText.value = ''
	try {
		const res = await apiPost('/api/songs/{id}', buildSongSavePayload(draftCommands.value), {
			pathParams: { id: props.song.id },
		})
		const data = res.data?.ocs?.data as LibraryData | undefined
		if (data) {
			emit('updated', data)
		}
		isEditing.value = false
	} catch (err) {
		errorText.value = describeRequestFailure(err, t('sheetmusic', 'Failed to save MIDI commands'))
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<div
		v-if="(song.midiCommands?.length ?? 0) > 0 || canWrite"
		:class="$style.card"
		data-test="hub-midi-card">
		<div :class="$style.header">
			<span :class="$style.title">
				<MidiPortIcon :size="18" />
				{{ t('sheetmusic', 'Hardware MIDI Commands') }}
			</span>
			<button
				v-if="canWrite && !isEditing"
				type="button"
				:class="$style.editLinkBtn"
				data-test="song-hub-midi-edit-button"
				@click="startEditing">
				<PencilIcon :size="14" />
				{{ t('sheetmusic', 'Edit') }}
			</button>
		</div>

		<template v-if="isEditing">
			<SongMidiCommandsEditor
				:model-value="draftCommands"
				:voices="voices"
				:files="files"
				@update:model-value="draftCommands = $event" />
			<p v-if="errorText" :class="$style.error" role="alert">{{ errorText }}</p>
			<div :class="$style.actions">
				<NcButton
					type="button"
					size="small"
					variant="secondary"
					:disabled="isSaving"
					data-test="song-hub-midi-cancel-button"
					@click="cancelEditing">
					<template #icon><CloseIcon :size="16" /></template>
					{{ t('sheetmusic', 'Cancel') }}
				</NcButton>
				<NcButton
					type="button"
					size="small"
					variant="primary"
					:disabled="isSaving"
					data-test="song-hub-midi-save-button"
					@click="saveCommands">
					<template #icon><CheckIcon :size="16" /></template>
					{{ t('sheetmusic', 'Save') }}
				</NcButton>
			</div>
		</template>

		<div v-else-if="(song.midiCommands?.length ?? 0) > 0" :class="$style.midiList">
			<div v-for="cmd in song.midiCommands" :key="cmd.id" :class="$style.midiRow">
				<div>
					<strong>{{ cmd.label || cmd.type.toUpperCase() }}</strong>
					<span :class="$style.midiMeta"> · Ch{{ cmd.channel }} ({{ formatMidiCommandTriggerLabel(cmd) }})</span>
				</div>
				<NcButton size="small" variant="tertiary" @click="webMidi.connect().then(() => webMidi.sendCommand(cmd))">
					{{ t('sheetmusic', 'Send') }}
				</NcButton>
			</div>
		</div>

		<p v-else :class="$style.empty">
			{{ t('sheetmusic', 'No hardware MIDI commands configured yet.') }}
		</p>
	</div>
</template>

<style module>
.card {
	border: 1px solid var(--color-border);
	border-radius: 10px;
	background: var(--color-main-background);
	padding: 12px 14px;
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.title {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-weight: 600;
	font-size: 0.92rem;
	color: var(--color-main-text);
}

button[type='button'].editLinkBtn {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	margin: 0;
	padding: 4px 8px;
	min-height: 28px;
	border: none;
	border-radius: 6px;
	background: transparent;
	color: var(--color-primary-element);
	font-size: 0.82rem;
	font-weight: 500;
	cursor: pointer;
}

button[type='button'].editLinkBtn:hover {
	background: var(--color-background-hover);
}

.midiList {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.midiRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	padding: 6px 8px;
	border-radius: 6px;
	background: var(--color-background-hover);
	font-size: 0.86rem;
}

.midiMeta {
	color: var(--color-text-maxcontrast);
	font-size: 0.8rem;
}

.empty {
	margin: 0;
	font-size: 0.84rem;
	color: var(--color-text-maxcontrast);
}

.error {
	margin: 0;
	font-size: 0.84rem;
	color: var(--color-error-text);
}

.actions {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
}
</style>

<script setup lang="ts">
import type { LibraryData, Song, SongFile } from '../../types/song'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { computed, ref, watch } from 'vue'
import { ocsPost } from '../../api/ocs'
import { reassignSongFile } from '../../api/songFiles'
import { describeRequestFailure } from '../../utils/api'
import { getFileName } from '../../utils/file'
import { formatBooks } from '../../utils/song-formatter'
import { naturalCompare } from '../../utils/string'

interface SongOption {
	id: number
	label: string
	title: string
}

const props = withDefaults(defineProps<{
	file: SongFile | null
	currentSong: Song
	allSongs: Song[]
	libraryId: number
}>(), {
	file: null,
})

const emit = defineEmits<{
	close: []
	moved: [data: LibraryData]
}>()

const mode = ref<'existing' | 'new'>('new')
const selectedSongOption = ref<SongOption | null>(null)
const newSongTitle = ref('')
const groupWithCurrent = ref(true)
const isSubmitting = ref(false)

const otherSongOptions = computed<SongOption[]>(() =>
	props.allSongs
		.filter((s) => s.id !== props.currentSong.id)
		.map((s) => {
			const books = formatBooks(s, '')
			return {
				id: s.id,
				title: s.title,
				label: books ? `${s.title} (${books})` : s.title,
			}
		})
		.sort((a, b) => naturalCompare(a.label, b.label)),
)

const fileName = computed(() => (props.file ? getFileName(props.file.path) : ''))

watch(() => props.file, (next) => {
	if (!next) return
	const baseTitle = getFileName(next.path).replace(/\.[^.]+$/, '').trim()
	newSongTitle.value = baseTitle
	selectedSongOption.value = null
	groupWithCurrent.value = true
	mode.value = otherSongOptions.value.length > 0 ? 'existing' : 'new'
})

const canSubmit = computed(() => {
	if (!props.file || isSubmitting.value || props.libraryId <= 0) return false
	if (mode.value === 'existing') {
		return selectedSongOption.value !== null
	}
	return newSongTitle.value.trim().length > 0
})

function closeDialog() {
	if (isSubmitting.value) return
	emit('close')
}

async function confirmMove() {
	if (!props.file || !canSubmit.value) return
	isSubmitting.value = true
	try {
		if (mode.value === 'existing' && selectedSongOption.value) {
			const data = await reassignSongFile(props.libraryId, props.currentSong.id, props.file.id, {
				targetSongId: selectedSongOption.value.id,
			})
			showSuccess(
				t('sheetmusic', 'Moved "{file}" to "{song}".', {
					file: fileName.value,
					song: selectedSongOption.value.title,
				}, { escape: false }),
			)
			emit('moved', data)
			emit('close')
			return
		}

		const title = newSongTitle.value.trim()
		let data = await reassignSongFile(props.libraryId, props.currentSong.id, props.file.id, {
			newSongTitle: title,
		})
		if (groupWithCurrent.value && data.createdSongId) {
			try {
				data = (await ocsPost<LibraryData>(`/api/songs/${props.currentSong.id}/relations`, {
					libraryId: props.libraryId,
					relatedSongId: data.createdSongId,
				})) as LibraryData & { createdSongId?: number }
			} catch {
				// File move succeeded; grouping is best-effort
			}
		}
		showSuccess(
			t('sheetmusic', 'Moved "{file}" into new song "{song}".', {
				file: fileName.value,
				song: title,
			}, { escape: false }),
		)
		emit('moved', data)
		emit('close')
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to move file.')))
	} finally {
		isSubmitting.value = false
	}
}
</script>

<template>
	<NcDialog
		v-if="file"
		:name="t('sheetmusic', 'Move file to another song')"
		size="normal"
		data-test="song-move-file-dialog"
		@closing="closeDialog"
		@close="closeDialog">
		<div :class="$style.dialogBody">
			<p :class="$style.intro">
				{{ t('sheetmusic', 'Move "{file}" to an existing song or split it into a new song.', { file: fileName }, { escape: false }) }}
			</p>

			<div :class="$style.modeList" role="radiogroup">
				<div
					v-if="otherSongOptions.length > 0"
					:class="[$style.optionCard, mode === 'existing' && $style.optionCardSelected]"
					data-test="move-file-mode-existing"
					@click="mode = 'existing'">
					<NcCheckboxRadioSwitch
						v-model="mode"
						type="radio"
						name="move-file-mode"
						value="existing"
						:disabled="isSubmitting">
						<span :class="$style.optionTitle">{{ t('sheetmusic', 'Move to an existing song') }}</span>
					</NcCheckboxRadioSwitch>
					<div v-if="mode === 'existing'" :class="$style.optionBody" @click.stop>
						<NcSelect
							v-model="selectedSongOption"
							:options="otherSongOptions"
							:multiple="false"
							:clearable="true"
							:disabled="isSubmitting"
							:input-label="t('sheetmusic', 'Target song')"
							:placeholder="t('sheetmusic', 'Search by title or book number…')"
							label="label"
							track-by="id" />
					</div>
				</div>

				<div
					:class="[$style.optionCard, mode === 'new' && $style.optionCardSelected]"
					data-test="move-file-mode-new"
					@click="mode = 'new'">
					<NcCheckboxRadioSwitch
						v-model="mode"
						type="radio"
						name="move-file-mode"
						value="new"
						:disabled="isSubmitting">
						<span :class="$style.optionTitle">{{ t('sheetmusic', 'Split into a new song') }}</span>
					</NcCheckboxRadioSwitch>
					<div v-if="mode === 'new'" :class="$style.optionBody" @click.stop>
						<NcTextField
							v-model="newSongTitle"
							:label="t('sheetmusic', 'New song title')"
							:disabled="isSubmitting"
							data-test="move-file-new-title-input" />
						<NcCheckboxRadioSwitch
							v-model="groupWithCurrent"
							type="checkbox"
							:disabled="isSubmitting"
							data-test="move-file-group-with-current">
							{{ t('sheetmusic', 'Add new song to this song\'s group') }}
						</NcCheckboxRadioSwitch>
					</div>
				</div>
			</div>
		</div>

		<template #actions>
			<NcButton :disabled="isSubmitting" @click="closeDialog">
				{{ t('sheetmusic', 'Cancel') }}
			</NcButton>
			<NcButton
				variant="primary"
				:disabled="!canSubmit"
				data-test="confirm-move-file-btn"
				@click="confirmMove">
				{{ isSubmitting
					? t('sheetmusic', 'Moving…')
					: (mode === 'new' ? t('sheetmusic', 'Create song & move') : t('sheetmusic', 'Move file')) }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style module>
.dialogBody {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 4px 0 12px;
	min-height: 220px;
}

.intro {
	margin: 0;
	font-size: 0.9rem;
	color: var(--color-text-maxcontrast);
}

.modeList {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.optionCard {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 10px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-main-background);
	cursor: pointer;
	transition: border-color 0.15s ease, background-color 0.15s ease;
}

.optionCard:hover {
	border-color: var(--color-primary-element);
	background: var(--color-background-hover);
}

.optionCardSelected {
	border-color: var(--color-primary-element);
	background: var(--color-primary-element-light);
}

.optionTitle {
	font-size: 0.9rem;
	font-weight: 600;
	color: var(--color-main-text);
}

.optionBody {
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding-left: 26px;
}
</style>

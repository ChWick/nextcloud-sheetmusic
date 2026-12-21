<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { showError, showSuccess } from '@nextcloud/dialogs'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import PlaylistPlusIcon from 'vue-material-design-icons/PlaylistPlus.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import { addSetlistItem, createSetlist, fetchSetlists } from '../../api/setlists'
import type { Bookmark, Setlist, Song } from '../../types/song'
import { describeRequestFailure } from '../../utils/api'
import { naturalCompare } from '../../utils/string'

const props = withDefaults(defineProps<{
	open: boolean
	libraryId: number
	song?: Song | null
	songs?: Song[]
	bookmark?: Bookmark | null
}>(), {
	song: null,
	songs: () => [],
	bookmark: null,
})

const emit = defineEmits<{
	close: []
	added: [setlist: Setlist]
}>()

const setlists = ref<Setlist[]>([])
const selectedSetlist = ref<Setlist | null>(null)
const newSetlistName = ref('')
const isLoading = ref(false)
const isSaving = ref(false)
const errorMessage = ref('')

const sortedSetlists = computed(() =>
	[...setlists.value].sort((a, b) => naturalCompare(a.name, b.name)),
)

const resolvedSongs = computed<Song[]>(() => {
	if (props.songs && props.songs.length > 0) return props.songs
	return props.song ? [props.song] : []
})

const dialogSubtitle = computed(() => {
	if (resolvedSongs.value.length > 1) {
		return t('sheetmusic', '{count} selected songs', { count: resolvedSongs.value.length })
	}
	const single = resolvedSongs.value[0]
	if (!single) return ''
	if (props.bookmark) {
		return `${single.title} — ${props.bookmark.name}`
	}
	return single.title
})

async function loadSetlists() {
	if (props.libraryId <= 0) return
	isLoading.value = true
	errorMessage.value = ''
	try {
		setlists.value = await fetchSetlists(props.libraryId)
		if (selectedSetlist.value) {
			selectedSetlist.value = setlists.value.find((s) => s.id === selectedSetlist.value?.id) ?? null
		}
	} catch (err) {
		errorMessage.value = describeRequestFailure(err, t('sheetmusic', 'Failed to load setlists.'))
	} finally {
		isLoading.value = false
	}
}

watch(() => props.open, (isOpen) => {
	if (isOpen) {
		errorMessage.value = ''
		newSetlistName.value = ''
		void loadSetlists()
	}
}, { immediate: true })

async function handleCreateSetlist() {
	const name = newSetlistName.value.trim()
	if (!name || props.libraryId <= 0 || isSaving.value) return
	isSaving.value = true
	errorMessage.value = ''
	try {
		const created = await createSetlist(props.libraryId, name)
		setlists.value = [...setlists.value, created]
		selectedSetlist.value = created
		newSetlistName.value = ''
	} catch (err) {
		errorMessage.value = describeRequestFailure(err, t('sheetmusic', 'Failed to create setlist.'))
	} finally {
		isSaving.value = false
	}
}

async function handleAdd() {
	if (resolvedSongs.value.length === 0 || !selectedSetlist.value || props.libraryId <= 0 || isSaving.value) return
	isSaving.value = true
	errorMessage.value = ''
	try {
		const isSingle = resolvedSongs.value.length === 1
		for (const s of resolvedSongs.value) {
			await addSetlistItem(
				props.libraryId,
				selectedSetlist.value.id,
				s.id,
				isSingle ? (props.bookmark?.id ?? null) : null,
			)
		}
		showSuccess(
			!isSingle
				? t('sheetmusic', 'Added {count} songs to "{setlist}".', {
					count: resolvedSongs.value.length,
					setlist: selectedSetlist.value.name,
				})
				: props.bookmark
					? t('sheetmusic', 'Added "{bookmark}" to "{setlist}".', {
						bookmark: props.bookmark.name,
						setlist: selectedSetlist.value.name,
					})
					: t('sheetmusic', 'Added "{song}" to "{setlist}".', {
						song: resolvedSongs.value[0].title,
						setlist: selectedSetlist.value.name,
					}),
		)
		emit('added', selectedSetlist.value)
		emit('close')
	} catch (err) {
		const msg = describeRequestFailure(err, t('sheetmusic', 'Failed to add to setlist.'))
		errorMessage.value = msg
		showError(msg)
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<NcDialog
		v-if="open && resolvedSongs.length > 0"
		:name="t('sheetmusic', 'Add to setlist')"
		size="normal"
		data-test="add-to-setlist-dialog"
		@closing="emit('close')"
		@close="emit('close')">
		<div :class="$style.body">
			<p :class="$style.subtitle">{{ dialogSubtitle }}</p>

			<div v-if="isLoading" :class="$style.loadingRow">
				<NcLoadingIcon :size="20" />
				<span>{{ t('sheetmusic', 'Loading setlists…') }}</span>
			</div>

			<template v-else>
				<NcSelect
					v-model="selectedSetlist"
					:options="sortedSetlists"
					label="name"
					:searchable="true"
					:clearable="false"
					:input-label="t('sheetmusic', 'Setlist')"
					:placeholder="t('sheetmusic', 'Search or select a setlist…')"
					data-test="setlist-picker-select" />

				<div :class="$style.createRow">
					<NcTextField
						v-model="newSetlistName"
						:label="t('sheetmusic', 'Or create a new setlist')"
						:placeholder="t('sheetmusic', 'New setlist name…')"
						:disabled="isSaving"
						data-test="setlist-picker-new-name"
						@keydown.enter.prevent="handleCreateSetlist" />
					<NcButton
						variant="secondary"
						:disabled="!newSetlistName.trim() || isSaving"
						data-test="setlist-picker-create-btn"
						@click="handleCreateSetlist">
						<template #icon><PlusIcon :size="18" /></template>
						{{ t('sheetmusic', 'Create') }}
					</NcButton>
				</div>
			</template>

			<p v-if="errorMessage" :class="$style.error" role="alert">{{ errorMessage }}</p>
		</div>

		<template #actions>
			<NcButton :disabled="isSaving" @click="emit('close')">
				{{ t('sheetmusic', 'Cancel') }}
			</NcButton>
			<NcButton
				variant="primary"
				:disabled="!selectedSetlist || isSaving"
				data-test="setlist-picker-confirm"
				@click="handleAdd">
				<template #icon><PlaylistPlusIcon :size="18" /></template>
				{{ isSaving ? t('sheetmusic', 'Adding…') : t('sheetmusic', 'Add to setlist') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style module>
.body {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 8px 4px;
}

.subtitle {
	margin: 0;
	font-size: 0.9rem;
	color: var(--color-text-maxcontrast);
}

.loadingRow {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 12px 0;
}

.createRow {
	display: flex;
	align-items: flex-end;
	gap: 8px;
}

.createRow > :first-child {
	flex: 1;
}

.error {
	margin: 0;
	color: var(--color-error-text);
	font-size: 0.85rem;
}
</style>

<script setup lang="ts">
import type { LibraryData, Song } from '../../types/song'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import { computed, ref, watch } from 'vue'
import AutoFixIcon from 'vue-material-design-icons/AutoFix.vue'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import LinkVariantOffIcon from 'vue-material-design-icons/LinkVariantOff.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import { ocsDelete, ocsPost } from '../../api/ocs'
import { describeRequestFailure } from '../../utils/api'
import { suggestRelatedSongs, type RelatedSongSuggestion } from '../../utils/related-song-suggestions'
import { formatBooks, formatComposers, formatKeys, getSongFamily } from '../../utils/song-formatter'

const props = withDefaults(defineProps<{
	song: Song
	allSongs: Song[]
	libraryId: number
	canWrite?: boolean
}>(), {
	canWrite: true,
})

const emit = defineEmits<{
	'select-song': [song: Song]
	updated: [data: LibraryData]
}>()

const isBusy = ref(false)
const dismissedSuggestionIds = ref<Set<number>>(new Set())
const isAddDialogOpen = ref(false)
const selectedAddOption = ref<{ id: number, label: string } | null>(null)

watch(() => props.song.id, () => {
	dismissedSuggestionIds.value = new Set()
	isAddDialogOpen.value = false
	selectedAddOption.value = null
})

const songCluster = computed(() => getSongFamily(props.song, props.allSongs))
const relatedSongs = computed(() => songCluster.value.others)
const relatedSongsCount = computed(() => relatedSongs.value.length)

const allSuggestions = computed<RelatedSongSuggestion[]>(() => {
	if (!props.canWrite) return []
	return suggestRelatedSongs(props.song, props.allSongs)
})

const visibleSuggestions = computed<RelatedSongSuggestion[]>(() =>
	allSuggestions.value.filter((s) => !dismissedSuggestionIds.value.has(s.song.id)),
)

const shouldRenderCard = computed(() =>
	relatedSongsCount.value > 0
	|| visibleSuggestions.value.length > 0
	|| (props.canWrite && props.allSongs.length > 1),
)

const eligibleSongsForAdd = computed<Array<{ id: number, label: string }>>(() => {
	const excludedIds = new Set<number>([
		props.song.id,
		...relatedSongs.value.map((s) => s.id),
	])

	return props.allSongs
		.filter((candidate) => !excludedIds.has(candidate.id))
		.map((s) => {
			const books = formatBooks(s, '')
			return {
				id: s.id,
				label: books ? `${s.title} (${books})` : s.title,
			}
		})
		.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base', numeric: true }))
})

function formatRelatedSongMeta(related: Song): string {
	const parts: string[] = []
	const composers = formatComposers(related, '')
	if (composers) parts.push(composers)
	const keys = formatKeys(related, '')
	if (keys) parts.push(keys)
	if (related.catalogNumber) parts.push(related.catalogNumber)
	if (related.opus) parts.push(related.opus)
	const books = formatBooks(related, '')
	if (books) parts.push(books)
	return parts.join(' · ')
}

function getSongTypeBadge(related: Song): string {
	const sourceType = related.sourceTypes?.[0]?.name?.trim()
	if (sourceType) return sourceType
	const collection = related.collections?.[0]?.name?.trim()
	if (collection) return collection
	const genre = related.genres?.[0]?.name?.trim()
	if (genre) return genre
	return ''
}

async function linkSong(relatedSongId: number, relatedTitle: string) {
	if (isBusy.value || props.libraryId <= 0) return
	isBusy.value = true
	try {
		const data = (await ocsPost<LibraryData>(`/api/songs/${props.song.id}/relations`, {
			libraryId: props.libraryId,
			relatedSongId,
		})) as LibraryData
		showSuccess(t('sheetmusic', 'Linked "{title}".', { title: relatedTitle }, { escape: false }))
		emit('updated', data)
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to link related song.')))
	} finally {
		isBusy.value = false
	}
}

async function unlinkSong(related: Song) {
	if (isBusy.value || props.libraryId <= 0) return
	isBusy.value = true
	try {
		const data = (await ocsDelete<LibraryData>(`/api/songs/${props.song.id}/relations/${related.id}`, {
			params: { libraryId: props.libraryId },
		})) as LibraryData
		showSuccess(t('sheetmusic', 'Removed relation to "{title}".', { title: related.title }, { escape: false }))
		emit('updated', data)
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to remove song relation.')))
	} finally {
		isBusy.value = false
	}
}

async function acceptSuggestion(suggestion: RelatedSongSuggestion) {
	await linkSong(suggestion.song.id, suggestion.song.title)
}

function dismissSuggestion(songId: number) {
	const next = new Set(dismissedSuggestionIds.value)
	next.add(songId)
	dismissedSuggestionIds.value = next
}

function openAddDialog() {
	selectedAddOption.value = null
	isAddDialogOpen.value = true
}

async function confirmAddRelation() {
	if (!selectedAddOption.value) return
	await linkSong(selectedAddOption.value.id, selectedAddOption.value.label)
	isAddDialogOpen.value = false
	selectedAddOption.value = null
}
</script>

<template>
	<div
		v-if="shouldRenderCard"
		:class="$style.sideCard"
		data-test="hub-related-songs-card">
		<div :class="$style.sideCardHeader">
			<span :class="$style.sideCardTitle">
				{{ relatedSongsCount > 0
					? t('sheetmusic', 'Related Songs ({count})', { count: relatedSongsCount }, { escape: false })
					: t('sheetmusic', 'Related Songs') }}
			</span>
			<NcButton
				v-if="canWrite && allSongs.length > 1"
				size="small"
				variant="tertiary"
				:disabled="isBusy"
				:aria-label="t('sheetmusic', 'Add related song')"
				data-test="hub-add-related-song-btn"
				@click="openAddDialog">
				<template #icon>
					<PlusIcon :size="16" />
				</template>
				{{ t('sheetmusic', 'Add') }}
			</NcButton>
		</div>

		<div v-if="relatedSongsCount > 0" :class="$style.relatedSongList">
			<div
				v-for="member in relatedSongs"
				:key="`related-${member.id}`"
				:class="$style.relatedSongRowWrap"
				:data-test="`hub-related-song-${member.id}`">
				<button
					type="button"
					:class="$style.relatedSongBtn"
					@click="emit('select-song', member)">
					<span
						v-if="getSongTypeBadge(member)"
						:class="$style.relatedSongBadge">
						{{ getSongTypeBadge(member) }}
					</span>
					<span :class="$style.relatedSongTitle">{{ member.title }}</span>
					<span v-if="formatRelatedSongMeta(member)" :class="$style.relatedSongMeta">
						{{ formatRelatedSongMeta(member) }}
					</span>
				</button>
				<NcButton
					v-if="canWrite"
					size="small"
					variant="tertiary"
					:disabled="isBusy"
					:title="t('sheetmusic', 'Remove relation')"
					:aria-label="t('sheetmusic', 'Remove relation to {song}', { song: member.title }, { escape: false })"
					:data-test="`hub-remove-related-${member.id}`"
					@click="unlinkSong(member)">
					<template #icon>
						<LinkVariantOffIcon :size="16" />
					</template>
				</NcButton>
			</div>
		</div>

		<p v-else-if="visibleSuggestions.length === 0" :class="$style.mutedHint">
			{{ t('sheetmusic', 'No related songs linked yet.') }}
		</p>

		<!-- Automatic Smart Suggestions -->
		<div v-if="visibleSuggestions.length > 0" :class="$style.suggestionsSection" data-test="hub-related-suggestions">
			<div :class="$style.suggestionsHeader">
				<AutoFixIcon :size="15" :class="$style.magicIcon" />
				<span>{{ t('sheetmusic', 'Suggestions') }}</span>
			</div>
			<div :class="$style.relatedSongList">
				<div
					v-for="suggestion in visibleSuggestions"
					:key="`suggest-${suggestion.song.id}`"
					:class="[$style.relatedSongRowWrap, $style.suggestionRow]"
					:data-test="`hub-suggestion-${suggestion.song.id}`">
					<button
						type="button"
						:class="$style.relatedSongBtn"
						@click="emit('select-song', suggestion.song)">
						<AutoFixIcon :size="15" :class="$style.magicIcon" :title="t('sheetmusic', 'Automatic suggestion')" />
						<span
							v-if="getSongTypeBadge(suggestion.song)"
							:class="[$style.relatedSongBadge, $style.relatedSongBadgeSuggestion]">
							{{ getSongTypeBadge(suggestion.song) }}
						</span>
						<span :class="$style.relatedSongTitle">{{ suggestion.song.title }}</span>
						<span :class="$style.suggestionReason">{{ suggestion.reason }}</span>
					</button>
					<div :class="$style.suggestionActions">
						<NcButton
							size="small"
							variant="primary"
							:disabled="isBusy"
							:title="t('sheetmusic', 'Accept suggestion')"
							:aria-label="t('sheetmusic', 'Accept suggestion for {song}', { song: suggestion.song.title }, { escape: false })"
							:data-test="`hub-accept-suggestion-${suggestion.song.id}`"
							@click="acceptSuggestion(suggestion)">
							<template #icon>
								<CheckIcon :size="16" />
							</template>
							{{ t('sheetmusic', 'Accept') }}
						</NcButton>
						<NcButton
							size="small"
							variant="tertiary"
							:disabled="isBusy"
							:title="t('sheetmusic', 'Dismiss suggestion')"
							:aria-label="t('sheetmusic', 'Dismiss suggestion for {song}', { song: suggestion.song.title }, { escape: false })"
							:data-test="`hub-dismiss-suggestion-${suggestion.song.id}`"
							@click="dismissSuggestion(suggestion.song.id)">
							<template #icon>
								<CloseIcon :size="16" />
							</template>
						</NcButton>
					</div>
				</div>
			</div>
		</div>

		<!-- Add Related Song Dialog -->
		<NcDialog
			v-if="isAddDialogOpen"
			:name="t('sheetmusic', 'Add related song')"
			size="normal"
			data-test="add-related-song-dialog"
			@close="isAddDialogOpen = false">
			<div :class="$style.addDialogBody">
				<div :class="$style.songSelectWrap">
					<NcSelect
						v-model="selectedAddOption"
						:options="eligibleSongsForAdd"
						:multiple="false"
						:clearable="true"
						:input-label="t('sheetmusic', 'Song')"
						label="label"
						track-by="id"
						:placeholder="t('sheetmusic', 'Search by title or book number…')" />
				</div>
			</div>
			<template #actions>
				<NcButton @click="isAddDialogOpen = false">
					{{ t('sheetmusic', 'Cancel') }}
				</NcButton>
				<NcButton
					variant="primary"
					:disabled="isBusy || !selectedAddOption"
					data-test="confirm-add-related-song-btn"
					@click="confirmAddRelation">
					{{ t('sheetmusic', 'Add relation') }}
				</NcButton>
			</template>
		</NcDialog>
	</div>
</template>

<style module>
.sideCard {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 12px 14px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 10px);
	background: var(--color-main-background);
}

.sideCardHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.sideCardTitle {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-size: 0.92rem;
	font-weight: 600;
	color: var(--color-main-text);
}

.mutedHint {
	margin: 0;
	font-size: 0.84rem;
	color: var(--color-text-maxcontrast);
}

.relatedSongList {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.relatedSongRowWrap {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	padding: 4px 6px 4px 10px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-background-hover);
	transition: border-color 0.15s ease, background-color 0.15s ease;
}

.relatedSongRowWrap:hover {
	border-color: var(--color-primary-element);
}

.suggestionRow {
	border-style: dashed;
	background: var(--color-main-background);
}

.relatedSongBtn {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px 8px;
	flex: 1 1 auto;
	min-width: 0;
	padding: 4px 0;
	border: none;
	background: transparent;
	color: var(--color-main-text);
	text-align: left;
	cursor: pointer;
}

.relatedSongBadge {
	display: inline-flex;
	align-items: center;
	padding: 2px 6px;
	border-radius: 999px;
	font-size: 0.72rem;
	font-weight: 600;
	border: 1px solid var(--color-border-dark);
	background: var(--color-background-dark);
	color: var(--color-main-text);
	flex-shrink: 0;
}

.relatedSongBadgeSuggestion {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	border-color: var(--color-primary-element);
	border-style: dashed;
}

.relatedSongTitle {
	font-size: 0.9rem;
	font-weight: 600;
}

.relatedSongMeta {
	font-size: 0.8rem;
	color: var(--color-text-maxcontrast);
}

.suggestionsSection {
	display: flex;
	flex-direction: column;
	gap: 6px;
	margin-top: 4px;
	padding-top: 8px;
	border-top: 1px dashed var(--color-border);
}

.suggestionsHeader {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-size: 0.8rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.magicIcon {
	color: var(--color-primary-element);
	flex-shrink: 0;
}

.suggestionReason {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
	font-style: italic;
}

.suggestionActions {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	flex-shrink: 0;
}

.addDialogBody {
	display: flex;
	flex-direction: column;
	gap: 14px;
	padding: 4px 0 12px;
	min-height: 180px;
}

.songSelectWrap {
	min-width: 0;
}
</style>

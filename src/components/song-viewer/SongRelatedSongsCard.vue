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
import { ocsPost } from '../../api/ocs'
import { describeRequestFailure } from '../../utils/api'
import { suggestRelatedSongs, type RelatedSongSuggestion, type SuggestedRelationType } from '../../utils/related-song-suggestions'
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
const addRelationType = ref<SuggestedRelationType>('child')
const selectedAddOption = ref<{ id: number, label: string } | null>(null)

watch(() => props.song.id, () => {
	dismissedSuggestionIds.value = new Set()
	isAddDialogOpen.value = false
	selectedAddOption.value = null
})

const songFamily = computed(() => getSongFamily(props.song, props.allSongs))

const relatedSongsCount = computed(() =>
	(songFamily.value.parent ? 1 : 0)
	+ songFamily.value.siblings.length
	+ songFamily.value.children.length,
)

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

const availableRelationTypes = computed<Array<{ value: SuggestedRelationType, label: string }>>(() => {
	const list: Array<{ value: SuggestedRelationType, label: string }> = [
		{ value: 'parent', label: t('sheetmusic', 'Parent') },
		{ value: 'child', label: t('sheetmusic', 'Child') },
	]
	if (props.song.parentSongId) {
		list.push({ value: 'sibling', label: t('sheetmusic', 'Sibling') })
	}
	return list
})

function getDescendantIds(rootId: number): Set<number> {
	const descendants = new Set<number>()
	let added = true
	while (added) {
		added = false
		for (const s of props.allSongs) {
			if (s.parentSongId && (s.parentSongId === rootId || descendants.has(s.parentSongId)) && !descendants.has(s.id)) {
				descendants.add(s.id)
				added = true
			}
		}
	}
	return descendants
}

const eligibleSongsForAdd = computed<Array<{ id: number, label: string }>>(() => {
	const familyIds = new Set<number>([
		props.song.id,
		...(songFamily.value.parent ? [songFamily.value.parent.id] : []),
		...songFamily.value.siblings.map((s) => s.id),
		...songFamily.value.children.map((c) => c.id),
	])
	const descendants = getDescendantIds(props.song.id)

	return props.allSongs
		.filter((candidate) => {
			if (familyIds.has(candidate.id)) return false
			if (addRelationType.value === 'parent' && descendants.has(candidate.id)) return false
			if (addRelationType.value === 'child' && props.song.parentSongId === candidate.id) return false
			return true
		})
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

function relationLabel(type: SuggestedRelationType): string {
	if (type === 'parent') return t('sheetmusic', 'Parent')
	if (type === 'sibling') return t('sheetmusic', 'Sibling')
	return t('sheetmusic', 'Child')
}

async function applyParentUpdate(targetSongId: number, parentSongId: number | null, successMsg: string) {
	if (isBusy.value || props.libraryId <= 0) return
	isBusy.value = true
	try {
		const data = (await ocsPost<LibraryData>(`/api/songs/${targetSongId}/parent`, {
			libraryId: props.libraryId,
			parentSongId,
		})) as LibraryData
		showSuccess(successMsg)
		emit('updated', data)
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to update song relation.')))
	} finally {
		isBusy.value = false
	}
}

async function acceptSuggestion(suggestion: RelatedSongSuggestion) {
	if (suggestion.relation === 'parent') {
		await applyParentUpdate(
			props.song.id,
			suggestion.song.id,
			t('sheetmusic', 'Linked "{title}" as parent song.', { title: suggestion.song.title }, { escape: false }),
		)
	} else if (suggestion.relation === 'sibling' && props.song.parentSongId) {
		await applyParentUpdate(
			suggestion.song.id,
			props.song.parentSongId,
			t('sheetmusic', 'Linked "{title}" as sibling song.', { title: suggestion.song.title }, { escape: false }),
		)
	} else {
		await applyParentUpdate(
			suggestion.song.id,
			props.song.id,
			t('sheetmusic', 'Linked "{title}" as child song.', { title: suggestion.song.title }, { escape: false }),
		)
	}
}

function dismissSuggestion(songId: number) {
	const next = new Set(dismissedSuggestionIds.value)
	next.add(songId)
	dismissedSuggestionIds.value = next
}

async function removeParentRelation() {
	await applyParentUpdate(
		props.song.id,
		null,
		t('sheetmusic', 'Removed parent song relation.'),
	)
}

async function removeLinkedSong(related: Song) {
	await applyParentUpdate(
		related.id,
		null,
		t('sheetmusic', 'Removed relation to "{title}".', { title: related.title }, { escape: false }),
	)
}

function openAddDialog() {
	addRelationType.value = props.song.parentSongId ? 'sibling' : 'child'
	selectedAddOption.value = null
	isAddDialogOpen.value = true
}

async function confirmAddRelation() {
	if (!selectedAddOption.value) return
	const targetId = selectedAddOption.value.id
	const targetTitle = selectedAddOption.value.label
	if (addRelationType.value === 'parent') {
		await applyParentUpdate(
			props.song.id,
			targetId,
			t('sheetmusic', 'Linked "{title}" as parent song.', { title: targetTitle }, { escape: false }),
		)
	} else if (addRelationType.value === 'sibling' && props.song.parentSongId) {
		await applyParentUpdate(
			targetId,
			props.song.parentSongId,
			t('sheetmusic', 'Linked "{title}" as sibling song.', { title: targetTitle }, { escape: false }),
		)
	} else {
		await applyParentUpdate(
			targetId,
			props.song.id,
			t('sheetmusic', 'Linked "{title}" as child song.', { title: targetTitle }, { escape: false }),
		)
	}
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
				v-if="songFamily.parent"
				:class="[$style.relatedSongRowWrap, $style.relatedSongParent]"
				data-test="hub-parent-song-link">
				<button
					type="button"
					:class="$style.relatedSongBtn"
					@click="emit('select-song', songFamily.parent)">
					<span :class="[$style.relatedSongBadge, $style.relatedSongBadgeParent]">{{ t('sheetmusic', 'Parent') }}</span>
					<span :class="$style.relatedSongTitle">{{ songFamily.parent.title }}</span>
					<span v-if="formatRelatedSongMeta(songFamily.parent)" :class="$style.relatedSongMeta">
						{{ formatRelatedSongMeta(songFamily.parent) }}
					</span>
				</button>
				<NcButton
					v-if="canWrite"
					size="small"
					variant="tertiary"
					:disabled="isBusy"
					:title="t('sheetmusic', 'Remove relation')"
					:aria-label="t('sheetmusic', 'Remove parent relation')"
					data-test="hub-remove-parent-btn"
					@click="removeParentRelation">
					<template #icon>
						<LinkVariantOffIcon :size="16" />
					</template>
				</NcButton>
			</div>

			<div
				v-for="sibling in songFamily.siblings"
				:key="`sibling-${sibling.id}`"
				:class="$style.relatedSongRowWrap"
				:data-test="`hub-sibling-song-${sibling.id}`">
				<button
					type="button"
					:class="$style.relatedSongBtn"
					@click="emit('select-song', sibling)">
					<span :class="[$style.relatedSongBadge, $style.relatedSongBadgeSibling]">{{ t('sheetmusic', 'Sibling') }}</span>
					<span :class="$style.relatedSongTitle">{{ sibling.title }}</span>
					<span v-if="formatRelatedSongMeta(sibling)" :class="$style.relatedSongMeta">
						{{ formatRelatedSongMeta(sibling) }}
					</span>
				</button>
				<NcButton
					v-if="canWrite"
					size="small"
					variant="tertiary"
					:disabled="isBusy"
					:title="t('sheetmusic', 'Remove relation')"
					:aria-label="t('sheetmusic', 'Remove relation to {song}', { song: sibling.title }, { escape: false })"
					:data-test="`hub-remove-sibling-${sibling.id}`"
					@click="removeLinkedSong(sibling)">
					<template #icon>
						<LinkVariantOffIcon :size="16" />
					</template>
				</NcButton>
			</div>

			<div
				v-for="child in songFamily.children"
				:key="`child-${child.id}`"
				:class="$style.relatedSongRowWrap"
				:data-test="`hub-child-song-${child.id}`">
				<button
					type="button"
					:class="$style.relatedSongBtn"
					@click="emit('select-song', child)">
					<span :class="[$style.relatedSongBadge, $style.relatedSongBadgeChild]">{{ t('sheetmusic', 'Child') }}</span>
					<span :class="$style.relatedSongTitle">{{ child.title }}</span>
					<span v-if="formatRelatedSongMeta(child)" :class="$style.relatedSongMeta">
						{{ formatRelatedSongMeta(child) }}
					</span>
				</button>
				<NcButton
					v-if="canWrite"
					size="small"
					variant="tertiary"
					:disabled="isBusy"
					:title="t('sheetmusic', 'Remove relation')"
					:aria-label="t('sheetmusic', 'Remove relation to {song}', { song: child.title }, { escape: false })"
					:data-test="`hub-remove-child-${child.id}`"
					@click="removeLinkedSong(child)">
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
						<span :class="[$style.relatedSongBadge, $style.relatedSongBadgeSuggestion]">
							{{ relationLabel(suggestion.relation) }}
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
				<div :class="$style.relationTypeRow">
					<span :class="$style.fieldLabel">{{ t('sheetmusic', 'Relation:') }}</span>
					<div :class="$style.relationTypeButtons">
						<NcButton
							v-for="opt in availableRelationTypes"
							:key="opt.value"
							size="small"
							:variant="addRelationType === opt.value ? 'primary' : 'secondary'"
							:data-test="`add-relation-type-${opt.value}`"
							@click="addRelationType = opt.value; selectedAddOption = null">
							{{ opt.label }}
						</NcButton>
					</div>
				</div>

				<div :class="$style.songSelectWrap">
					<NcSelect
						v-model="selectedAddOption"
						:options="eligibleSongsForAdd"
						:multiple="false"
						:clearable="true"
						:input-label="t('sheetmusic', 'Select song')"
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

.relatedSongParent {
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
	border: 1px solid var(--color-border);
	background: var(--color-background-dark);
	color: var(--color-main-text);
	flex-shrink: 0;
}

.relatedSongBadgeParent {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	border-color: var(--color-primary-element);
}

.relatedSongBadgeChild {
	background: var(--color-background-dark);
	color: var(--color-main-text);
	border-color: var(--color-border-dark);
}

.relatedSongBadgeSibling {
	background: var(--color-background-dark);
	color: var(--color-text-maxcontrast);
	border-color: var(--color-border);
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

.relationTypeRow {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
}

.fieldLabel {
	font-weight: 600;
	font-size: 0.9rem;
}

.relationTypeButtons {
	display: inline-flex;
	gap: 6px;
}

.songSelectWrap {
	min-width: 0;
}
</style>

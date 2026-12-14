<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcButton from '@nextcloud/vue/components/NcButton'
import BookmarkOutlineIcon from 'vue-material-design-icons/BookmarkOutline.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import PlaylistPlusIcon from 'vue-material-design-icons/PlaylistPlus.vue'
import SchoolOutlineIcon from 'vue-material-design-icons/SchoolOutline.vue'
import { formatFileVoicesLabel } from '../../composables/useActiveVoicePreference'
import type { Bookmark, SongFile, Voice } from '../../types/song'
import { resolveBookmarkForFile } from '../../utils/bookmarks'
import { getFileName } from '../../utils/file'

const props = defineProps<{
	bookmarks: Bookmark[]
	playableScoreFiles: SongFile[]
	voices: Voice[]
	libraryId: number
	canWrite: boolean
}>()

const emit = defineEmits<{
	edit: []
	play: [file: SongFile, pageNum: number, startPractice: boolean]
	'add-to-setlist': [bookmark: Bookmark]
}>()

function getBookmarkVoiceTargets(bm: Bookmark) {
	return props.playableScoreFiles.map((file) => {
		const voiceLabel = formatFileVoicesLabel(file, props.voices)
		const resolved = resolveBookmarkForFile(bm, file.id, props.playableScoreFiles.length)
		return {
			file,
			label: voiceLabel ? `${voiceLabel} · ${getFileName(file.path)}` : getFileName(file.path),
			pageNum: resolved.pageNum,
		}
	})
}
</script>

<template>
	<div v-if="bookmarks.length > 0 || canWrite" :class="$style.sideCard" data-test="hub-bookmarks-card">
		<div :class="$style.sideCardHeader">
			<span :class="$style.sideCardTitle">
				<BookmarkOutlineIcon :size="18" />
				{{ t('sheetmusic', 'Bookmarks') }}
			</span>
			<div :class="$style.cardHeaderActions">
				<button
					v-if="canWrite"
					type="button"
					:class="$style.textLinkBtn"
					data-test="hub-bookmarks-edit-button"
					@click="emit('edit')">
					<PencilIcon :size="14" />
					{{ t('sheetmusic', 'Edit') }}
				</button>
			</div>
		</div>
		<div v-if="bookmarks.length > 0" :class="$style.bookmarkList">
			<div
				v-for="(bm, idx) in bookmarks"
				:key="bm.id ?? idx"
				:class="$style.bookmarkRow"
				:data-test="`hub-bookmark-row-${bm.id ?? idx}`">
				<span :class="$style.bookmarkName">{{ bm.name }}</span>
				<div :class="$style.bookmarkRowActions">
					<NcActions
						:force-menu="true"
						:aria-label="t('sheetmusic', 'Play bookmark')"
						:data-test="`hub-bookmark-play-${bm.id ?? idx}`">
						<template #icon>
							<PlayIcon :size="18" />
						</template>
						<NcActionButton
							v-for="target in getBookmarkVoiceTargets(bm)"
							:key="`play-${target.file.id}`"
							:close-after-click="true"
							@click="emit('play', target.file, target.pageNum, false)">
							{{ target.label }}
						</NcActionButton>
					</NcActions>
					<NcActions
						v-if="libraryId && libraryId > 0"
						:force-menu="true"
						:aria-label="t('sheetmusic', 'Practice bookmark')"
						:data-test="`hub-bookmark-practice-${bm.id ?? idx}`">
						<template #icon>
							<SchoolOutlineIcon :size="18" />
						</template>
						<NcActionButton
							v-for="target in getBookmarkVoiceTargets(bm)"
							:key="`practice-${target.file.id}`"
							:close-after-click="true"
							@click="emit('play', target.file, target.pageNum, true)">
							{{ target.label }}
						</NcActionButton>
					</NcActions>
					<NcButton
						v-if="canWrite && libraryId && libraryId > 0"
						size="small"
						variant="tertiary"
						:title="t('sheetmusic', 'Add bookmark to setlist')"
						:aria-label="t('sheetmusic', 'Add bookmark to setlist')"
						:data-test="`hub-bookmark-add-setlist-${bm.id ?? idx}`"
						@click="emit('add-to-setlist', bm)">
						<template #icon><PlaylistPlusIcon :size="18" /></template>
					</NcButton>
				</div>
			</div>
		</div>
		<p v-else :class="$style.mutedHint">
			{{ t('sheetmusic', 'No bookmarks defined yet.') }}
		</p>
	</div>
</template>

<style module>
.sideCard {
	padding: 14px;
	border: 1px solid var(--color-border);
	border-radius: 10px;
	background: var(--color-main-background);
	display: flex;
	flex-direction: column;
	gap: 10px;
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
	font-size: 0.85rem;
	font-weight: 700;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	color: var(--color-text-maxcontrast);
}

button[type='button'].textLinkBtn {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	margin: 0;
	padding: 2px 6px;
	min-height: 24px;
	border: none;
	border-radius: 4px;
	background: transparent;
	color: var(--color-primary-element, #0082c9);
	font-size: 0.8rem;
	font-weight: 600;
	cursor: pointer;
}

.cardHeaderActions {
	display: inline-flex;
	align-items: center;
	gap: 8px;
}

.bookmarkList {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.mutedHint {
	margin: 0;
	font-size: 0.84rem;
	color: var(--color-text-maxcontrast);
}

.bookmarkRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	padding: 4px 8px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-background-hover);
}

.bookmarkName {
	font-size: 0.88rem;
	font-weight: 500;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.bookmarkRowActions {
	display: inline-flex;
	align-items: center;
	gap: 2px;
	flex-shrink: 0;
}
</style>

<script setup lang="ts">
import { ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcAppSidebar from '@nextcloud/vue/components/NcAppSidebar'
import NcButton from '@nextcloud/vue/components/NcButton'
import BookmarkOutlineIcon from 'vue-material-design-icons/BookmarkOutline.vue'
import ChevronLeftIcon from 'vue-material-design-icons/ChevronLeft.vue'
import ChevronRightIcon from 'vue-material-design-icons/ChevronRight.vue'
import type { Bookmark, Song, SongFile } from '../../types/song'
import { formatBookmarkPageBadge, type ResolvedBookmarkPage } from '../../utils/bookmarks'
import { getFileName } from '../../utils/file'
import FilePreviewer from '../FilePreviewer.vue'

defineProps<{
	file: SongFile | null
	fileUrl: string
	song: Song | null
	libraryId?: number
	bookmarks: Array<{ bookmark: Bookmark; resolved: ResolvedBookmarkPage }>
	canWrite?: boolean
	isAudio?: boolean
}>()

const emit = defineEmits<{
	close: []
}>()

const previewerRef = ref<InstanceType<typeof FilePreviewer> | null>(null)
</script>

<template>
	<div v-if="file && song" :class="$style.previewSidebarShell">
		<NcAppSidebar
			:name="getFileName(file.path)"
			:subname="song.title"
			data-test="song-file-preview-sidebar"
			@close="emit('close')">
			<div :class="$style.previewSidebarBody">
				<slot v-if="isAudio" name="audioPlayer" />
				<template v-else>
					<div :class="$style.previewSidebarStage">
						<FilePreviewer
							ref="previewerRef"
							:file-id="file.id"
							:file-path="fileUrl"
							:hide-toolbar="true"
							initial-page-layout="continuous"
							initial-zoom-mode="fit-width"
							:annotation-context="{
								libraryId,
								songId: song.id,
								fileId: Number(file.fileId ?? file.id),
							}"
							:can-write="canWrite" />
					</div>
					<div
						v-if="(previewerRef?.totalPages ?? 1) > 1 || bookmarks.length > 0"
						:class="$style.previewSidebarBar"
						data-test="song-file-preview-bar">
						<div v-if="(previewerRef?.totalPages ?? 1) > 1" :class="$style.previewPageNav">
							<NcButton
								size="small"
								variant="tertiary"
								:disabled="(previewerRef?.currentPage ?? 1) <= 1"
								:aria-label="t('sheetmusic', 'Previous page')"
								@click="previewerRef?.prevPage()">
								<template #icon><ChevronLeftIcon :size="18" /></template>
							</NcButton>
							<span :class="$style.previewPageCount">
								{{ previewerRef?.currentPage ?? 1 }} / {{ previewerRef?.totalPages ?? 1 }}
							</span>
							<NcButton
								size="small"
								variant="tertiary"
								:disabled="(previewerRef?.currentPage ?? 1) >= (previewerRef?.totalPages ?? 1)"
								:aria-label="t('sheetmusic', 'Next page')"
								@click="previewerRef?.nextPage()">
								<template #icon><ChevronRightIcon :size="18" /></template>
							</NcButton>
						</div>
						<NcActions
							v-if="bookmarks.length > 0"
							:force-menu="true"
							:menu-name="t('sheetmusic', 'Bookmarks')"
							:aria-label="t('sheetmusic', 'Jump to bookmark')"
							data-test="song-file-preview-bookmarks">
							<template #icon>
								<BookmarkOutlineIcon :size="18" />
							</template>
							<NcActionButton
								v-for="({ bookmark: bm, resolved }, idx) in bookmarks"
								:key="bm.id ?? idx"
								:close-after-click="true"
								@click="previewerRef?.goToPage(resolved.pageNum)">
								{{ bm.name }} ({{ formatBookmarkPageBadge(resolved) }})
							</NcActionButton>
						</NcActions>
					</div>
				</template>
			</div>
		</NcAppSidebar>
	</div>
</template>

<style module>
.previewSidebarShell {
	flex: 0 0 min(460px, 45vw);
	position: sticky;
	top: 0;
	align-self: flex-start;
	height: calc(100vh - var(--header-height, 50px));
	max-height: calc(100vh - var(--header-height, 50px));
	overflow: hidden;
	display: flex;
	border-left: 1px solid var(--color-border);
	background: var(--color-main-background);
}

.previewSidebarShell :global(.app-sidebar) {
	height: 100%;
	max-height: 100%;
	width: 100%;
	overflow: hidden;
	display: flex;
	flex-direction: column;
}

.previewSidebarShell :global(.app-sidebar__content) {
	flex: 1 1 0;
	min-height: 0;
	overflow: hidden;
	display: flex;
	flex-direction: column;
}

@media (max-width: 900px) {
	.previewSidebarShell {
		position: fixed;
		top: var(--header-height, 50px);
		right: 0;
		bottom: 0;
		height: calc(100vh - var(--header-height, 50px));
		max-height: calc(100vh - var(--header-height, 50px));
		z-index: 1000;
		max-width: min(540px, 100vw);
		box-shadow: -4px 0 20px rgba(0, 0, 0, 0.16);
	}
}

.previewSidebarBody {
	flex: 1 1 0;
	min-height: 0;
	height: 100%;
	overflow: hidden;
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 8px;
}

.previewSidebarStage {
	flex: 1 1 0;
	min-height: 0;
	overflow: auto;
}

.previewSidebarBar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	flex-wrap: wrap;
	padding-top: 8px;
	border-top: 1px solid var(--color-border);
	flex-shrink: 0;
}

.previewPageNav {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}

.previewPageCount {
	font-size: 0.82rem;
	font-variant-numeric: tabular-nums;
	color: var(--color-text-maxcontrast);
	min-width: 44px;
	text-align: center;
}
</style>

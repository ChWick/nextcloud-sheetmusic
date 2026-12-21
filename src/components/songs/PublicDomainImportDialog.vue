<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import DownloadIcon from 'vue-material-design-icons/Download.vue'
import MagnifyIcon from 'vue-material-design-icons/Magnify.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import UploadIcon from 'vue-material-design-icons/Upload.vue'
import { usePublicDomainImport } from '../../composables/usePublicDomainImport'
import type { LibraryData, Song } from '../../types/song'

const props = withDefaults(defineProps<{
	open: boolean
	libraryId: number
	existingSongs?: Song[]
}>(), {
	existingSongs: () => [],
})

const emit = defineEmits<{
	close: []
	imported: [data: LibraryData, createdSongId: number]
}>()

const {
	query,
	source,
	isSearching,
	isLoadingMore,
	hasSearched,
	hasMore,
	searchError,
	results,
	selectedKey,
	checkedKeys,
	groupByWork,
	paperPreference,
	isLoadingDetails,
	isImporting,
	importProgressText,
	previewLoadFailed,
	stagedImslpFiles,
	isDropzoneActive,
	imslpFileInputRef,
	editTitle,
	editComposer,
	editOpus,
	editKey,
	editYear,
	editGenre,
	editPublisher,
	selectedFileUrls,
	selectedResult,
	selectedPreviewUrl,
	selectedImslpEdition,
	directImslpDownloadUrl,
	checkedResults,
	isBatchMode,
	groupedBatchWorks,
	getResultKey,
	getExistingLibrarySong,
	runSearch,
	loadMoreResults,
	selectResult,
	toggleChecked,
	selectAllResults,
	clearSelection,
	toggleFileUrl,
	selectImslpEdition,
	handleImslpFileInputChange,
	handleImslpDrop,
	removeStagedImslpFile,
	handleImport,
} = usePublicDomainImport({
	getOpen: () => props.open,
	getLibraryId: () => props.libraryId,
	getExistingSongs: () => props.existingSongs,
	onImported: (data, createdSongId) => emit('imported', data, createdSongId),
	onClose: () => emit('close'),
})
</script>

<template>
	<NcDialog
		v-if="open"
		:open="open"
		:name="t('sheetmusic', 'Search Public-Domain Scores (IMSLP & Mutopia)')"
		size="large"
		data-test="public-domain-import-dialog"
		@update:open="(val) => { if (!val) emit('close') }">
		<div :class="$style.dialogBody">
			<div :class="$style.searchControls">
				<div :class="$style.sourceToggle" role="group" :aria-label="t('sheetmusic', 'Catalog source')">
					<NcButton
						v-for="opt in ([
							{ id: 'all', label: t('sheetmusic', 'All') },
							{ id: 'mutopia', label: t('sheetmusic', 'Mutopia Project') },
							{ id: 'imslp', label: t('sheetmusic', 'IMSLP') },
						] as const)"
						:key="opt.id"
						size="small"
						:variant="source === opt.id ? 'primary' : 'tertiary'"
						:data-test="`pd-source-${opt.id}`"
						@click="source = opt.id">
						{{ opt.label }}
					</NcButton>
				</div>

				<form :class="$style.searchForm" @submit.prevent="runSearch">
					<NcTextField
						v-model="query"
						:label="t('sheetmusic', 'Search by title, composer, or paste an IMSLP / Mutopia link…')"
						:placeholder="t('sheetmusic', 'e.g. Beethoven Piano Sonata or https://imslp.org/wiki/Special:ReverseLookup/725667')"
						:class="$style.searchInput"
						data-test="pd-search-input" />
					<NcButton
						type="submit"
						variant="primary"
						:disabled="isSearching || !query.trim()"
						data-test="pd-search-submit">
						<template #icon>
							<NcLoadingIcon v-if="isSearching" :size="18" />
							<MagnifyIcon v-else :size="18" />
						</template>
						{{ t('sheetmusic', 'Search') }}
					</NcButton>
				</form>
			</div>

			<div v-if="searchError" :class="$style.errorBanner" data-test="pd-search-error">
				{{ searchError }}
			</div>

			<div :class="$style.splitPane">
				<div :class="$style.resultsPane">
					<div v-if="results.length > 0" :class="$style.selectionToolbar">
						<span :class="$style.selectionCount">
							{{ t('sheetmusic', '{count} results', { count: results.length }) }}
							<template v-if="checkedKeys.size > 0">
								· {{ t('sheetmusic', '{selected} selected', { selected: checkedKeys.size }) }}
							</template>
						</span>
						<div :class="$style.selectionBtns">
							<NcButton size="small" variant="tertiary" data-test="pd-select-all" @click="selectAllResults">
								{{ t('sheetmusic', 'Select all') }}
							</NcButton>
							<NcButton
								v-if="checkedKeys.size > 0"
								size="small"
								variant="tertiary"
								data-test="pd-clear-selection"
								@click="clearSelection">
								{{ t('sheetmusic', 'Clear') }}
							</NcButton>
						</div>
					</div>

					<div v-if="isSearching" :class="$style.emptyState">
						<NcLoadingIcon :size="28" />
						<span>{{ t('sheetmusic', 'Searching public-domain catalogs…') }}</span>
					</div>
					<div v-else-if="!hasSearched" :class="$style.emptyState">
						{{ t('sheetmusic', 'Search Mutopia Project for 1-click PDF & MIDI import (with engraving previews and multi-movement merging), or IMSLP for metadata & edition lookup.') }}
					</div>
					<div v-else-if="results.length === 0" :class="$style.emptyState" data-test="pd-no-results">
						{{ t('sheetmusic', 'No matching public-domain scores found.') }}
					</div>
					<div v-else :class="$style.resultsList" data-test="pd-results-list">
						<div
							v-for="item in results"
							:key="getResultKey(item)"
							:class="[$style.resultRow, selectedKey === getResultKey(item) && $style.resultRowActive]"
							:data-test="`pd-result-${item.source}-${item.externalId}`"
							@click="selectResult(item)">
							<div :class="$style.resultCheck" @click.stop>
								<NcCheckboxRadioSwitch
									:model-value="checkedKeys.has(getResultKey(item))"
									:aria-label="t('sheetmusic', 'Select {title}', { title: item.title })"
									:data-test="`pd-check-${item.source}-${item.externalId}`"
									@update:model-value="toggleChecked(item, Boolean($event))" />
							</div>
							<div :class="$style.resultMain">
								<div :class="$style.resultHeader">
									<span :class="$style.resultTitle">{{ item.title }}</span>
									<span
										v-if="getExistingLibrarySong(item)"
										:class="$style.inLibraryBadge"
										:title="t('sheetmusic', 'Already in library: {title}', { title: getExistingLibrarySong(item)?.title ?? '' })"
										:data-test="`pd-in-library-${item.source}-${item.externalId}`">
										{{ t('sheetmusic', 'In library') }}
									</span>
									<span :class="[$style.sourceBadge, item.source === 'mutopia' ? $style.badgeMutopia : $style.badgeImslp]">
										{{ item.source === 'mutopia' ? 'Mutopia' : 'IMSLP' }}
									</span>
								</div>
								<div :class="$style.resultMeta">
									<span v-if="item.composer">{{ item.composer }}</span>
									<span v-if="item.opus">· {{ item.opus }}</span>
									<span v-if="item.instrumentation">· {{ item.instrumentation }}</span>
									<span v-if="item.year">· {{ item.year }}</span>
								</div>
							</div>
						</div>

						<NcButton
							v-if="hasMore"
							variant="secondary"
							size="small"
							:disabled="isLoadingMore"
							:class="$style.loadMoreBtn"
							data-test="pd-load-more"
							@click="loadMoreResults">
							<template v-if="isLoadingMore" #icon>
								<NcLoadingIcon :size="16" />
							</template>
							{{ isLoadingMore ? t('sheetmusic', 'Loading more…') : t('sheetmusic', 'Load more results') }}
						</NcButton>
					</div>
				</div>

				<div :class="$style.detailsPane">
					<!-- Batch Import Mode (2+ results checked) -->
					<div v-if="isBatchMode" :class="$style.detailsForm" data-test="pd-batch-pane">
						<div :class="$style.detailsHeader">
							<h3 :class="$style.detailsTitle">
								{{ t('sheetmusic', 'Batch Import ({count} selected)', { count: checkedResults.length }) }}
							</h3>
						</div>

						<div :class="$style.filesSection">
							<NcCheckboxRadioSwitch
								:model-value="groupByWork"
								data-test="pd-group-by-work"
								@update:model-value="groupByWork = Boolean($event)">
								{{ t('sheetmusic', 'Group movements by work (1 merged PDF per song + bookmark per movement)') }}
							</NcCheckboxRadioSwitch>

							<div :class="$style.paperRow">
								<span :class="$style.sectionLabel">{{ t('sheetmusic', 'Preferred paper size:') }}</span>
								<NcButton
									size="small"
									:variant="paperPreference === 'a4' ? 'primary' : 'tertiary'"
									data-test="pd-paper-a4"
									@click="paperPreference = 'a4'">
									A4
								</NcButton>
								<NcButton
									size="small"
									:variant="paperPreference === 'letter' ? 'primary' : 'tertiary'"
									data-test="pd-paper-letter"
									@click="paperPreference = 'letter'">
									US Letter
								</NcButton>
							</div>
						</div>

						<div v-if="groupByWork" :class="$style.batchPreviewList" data-test="pd-batch-groups">
							<span :class="$style.sectionLabel">
								{{ t('sheetmusic', 'Songs to create ({count}):', { count: groupedBatchWorks.length }) }}
							</span>
							<div
								v-for="group in groupedBatchWorks"
								:key="group.groupKey"
								:class="$style.batchGroupCard">
								<div :class="$style.batchGroupHeader">
									<strong>{{ group.workTitle }}</strong>
									<span v-if="group.opus" :class="$style.editionMeta">{{ group.opus }}</span>
								</div>
								<div :class="$style.editionMeta">
									{{ group.composer }}
									<template v-if="group.items.length > 1">
										· {{ t('sheetmusic', '{count} movements merged with bookmarks', { count: group.items.length }) }}
									</template>
								</div>
								<ul v-if="group.items.length > 1" :class="$style.editionsUl">
									<li v-for="mvt in group.items" :key="getResultKey(mvt.result)">
										{{ mvt.movementLabel }}
									</li>
								</ul>
							</div>
						</div>

						<div v-if="importProgressText" :class="$style.loadingInline" data-test="pd-import-progress">
							<NcLoadingIcon :size="18" />
							<span>{{ importProgressText }}</span>
						</div>
					</div>

					<!-- Single Score Preview & Metadata Mode -->
					<div v-else-if="!selectedResult" :class="$style.emptyState">
						{{ t('sheetmusic', 'Select a score to preview its engraving style and review import metadata.') }}
					</div>
					<div v-else :class="$style.detailsForm" data-test="pd-details-pane">
						<div :class="$style.detailsHeader">
							<h3 :class="$style.detailsTitle">{{ t('sheetmusic', 'Preview & Import Metadata') }}</h3>
							<a
								v-if="selectedResult.sourceUrl"
								:href="selectedResult.sourceUrl"
								target="_blank"
								rel="noopener noreferrer"
								:class="$style.externalLink"
								data-test="pd-open-source-link">
								<OpenInNewIcon :size="15" />
								{{ selectedResult.source === 'imslp' ? t('sheetmusic', 'Open on IMSLP') : t('sheetmusic', 'Open on Mutopia') }}
							</a>
						</div>

						<!-- Engraving Style Preview (Mutopia PNG) -->
						<div v-if="selectedPreviewUrl && !previewLoadFailed" :class="$style.previewCard" data-test="pd-engraving-preview">
							<span :class="$style.sectionLabel">{{ t('sheetmusic', 'Engraving preview') }}</span>
							<div :class="$style.previewCanvas">
								<img
									:src="selectedPreviewUrl"
									:alt="t('sheetmusic', 'Engraving preview for {title}', { title: selectedResult.title })"
									:class="$style.previewImage"
									@error="previewLoadFailed = true">
							</div>
						</div>

						<div v-if="isLoadingDetails" :class="$style.loadingInline">
							<NcLoadingIcon :size="18" />
							<span>{{ t('sheetmusic', 'Loading IMSLP work details…') }}</span>
						</div>

						<div :class="$style.formGrid">
							<NcTextField
								v-model="editTitle"
								:label="t('sheetmusic', 'Title')"
								:class="$style.fullWidth"
								data-test="pd-edit-title" />
							<NcTextField
								v-model="editComposer"
								:label="t('sheetmusic', 'Composer')"
								data-test="pd-edit-composer" />
							<NcTextField
								v-model="editOpus"
								:label="t('sheetmusic', 'Opus / Catalogue')"
								data-test="pd-edit-opus" />
							<NcTextField
								v-model="editKey"
								:label="t('sheetmusic', 'Key')"
								data-test="pd-edit-key" />
							<NcTextField
								v-model="editYear"
								:label="t('sheetmusic', 'Year')"
								data-test="pd-edit-year" />
							<NcTextField
								v-model="editGenre"
								:label="t('sheetmusic', 'Genre / Style')"
								data-test="pd-edit-genre" />
							<NcTextField
								v-model="editPublisher"
								:label="t('sheetmusic', 'Publisher / Edition')"
								data-test="pd-edit-publisher" />
						</div>

						<div v-if="selectedResult.directDownloadSupported && selectedResult.files.length > 0" :class="$style.filesSection">
							<span :class="$style.sectionLabel">{{ t('sheetmusic', 'Files to download into library') }}</span>
							<div :class="$style.fileCheckboxes">
								<NcCheckboxRadioSwitch
									v-for="file in selectedResult.files"
									:key="file.url"
									:model-value="selectedFileUrls.includes(file.url)"
									:data-test="`pd-file-toggle-${file.format}-${file.paperSize || 'default'}`"
									@update:model-value="toggleFileUrl(file.url, Boolean($event))">
									{{ file.label }}
								</NcCheckboxRadioSwitch>
							</div>
						</div>

						<div v-else-if="selectedResult.source === 'imslp'" :class="$style.imslpNotice">
							<div v-if="directImslpDownloadUrl" :class="$style.imslpDownloadBar">
								<a
									:href="directImslpDownloadUrl"
									target="_blank"
									rel="noopener noreferrer"
									:class="$style.directDownloadLink"
									data-test="pd-imslp-direct-download">
									<OpenInNewIcon :size="15" />
									{{ t('sheetmusic', 'Download edition #{id} PDF from IMSLP', { id: selectedImslpEdition?.imslpId }) }}
								</a>
							</div>

							<div
								:class="[$style.imslpDropzone, isDropzoneActive && $style.imslpDropzoneActive]"
								data-test="pd-imslp-dropzone"
								@dragover.prevent="isDropzoneActive = true"
								@dragleave.prevent="isDropzoneActive = false"
								@drop.prevent="handleImslpDrop"
								@click="imslpFileInputRef?.click()">
								<input
									ref="imslpFileInputRef"
									type="file"
									accept=".pdf,application/pdf"
									multiple
									hidden
									data-test="pd-imslp-file-input"
									@change="handleImslpFileInputChange">
								<UploadIcon :size="18" />
								<span>
									{{ t('sheetmusic', 'Drop downloaded PDF here (or click to choose) to attach on import') }}
								</span>
							</div>

							<div v-if="stagedImslpFiles.length > 0" :class="$style.stagedFilesList" data-test="pd-imslp-staged-files">
								<div
									v-for="(file, idx) in stagedImslpFiles"
									:key="`${file.name}-${idx}`"
									:class="$style.stagedFileChip">
									<span :class="$style.stagedFileName">{{ file.name }}</span>
									<button
										type="button"
										:class="$style.stagedFileRemove"
										:aria-label="t('sheetmusic', 'Remove {name}', { name: file.name })"
										@click.stop="removeStagedImslpFile(idx)">
										<CloseIcon :size="14" />
									</button>
								</div>
							</div>

							<div v-if="selectedResult.editions && selectedResult.editions.length > 0" :class="$style.editionsList">
								<span :class="$style.sectionLabel">
									{{ t('sheetmusic', 'Available IMSLP editions ({count}) — click an edition to preview', { count: selectedResult.editions.length }) }}
								</span>
								<div :class="$style.editionButtons">
									<button
										v-for="ed in selectedResult.editions.slice(0, 8)"
										:key="ed.fileName"
										type="button"
										:class="[
											$style.editionBtn,
											(selectedImslpEdition?.fileName === ed.fileName) && $style.editionBtnActive,
										]"
										@click="selectImslpEdition(ed)">
										<span>
											{{ ed.description }}
											<template v-if="ed.imslpId"> · #{{ ed.imslpId }}</template>
										</span>
										<span v-if="ed.copyright" :class="$style.editionMeta">({{ ed.copyright }})</span>
									</button>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>

		<template #actions>
			<NcButton variant="tertiary" :disabled="isImporting" @click="emit('close')">
				{{ t('sheetmusic', 'Cancel') }}
			</NcButton>
			<NcButton
				variant="primary"
				:disabled="isImporting || (isBatchMode ? checkedResults.length === 0 : (!selectedResult || !editTitle.trim()))"
				data-test="pd-import-submit"
				@click="handleImport">
				<template #icon>
					<NcLoadingIcon v-if="isImporting" :size="18" />
					<DownloadIcon v-else :size="18" />
				</template>
				<template v-if="isImporting">
					{{ t('sheetmusic', 'Importing…') }}
				</template>
				<template v-else-if="isBatchMode && groupByWork">
					{{ t('sheetmusic', 'Import {count} Work(s) with Bookmarks', { count: groupedBatchWorks.length }) }}
				</template>
				<template v-else-if="isBatchMode">
					{{ t('sheetmusic', 'Import {count} Songs', { count: checkedResults.length }) }}
				</template>
				<template v-else>
					{{ t('sheetmusic', 'Import into Library') }}
				</template>
			</NcButton>
		</template>
	</NcDialog>
</template>

<style module>
.dialogBody {
	display: flex;
	flex-direction: column;
	gap: 12px;
	min-height: 440px;
}

.searchControls {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.sourceToggle {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-wrap: wrap;
}

.searchForm {
	display: flex;
	align-items: flex-end;
	gap: 8px;
}

.searchInput {
	flex: 1;
	min-width: 0;
}

.errorBanner {
	padding: 8px 12px;
	border-radius: var(--border-radius);
	background: var(--color-error);
	color: var(--color-error-text);
	border: 1px solid var(--color-element-error);
	font-size: 13px;
}

.splitPane {
	display: grid;
	grid-template-columns: minmax(270px, 1fr) minmax(320px, 1.2fr);
	gap: 14px;
	height: min(62vh, 560px);
	min-height: 360px;
	overflow: hidden;
}

.resultsPane,
.detailsPane {
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	background: var(--color-main-background);
	height: 100%;
	min-height: 0;
	overflow-y: auto;
	padding: 10px;
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.selectionToolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	padding-bottom: 6px;
	border-bottom: 1px solid var(--color-border);
}

.selectionCount {
	font-size: 12px;
	color: var(--color-text-maxcontrast);
}

.selectionBtns {
	display: flex;
	align-items: center;
	gap: 4px;
}

.emptyState {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 8px;
	text-align: center;
	padding: 20px;
	font-size: 13px;
	color: var(--color-text-maxcontrast);
}

.resultsList {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.resultRow {
	display: flex;
	align-items: flex-start;
	gap: 8px;
	text-align: left;
	padding: 8px 10px;
	border-radius: var(--border-radius);
	border: 1px solid var(--color-border);
	background: var(--color-background-hover);
	color: var(--color-main-text);
	cursor: pointer;
	transition: border-color 0.15s ease, background-color 0.15s ease;
}

.resultRow:hover {
	border-color: var(--color-primary-element);
}

.resultRowActive {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	border-color: var(--color-primary-element);
}

.resultCheck {
	flex-shrink: 0;
	padding-top: 1px;
}

.resultMain {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.resultHeader {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 8px;
}

.resultTitle {
	font-size: 13px;
	font-weight: 600;
	line-height: 1.3;
}

.resultMeta {
	font-size: 12px;
	color: var(--color-text-maxcontrast);
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
}

.sourceBadge {
	font-size: 11px;
	font-weight: 700;
	padding: 1px 6px;
	border-radius: 999px;
	flex-shrink: 0;
}

.badgeMutopia {
	background: var(--color-success);
	color: var(--color-success-text);
}

.badgeImslp {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
}

.inLibraryBadge {
	font-size: 0.7rem;
	font-weight: 600;
	padding: 2px 7px;
	border-radius: 999px;
	flex-shrink: 0;
	background: var(--color-success);
	color: var(--color-success-text, var(--color-main-text));
}

.loadMoreBtn {
	align-self: center;
	margin-top: 6px;
}

.detailsForm {
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.detailsHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.detailsTitle {
	margin: 0;
	font-size: 14px;
	font-weight: 700;
}

.externalLink {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	font-size: 12px;
	font-weight: 600;
	color: var(--color-primary-element);
	text-decoration: none;
}

.externalLink:hover {
	text-decoration: underline;
}

.previewCard {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.previewCanvas {
	padding: 8px;
	border-radius: var(--border-radius);
	border: 1px solid var(--color-border);
	background: #fff;
	display: flex;
	justify-content: center;
	overflow: hidden;
}

.previewImage {
	display: block;
	max-width: 100%;
	max-height: 180px;
	object-fit: contain;
}

.loadingInline {
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 12px;
	color: var(--color-text-maxcontrast);
}

.formGrid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 8px;
}

.fullWidth {
	grid-column: 1 / -1;
}

.filesSection,
.imslpNotice {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 10px;
	border-radius: var(--border-radius);
	border: 1px solid var(--color-border);
	background: var(--color-background-hover);
}

.paperRow {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-wrap: wrap;
}

.batchPreviewList {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.batchGroupCard {
	padding: 8px 10px;
	border-radius: var(--border-radius);
	border: 1px solid var(--color-border);
	background: var(--color-background-hover);
	display: flex;
	flex-direction: column;
	gap: 4px;
	font-size: 12px;
}

.batchGroupHeader {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 8px;
}

.sectionLabel {
	font-size: 12px;
	font-weight: 700;
	color: var(--color-main-text);
}

.fileCheckboxes {
	display: flex;
	flex-wrap: wrap;
	gap: 10px;
}

.imslpNoticeText {
	margin: 0;
	font-size: 12px;
	line-height: 1.45;
	color: var(--color-text-maxcontrast);
}

.imslpDownloadBar {
	display: flex;
	align-items: center;
	gap: 8px;
}

.directDownloadLink {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 6px 12px;
	border-radius: var(--border-radius-pill, 999px);
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
	font-size: 12px;
	font-weight: 600;
	text-decoration: none;
}

.directDownloadLink:hover {
	opacity: 0.92;
}

.imslpDropzone {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	padding: 10px 12px;
	border: 1.5px dashed var(--color-border-dark);
	border-radius: var(--border-radius);
	background: var(--color-main-background);
	color: var(--color-text-maxcontrast);
	font-size: 12px;
	cursor: pointer;
	transition: border-color 0.15s ease, background-color 0.15s ease;
}

.imslpDropzone:hover,
.imslpDropzoneActive {
	border-color: var(--color-primary-element);
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
}

.stagedFilesList {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.stagedFileChip {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 3px 8px;
	border-radius: 999px;
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	border: 1px solid var(--color-primary-element);
	font-size: 12px;
}

.stagedFileName {
	max-width: 220px;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.stagedFileRemove {
	display: inline-flex;
	align-items: center;
	padding: 0;
	border: none;
	background: transparent;
	color: inherit;
	cursor: pointer;
}

.editionsList {
	display: flex;
	flex-direction: column;
	gap: 4px;
	margin-top: 4px;
}

.editionsUl {
	margin: 0;
	padding-left: 18px;
	font-size: 12px;
	color: var(--color-main-text);
}

.editionButtons {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.editionBtn {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 8px;
	text-align: left;
	padding: 5px 8px;
	border-radius: var(--border-radius);
	border: 1px solid var(--color-border);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 12px;
	cursor: pointer;
}

.editionBtn:hover:not(:disabled) {
	border-color: var(--color-primary-element);
}

.editionBtn:disabled {
	cursor: default;
	opacity: 0.8;
}

.editionBtnActive {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	border-color: var(--color-primary-element);
}

.editionMeta {
	color: var(--color-text-maxcontrast);
}

@media (max-width: 768px) {
	.splitPane {
		grid-template-columns: 1fr;
		height: auto;
		overflow: visible;
	}

	.resultsPane,
	.detailsPane {
		height: auto;
		max-height: 45vh;
	}
}
</style>

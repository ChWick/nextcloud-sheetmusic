<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { showError, showSuccess, showWarning } from '@nextcloud/dialogs'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import DownloadIcon from 'vue-material-design-icons/Download.vue'
import MagnifyIcon from 'vue-material-design-icons/Magnify.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import {
	fetchImslpWorkDetails,
	importPublicDomainScore,
	searchPublicDomainScores,
	type PublicDomainSearchResult,
	type PublicDomainSource,
} from '../../api/publicDomain'
import type { LibraryData } from '../../types/song'
import { describeRequestFailure } from '../../utils/api'

const props = defineProps<{
	open: boolean
	libraryId: number
}>()

const emit = defineEmits<{
	close: []
	imported: [data: LibraryData, createdSongId: number]
}>()

const query = ref('')
const source = ref<PublicDomainSource>('all')
const isSearching = ref(false)
const hasSearched = ref(false)
const searchError = ref('')
const results = ref<PublicDomainSearchResult[]>([])

const selectedKey = ref<string | null>(null)
const isLoadingDetails = ref(false)
const isImporting = ref(false)

// Editable metadata form for the selected work
const editTitle = ref('')
const editComposer = ref('')
const editOpus = ref('')
const editKey = ref('')
const editYear = ref('')
const editGenre = ref('')
const editPublisher = ref('')
const selectedFileUrls = ref<string[]>([])

const selectedResult = computed<PublicDomainSearchResult | null>(() => {
	if (!selectedKey.value) return null
	return results.value.find((r) => getResultKey(r) === selectedKey.value) ?? null
})

function getResultKey(item: PublicDomainSearchResult): string {
	return `${item.source}:${item.externalId}`
}

function hydrateFormFromResult(item: PublicDomainSearchResult) {
	editTitle.value = item.title
	editComposer.value = item.composer
	editOpus.value = item.opus
	editKey.value = item.key
	editYear.value = item.year
	editGenre.value = item.genre
	editPublisher.value = item.publisher

	if (item.files.length > 0) {
		// Default to A4 PDF (or first PDF) so users get 1-click import out of the box
		const a4 = item.files.find((f) => f.format === 'pdf' && f.paperSize === 'a4')
		const firstPdf = a4 ?? item.files.find((f) => f.format === 'pdf') ?? item.files[0]
		selectedFileUrls.value = firstPdf ? [firstPdf.url] : []
	} else {
		selectedFileUrls.value = []
	}
}

async function runSearch() {
	const trimmed = query.value.trim()
	if (!trimmed || isSearching.value) return

	isSearching.value = true
	hasSearched.value = true
	searchError.value = ''
	selectedKey.value = null

	try {
		const res = await searchPublicDomainScores(trimmed, source.value, 18)
		results.value = res.results
		if (res.results.length > 0) {
			await selectResult(res.results[0])
		}
	} catch (err) {
		searchError.value = describeRequestFailure(err, t('sheetmusic', 'Public-domain catalog search failed.'))
		results.value = []
	} finally {
		isSearching.value = false
	}
}

async function selectResult(item: PublicDomainSearchResult) {
	const key = getResultKey(item)
	selectedKey.value = key
	hydrateFormFromResult(item)

	if (item.source === 'imslp' && item.pageTitle && !item.editions) {
		isLoadingDetails.value = true
		try {
			const details = await fetchImslpWorkDetails(item.pageTitle)
			if (details && selectedKey.value === key) {
				const idx = results.value.findIndex((r) => getResultKey(r) === key)
				if (idx !== -1) {
					results.value[idx] = details
				}
				hydrateFormFromResult(details)
			}
		} catch {
			// Keep search summary metadata if detailed wikitext lookup fails
		} finally {
			if (selectedKey.value === key) {
				isLoadingDetails.value = false
			}
		}
	}
}

function toggleFileUrl(url: string, checked: boolean) {
	const next = new Set(selectedFileUrls.value)
	if (checked) {
		next.add(url)
	} else {
		next.delete(url)
	}
	selectedFileUrls.value = Array.from(next)
}

async function handleImport() {
	const item = selectedResult.value
	if (!item || !editTitle.value.trim() || isImporting.value) return

	isImporting.value = true
	try {
		const res = await importPublicDomainScore(props.libraryId, {
			source: item.source,
			title: editTitle.value.trim(),
			composer: editComposer.value.trim(),
			opus: editOpus.value.trim(),
			key: editKey.value.trim(),
			year: editYear.value.trim(),
			genre: editGenre.value.trim(),
			publisher: editPublisher.value.trim(),
			license: item.license,
			sourceUrl: item.sourceUrl,
			fileUrls: item.directDownloadSupported ? selectedFileUrls.value : [],
		})

		if (res.warnings.length > 0) {
			showWarning(res.warnings[0])
		}

		const msg = res.downloadedFiles > 0
			? t('sheetmusic', 'Imported "{title}" with {count} file(s).', {
				title: editTitle.value.trim(),
				count: res.downloadedFiles,
			}, { escape: false })
			: t('sheetmusic', 'Imported "{title}" with pre-filled metadata.', {
				title: editTitle.value.trim(),
			}, { escape: false })
		showSuccess(msg)
		emit('imported', res.libraryData, res.createdSongId)
		emit('close')
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to import score.')))
	} finally {
		isImporting.value = false
	}
}

watch(() => props.open, (isOpen) => {
	if (!isOpen) {
		searchError.value = ''
	}
}, { immediate: true })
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
						:label="t('sheetmusic', 'Search by work title or composer…')"
						:placeholder="t('sheetmusic', 'e.g. Beethoven Sonata, Bach Prelude, Chopin Nocturne')"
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
					<div v-if="isSearching" :class="$style.emptyState">
						<NcLoadingIcon :size="28" />
						<span>{{ t('sheetmusic', 'Searching public-domain catalogs…') }}</span>
					</div>
					<div v-else-if="!hasSearched" :class="$style.emptyState">
						{{ t('sheetmusic', 'Search Mutopia Project for 1-click PDF & MIDI import, or IMSLP for metadata & edition lookup.') }}
					</div>
					<div v-else-if="results.length === 0" :class="$style.emptyState" data-test="pd-no-results">
						{{ t('sheetmusic', 'No matching public-domain scores found.') }}
					</div>
					<div v-else :class="$style.resultsList" data-test="pd-results-list">
						<button
							v-for="item in results"
							:key="getResultKey(item)"
							type="button"
							:class="[$style.resultRow, selectedKey === getResultKey(item) && $style.resultRowActive]"
							:data-test="`pd-result-${item.source}-${item.externalId}`"
							@click="selectResult(item)">
							<div :class="$style.resultHeader">
								<span :class="$style.resultTitle">{{ item.title }}</span>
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
						</button>
					</div>
				</div>

				<div :class="$style.detailsPane">
					<div v-if="!selectedResult" :class="$style.emptyState">
						{{ t('sheetmusic', 'Select a score to review metadata and import options.') }}
					</div>
					<div v-else :class="$style.detailsForm" data-test="pd-details-pane">
						<div :class="$style.detailsHeader">
							<h3 :class="$style.detailsTitle">{{ t('sheetmusic', 'Import Metadata') }}</h3>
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
							<p :class="$style.imslpNoticeText">
								{{ t('sheetmusic', 'Importing creates the song with pre-filled metadata and an IMSLP reference link. Use "Open on IMSLP" to download the PDF in your browser and upload it to the song.') }}
							</p>
							<div v-if="selectedResult.editions && selectedResult.editions.length > 0" :class="$style.editionsList">
								<span :class="$style.sectionLabel">
									{{ t('sheetmusic', 'Available IMSLP editions ({count})', { count: selectedResult.editions.length }) }}
								</span>
								<ul :class="$style.editionsUl">
									<li v-for="ed in selectedResult.editions.slice(0, 6)" :key="ed.fileName">
										{{ ed.description }}
										<span v-if="ed.copyright" :class="$style.editionMeta">({{ ed.copyright }})</span>
									</li>
								</ul>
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
				:disabled="!selectedResult || !editTitle.trim() || isImporting"
				data-test="pd-import-submit"
				@click="handleImport">
				<template #icon>
					<NcLoadingIcon v-if="isImporting" :size="18" />
					<DownloadIcon v-else :size="18" />
				</template>
				{{ isImporting ? t('sheetmusic', 'Importing…') : t('sheetmusic', 'Import into Library') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style module>
.dialogBody {
	display: flex;
	flex-direction: column;
	gap: 12px;
	min-height: 420px;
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
	grid-template-columns: minmax(260px, 1fr) minmax(300px, 1.15fr);
	gap: 14px;
	min-height: 340px;
	max-height: 58vh;
}

.resultsPane,
.detailsPane {
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	background: var(--color-main-background);
	overflow-y: auto;
	padding: 10px;
	display: flex;
	flex-direction: column;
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
	flex-direction: column;
	gap: 4px;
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
	gap: 6px;
	padding: 10px;
	border-radius: var(--border-radius);
	border: 1px solid var(--color-border);
	background: var(--color-background-hover);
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

.editionMeta {
	color: var(--color-text-maxcontrast);
}

@media (max-width: 768px) {
	.splitPane {
		grid-template-columns: 1fr;
		max-height: none;
	}
}
</style>

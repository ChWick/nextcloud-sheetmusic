/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { showError, showSuccess, showWarning } from '@nextcloud/dialogs'
import { translate as t } from '@nextcloud/l10n'
import { computed, ref, shallowRef, watch } from 'vue'
import {
	fetchImslpWorkDetails,
	fetchPublicDomainAssetBytes,
	getPublicDomainAssetUrl,
	importPublicDomainScore,
	searchPublicDomainScores,
	type PublicDomainSearchResult,
	type PublicDomainSource,
} from '../api/publicDomain'
import { uploadSongFile } from '../api/songFiles'
import type { LibraryData, Song } from '../types/song'
import { describeRequestFailure } from '../utils/api'
import { findExistingSongForPublicDomainResult } from '../utils/public-domain-dedup'
import {
	groupResultsByWork,
	mergeMovementPdfsWithBookmarks,
	pickPreferredPdfFile,
} from '../utils/public-domain-grouping'

export interface UsePublicDomainImportOptions {
	getOpen: () => boolean
	getLibraryId: () => number
	getExistingSongs: () => Song[]
	onImported: (data: LibraryData, createdSongId: number) => void
	onClose: () => void
}

export function usePublicDomainImport(options: UsePublicDomainImportOptions) {
	const query = ref('')
	const source = ref<PublicDomainSource>('all')
	const isSearching = ref(false)
	const isLoadingMore = ref(false)
	const hasSearched = ref(false)
	const hasMore = ref(false)
	const nextStartAt = ref(0)
	const searchError = ref('')
	const results = shallowRef<PublicDomainSearchResult[]>([])

	const selectedKey = ref<string | null>(null)
	const checkedKeys = shallowRef<Set<string>>(new Set())
	const groupByWork = ref(true)
	const paperPreference = ref<'a4' | 'letter'>('a4')
	const isLoadingDetails = ref(false)
	const isImporting = ref(false)
	const importProgressText = ref('')
	const previewLoadFailed = ref(false)
	const activePreviewOverride = ref<string | null>(null)
	const activeImslpEditionId = ref<string | null>(null)
	const stagedImslpFiles = shallowRef<File[]>([])
	const isDropzoneActive = ref(false)
	const imslpFileInputRef = ref<HTMLInputElement | null>(null)

	const editTitle = ref('')
	const editComposer = ref('')
	const editOpus = ref('')
	const editKey = ref('')
	const editYear = ref('')
	const editGenre = ref('')
	const editPublisher = ref('')
	const selectedFileUrls = ref<string[]>([])

	function getResultKey(item: PublicDomainSearchResult): string {
		return `${item.source}:${item.externalId}`
	}

	function getExistingLibrarySong(item: PublicDomainSearchResult): Song | null {
		return findExistingSongForPublicDomainResult(item, options.getExistingSongs())
	}

	const selectedResult = computed<PublicDomainSearchResult | null>(() => {
		if (!selectedKey.value) return null
		return results.value.find((r) => getResultKey(r) === selectedKey.value) ?? null
	})

	const selectedPreviewUrl = computed(() => {
		const raw = activePreviewOverride.value || selectedResult.value?.previewUrl || ''
		if (!raw) return ''
		return getPublicDomainAssetUrl(raw)
	})

	const selectedImslpEdition = computed(() => {
		const item = selectedResult.value
		if (!item || item.source !== 'imslp' || !item.editions?.length) return null
		const targetId = activeImslpEditionId.value ?? item.selectedEditionId ?? null
		if (targetId) {
			const found = item.editions.find((e) => e.imslpId === targetId)
			if (found) return found
		}
		return item.editions[0] ?? null
	})

	const directImslpDownloadUrl = computed(() => {
		const id = selectedImslpEdition.value?.imslpId
		return id ? `https://imslp.org/wiki/Special:ImagefromIndex/${id}` : ''
	})

	const checkedResults = computed<PublicDomainSearchResult[]>(() =>
		results.value.filter((r) => checkedKeys.value.has(getResultKey(r))),
	)

	const isBatchMode = computed(() => checkedResults.value.length > 1)
	const groupedBatchWorks = computed(() => groupResultsByWork(checkedResults.value))

	function hydrateFormFromResult(item: PublicDomainSearchResult) {
		previewLoadFailed.value = false
		stagedImslpFiles.value = []
		isDropzoneActive.value = false
		const preselectedEdition = item.selectedEditionId
			? item.editions?.find((e) => e.imslpId === item.selectedEditionId)
			: item.editions?.[0]
		activeImslpEditionId.value = preselectedEdition?.imslpId ?? null
		activePreviewOverride.value = preselectedEdition?.previewUrl ?? null
		editTitle.value = item.title ?? ''
		editComposer.value = item.composer ?? ''
		editOpus.value = item.opus ?? ''
		editKey.value = item.key ?? ''
		editYear.value = item.year ?? ''
		editGenre.value = item.genre ?? ''
		editPublisher.value = item.publisher ?? ''

		if (item.files.length > 0) {
			const preferred = pickPreferredPdfFile(item.files, paperPreference.value) ?? item.files[0]
			selectedFileUrls.value = preferred ? [preferred.url] : []
		} else {
			selectedFileUrls.value = []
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
						const next = [...results.value]
						next[idx] = details
						results.value = next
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

	async function runSearch() {
		const trimmed = query.value.trim()
		if (!trimmed || isSearching.value) return

		isSearching.value = true
		hasSearched.value = true
		searchError.value = ''
		selectedKey.value = null
		checkedKeys.value = new Set()
		hasMore.value = false
		nextStartAt.value = 0

		try {
			const res = await searchPublicDomainScores(trimmed, source.value, 20, 0)
			results.value = res.results
			hasMore.value = res.hasMore
			nextStartAt.value = res.nextStartAt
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

	async function loadMoreResults() {
		const trimmed = query.value.trim()
		if (!trimmed || !hasMore.value || isLoadingMore.value) return

		isLoadingMore.value = true
		try {
			const res = await searchPublicDomainScores(trimmed, source.value, 20, nextStartAt.value)
			const existing = new Set(results.value.map((r) => getResultKey(r)))
			const fresh = res.results.filter((r) => !existing.has(getResultKey(r)))
			results.value = [...results.value, ...fresh]
			hasMore.value = res.hasMore
			nextStartAt.value = res.nextStartAt
		} catch (err) {
			showError(describeRequestFailure(err, t('sheetmusic', 'Failed to load more results.')))
		} finally {
			isLoadingMore.value = false
		}
	}

	function toggleChecked(item: PublicDomainSearchResult, checked: boolean) {
		const next = new Set(checkedKeys.value)
		const key = getResultKey(item)
		if (checked) {
			next.add(key)
		} else {
			next.delete(key)
		}
		checkedKeys.value = next
	}

	function selectAllResults() {
		checkedKeys.value = new Set(results.value.map((r) => getResultKey(r)))
	}

	function clearSelection() {
		checkedKeys.value = new Set()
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

	function selectImslpEdition(ed: { imslpId?: string; previewUrl?: string }) {
		activeImslpEditionId.value = ed.imslpId ?? null
		if (ed.previewUrl) {
			previewLoadFailed.value = false
			activePreviewOverride.value = ed.previewUrl
		}
	}

	function addStagedImslpFiles(fileList: FileList | File[] | null) {
		if (!fileList) return
		const incoming = Array.from(fileList).filter((f) =>
			f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
		)
		if (incoming.length === 0) return
		stagedImslpFiles.value = [...stagedImslpFiles.value, ...incoming]
	}

	function handleImslpFileInputChange(event: Event) {
		const input = event.target as HTMLInputElement
		addStagedImslpFiles(input.files)
		input.value = ''
	}

	function handleImslpDrop(event: DragEvent) {
		isDropzoneActive.value = false
		addStagedImslpFiles(event.dataTransfer?.files ?? null)
	}

	function removeStagedImslpFile(index: number) {
		stagedImslpFiles.value = stagedImslpFiles.value.filter((_, i) => i !== index)
	}

	async function handleBatchImport() {
		isImporting.value = true
		importProgressText.value = ''
		let latestLibraryData: LibraryData | null = null
		let lastCreatedSongId = 0
		let importedSongs = 0
		let totalBookmarks = 0
		const libraryId = options.getLibraryId()

		try {
			if (groupByWork.value) {
				const groups = groupedBatchWorks.value
				for (let i = 0; i < groups.length; i++) {
					const group = groups[i]
					importProgressText.value = t('sheetmusic', 'Importing {current}/{total}: {title}…', {
						current: i + 1,
						total: groups.length,
						title: group.workTitle,
					}, { escape: false })

					const pdfMovements = group.items
						.map((entry) => {
							const pdf = pickPreferredPdfFile(entry.result.files, paperPreference.value)
							return pdf ? { label: entry.movementLabel, pdfUrl: pdf.url } : null
						})
						.filter((x): x is { label: string; pdfUrl: string } => x !== null)

					if (pdfMovements.length > 1) {
						const merged = await mergeMovementPdfsWithBookmarks(
							group.workTitle,
							pdfMovements,
							fetchPublicDomainAssetBytes,
						)
						const created = await importPublicDomainScore(libraryId, {
							source: group.source,
							title: group.workTitle,
							composer: group.composer,
							opus: group.opus,
							key: group.key,
							year: group.year,
							genre: group.genre,
							publisher: group.publisher,
							license: group.license,
							sourceUrl: group.sourceUrl,
							externalId: group.items[0]?.result.externalId ?? '',
							fileUrls: [],
							bookmarks: merged.bookmarks,
						})
						const pdfFile = new File(
							[merged.mergedBytes as Uint8Array<ArrayBuffer>],
							merged.fileName,
							{ type: 'application/pdf' },
						)
						const uploadRes = await uploadSongFile(libraryId, created.createdSongId, pdfFile, {
							pageCount: merged.totalPages,
							category: 'score',
							provenance: {
								edition: group.source === 'mutopia' ? 'Mutopia Typeset' : undefined,
								publisher: group.publisher || undefined,
								license: group.license || undefined,
								sourceUrl: group.sourceUrl || undefined,
								externalId: group.items[0]?.result.externalId || undefined,
							},
						})
						latestLibraryData = (uploadRes.data?.ocs?.data ?? created.libraryData) as LibraryData
						lastCreatedSongId = created.createdSongId
						importedSongs++
						totalBookmarks += merged.bookmarks.length
					} else {
						const single = group.items[0].result
						const pdf = pickPreferredPdfFile(single.files, paperPreference.value)
						const res = await importPublicDomainScore(libraryId, {
							source: single.source,
							title: group.workTitle,
							composer: single.composer,
							opus: single.opus,
							key: single.key,
							year: single.year,
							genre: single.genre,
							publisher: single.publisher,
							license: single.license,
							sourceUrl: single.sourceUrl,
							externalId: single.externalId,
							fileUrls: single.directDownloadSupported && pdf ? [pdf.url] : [],
						})
						latestLibraryData = res.libraryData
						lastCreatedSongId = res.createdSongId
						importedSongs++
					}
				}
			} else {
				const items = checkedResults.value
				for (let i = 0; i < items.length; i++) {
					const item = items[i]
					importProgressText.value = t('sheetmusic', 'Importing {current}/{total}: {title}…', {
						current: i + 1,
						total: items.length,
						title: item.title,
					}, { escape: false })
					const pdf = pickPreferredPdfFile(item.files, paperPreference.value)
					const res = await importPublicDomainScore(libraryId, {
						source: item.source,
						title: item.title,
						composer: item.composer,
						opus: item.opus,
						key: item.key,
						year: item.year,
						genre: item.genre,
						publisher: item.publisher,
						license: item.license,
						sourceUrl: item.sourceUrl,
						externalId: item.externalId,
						fileUrls: item.directDownloadSupported && pdf ? [pdf.url] : [],
					})
					latestLibraryData = res.libraryData
					lastCreatedSongId = res.createdSongId
					importedSongs++
				}
			}

			if (latestLibraryData) {
				const msg = totalBookmarks > 0
					? t('sheetmusic', 'Imported {songs} song(s) with {bookmarks} movement bookmark(s).', {
						songs: importedSongs,
						bookmarks: totalBookmarks,
					})
					: t('sheetmusic', 'Imported {songs} song(s) into your library.', {
						songs: importedSongs,
					})
				showSuccess(msg)
				options.onImported(latestLibraryData, lastCreatedSongId)
				options.onClose()
			}
		} catch (err) {
			showError(describeRequestFailure(err, t('sheetmusic', 'Failed to import selected scores.')))
		} finally {
			isImporting.value = false
			importProgressText.value = ''
		}
	}

	async function handleImport() {
		if (isImporting.value) return
		if (isBatchMode.value) {
			await handleBatchImport()
			return
		}

		const item = selectedResult.value
		if (!item || !editTitle.value.trim()) return

		isImporting.value = true
		const libraryId = options.getLibraryId()
		try {
			const res = await importPublicDomainScore(libraryId, {
				source: item.source,
				title: String(editTitle.value ?? '').trim(),
				composer: String(editComposer.value ?? '').trim(),
				opus: String(editOpus.value ?? '').trim(),
				key: String(editKey.value ?? '').trim(),
				year: String(editYear.value ?? '').trim(),
				genre: String(editGenre.value ?? '').trim(),
				publisher: String(editPublisher.value ?? '').trim(),
				license: item.license ?? '',
				sourceUrl: item.sourceUrl ?? '',
				externalId: item.externalId ?? '',
				edition: selectedImslpEdition.value?.description ?? '',
				editor: selectedImslpEdition.value?.editor ?? '',
				fileUrls: item.directDownloadSupported ? selectedFileUrls.value : [],
			})

			let finalLibraryData = res.libraryData
			let attachedCount = res.downloadedFiles

			if (item.source === 'imslp' && stagedImslpFiles.value.length > 0) {
				const imslpProvenance = {
					edition: selectedImslpEdition.value?.description || undefined,
					publisher: String(editPublisher.value ?? '').trim() || undefined,
					editor: selectedImslpEdition.value?.editor || undefined,
					license: selectedImslpEdition.value?.copyright || item.license || undefined,
					sourceUrl: directImslpDownloadUrl.value || item.sourceUrl || undefined,
					externalId: selectedImslpEdition.value?.imslpId || item.externalId || undefined,
				}
				for (const file of stagedImslpFiles.value) {
					const uploadRes = await uploadSongFile(libraryId, res.createdSongId, file, {
						category: 'score',
						provenance: imslpProvenance,
					})
					finalLibraryData = (uploadRes?.data?.ocs?.data ?? finalLibraryData) as LibraryData
					attachedCount++
				}
			}

			if (Array.isArray(res?.warnings) && res.warnings.length > 0) {
				showWarning(res.warnings[0])
			}

			const importedTitle = String(editTitle.value ?? '').trim()
			const msg = attachedCount > 0
				? t('sheetmusic', 'Imported "{title}" with {count} file(s).', {
					title: importedTitle,
					count: attachedCount,
				}, { escape: false })
				: t('sheetmusic', 'Imported "{title}" with pre-filled metadata.', {
					title: importedTitle,
				}, { escape: false })
			showSuccess(msg)
			options.onImported(finalLibraryData, res.createdSongId)
			options.onClose()
		} catch (err) {
			console.error('Public-domain import failed:', err)
			showError(describeRequestFailure(err, t('sheetmusic', 'Failed to import score.')))
		} finally {
			isImporting.value = false
		}
	}

	watch(options.getOpen, (isOpen) => {
		if (!isOpen) {
			searchError.value = ''
			importProgressText.value = ''
		}
	}, { immediate: true })

	return {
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
	}
}

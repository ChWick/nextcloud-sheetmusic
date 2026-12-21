import type { ComputedRef, Ref, ShallowRef } from 'vue'
import type { LibraryData, Song, SongFile } from '../../types/song'
import type { PageCrop } from './crop-types'
import type { PdfPageResolutionSummary } from './pdf-enhance-engine'
import type { ScanOperation } from './scan-types'
import type { JoinLayout, JoinPagePlacementBox } from './pdf-join-engine'
import type { PageOrientation, PaperSizeId } from './pdf-place-on-page-engine'
import type { PlaceOnPageModalResult } from './pdf-ui-types'
import { nextTick, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { PDFDocument } from 'pdf-lib'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { updateSongFile } from '../../api/songFiles'
import { describeRequestFailure } from '../../utils/api'
import { getFileName } from '../../utils/file'
import { fetchUncachedBinaryFile } from '../../utils/file-binary'
import { destroyPdfJsDocument, loadPdfJsDocument } from '../../utils/pdfjs'
import { inspectPdfDocumentResolutions, pruneUnreferencedPdfObjects } from './pdf-enhance-engine'
import { executeJoinTwoPages } from './pdf-join-engine'
import { executePlaceOnPage, PAPER_SIZES } from './pdf-place-on-page-engine'
import { applyPdfPageEdits, formatPdfSaveSuccessMessage } from './pdf-save-pipeline'

export interface ExecuteJoinOptions {
	pageA: number
	pageB: number
	layout: JoinLayout
	fitToStandardPage: boolean
	scaleToFit: boolean
	gap: number
	scaleA?: number
	scaleB?: number
	paperSize?: PaperSizeId
	orientation?: PageOrientation
	boxA?: JoinPagePlacementBox
	boxB?: JoinPagePlacementBox
}

export interface UsePdfDocumentActionsOptions {
	song: ComputedRef<Song>
	libraryId: ComputedRef<number>
	targetFile: ComputedRef<SongFile | undefined>
	totalPages: Ref<number>
	originalPdfBytes: ShallowRef<Uint8Array | null>
	activePdfDoc: ShallowRef<any>
	pageRotations: Ref<number[]>
	pageRotateCropToOriginal: Ref<Record<number, boolean>>
	pageCrops: Ref<Record<number, PageCrop>>
	pageEnhancements: Ref<Record<number, ScanOperation[]>>
	deletedPages: Ref<Set<number>>
	hasAnyJoin: Ref<boolean>
	hasAnyPlace: Ref<boolean>
	hasAnyEnhance: ComputedRef<boolean>
	thumbnailCanvases: Ref<Record<number, HTMLCanvasElement>>
	selectedPages: Ref<number[]>
	isPageEnhanced: (pageNum: number) => boolean
	cleanupThumbnailObserver: () => void
	initThumbnailObserver: (pdf: any) => void
	resetEditsForPageCount: (pageCount: number) => void
	reindexEditsAfterJoin: (pageA: number, pageB: number) => void
	clearEditsForPlacedPages: (pageNums: number[]) => void
	initSplitSegments: (pageCount: number, title: string) => void
	initBookmarksFromSong: (bookmarks: Song['bookmarks']) => void
	onSaved: (data: LibraryData, songId?: number) => void
}

export function usePdfDocumentActions(options: UsePdfDocumentActionsOptions) {
	const isLoading = ref(false)
	const isSaving = ref(false)
	const saveProgressPercent = ref(0)
	const saveProgressText = ref('')
	const saveProgressCurrent = ref(0)
	const saveProgressTotal = ref(0)
	const errorMessage = ref('')
	const pageResolutions = ref<PdfPageResolutionSummary[]>([])

	async function refreshPageResolutions(pdf: any) {
		if (!pdf) {
			pageResolutions.value = []
			return
		}
		try {
			pageResolutions.value = await inspectPdfDocumentResolutions(pdf, 25)
		} catch {
			pageResolutions.value = []
		}
	}

	async function yieldToBrowser() {
		await nextTick()
		await new Promise<void>((resolve) => setTimeout(resolve, 0))
	}

	async function updateSaveProgress(
		percent: number,
		text: string,
		current = 0,
		total = 0,
		shouldYield = true,
	) {
		saveProgressPercent.value = Math.max(0, Math.min(100, Math.round(percent)))
		saveProgressText.value = text
		saveProgressCurrent.value = current
		saveProgressTotal.value = total
		if (shouldYield) {
			await yieldToBrowser()
		} else {
			await nextTick()
		}
	}

	function resetSaveProgress() {
		saveProgressPercent.value = 0
		saveProgressText.value = ''
		saveProgressCurrent.value = 0
		saveProgressTotal.value = 0
	}

	async function disposeActivePdfDoc() {
		options.cleanupThumbnailObserver()
		if (options.activePdfDoc.value) {
			await destroyPdfJsDocument(options.activePdfDoc.value)
			options.activePdfDoc.value = null
		}
	}

	async function reloadRenderedPdf(newBytes: Uint8Array, pageCount: number) {
		await disposeActivePdfDoc()
		const pdf = await loadPdfJsDocument(newBytes.slice())
		options.activePdfDoc.value = pdf
		options.totalPages.value = pageCount
		void refreshPageResolutions(pdf)

		options.thumbnailCanvases.value = {}
		await nextTick()
		options.initThumbnailObserver(pdf)
	}

	async function loadPdf() {
		const targetFile = options.targetFile.value
		if (!targetFile?.path) {
			errorMessage.value = t('sheetmusic', 'No PDF file found for this song.')
			showError(errorMessage.value)
			return
		}

		isLoading.value = true
		errorMessage.value = ''
		options.pageRotations.value = []
		options.pageRotateCropToOriginal.value = {}
		options.pageCrops.value = {}
		options.pageEnhancements.value = {}
		options.deletedPages.value = new Set()
		options.hasAnyJoin.value = false
		options.hasAnyPlace.value = false
		options.thumbnailCanvases.value = {}
		options.selectedPages.value = []

		try {
			await disposeActivePdfDoc()

			const bytes = await fetchUncachedBinaryFile(
				targetFile.path,
				`${targetFile.id}-${options.song.value.lastModified ?? ''}-${Date.now()}`,
			)
			options.originalPdfBytes.value = bytes

			// Pass an independent clone to pdf.js because its worker transfers/detaches the ArrayBuffer
			const pdf = await loadPdfJsDocument(bytes.slice())

			options.activePdfDoc.value = pdf
			options.totalPages.value = pdf.numPages
			options.resetEditsForPageCount(pdf.numPages)
			void refreshPageResolutions(pdf)

			// Initialize split segments: default with 1 segment covering all pages
			options.initSplitSegments(pdf.numPages, options.song.value.title)
			options.initBookmarksFromSong(options.song.value.bookmarks)

			await nextTick()
			options.initThumbnailObserver(pdf)
		} catch (err: any) {
			console.error('Failed to load PDF:', err)
			errorMessage.value = t('sheetmusic', 'Failed to load PDF document: {error}', {
				error: err?.message ?? String(err),
			}, { escape: false })
			showError(errorMessage.value)
		} finally {
			isLoading.value = false
		}
	}

	async function handleExecutePlaceOnPage(placeOptions: PlaceOnPageModalResult) {
		if (!options.originalPdfBytes.value) return
		isLoading.value = true
		errorMessage.value = ''

		try {
			const pdfDoc = await PDFDocument.load(options.originalPdfBytes.value)
			const pageNums = placeOptions.scope === 'all'
				? Array.from({ length: pdfDoc.getPageCount() }, (_, i) => i + 1)
				: [placeOptions.pageNum]
			const pageIndices = pageNums.map((p) => p - 1)

			await executePlaceOnPage(pdfDoc, {
				pageIndices,
				paperSize: placeOptions.paperSize,
				orientation: placeOptions.orientation,
				verticalAlign: placeOptions.verticalAlign,
				horizontalAlign: placeOptions.horizontalAlign,
				margin: placeOptions.margin,
				scaleMode: placeOptions.scaleMode,
				scalePercent: placeOptions.scalePercent,
				crops: options.pageCrops.value,
				rotations: options.pageRotations.value,
			})

			await pruneUnreferencedPdfObjects(pdfDoc)
			const newBytes = await pdfDoc.save()
			options.originalPdfBytes.value = newBytes
			options.clearEditsForPlacedPages(pageNums)

			await reloadRenderedPdf(newBytes, pdfDoc.getPageCount())

			const paperLabel = PAPER_SIZES[placeOptions.paperSize as PaperSizeId]?.label ?? 'A4'
			const msg = placeOptions.scope === 'all' && pageNums.length > 1
				? t('sheetmusic', 'Placed all {count} pages onto {size} in "{title}".', {
					count: pageNums.length,
					size: paperLabel,
					title: options.song.value.title,
				}, { escape: false })
				: t('sheetmusic', 'Placed page {page} onto {size} in "{title}".', {
					page: placeOptions.pageNum,
					size: paperLabel,
					title: options.song.value.title,
				}, { escape: false })
			showSuccess(msg)
		} catch (err: any) {
			console.error('Failed to place pages onto blank page:', err)
			const detail = describeRequestFailure(err, err?.message ?? String(err))
			errorMessage.value = t('sheetmusic', 'Failed to place pages onto blank page: {error}', {
				error: detail,
			}, { escape: false })
			showError(errorMessage.value)
		} finally {
			isLoading.value = false
		}
	}

	async function handleExecuteJoin(joinOptions: ExecuteJoinOptions) {
		if (!options.originalPdfBytes.value) return
		isLoading.value = true
		errorMessage.value = ''

		try {
			const pdfDoc = await PDFDocument.load(options.originalPdfBytes.value)
			const cropA = options.pageCrops.value[joinOptions.pageA]
			const cropB = options.pageCrops.value[joinOptions.pageB]
			const rotA = options.pageRotations.value[joinOptions.pageA - 1] ?? 0
			const rotB = options.pageRotations.value[joinOptions.pageB - 1] ?? 0

			await executeJoinTwoPages(pdfDoc, {
				pageIdx1: joinOptions.pageA - 1,
				pageIdx2: joinOptions.pageB - 1,
				layout: joinOptions.layout,
				fitToStandardPage: joinOptions.fitToStandardPage,
				scaleToFit: joinOptions.scaleToFit,
				gap: joinOptions.gap,
				crop1: cropA,
				crop2: cropB,
				rotation1: rotA,
				rotation2: rotB,
				scale1: joinOptions.scaleA,
				scale2: joinOptions.scaleB,
				paperSize: joinOptions.paperSize,
				orientation: joinOptions.orientation,
				box1: joinOptions.boxA,
				box2: joinOptions.boxB,
			})

			await pruneUnreferencedPdfObjects(pdfDoc)
			const newBytes = await pdfDoc.save()
			options.originalPdfBytes.value = newBytes
			options.reindexEditsAfterJoin(joinOptions.pageA, joinOptions.pageB)

			await reloadRenderedPdf(newBytes, pdfDoc.getPageCount())

			showSuccess(t('sheetmusic', 'Joined pages {pageA} and {pageB} in "{title}".', {
				pageA: joinOptions.pageA,
				pageB: joinOptions.pageB,
				title: options.song.value.title,
			}, { escape: false }))
		} catch (err: any) {
			console.error('Failed to join pages:', err)
			const detail = describeRequestFailure(err, err?.message ?? String(err))
			errorMessage.value = t('sheetmusic', 'Failed to join pages: {error}', {
				error: detail,
			}, { escape: false })
			showError(errorMessage.value)
		} finally {
			isLoading.value = false
		}
	}

	async function saveRotationsAndCrops() {
		const targetFile = options.targetFile.value
		if (!options.originalPdfBytes.value || !targetFile) return
		isSaving.value = true
		errorMessage.value = ''
		const activeTotal = Math.max(1, options.totalPages.value - options.deletedPages.value.size)
		await updateSaveProgress(5, t('sheetmusic', 'Preparing PDF document…'), 0, activeTotal, options.hasAnyEnhance.value)

		try {
			const pdfDoc = await PDFDocument.load(options.originalPdfBytes.value)
			const {
				modifiedRotations,
				modifiedCrops,
				modifiedDeletions,
				modifiedEnhancements,
			} = await applyPdfPageEdits({
				pdfDoc,
				activePdfDoc: options.activePdfDoc.value,
				totalPages: options.totalPages.value,
				pageRotations: options.pageRotations.value,
				pageRotateCropToOriginal: options.pageRotateCropToOriginal.value,
				pageCrops: options.pageCrops.value,
				pageEnhancements: options.pageEnhancements.value,
				deletedPages: options.deletedPages.value,
				isPageEnhanced: options.isPageEnhanced,
				yieldToBrowser,
				onProgress: updateSaveProgress,
			})

			if (pdfDoc.getPageCount() === 0) {
				throw new Error(t('sheetmusic', 'Cannot save a PDF with no pages.'))
			}

			if (!modifiedRotations && !modifiedCrops && !modifiedDeletions && !modifiedEnhancements && !options.hasAnyJoin.value && !options.hasAnyPlace.value) {
				showSuccess(t('sheetmusic', 'No changes to save.'))
				isSaving.value = false
				return
			}

			await updateSaveProgress(85, t('sheetmusic', 'Encoding final PDF document…'), activeTotal, activeTotal, modifiedEnhancements)
			await pruneUnreferencedPdfObjects(pdfDoc)
			const modifiedBytes = await pdfDoc.save()
			const fileName = getFileName(targetFile.path) || 'modified.pdf'
			const modifiedFile = new File([modifiedBytes as Uint8Array<ArrayBuffer>], fileName, { type: 'application/pdf' })

			// Update existing file in-place, preserving file ID and triggering Nextcloud file versioning
			await updateSaveProgress(92, t('sheetmusic', 'Uploading PDF to server…'), activeTotal, activeTotal, modifiedEnhancements)
			const uploadRes = await updateSongFile(options.libraryId.value, options.song.value.id, targetFile.id, modifiedFile)

			await updateSaveProgress(100, t('sheetmusic', 'Saved!'), activeTotal, activeTotal, false)
			const data = uploadRes.data.ocs.data as LibraryData
			const songTitle = options.song.value.title || t('sheetmusic', 'Song')
			showSuccess(formatPdfSaveSuccessMessage(songTitle, {
				modifiedRotations,
				modifiedCrops,
				modifiedDeletions,
				modifiedEnhancements,
				hasAnyJoin: options.hasAnyJoin.value,
				hasAnyPlace: options.hasAnyPlace.value,
			}))
			options.onSaved(data, options.song.value.id)
		} catch (err: any) {
			console.error('Failed to save modified PDF:', err)
			const detail = describeRequestFailure(err, err?.message ?? String(err))
			errorMessage.value = t('sheetmusic', 'Failed to save PDF: {error}', {
				error: detail,
			}, { escape: false })
			showError(errorMessage.value)
		} finally {
			isSaving.value = false
			resetSaveProgress()
		}
	}

	return {
		isLoading,
		isSaving,
		saveProgressPercent,
		saveProgressText,
		saveProgressCurrent,
		saveProgressTotal,
		errorMessage,
		pageResolutions,
		refreshPageResolutions,
		yieldToBrowser,
		updateSaveProgress,
		resetSaveProgress,
		disposeActivePdfDoc,
		loadPdf,
		handleExecutePlaceOnPage,
		handleExecuteJoin,
		saveRotationsAndCrops,
	}
}

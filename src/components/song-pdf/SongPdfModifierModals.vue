<script setup lang="ts">
import type { LibraryData, Song, SongFile } from '../../types/song'
import type { PageCrop } from './crop-types'
import type { ScanOperation } from './scan-types'
import type { FileVersionInfo } from './SongPdfVersionsModal.vue'
import type { PlaceOnPageModalResult } from './SongPdfPlaceOnPageModal.vue'
import type { ExecuteJoinOptions } from './usePdfDocumentActions'
import { translate as t } from '@nextcloud/l10n'
import ConfirmDeleteDialog from '../ConfirmDeleteDialog.vue'
import SongPageOrderModal from './SongPageOrderModal.vue'
import SongPageOrderZoomModal from './SongPageOrderZoomModal.vue'
import SongPdfCropModal from './SongPdfCropModal.vue'
import SongPdfEnhanceModal from './SongPdfEnhanceModal.vue'
import SongPdfJoinModal from './SongPdfJoinModal.vue'
import SongPdfMergeModal from './SongPdfMergeModal.vue'
import SongPdfPlaceOnPageModal from './SongPdfPlaceOnPageModal.vue'
import SongPdfRotateModal from './SongPdfRotateModal.vue'
import SongPdfVersionsModal from './SongPdfVersionsModal.vue'

defineProps<{
	song: Song
	libraryId: number
	targetFile?: SongFile
	songPdfFiles: SongFile[]
	totalPages: number
	activePdfDoc: any
	pageRotations: number[]
	pageRotateCropToOriginal: Record<number, boolean>
	pageCrops: Record<number, PageCrop>
	pageEnhancements: Record<number, ScanOperation[]>
	hasAnyChange: boolean
	joinModalPageA: number
	joinModalPageB: number
	placeOnPageInitialPage: number
	fileVersions: FileVersionInfo[]
	isLoadingVersions: boolean
	isRevertingVersion: boolean
	isDiscardConfirmOpen: boolean
	discardConfirmMessage: string
	zoomPageNum: number
	zoomHighResCache: Record<number, string>
	zoomThumbnailUrl?: string
	isLoadingZoomHighRes: boolean
}>()

const isCropModalOpen = defineModel<boolean>('isCropModalOpen', { required: true })
const cropModalPage = defineModel<number>('cropModalPage', { required: true })
const isJoinModalOpen = defineModel<boolean>('isJoinModalOpen', { required: true })
const isPlaceOnPageModalOpen = defineModel<boolean>('isPlaceOnPageModalOpen', { required: true })
const isRotateModalOpen = defineModel<boolean>('isRotateModalOpen', { required: true })
const rotateModalPage = defineModel<number>('rotateModalPage', { required: true })
const isEnhanceModalOpen = defineModel<boolean>('isEnhanceModalOpen', { required: true })
const enhanceModalPage = defineModel<number>('enhanceModalPage', { required: true })
const isVersionsModalOpen = defineModel<boolean>('isVersionsModalOpen', { required: true })
const isPageOrderModalOpen = defineModel<boolean>('isPageOrderModalOpen', { required: true })
const isMergePdfsModalOpen = defineModel<boolean>('isMergePdfsModalOpen', { required: true })
const isZoomModalOpen = defineModel<boolean>('isZoomModalOpen', { required: true })

const emit = defineEmits<{
	'apply-crop': [crop: PageCrop, scope: 'current' | 'all']
	'execute-join': [options: ExecuteJoinOptions]
	'execute-place-on-page': [options: PlaceOnPageModalResult]
	'apply-custom-rotation': [angle: number, scope: 'current' | 'all', cropToOriginalSize?: boolean]
	'apply-enhancements': [operations: ScanOperation[], scope: 'current' | 'all']
	'discard-unsaved': []
	'revert-version': [revision: number]
	'page-order-saved': [data: LibraryData]
	'cancel-discard': []
	'confirm-discard': []
	'pdfs-merged': [data: LibraryData]
	'go-to-zoom-page': [pageNum: number]
}>()
</script>

<template>
	<!-- Page Crop Modal -->
	<SongPdfCropModal
		v-model:open="isCropModalOpen"
		:page-num="cropModalPage"
		:total-pages="totalPages"
		:pdf="activePdfDoc"
		:initial-crop="pageCrops[cropModalPage]"
		:all-pages-count="totalPages"
		:rotation="pageRotations[cropModalPage - 1]"
		@apply="(crop, scope) => emit('apply-crop', crop, scope)"
		@change-page="cropModalPage = $event" />

	<!-- Page Join Modal -->
	<SongPdfJoinModal
		v-model:open="isJoinModalOpen"
		:pdf="activePdfDoc"
		:total-pages="totalPages"
		:initial-page-a="joinModalPageA"
		:initial-page-b="joinModalPageB"
		:page-crops="pageCrops"
		:page-rotations="pageRotations"
		@join="emit('execute-join', $event)" />

	<!-- Place on Blank Page Modal -->
	<SongPdfPlaceOnPageModal
		v-model:open="isPlaceOnPageModalOpen"
		:pdf="activePdfDoc"
		:total-pages="totalPages"
		:initial-page="placeOnPageInitialPage"
		:page-crops="pageCrops"
		:page-rotations="pageRotations"
		@place="emit('execute-place-on-page', $event)" />

	<!-- Custom Angle Rotate Modal -->
	<SongPdfRotateModal
		v-model:open="isRotateModalOpen"
		:page-num="rotateModalPage"
		:total-pages="totalPages"
		:pdf="activePdfDoc"
		:initial-angle="pageRotations[rotateModalPage - 1] || 0"
		:initial-crop-to-original-size="pageRotateCropToOriginal[rotateModalPage] || false"
		:all-pages-count="totalPages"
		:crop="pageCrops[rotateModalPage]"
		@apply="(angle, scope, cropToOriginal) => emit('apply-custom-rotation', angle, scope, cropToOriginal)"
		@change-page="rotateModalPage = $event" />

	<!-- Page Enhance Modal -->
	<SongPdfEnhanceModal
		v-model:open="isEnhanceModalOpen"
		:page-num="enhanceModalPage"
		:total-pages="totalPages"
		:pdf="activePdfDoc"
		:initial-operations="pageEnhancements[enhanceModalPage]"
		:rotation="pageRotations[enhanceModalPage - 1]"
		@apply="(ops, scope) => emit('apply-enhancements', ops, scope)"
		@change-page="enhanceModalPage = $event" />

	<!-- File Version History Dialog -->
	<SongPdfVersionsModal
		v-model:open="isVersionsModalOpen"
		:versions="fileVersions"
		:is-loading="isLoadingVersions"
		:is-reverting="isRevertingVersion"
		:has-unsaved-changes="hasAnyChange"
		@discard-unsaved="emit('discard-unsaved')"
		@revert="emit('revert-version', $event)" />

	<!-- Page Order Modal -->
	<SongPageOrderModal
		v-if="targetFile && isPageOrderModalOpen"
		v-model:open="isPageOrderModalOpen"
		:file="targetFile"
		:song-id="song.id"
		:library-id="libraryId"
		:pdf="activePdfDoc"
		@saved="emit('page-order-saved', $event)" />

	<!-- Discard Unsaved Changes Confirmation -->
	<ConfirmDeleteDialog
		:open="isDiscardConfirmOpen"
		:title="t('sheetmusic', 'Discard unsaved changes?')"
		:confirm-label="t('sheetmusic', 'Discard')"
		@close="emit('cancel-discard')"
		@confirm="emit('confirm-discard')">
		<p>{{ discardConfirmMessage }}</p>
	</ConfirmDeleteDialog>

	<!-- Merge PDFs Modal -->
	<SongPdfMergeModal
		v-if="isMergePdfsModalOpen"
		v-model:open="isMergePdfsModalOpen"
		:song="song"
		:library-id="libraryId"
		:pdf-files="songPdfFiles"
		@merged="emit('pdfs-merged', $event)" />

	<!-- Page Zoom Lightbox Modal -->
	<SongPageOrderZoomModal
		v-model:open="isZoomModalOpen"
		:page-num="zoomPageNum"
		:total-pages="totalPages"
		:high-res-url="zoomHighResCache[zoomPageNum]"
		:thumbnail-url="zoomThumbnailUrl"
		:is-loading-high-res="isLoadingZoomHighRes"
		:show-append-action="false"
		:rotation-deg="pageRotations[zoomPageNum - 1] || 0"
		@prev="emit('go-to-zoom-page', zoomPageNum - 1)"
		@next="emit('go-to-zoom-page', zoomPageNum + 1)" />
</template>

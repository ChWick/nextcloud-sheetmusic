import { ref, type ComputedRef, type Ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { apiPost } from '../api/client'
import { updateSongFileMeta, uploadSongFile } from '../api/songFiles'
import type { LibraryData, Song, SongFile, Voice } from '../types/song'
import { describeRequestFailure } from '../utils/api'
import { fetchCachedBinaryFile } from '../utils/file-binary'
import { getFileVersionToken, getVersionedFileUrl } from '../utils/file-version'
import { convertImageBytesToPdf } from '../utils/image-to-pdf'
import { getFileName } from '../utils/file'

export function splitFilename(filename: string): { base: string; ext: string } {
	const dotIdx = filename.lastIndexOf('.')
	if (dotIdx <= 0) {
		return { base: filename, ext: '' }
	}
	return {
		base: filename.slice(0, dotIdx),
		ext: filename.slice(dotIdx),
	}
}

export interface UseSongFileMutationsOptions {
	getLibraryId: () => number
	getSong: () => Song
	files: ComputedRef<SongFile[]>
	emptyVoiceIds: Ref<number[]>
	localCreatedVoices: Ref<Voice[]>
	onUpdated: (data: LibraryData) => void
	onVoiceCreated: (voice: Voice) => void
}

export function useSongFileMutations(options: UseSongFileMutationsOptions) {
	const isSaving = ref(false)
	const renamingFileId = ref<number | null>(null)
	const renameDraft = ref('')
	const renameExt = ref('')
	const pendingDeleteFile = ref<SongFile | null>(null)
	const deleteError = ref('')

	async function createAndAddVoice(rawName: string): Promise<boolean> {
		const name = rawName.trim()
		const libraryId = options.getLibraryId()
		if (!name || libraryId <= 0) return false
		isSaving.value = true
		try {
			const created = await (apiPost as any)('/api/voices', {
				libraryId,
				name,
			}) as Voice
			if (created?.id) {
				options.localCreatedVoices.value = [...options.localCreatedVoices.value, created]
				if (!options.emptyVoiceIds.value.includes(created.id)) {
					options.emptyVoiceIds.value = [...options.emptyVoiceIds.value, created.id]
				}
			}
			options.onVoiceCreated(created)
			return true
		} catch (err) {
			showError(describeRequestFailure(err, t('sheetmusic', 'Failed to create voice.')))
			return false
		} finally {
			isSaving.value = false
		}
	}

	async function handleUploadFiles(picked: File[], targetVoice: number | null = null) {
		const libraryId = options.getLibraryId()
		if (picked.length === 0 || libraryId <= 0) return

		isSaving.value = true
		try {
			let latestData: LibraryData | null = null
			for (const f of picked) {
				const res = await uploadSongFile(
					libraryId,
					options.getSong().id,
					f,
					targetVoice ? { voiceIds: [targetVoice] } : undefined,
				)
				latestData = ((res as any)?.data?.ocs?.data ?? res) as LibraryData
			}
			if (targetVoice) {
				options.emptyVoiceIds.value = options.emptyVoiceIds.value.filter((id) => id !== targetVoice)
			}
			if (latestData) {
				options.onUpdated(latestData)
			}
		} catch (err) {
			showError(describeRequestFailure(err, t('sheetmusic', 'Failed to upload file.')))
		} finally {
			isSaving.value = false
		}
	}

	async function handleAttachNextcloud(
		payload: { files: Array<{ path: string; name: string }>; action: 'copy' | 'move' },
		targetVoice: number | null = null,
	) {
		const libraryId = options.getLibraryId()
		if (libraryId <= 0 || payload.files.length === 0) return
		const songId = options.getSong().id
		const existingIds = new Set(options.files.value.map((f) => Number(f.id)))
		isSaving.value = true
		let latestData: LibraryData | null = null
		try {
			for (const file of payload.files) {
				const res = await apiPost('/api/songs/{id}/file/attach', {
					libraryId,
					sourcePath: file.path,
					action: payload.action,
				}, {
					pathParams: { id: songId },
				})
				latestData = ((res as any)?.data?.ocs?.data ?? res) as LibraryData
				if (targetVoice && latestData?.songs) {
					const updatedSong = latestData.songs.find((s) => s.id === songId)
					const addedFile = updatedSong?.files?.find((f) => !existingIds.has(Number(f.id)))
					if (addedFile) {
						existingIds.add(Number(addedFile.id))
						latestData = await updateSongFileMeta(libraryId, songId, addedFile.id, {
							voiceIds: [targetVoice],
						})
					}
					options.emptyVoiceIds.value = options.emptyVoiceIds.value.filter((id) => id !== targetVoice)
				} else if (latestData?.songs) {
					const updatedSong = latestData.songs.find((s) => s.id === songId)
					for (const songFile of updatedSong?.files ?? []) {
						existingIds.add(Number(songFile.id))
					}
				}
			}
			if (latestData) {
				options.onUpdated(latestData)
			}
		} catch (err) {
			if (latestData) {
				options.onUpdated(latestData)
			}
			showError(describeRequestFailure(err, t('sheetmusic', 'Failed to attach file from Nextcloud.')))
		} finally {
			isSaving.value = false
		}
	}

	async function toggleVoiceOnFile(file: SongFile, voiceId: number) {
		const libraryId = options.getLibraryId()
		if (libraryId <= 0) return
		const current = new Set(file.voiceIds ?? [])
		if (current.has(voiceId)) {
			current.delete(voiceId)
		} else {
			current.add(voiceId)
		}
		isSaving.value = true
		try {
			const data = await updateSongFileMeta(libraryId, options.getSong().id, file.id, {
				voiceIds: Array.from(current),
			})
			options.onUpdated(data)
		} catch (err) {
			showError(describeRequestFailure(err, t('sheetmusic', 'Failed to update file voices.')))
		} finally {
			isSaving.value = false
		}
	}

	async function clearVoicesOnFile(file: SongFile) {
		const libraryId = options.getLibraryId()
		if (libraryId <= 0 || !file.voiceIds?.length) return
		isSaving.value = true
		try {
			const data = await updateSongFileMeta(libraryId, options.getSong().id, file.id, {
				voiceIds: [],
			})
			options.onUpdated(data)
		} catch (err) {
			showError(describeRequestFailure(err, t('sheetmusic', 'Failed to clear file voices.')))
		} finally {
			isSaving.value = false
		}
	}

	async function handleCreateAndAssignVoice(file: SongFile, rawName: string) {
		const name = rawName.trim()
		const libraryId = options.getLibraryId()
		if (!name || libraryId <= 0) return
		isSaving.value = true
		try {
			const created = await (apiPost as any)('/api/voices', {
				libraryId,
				name,
			}) as Voice
			if (created?.id) {
				options.localCreatedVoices.value = [...options.localCreatedVoices.value, created]
			}
			options.onVoiceCreated(created)
			if (created?.id) {
				const nextIds = Array.from(new Set([...(file.voiceIds ?? []), created.id]))
				const data = await updateSongFileMeta(libraryId, options.getSong().id, file.id, {
					voiceIds: nextIds,
				})
				options.onUpdated(data)
			}
		} catch (err) {
			showError(describeRequestFailure(err, t('sheetmusic', 'Failed to create voice.')))
		} finally {
			isSaving.value = false
		}
	}

	function handleDeleteFile(file: SongFile) {
		if (options.getLibraryId() <= 0) return
		deleteError.value = ''
		pendingDeleteFile.value = file
	}

	async function confirmDeleteFile() {
		const file = pendingDeleteFile.value
		const libraryId = options.getLibraryId()
		if (!file || libraryId <= 0) return
		isSaving.value = true
		deleteError.value = ''
		try {
			const res = await apiPost('/api/songs/{id}/file/{fileId}/delete', {
				libraryId,
			}, {
				pathParams: { id: options.getSong().id, fileId: file.id },
			})
			const data = ((res as any)?.data?.ocs?.data ?? res) as LibraryData
			pendingDeleteFile.value = null
			if (data) {
				options.onUpdated(data)
			}
		} catch (err) {
			const msg = describeRequestFailure(err, t('sheetmusic', 'Failed to delete file.'))
			deleteError.value = msg
			showError(msg)
		} finally {
			isSaving.value = false
		}
	}

	async function handleConvertImageToPdf(file: SongFile) {
		const libraryId = options.getLibraryId()
		if (libraryId <= 0 || isSaving.value) return
		const song = options.getSong()
		isSaving.value = true
		try {
			const url = getVersionedFileUrl(file.path, getFileVersionToken(file, song))
			const bytes = await fetchCachedBinaryFile(url)
			if (!bytes) {
				throw new Error(t('sheetmusic', 'Failed to download image file.'))
			}
			const pdfFile = await convertImageBytesToPdf(bytes, getFileName(file.path))
			const res = await uploadSongFile(
				libraryId,
				song.id,
				pdfFile,
				file.voiceIds && file.voiceIds.length > 0 ? { voiceIds: file.voiceIds } : undefined,
			)
			const data = ((res as any)?.data?.ocs?.data ?? res) as LibraryData
			if (data) {
				options.onUpdated(data)
			}
			showSuccess(t('sheetmusic', 'Converted "{name}" to PDF.', { name: getFileName(file.path) }))
		} catch (err) {
			showError(describeRequestFailure(err, t('sheetmusic', 'Failed to convert image to PDF.')))
		} finally {
			isSaving.value = false
		}
	}

	function startRename(file: SongFile) {
		const { base, ext } = splitFilename(getFileName(file.path))
		renamingFileId.value = file.id
		renameDraft.value = base
		renameExt.value = ext
	}

	function cancelRename() {
		renamingFileId.value = null
		renameDraft.value = ''
		renameExt.value = ''
	}

	async function commitRename(file: SongFile) {
		let base = renameDraft.value.trim()
		const ext = renameExt.value
		if (ext && base.toLowerCase().endsWith(ext.toLowerCase())) {
			base = base.slice(0, -ext.length).trim()
		}
		const fullName = `${base}${ext}`
		const libraryId = options.getLibraryId()
		if (!base || fullName === getFileName(file.path) || libraryId <= 0) {
			cancelRename()
			return
		}
		isSaving.value = true
		try {
			const data = await updateSongFileMeta(libraryId, options.getSong().id, file.id, {
				newFilename: fullName,
			})
			cancelRename()
			options.onUpdated(data)
		} catch (err) {
			showError(describeRequestFailure(err, t('sheetmusic', 'Failed to rename file.')))
		} finally {
			isSaving.value = false
		}
	}

	return {
		isSaving,
		renamingFileId,
		renameDraft,
		renameExt,
		pendingDeleteFile,
		deleteError,
		createAndAddVoice,
		handleUploadFiles,
		handleAttachNextcloud,
		toggleVoiceOnFile,
		clearVoicesOnFile,
		handleCreateAndAssignVoice,
		handleDeleteFile,
		confirmDeleteFile,
		handleConvertImageToPdf,
		startRename,
		cancelRename,
		commitRename,
	}
}

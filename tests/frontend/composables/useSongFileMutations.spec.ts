import { computed, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { splitFilename, useSongFileMutations } from '../../../src/composables/useSongFileMutations'
import type { Song, SongFile, Voice } from '../../../src/types/song'

const mockUpdateSongFileMeta = vi.fn()
const mockUploadSongFile = vi.fn()
const mockApiPost = vi.fn()

vi.mock('../../../src/api/songFiles', () => ({
	updateSongFileMeta: (...args: unknown[]) => mockUpdateSongFileMeta(...args),
	uploadSongFile: (...args: unknown[]) => mockUploadSongFile(...args),
}))

vi.mock('../../../src/api/client', () => ({
	apiPost: (...args: unknown[]) => mockApiPost(...args),
}))

vi.mock('@nextcloud/dialogs', () => ({
	showError: vi.fn(),
	showSuccess: vi.fn(),
}))

describe('useSongFileMutations', () => {
	const file: SongFile = { id: 10, path: '/Music/Score.pdf', voiceIds: [1] } as unknown as SongFile
	const song: Song = { id: 42, title: 'Sonata', files: [file] } as unknown as Song

	beforeEach(() => {
		vi.clearAllMocks()
	})

	it('splits filenames with and without extensions', () => {
		expect(splitFilename('Bach.Score.pdf')).toEqual({ base: 'Bach.Score', ext: '.pdf' })
		expect(splitFilename('README')).toEqual({ base: 'README', ext: '' })
	})

	it('renames a file and emits updated library data', async () => {
		const updated = { songs: [] } as any
		mockUpdateSongFileMeta.mockResolvedValue(updated)
		const onUpdated = vi.fn()

		const mutations = useSongFileMutations({
			getLibraryId: () => 2,
			getSong: () => song,
			files: computed(() => [file]),
			emptyVoiceIds: ref<number[]>([]),
			localCreatedVoices: ref<Voice[]>([]),
			onUpdated,
			onVoiceCreated: vi.fn(),
		})

		mutations.startRename(file)
		expect(mutations.renamingFileId.value).toBe(10)
		expect(mutations.renameDraft.value).toBe('Score')
		expect(mutations.renameExt.value).toBe('.pdf')

		mutations.renameDraft.value = 'NewScore'
		await mutations.commitRename(file)

		expect(mockUpdateSongFileMeta).toHaveBeenCalledWith(2, 42, 10, { newFilename: 'NewScore.pdf' })
		expect(onUpdated).toHaveBeenCalledWith(updated)
		expect(mutations.renamingFileId.value).toBeNull()
	})

	it('toggles voice assignments on a file', async () => {
		const updated = { songs: [] } as any
		mockUpdateSongFileMeta.mockResolvedValue(updated)
		const onUpdated = vi.fn()

		const mutations = useSongFileMutations({
			getLibraryId: () => 2,
			getSong: () => song,
			files: computed(() => [file]),
			emptyVoiceIds: ref<number[]>([]),
			localCreatedVoices: ref<Voice[]>([]),
			onUpdated,
			onVoiceCreated: vi.fn(),
		})

		await mutations.toggleVoiceOnFile(file, 2)
		expect(mockUpdateSongFileMeta).toHaveBeenCalledWith(2, 42, 10, { voiceIds: [1, 2] })
		expect(onUpdated).toHaveBeenCalledWith(updated)
	})
})

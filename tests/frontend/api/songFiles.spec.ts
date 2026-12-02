import { describe, expect, it, vi, beforeEach } from 'vitest'
import axios from '@nextcloud/axios'
import { reassignSongFile, updateSongFileMeta } from '../../../src/api/songFiles'

vi.mock('@nextcloud/axios')

describe('songFiles API helpers', () => {
	beforeEach(() => {
		vi.resetAllMocks()
	})

	it('unwraps OCS response data in updateSongFileMeta', async () => {
		const mockLibraryData = {
			songs: [{ id: 10, title: 'Gloria', voices: [{ id: 1, name: 'Soprano' }] }],
			voices: [{ id: 1, name: 'Soprano' }],
		}
		vi.mocked(axios.post).mockResolvedValueOnce({
			data: { ocs: { data: mockLibraryData } },
		})

		const result = await updateSongFileMeta(1, 10, 42, { voiceIds: [1] })
		expect(result).toEqual(mockLibraryData)
	})

	it('unwraps OCS response data in reassignSongFile', async () => {
		const mockLibraryData = {
			songs: [{ id: 11, title: 'Split Song' }],
			createdSongId: 11,
		}
		vi.mocked(axios.post).mockResolvedValueOnce({
			data: { ocs: { data: mockLibraryData } },
		})

		const result = await reassignSongFile(1, 10, 42, { newSongTitle: 'Split Song' })
		expect(result).toEqual(mockLibraryData)
	})
})

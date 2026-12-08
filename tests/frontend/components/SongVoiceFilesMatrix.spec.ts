/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getFilePickerBuilder } from '@nextcloud/dialogs'
import SongVoiceFilesMatrix from '../../../src/components/song-viewer/SongVoiceFilesMatrix.vue'
import type { Song } from '../../../src/types/song'

const { mockApiPost, mockUpdateSongFileMeta } = vi.hoisted(() => ({
	mockApiPost: vi.fn(),
	mockUpdateSongFileMeta: vi.fn(),
}))

vi.mock('@nextcloud/dialogs', () => ({
	FilePickerClosed: class FilePickerClosed extends Error {},
	getFilePickerBuilder: vi.fn(),
	showError: vi.fn(),
	showSuccess: vi.fn(),
}))

vi.mock('../../../src/api/client', () => ({
	apiPost: mockApiPost,
}))

vi.mock('../../../src/api/songFiles', () => ({
	uploadSongFile: vi.fn(),
	updateSongFileMeta: mockUpdateSongFileMeta,
	reassignSongFile: vi.fn(),
}))

describe('SongVoiceFilesMatrix.vue multi-file Nextcloud attach', () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it('attaches multiple selected Nextcloud files sequentially and assigns each to the target voice', async () => {
		const nodeA = { type: 'file', basename: 'soprano-1.pdf', path: '/Scores/soprano-1.pdf' }
		const nodeB = { type: 'file', basename: 'soprano-2.pdf', path: '/Scores/soprano-2.pdf' }
		let buttonFactory: ((nodes: unknown[]) => Array<{ label: string; callback: () => void }>) | undefined
		const picker = {
			pickNodes: vi.fn(async () => {
				const buttons = buttonFactory?.([nodeA, nodeB]) ?? []
				buttons.find((b) => b.label === 'Copy')?.callback()
				return [nodeA, nodeB]
			}),
		}
		const builder = {
			setMultiSelect: vi.fn(() => builder),
			setCanPick: vi.fn(() => builder),
			setButtonFactory: vi.fn((fn: (nodes: unknown[]) => Array<{ label: string; callback: () => void }>) => {
				buttonFactory = fn
				return builder
			}),
			setFilter: vi.fn(() => builder),
			build: vi.fn(() => picker),
		}
		vi.mocked(getFilePickerBuilder).mockReturnValue(builder as never)

		const song: Song = {
			id: 42,
			title: 'Ave Verum',
			composers: [],
			books: [],
			collections: [],
			artists: [],
			files: [
				{
					id: 100,
					path: '/Songs/Ave Verum/existing.pdf',
					category: 'score',
					voiceIds: [5],
				},
			],
		}

		const afterFirstAttach = {
			songs: [{
				...song,
				files: [
					...song.files,
					{ id: 101, path: '/Songs/Ave Verum/soprano-1.pdf', category: 'score', voiceIds: [] },
				],
			}],
		}
		const afterFirstVoiceUpdate = {
			songs: [{
				...song,
				files: [
					...song.files,
					{ id: 101, path: '/Songs/Ave Verum/soprano-1.pdf', category: 'score', voiceIds: [5] },
				],
			}],
		}
		const afterSecondAttach = {
			songs: [{
				...song,
				files: [
					...afterFirstVoiceUpdate.songs[0].files,
					{ id: 102, path: '/Songs/Ave Verum/soprano-2.pdf', category: 'score', voiceIds: [] },
				],
			}],
		}
		const afterSecondVoiceUpdate = {
			songs: [{
				...song,
				files: [
					...afterFirstVoiceUpdate.songs[0].files,
					{ id: 102, path: '/Songs/Ave Verum/soprano-2.pdf', category: 'score', voiceIds: [5] },
				],
			}],
		}

		mockApiPost
			.mockResolvedValueOnce({ data: { ocs: { data: afterFirstAttach } } })
			.mockResolvedValueOnce({ data: { ocs: { data: afterSecondAttach } } })
		mockUpdateSongFileMeta
			.mockResolvedValueOnce(afterFirstVoiceUpdate)
			.mockResolvedValueOnce(afterSecondVoiceUpdate)

		const wrapper = mount(SongVoiceFilesMatrix, {
			props: {
				song,
				libraryId: 7,
				voices: [{ id: 5, name: 'Soprano' }],
				canWrite: true,
			},
		})

		await wrapper.get('button[aria-label="Select from Nextcloud for Soprano"]').trigger('click')
		await flushPromises()

		expect(builder.setMultiSelect).toHaveBeenCalledWith(true)
		expect(mockApiPost).toHaveBeenCalledTimes(2)
		expect(mockApiPost).toHaveBeenNthCalledWith(1, '/api/songs/{id}/file/attach', {
			libraryId: 7,
			sourcePath: '/Scores/soprano-1.pdf',
			action: 'copy',
		}, { pathParams: { id: 42 } })
		expect(mockApiPost).toHaveBeenNthCalledWith(2, '/api/songs/{id}/file/attach', {
			libraryId: 7,
			sourcePath: '/Scores/soprano-2.pdf',
			action: 'copy',
		}, { pathParams: { id: 42 } })
		expect(mockUpdateSongFileMeta).toHaveBeenCalledTimes(2)
		expect(mockUpdateSongFileMeta).toHaveBeenNthCalledWith(1, 7, 42, 101, { voiceIds: [5] })
		expect(mockUpdateSongFileMeta).toHaveBeenNthCalledWith(2, 7, 42, 102, { voiceIds: [5] })
		expect(wrapper.emitted('updated')).toEqual([[afterSecondVoiceUpdate]])
	})
})

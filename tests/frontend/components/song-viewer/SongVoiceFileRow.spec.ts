import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SongVoiceFileRow from '../../../../src/components/song-viewer/SongVoiceFileRow.vue'
import type { SongFile } from '../../../../src/types/song'

describe('SongVoiceFileRow.vue', () => {
	const pdfFile: SongFile = {
		id: 101,
		path: '/Songs/Sonata/soprano.pdf',
		pageCount: 4,
		category: 'score',
		voiceIds: [1],
	} as unknown as SongFile

	it('renders file info and emits play-score, practice-score, and select events', async () => {
		const wrapper = mount(SongVoiceFileRow, {
			props: {
				file: pdfFile,
				groupKey: '1',
				libraryId: 3,
				bookmarks: [],
				scoreFilesCount: 1,
				catalogVoices: [{ id: 1, name: 'Soprano' }],
				selected: false,
				isRenaming: false,
				renameDraft: '',
				renameExt: '',
				isPlayingThisFile: false,
				canWrite: true,
				isSaving: false,
				isBookmarksOpen: false,
			},
			global: {
				stubs: {
					NcPopover: { template: '<div><slot name="trigger" /><slot /></div>' },
				},
			},
		})

		expect(wrapper.text()).toContain('soprano.pdf')
		expect(wrapper.text()).toContain('4 p.')

		await wrapper.find('[data-test="play-score-file-101"]').trigger('click')
		await wrapper.find('[data-test="practice-score-file-101"]').trigger('click')
		expect(wrapper.emitted('play-score')).toHaveLength(1)
		expect(wrapper.emitted('practice-score')).toHaveLength(1)

		await wrapper.trigger('click')
		expect(wrapper.emitted('select')).toHaveLength(1)
	})

	it('renders inline rename controls when isRenaming is true', async () => {
		const wrapper = mount(SongVoiceFileRow, {
			props: {
				file: pdfFile,
				groupKey: '1',
				libraryId: 3,
				bookmarks: [],
				scoreFilesCount: 1,
				catalogVoices: [],
				selected: false,
				isRenaming: true,
				renameDraft: 'soprano',
				renameExt: '.pdf',
				isPlayingThisFile: false,
				canWrite: true,
				isSaving: false,
				isBookmarksOpen: false,
			},
		})

		const input = wrapper.find('input[type="text"]')
		expect(input.exists()).toBe(true)
		await input.trigger('keydown.enter')
		expect(wrapper.emitted('commit-rename')).toHaveLength(1)
	})
})

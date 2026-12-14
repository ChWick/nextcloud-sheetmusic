import { config, flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PublicDomainImportDialog from '../../../../src/components/songs/PublicDomainImportDialog.vue'
import type { PublicDomainSearchResult } from '../../../../src/api/publicDomain'

config.global.stubs = { teleport: true }

vi.mock('focus-trap', () => ({
	createFocusTrap: () => ({
		activate: vi.fn(),
		deactivate: vi.fn(),
		pause: vi.fn(),
		unpause: vi.fn(),
	}),
}))

const {
	mockSearch,
	mockFetchImslpWork,
	mockImportScore,
	mockShowSuccess,
	mockShowError,
	mockShowWarning,
} = vi.hoisted(() => ({
	mockSearch: vi.fn(),
	mockFetchImslpWork: vi.fn(),
	mockImportScore: vi.fn(),
	mockShowSuccess: vi.fn(),
	mockShowError: vi.fn(),
	mockShowWarning: vi.fn(),
}))

vi.mock('../../../../src/api/publicDomain', () => ({
	searchPublicDomainScores: mockSearch,
	fetchImslpWorkDetails: mockFetchImslpWork,
	importPublicDomainScore: mockImportScore,
}))

vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: mockShowSuccess,
	showError: mockShowError,
	showWarning: mockShowWarning,
}))

const mutopiaResult: PublicDomainSearchResult = {
	source: 'mutopia',
	externalId: '1211',
	title: 'Sonata No. 1 (1st Movement: Allegro)',
	composer: 'L. V. Beethoven',
	opus: 'Op. 2, No. 1',
	key: '',
	year: '1794',
	genre: 'Classical',
	instrumentation: 'Piano',
	publisher: 'Breitkopf',
	license: 'Public Domain',
	sourceUrl: 'https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1211',
	previewUrl: '',
	directDownloadSupported: true,
	files: [
		{
			label: 'A4 PDF',
			url: 'https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB-a4.pdf',
			format: 'pdf',
			paperSize: 'a4',
		},
		{
			label: 'MIDI',
			url: 'https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB.mid',
			format: 'midi',
			paperSize: '',
		},
	],
}

const imslpResult: PublicDomainSearchResult = {
	source: 'imslp',
	externalId: 'Piano Sonata No.14, Op.27 No.2 (Beethoven, Ludwig van)',
	pageTitle: 'Piano Sonata No.14, Op.27 No.2 (Beethoven, Ludwig van)',
	title: 'Piano Sonata No.14, Op.27 No.2',
	composer: 'Ludwig van Beethoven',
	opus: 'Op.27 No.2',
	key: '',
	year: '',
	genre: '',
	instrumentation: '',
	publisher: '',
	license: 'IMSLP / Public Domain',
	sourceUrl: 'https://imslp.org/wiki/Piano_Sonata_No.14,_Op.27_No.2_(Beethoven,_Ludwig_van)',
	previewUrl: '',
	directDownloadSupported: false,
	files: [],
}

describe('PublicDomainImportDialog', () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it('searches catalogs, pre-fills Mutopia metadata with A4 PDF selected, and imports into library', async () => {
		mockSearch.mockResolvedValue({
			results: [mutopiaResult],
			source: 'all',
			query: 'Beethoven',
		})
		mockImportScore.mockResolvedValue({
			libraryData: { songs: [{ id: 77, title: 'Sonata No. 1 (1st Movement: Allegro)' }] },
			createdSongId: 77,
			downloadedFiles: 1,
			warnings: [],
		})

		const wrapper = mount(PublicDomainImportDialog, {
			props: { open: true, libraryId: 3 },
		})

		const input = wrapper.find('[data-test="pd-search-input"]')
		await input.setValue('Beethoven')
		await wrapper.find('form').trigger('submit')
		await flushPromises()

		expect(mockSearch).toHaveBeenCalledWith('Beethoven', 'all', 18)
		expect(wrapper.find('[data-test="pd-result-mutopia-1211"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="pd-details-pane"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="pd-file-toggle-pdf-a4"]').exists()).toBe(true)

		await wrapper.find('[data-test="pd-import-submit"]').trigger('click')
		await flushPromises()

		expect(mockImportScore).toHaveBeenCalledWith(3, expect.objectContaining({
			source: 'mutopia',
			title: 'Sonata No. 1 (1st Movement: Allegro)',
			composer: 'L. V. Beethoven',
			fileUrls: ['https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB-a4.pdf'],
		}))
		expect(mockShowSuccess).toHaveBeenCalledTimes(1)
		expect(wrapper.emitted('imported')).toEqual([
			[{ songs: [{ id: 77, title: 'Sonata No. 1 (1st Movement: Allegro)' }] }, 77],
		])
		expect(wrapper.emitted('close')).toHaveLength(1)
	})

	it('hydrates IMSLP work details when selecting an IMSLP search result', async () => {
		mockSearch.mockResolvedValue({
			results: [imslpResult],
			source: 'imslp',
			query: 'Moonlight',
		})
		mockFetchImslpWork.mockResolvedValue({
			...imslpResult,
			title: 'Piano Sonata No.14',
			key: 'C# minor',
			year: '1802',
			genre: 'Classical',
			editions: [
				{
					fileName: 'PMLP1458-Beethoven_sonata.pdf',
					description: 'Complete Score',
					copyright: 'Public Domain',
					imageType: 'Normal Scan',
				},
			],
		})

		const wrapper = mount(PublicDomainImportDialog, {
			props: { open: true, libraryId: 3 },
		})

		await wrapper.find('[data-test="pd-source-imslp"]').trigger('click')
		await wrapper.find('[data-test="pd-search-input"]').setValue('Moonlight')
		await wrapper.find('form').trigger('submit')
		await flushPromises()

		expect(mockFetchImslpWork).toHaveBeenCalledWith(imslpResult.pageTitle)
		expect(wrapper.text()).toContain('Complete Score')
		expect(wrapper.find('[data-test="pd-open-source-link"]').attributes('href')).toBe(imslpResult.sourceUrl)
	})
})

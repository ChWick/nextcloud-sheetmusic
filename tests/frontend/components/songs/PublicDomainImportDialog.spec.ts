import { config, flushPromises, mount } from '@vue/test-utils'
import { PDFDocument } from 'pdf-lib'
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
	mockFetchAssetBytes,
	mockUploadSongFile,
	mockShowSuccess,
	mockShowError,
	mockShowWarning,
} = vi.hoisted(() => ({
	mockSearch: vi.fn(),
	mockFetchImslpWork: vi.fn(),
	mockImportScore: vi.fn(),
	mockFetchAssetBytes: vi.fn(),
	mockUploadSongFile: vi.fn(),
	mockShowSuccess: vi.fn(),
	mockShowError: vi.fn(),
	mockShowWarning: vi.fn(),
}))

vi.mock('../../../../src/api/publicDomain', () => ({
	searchPublicDomainScores: mockSearch,
	fetchImslpWorkDetails: mockFetchImslpWork,
	importPublicDomainScore: mockImportScore,
	fetchPublicDomainAssetBytes: mockFetchAssetBytes,
	getPublicDomainAssetUrl: (url: string) => `/apps/sheetmusic/public-domain/asset?url=${encodeURIComponent(url)}`,
}))

vi.mock('../../../../src/api/songFiles', () => ({
	uploadSongFile: mockUploadSongFile,
}))

vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: mockShowSuccess,
	showError: mockShowError,
	showWarning: mockShowWarning,
}))

async function createPdfBytes(pages: number): Promise<Uint8Array> {
	const doc = await PDFDocument.create()
	for (let i = 0; i < pages; i++) {
		doc.addPage([200, 300])
	}
	return doc.save()
}

const mutopiaResult1: PublicDomainSearchResult = {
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
	previewUrl: 'https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB-1-preview.png',
	directDownloadSupported: true,
	files: [
		{
			label: 'A4 PDF',
			url: 'https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB-1-a4.pdf',
			format: 'pdf',
			paperSize: 'a4',
		},
		{
			label: 'MIDI',
			url: 'https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB-1.mid',
			format: 'midi',
			paperSize: '',
		},
	],
}

const mutopiaResult2: PublicDomainSearchResult = {
	...mutopiaResult1,
	externalId: '2070',
	title: 'Sonata No. 1 (2nd Movement: Adagio)',
	previewUrl: 'https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB-2-preview.png',
	files: [
		{
			label: 'A4 PDF',
			url: 'https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB-2-a4.pdf',
			format: 'pdf',
			paperSize: 'a4',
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

	it('searches catalogs, shows engraving preview, pre-fills Mutopia metadata, and imports into library', async () => {
		mockSearch.mockResolvedValue({
			results: [mutopiaResult1],
			source: 'all',
			query: 'Beethoven',
			hasMore: false,
			nextStartAt: 1,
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

		expect(mockSearch).toHaveBeenCalledWith('Beethoven', 'all', 20, 0)
		expect(wrapper.find('[data-test="pd-result-mutopia-1211"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="pd-engraving-preview"] img').attributes('src')).toContain('LVB-1-preview.png')
		expect(wrapper.find('[data-test="pd-file-toggle-pdf-a4"]').exists()).toBe(true)

		await wrapper.find('[data-test="pd-import-submit"]').trigger('click')
		await flushPromises()

		expect(mockImportScore).toHaveBeenCalledWith(3, expect.objectContaining({
			source: 'mutopia',
			title: 'Sonata No. 1 (1st Movement: Allegro)',
			composer: 'L. V. Beethoven',
			fileUrls: ['https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB-1-a4.pdf'],
		}))
		expect(mockShowSuccess).toHaveBeenCalledTimes(1)
		expect(wrapper.emitted('imported')).toEqual([
			[{ songs: [{ id: 77, title: 'Sonata No. 1 (1st Movement: Allegro)' }] }, 77],
		])
		expect(wrapper.emitted('close')).toHaveLength(1)
	})

	it('merges selected movements into 1 song with per-movement bookmarks when grouped by work', async () => {
		const pdf1 = await createPdfBytes(2)
		const pdf2 = await createPdfBytes(3)
		mockSearch.mockResolvedValue({
			results: [mutopiaResult1, mutopiaResult2],
			source: 'mutopia',
			query: 'Beethoven Sonata',
			hasMore: true,
			nextStartAt: 2,
		})
		mockFetchAssetBytes.mockImplementation(async (url: string) =>
			url.includes('LVB-1') ? pdf1 : pdf2,
		)
		mockImportScore.mockResolvedValue({
			libraryData: { songs: [{ id: 88, title: 'Sonata No. 1' }] },
			createdSongId: 88,
			downloadedFiles: 0,
			warnings: [],
		})
		mockUploadSongFile.mockResolvedValue({
			data: { ocs: { data: { songs: [{ id: 88, title: 'Sonata No. 1' }] } } },
		})

		const wrapper = mount(PublicDomainImportDialog, {
			props: { open: true, libraryId: 3 },
		})

		await wrapper.find('[data-test="pd-search-input"]').setValue('Beethoven Sonata')
		await wrapper.find('form').trigger('submit')
		await flushPromises()

		expect(wrapper.find('[data-test="pd-load-more"]').exists()).toBe(true)

		await wrapper.find('[data-test="pd-select-all"]').trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-test="pd-batch-pane"]').exists()).toBe(true)
		expect(wrapper.text()).toContain('2 movements merged with bookmarks')

		await wrapper.find('[data-test="pd-import-submit"]').trigger('click')
		await flushPromises()

		expect(mockImportScore).toHaveBeenCalledWith(3, expect.objectContaining({
			title: 'Sonata No. 1',
			opus: 'Op. 2, No. 1',
			fileUrls: [],
			bookmarks: [
				{ name: '1st Movement: Allegro', pageNum: 1, endPage: 2 },
				{ name: '2nd Movement: Adagio', pageNum: 3, endPage: 5 },
			],
		}))
		expect(mockUploadSongFile).toHaveBeenCalledWith(
			3,
			88,
			expect.any(File),
			expect.objectContaining({
				pageCount: 5,
				category: 'score',
				provenance: expect.objectContaining({
					edition: 'Mutopia Typeset',
					license: 'Public Domain',
				}),
			}),
		)
		expect(wrapper.emitted('imported')).toHaveLength(1)
	})

	it('hydrates IMSLP work details, shows direct edition download link, and uploads staged PDF on import', async () => {
		mockSearch.mockResolvedValue({
			results: [imslpResult],
			source: 'imslp',
			query: 'Moonlight',
			hasMore: false,
			nextStartAt: 0,
		})
		mockFetchImslpWork.mockResolvedValue({
			...imslpResult,
			title: 'Piano Sonata No.14',
			key: 'C#m',
			year: '1802',
			genre: 'Classical',
			selectedEditionId: '725667',
			editions: [
				{
					fileName: 'PMLP1458-Beethoven_sonata.pdf',
					description: 'Complete Score',
					copyright: 'Public Domain',
					imageType: 'Normal Scan',
					imslpId: '725667',
				},
			],
		})
		mockImportScore.mockResolvedValue({
			libraryData: { songs: [{ id: 91, title: 'Piano Sonata No.14' }] },
			createdSongId: 91,
			downloadedFiles: 0,
			warnings: [],
		})
		mockUploadSongFile.mockResolvedValue({
			data: { ocs: { data: { songs: [{ id: 91, title: 'Piano Sonata No.14' }] } } },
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
		expect(wrapper.find('[data-test="pd-imslp-direct-download"]').attributes('href')).toBe(
			'https://imslp.org/wiki/Special:ImagefromIndex/725667',
		)

		// Stage a downloaded PDF via drop onto the inline dropzone
		const pdfFile = new File(['%PDF-1.4'], 'beethoven-sonata.pdf', { type: 'application/pdf' })
		await wrapper.find('[data-test="pd-imslp-dropzone"]').trigger('drop', {
			dataTransfer: { files: [pdfFile] },
		})
		expect(wrapper.find('[data-test="pd-imslp-staged-files"]').text()).toContain('beethoven-sonata.pdf')

		await wrapper.find('[data-test="pd-import-submit"]').trigger('click')
		await flushPromises()

		expect(mockImportScore).toHaveBeenCalledWith(3, expect.objectContaining({
			externalId: imslpResult.externalId,
			edition: 'Complete Score',
		}))
		expect(mockUploadSongFile).toHaveBeenCalledWith(
			3,
			91,
			pdfFile,
			expect.objectContaining({
				category: 'score',
				provenance: expect.objectContaining({
					edition: 'Complete Score',
					license: 'Public Domain',
					externalId: '725667',
				}),
			}),
		)
		expect(wrapper.emitted('imported')).toHaveLength(1)
	})

	it('displays an "In library" badge when a search result matches an existing song externalId', async () => {
		mockSearch.mockResolvedValue({
			results: [mutopiaResult1, mutopiaResult2],
			source: 'mutopia',
			query: 'Beethoven',
			hasMore: false,
			nextStartAt: 0,
		})

		const wrapper = mount(PublicDomainImportDialog, {
			props: {
				open: true,
				libraryId: 3,
				existingSongs: [
					{
						id: 500,
						title: 'Sonata No. 1 (Existing)',
						files: [],
						externalIds: { mutopia: mutopiaResult1.externalId },
					} as any,
				],
			},
		})

		await wrapper.find('[data-test="pd-search-input"]').setValue('Beethoven')
		await wrapper.find('form').trigger('submit')
		await flushPromises()

		expect(wrapper.find(`[data-test="pd-in-library-mutopia-${mutopiaResult1.externalId}"]`).exists()).toBe(true)
		expect(wrapper.find(`[data-test="pd-in-library-mutopia-${mutopiaResult2.externalId}"]`).exists()).toBe(false)
	})
})

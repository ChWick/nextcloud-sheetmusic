import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
	fetchImslpWorkDetails,
	importPublicDomainScore,
	searchPublicDomainScores,
} from '../../../src/api/publicDomain'

const { mockApiGet, mockApiPost } = vi.hoisted(() => ({
	mockApiGet: vi.fn(),
	mockApiPost: vi.fn(),
}))

vi.mock('../../../src/api/client', () => ({
	apiGet: mockApiGet,
	apiPost: mockApiPost,
}))

describe('publicDomain API client', () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it('searches public-domain scores and unwraps OCS data', async () => {
		mockApiGet.mockResolvedValue({
			data: {
				ocs: {
					data: {
						results: [{ source: 'mutopia', externalId: '1211', title: 'Sonata No. 1' }],
						source: 'mutopia',
						query: 'Beethoven',
					},
				},
			},
		})

		const res = await searchPublicDomainScores('Beethoven', 'mutopia', 10)
		expect(mockApiGet).toHaveBeenCalledWith('/api/public-domain/search', {
			queryParams: { query: 'Beethoven', source: 'mutopia', limit: 10, startAt: 0 },
		})
		expect(res.results).toHaveLength(1)
		expect(res.results[0].title).toBe('Sonata No. 1')
	})

	it('fetches IMSLP work details by page title', async () => {
		mockApiGet.mockResolvedValue({
			data: {
				ocs: {
					data: {
						source: 'imslp',
						title: 'Piano Sonata No.14',
						key: 'C# minor',
					},
				},
			},
		})

		const details = await fetchImslpWorkDetails('Piano Sonata No.14, Op.27 No.2 (Beethoven, Ludwig van)')
		expect(mockApiGet).toHaveBeenCalledWith('/api/public-domain/imslp-work', {
			queryParams: { title: 'Piano Sonata No.14, Op.27 No.2 (Beethoven, Ludwig van)' },
		})
		expect(details?.key).toBe('C# minor')
	})

	it('imports a public-domain score into the given library', async () => {
		mockApiPost.mockResolvedValue({
			data: {
				ocs: {
					data: {
						libraryData: { songs: [{ id: 99 }] },
						createdSongId: 99,
						downloadedFiles: 1,
						warnings: [],
					},
				},
			},
		})

		const res = await importPublicDomainScore(4, {
			source: 'mutopia',
			title: 'Sonata No. 1',
			composer: 'L. V. Beethoven',
			opus: 'Op. 2, No. 1',
			key: '',
			year: '1794',
			genre: 'Classical',
			publisher: '',
			license: 'Public Domain',
			sourceUrl: 'https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1211',
			fileUrls: ['https://www.mutopiaproject.org/ftp/BeethovenLv/O2/score-a4.pdf'],
		})

		expect(mockApiPost).toHaveBeenCalledWith(
			'/api/libraries/4/public-domain/import',
			expect.objectContaining({ title: 'Sonata No. 1' }),
		)
		expect(res.createdSongId).toBe(99)
		expect(res.downloadedFiles).toBe(1)
	})
})

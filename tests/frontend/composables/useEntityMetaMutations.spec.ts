import { ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import axios from '@nextcloud/axios'
import { showError, showSuccess } from '@nextcloud/dialogs'
import {
	convertEntityDetails,
	findBookWorkConflicts,
	findUniformComposersForBook,
	formatBookConvertToWorkTitle,
	resolveOrCreateComposerIds,
	saveBookDetails,
	saveWorkDetails,
	useSongEditorEntityDialogs,
} from '../../../src/composables/useEntityMetaMutations'
import { partitionComposerSelection } from '../../../src/components/entities/useEntityMetaForms'
import type { Book, Composer, LibraryData, Song, Work } from '../../../src/types/song'

vi.mock('@nextcloud/axios', () => ({
	default: {
		post: vi.fn(),
	},
}))

vi.mock('@nextcloud/router', () => ({
	generateOcsUrl: vi.fn((path: string, params?: Record<string, any>) => {
		let res = path
		if (params) {
			for (const [k, v] of Object.entries(params)) {
				res = res.replace(`{${k}}`, String(v))
			}
		}
		return `/ocs/v2.php${res}`
	}),
}))

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app: string, text: string) => text,
}))

vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: vi.fn(),
	showError: vi.fn(),
}))

describe('useEntityMetaMutations', () => {
	const mozart: Composer = { id: 1, name: 'W. A. Mozart' }
	const schubert: Composer = { id: 2, name: 'Franz Schubert' }

	beforeEach(() => {
		vi.resetAllMocks()
	})

	it('saveWorkDetails creates a brand-new work, deduplicates existing composers, creates new composers, and saves metadata', async () => {
		const refreshedData = {
			songs: [],
			composers: [mozart, { id: 9, name: 'Emanuel Schikaneder' }],
			works: [{ id: 50, name: 'Die Zauberflöte', workType: 'opera', catalogNumber: 'K. 620', composerIds: [1, 9] }],
		} as unknown as LibraryData

		vi.mocked(axios.post)
			.mockResolvedValueOnce({ data: { ocs: { data: { id: 50 } } } }) // POST /api/works
			.mockResolvedValueOnce({ data: { ocs: { data: { id: 9 } } } }) // POST /api/composers
			.mockResolvedValueOnce({ data: { ocs: { data: refreshedData } } }) // POST /api/works/50/meta

		const res = await saveWorkDetails(
			1,
			{ id: 0, name: 'Die Zauberflöte' },
			[mozart],
			{
				name: 'Die Zauberflöte',
				workType: 'opera',
				opus: '',
				catalogNumber: 'K. 620',
				altTitles: 'The Magic Flute',
				composerIds: [],
				newComposerNames: ['w. a. mozart', 'Emanuel Schikaneder'],
				syncSongComposers: true,
			},
		)

		expect(axios.post).toHaveBeenNthCalledWith(1, '/ocs/v2.php/apps/sheetmusic/api/works', {
			libraryId: 1,
			name: 'Die Zauberflöte',
		})
		// Only Emanuel Schikaneder is created; "w. a. mozart" reuses existing ID 1
		expect(axios.post).toHaveBeenNthCalledWith(2, '/ocs/v2.php/apps/sheetmusic/api/composers', {
			libraryId: 1,
			name: 'Emanuel Schikaneder',
		})
		expect(axios.post).toHaveBeenNthCalledWith(3, '/ocs/v2.php/apps/sheetmusic/api/works/50/meta', {
			libraryId: 1,
			workType: 'opera',
			opus: '',
			catalogNumber: 'K. 620',
			altTitles: 'The Magic Flute',
			composerIds: [1, 9],
			syncSongComposers: true,
		})
		expect(res.workId).toBe(50)
		expect(res.resolvedComposerIds).toEqual([1, 9])
		expect(res.data).toBe(refreshedData)
	})

	it('saveWorkDetails renames an existing work before saving metadata', async () => {
		const refreshedData = { songs: [], works: [{ id: 10, name: 'The Magic Flute' }] } as unknown as LibraryData
		vi.mocked(axios.post)
			.mockResolvedValueOnce({ data: { ocs: { data: refreshedData } } })
			.mockResolvedValueOnce({ data: { ocs: { data: refreshedData } } })

		await saveWorkDetails(
			1,
			{ id: 10, name: 'Die Zauberflöte' },
			[mozart],
			{
				name: 'The Magic Flute',
				workType: 'opera',
				opus: '',
				catalogNumber: 'K. 620',
				altTitles: '',
				composerIds: [1],
				syncSongComposers: false,
			},
		)

		expect(axios.post).toHaveBeenNthCalledWith(1, '/ocs/v2.php/apps/sheetmusic/api/entities/10', {
			libraryId: 1,
			entityType: 'works',
			name: 'The Magic Flute',
		})
		expect(axios.post).toHaveBeenNthCalledWith(2, '/ocs/v2.php/apps/sheetmusic/api/works/10/meta', expect.objectContaining({
			catalogNumber: 'K. 620',
			composerIds: [1],
		}))
	})

	it('saveBookDetails creates a new book or renames an existing book and persists metadata', async () => {
		const createdData = { songs: [], books: [{ id: 77, title: 'Real Book', publisher: 'Hal Leonard' }] } as unknown as LibraryData
		vi.mocked(axios.post)
			.mockResolvedValueOnce({ data: { ocs: { data: { id: 77 } } } })
			.mockResolvedValueOnce({ data: { ocs: { data: createdData } } })

		const res = await saveBookDetails(1, { id: 0, title: 'Real Book' }, {
			title: 'Real Book',
			publisher: 'Hal Leonard',
			edition: '6th Ed.',
			editor: '',
			isbn: '978-0634060380',
		})

		expect(axios.post).toHaveBeenNthCalledWith(1, '/ocs/v2.php/apps/sheetmusic/api/books', {
			libraryId: 1,
			title: 'Real Book',
		})
		expect(axios.post).toHaveBeenNthCalledWith(2, '/ocs/v2.php/apps/sheetmusic/api/books/77/meta', {
			libraryId: 1,
			publisher: 'Hal Leonard',
			edition: '6th Ed.',
			editor: '',
			isbn: '978-0634060380',
		})
		expect(res.bookId).toBe(77)

		vi.resetAllMocks()
		vi.mocked(axios.post)
			.mockResolvedValueOnce({ data: { ocs: { data: createdData } } })
			.mockResolvedValueOnce({ data: { ocs: { data: createdData } } })

		await saveBookDetails(1, { id: 77, title: 'Real Book' }, {
			title: 'The Real Book Vol. 1',
			publisher: 'Hal Leonard',
			edition: '6th Ed.',
			editor: '',
			isbn: '',
		})
		expect(axios.post).toHaveBeenNthCalledWith(1, '/ocs/v2.php/apps/sheetmusic/api/entities/77', {
			libraryId: 1,
			entityType: 'books',
			title: 'The Real Book Vol. 1',
		})
	})

	it('useSongEditorEntityDialogs migrates unsaved part/book numbers, clears moved song scalars, syncs composers, and handles errors', async () => {
		const selectedComposers = ref<Array<Composer | { name: string; id?: number }>>([mozart])
		const selectedWorks = ref<Array<Work | { name: string; id?: number }>>([{ name: 'Winterreise' }])
		const selectedBooks = ref<Array<Book | { title: string; id?: number }>>([{ title: 'Schubert Lieder' }])
		const workNumbers = ref<Record<string, string>>({ 'name:Winterreise': 'No. 1' })
		const bookNumbers = ref<Record<string, string>>({ 'title:Schubert Lieder': '12' })
		const opus = ref('Op. 89')
		const catalogNumber = ref('D. 911')
		const publisher = ref('Edition Peters')
		const onLibraryUpdated = vi.fn()

		const dialogs = useSongEditorEntityDialogs({
			getLibraryId: () => 1,
			getComposers: () => [mozart, schubert],
			selectedComposers,
			selectedWorks,
			selectedBooks,
			workNumbers,
			bookNumbers,
			opus,
			catalogNumber,
			publisher,
			onLibraryUpdated,
		})

		// 1. Save newly typed work with syncSongComposers + clearSongOpus + clearSongCatalogNumber
		const workData = {
			songs: [],
			composers: [mozart, schubert],
			works: [{ id: 88, name: 'Winterreise', workType: 'song_cycle', opus: 'Op. 89', catalogNumber: 'D. 911', composerIds: [2] }],
		} as unknown as LibraryData
		vi.mocked(axios.post)
			.mockResolvedValueOnce({ data: { ocs: { data: { id: 88 } } } })
			.mockResolvedValueOnce({ data: { ocs: { data: workData } } })

		dialogs.openWorkEditor({ name: 'Winterreise' })
		await dialogs.handleSaveWork({
			name: 'Winterreise',
			workType: 'song_cycle',
			opus: 'Op. 89',
			catalogNumber: 'D. 911',
			altTitles: '',
			composerIds: [2],
			syncSongComposers: true,
			clearSongOpus: true,
			clearSongCatalogNumber: true,
		})

		expect(selectedWorks.value[0]).toMatchObject({ id: 88, name: 'Winterreise' })
		expect(workNumbers.value).toEqual({ '88': 'No. 1' })
		expect(selectedComposers.value).toEqual([schubert])
		expect(opus.value).toBe('')
		expect(catalogNumber.value).toBe('')
		expect(dialogs.editingWork.value).toBeNull()
		expect(onLibraryUpdated).toHaveBeenCalledWith(workData)
		expect(showSuccess).toHaveBeenCalledWith('Work details updated.')

		// 2. Save newly typed book with clearSongPublisher -> migrates bookNumbers key & clears song publisher
		const bookData = {
			songs: [],
			books: [{ id: 99, title: 'Schubert Lieder', publisher: 'Edition Peters' }],
		} as unknown as LibraryData
		vi.mocked(axios.post)
			.mockResolvedValueOnce({ data: { ocs: { data: { id: 99 } } } })
			.mockResolvedValueOnce({ data: { ocs: { data: bookData } } })

		dialogs.openBookEditor({ title: 'Schubert Lieder' })
		await dialogs.handleSaveBook({
			title: 'Schubert Lieder',
			publisher: 'Edition Peters',
			edition: '',
			editor: '',
			isbn: '',
			clearSongPublisher: true,
		})

		expect(selectedBooks.value[0]).toMatchObject({ id: 99, title: 'Schubert Lieder', publisher: 'Edition Peters' })
		expect(bookNumbers.value).toEqual({ '99': '12' })
		expect(publisher.value).toBe('')
		expect(dialogs.editingBook.value).toBeNull()
		expect(showSuccess).toHaveBeenCalledWith('Book details updated.')

		// 3. Error path keeps dialog open and reports error via showError
		vi.mocked(axios.post).mockRejectedValueOnce(new Error('Network error'))
		dialogs.openBookEditor({ id: 99, title: 'Schubert Lieder' })
		await dialogs.handleSaveBook({
			publisher: 'Henle',
			edition: '',
			editor: '',
			isbn: '',
		})
		expect(showError).toHaveBeenCalled()
		expect(dialogs.editingBook.value).not.toBeNull()
	})

	it('partitionComposerSelection deduplicates IDs, matches existing names case-insensitively, and deduplicates new tags', () => {
		const res = partitionComposerSelection(
			[
				mozart,
				{ id: 1, name: 'W. A. Mozart' },
				{ name: '  franz schubert ' },
				{ name: 'Clara Schumann' },
				{ name: 'clara schumann' },
				{ name: '   ' },
			],
			[mozart, schubert],
		)
		expect(res).toEqual({
			composerIds: [1, 2],
			newComposerNames: ['Clara Schumann'],
		})
	})

	it('resolveOrCreateComposerIds reuses existing composers and creates missing ones once', async () => {
		vi.mocked(axios.post).mockResolvedValueOnce({ data: { ocs: { data: { id: 42 } } } })
		const ids = await resolveOrCreateComposerIds(1, [mozart], [1], ['w. a. mozart', 'Clara Schumann', '  '])
		expect(axios.post).toHaveBeenCalledTimes(1)
		expect(axios.post).toHaveBeenCalledWith('/ocs/v2.php/apps/sheetmusic/api/composers', {
			libraryId: 1,
			name: 'Clara Schumann',
		})
		expect(ids).toEqual([1, 42])
	})

	it('convertEntityDetails creates newly tagged composers for work conversion and submits book conversion payload', async () => {
		const workLibrary = { songs: [], works: [{ id: 10, name: 'Winterreise' }] } as unknown as LibraryData
		vi.mocked(axios.post)
			.mockResolvedValueOnce({ data: { ocs: { data: { id: 7 } } } })
			.mockResolvedValueOnce({ data: { ocs: { data: workLibrary } } })

		const toWork = await convertEntityDetails(1, 10, [mozart], {
			targetType: 'work',
			name: '  Winterreise ',
			workType: 'song_cycle',
			opus: 'Op. 89',
			catalogNumber: 'D. 911',
			altTitles: 'Winter Journey',
			composerIds: [],
			newComposerNames: ['Franz Schubert'],
			syncSongComposers: true,
		})

		expect(axios.post).toHaveBeenNthCalledWith(1, '/ocs/v2.php/apps/sheetmusic/api/composers', {
			libraryId: 1,
			name: 'Franz Schubert',
		})
		expect(axios.post).toHaveBeenNthCalledWith(2, '/ocs/v2.php/apps/sheetmusic/api/entities/10/convert', {
			libraryId: 1,
			targetType: 'work',
			name: 'Winterreise',
			workType: 'song_cycle',
			opus: 'Op. 89',
			catalogNumber: 'D. 911',
			altTitles: 'Winter Journey',
			composerIds: [7],
			syncSongComposers: true,
		})
		expect(toWork.data).toBe(workLibrary)

		vi.resetAllMocks()
		const bookLibrary = { songs: [], books: [{ id: 10, title: 'Schubert Lieder' }] } as unknown as LibraryData
		vi.mocked(axios.post).mockResolvedValueOnce({ data: { ocs: { data: bookLibrary } } })

		const toBook = await convertEntityDetails(1, 10, [mozart], {
			targetType: 'book',
			title: '  Schubert Lieder ',
			publisher: 'Peters',
			edition: 'Urtext',
			editor: 'Max Friedlaender',
			isbn: 'EP 20a',
		})

		expect(axios.post).toHaveBeenCalledWith('/ocs/v2.php/apps/sheetmusic/api/entities/10/convert', {
			libraryId: 1,
			targetType: 'book',
			title: 'Schubert Lieder',
			publisher: 'Peters',
			edition: 'Urtext',
			editor: 'Max Friedlaender',
			isbn: 'EP 20a',
		})
		expect(toBook.data).toBe(bookLibrary)
	})

	it('findBookWorkConflicts, formatBookConvertToWorkTitle, and findUniformComposersForBook evaluate linked songs accurately', () => {
		const songs = [
			{ id: 1, title: 'Song A', composers: [schubert], books: [{ id: 10, title: 'Cycle' }], works: [] },
			{ id: 2, title: 'Song B', composers: [schubert], books: [{ id: 10, title: 'Cycle' }], works: [] },
			{ id: 3, title: 'Song C', composers: [mozart], books: [{ id: 11, title: 'Anthology' }], works: [{ id: 50, name: 'Opera' }] },
			{ id: 4, title: 'Song D', composers: [schubert], books: [{ id: 11, title: 'Anthology' }], works: [{ id: 51, name: 'Cycle 2' }] },
		] as unknown as Song[]

		expect(findBookWorkConflicts(10, songs)).toEqual([])
		expect(formatBookConvertToWorkTitle([])).toBe('Convert to work')
		expect(findUniformComposersForBook(10, songs, [mozart, schubert])).toEqual([schubert])

		const conflicts = findBookWorkConflicts(11, songs)
		expect(conflicts).toEqual([
			{ id: 3, title: 'Song C', existingWorkName: 'Opera' },
			{ id: 4, title: 'Song D', existingWorkName: 'Cycle 2' },
		])
		expect(formatBookConvertToWorkTitle([conflicts[0]])).toContain('1 song already has a work assigned')
		expect(formatBookConvertToWorkTitle(conflicts)).toContain('{count} songs already have a work assigned')
		expect(findUniformComposersForBook(11, songs, [mozart, schubert])).toEqual([])
	})

	it('useSongEditorEntityDialogs converts open book -> work and work -> book while migrating numbers and form state', async () => {
		const bookEntity: Book = { id: 15, title: 'Winterreise', publisher: 'Peters' }
		const allSongs = [
			{ id: 1, title: 'Gute Nacht', composers: [schubert], books: [{ id: 15, title: 'Winterreise', songNumber: '1' }], works: [] },
		] as unknown as Song[]

		const selectedComposers = ref<Array<Composer | { name: string; id?: number }>>([])
		const selectedWorks = ref<Array<Work | { name: string; id?: number }>>([])
		const selectedBooks = ref<Array<Book | { title: string; id?: number }>>([bookEntity])
		const workNumbers = ref<Record<string, string>>({})
		const bookNumbers = ref<Record<string, string>>({ '15': '1' })
		const onLibraryUpdated = vi.fn()

		const dialogs = useSongEditorEntityDialogs({
			getLibraryId: () => 1,
			getComposers: () => [mozart, schubert],
			getAllSongs: () => allSongs,
			selectedComposers,
			selectedWorks,
			selectedBooks,
			workNumbers,
			bookNumbers,
			onLibraryUpdated,
		})

		// Open Book sidebar -> open Convert dialog -> confirm Book -> Work
		dialogs.openBookEditor(bookEntity)
		dialogs.openConvertCurrentBook()
		expect(dialogs.convertingTarget.value).toEqual({ entity: bookEntity, sourceType: 'book' })
		expect(dialogs.convertingSongCount.value).toBe(1)
		expect(dialogs.convertingSuggestedComposers.value).toEqual([schubert])

		const afterToWork = {
			songs: [],
			composers: [mozart, schubert],
			books: [],
			works: [{ id: 15, name: 'Winterreise', workType: 'song_cycle', opus: 'Op. 89', composerIds: [2] }],
		} as unknown as LibraryData
		vi.mocked(axios.post).mockResolvedValueOnce({ data: { ocs: { data: afterToWork } } })

		await dialogs.handleConvertEntity({
			targetType: 'work',
			name: 'Winterreise',
			workType: 'song_cycle',
			opus: 'Op. 89',
			catalogNumber: 'D. 911',
			altTitles: '',
			composerIds: [2],
			syncSongComposers: false,
		})

		expect(selectedBooks.value).toEqual([])
		expect(selectedWorks.value).toEqual([afterToWork.works[0]])
		expect(bookNumbers.value).toEqual({})
		expect(workNumbers.value).toEqual({ '15': '1' })
		expect(selectedComposers.value).toEqual([schubert])
		expect(dialogs.editingBook.value).toBeNull()
		expect(dialogs.convertingTarget.value).toBeNull()
		expect(onLibraryUpdated).toHaveBeenCalledWith(afterToWork)

		// Now open Work sidebar -> convert Work -> Book
		dialogs.openWorkEditor(afterToWork.works[0])
		dialogs.openConvertCurrentWork()
		expect(dialogs.convertingTarget.value?.sourceType).toBe('work')

		const afterToBook = {
			songs: [],
			composers: [mozart, schubert],
			books: [{ id: 15, title: 'Winterreise Edition', publisher: 'Henle' }],
			works: [],
		} as unknown as LibraryData
		vi.mocked(axios.post).mockResolvedValueOnce({ data: { ocs: { data: afterToBook } } })

		await dialogs.handleConvertEntity({
			targetType: 'book',
			title: 'Winterreise Edition',
			publisher: 'Henle',
			edition: 'Urtext',
			editor: '',
			isbn: '',
		})

		expect(selectedWorks.value).toEqual([])
		expect(selectedBooks.value).toEqual([afterToBook.books[0]])
		expect(workNumbers.value).toEqual({})
		expect(bookNumbers.value).toEqual({ '15': '1' })
		expect(dialogs.editingWork.value).toBeNull()
		expect(dialogs.convertingTarget.value).toBeNull()

		// Error path keeps convert dialog open and sets error message
		dialogs.openBookEditor(afterToBook.books[0])
		dialogs.openConvertCurrentBook()
		vi.mocked(axios.post).mockRejectedValueOnce(new Error('Conflict'))
		await dialogs.handleConvertEntity({
			targetType: 'work',
			name: 'Winterreise Edition',
			workType: '',
			opus: '',
			catalogNumber: '',
			altTitles: '',
			composerIds: [],
			syncSongComposers: false,
		})
		expect(dialogs.convertingTarget.value).not.toBeNull()
		expect(dialogs.convertEntityError.value).toBeTruthy()
		expect(showError).toHaveBeenCalled()
	})
})

import { describe, expect, it } from 'vitest'
import {
	formatBookBadge,
	formatBookOptionLabel,
	getEffectiveSongPublisher,
	matchesBookOptionSearch,
} from '../../../src/utils/book-meta'
import type { Book, Song } from '../../../src/types/song'

describe('book-meta utilities', () => {
	const book: Book = {
		id: 10,
		title: '24 Italian Songs and Arias',
		publisher: 'G. Schirmer',
		edition: 'Medium High',
		editor: 'John Glenn Paton',
		isbn: 'HL50261140',
	}

	it('formats book badge and inline option label cleanly', () => {
		expect(formatBookBadge(book)).toBe('G. Schirmer · Medium High · John Glenn Paton · HL50261140')
		expect(formatBookOptionLabel(book)).toBe('24 Italian Songs and Arias (G. Schirmer, Medium High, John Glenn Paton, HL50261140)')
		expect(formatBookOptionLabel({ id: 11, title: 'Real Book' })).toBe('Real Book')
	})

	it('matches book searches across title, publisher, edition, editor, and isbn', () => {
		expect(matchesBookOptionSearch(book, 'schirmer')).toBe(true)
		expect(matchesBookOptionSearch(book, 'medium high')).toBe(true)
		expect(matchesBookOptionSearch(book, 'paton')).toBe(true)
		expect(matchesBookOptionSearch(book, 'HL5026')).toBe(true)
		expect(matchesBookOptionSearch(book, 'Bärenreiter')).toBe(false)
	})

	it('falls back to book publisher when song publisher is empty', () => {
		const songFromBook = { id: 1, title: 'Caro mio ben', publisher: '', books: [book] } as Song
		expect(getEffectiveSongPublisher(songFromBook)).toBe('G. Schirmer')

		const songOverride = { id: 2, title: 'Caro mio ben', publisher: 'Peters', books: [book] } as Song
		expect(getEffectiveSongPublisher(songOverride)).toBe('Peters')
	})
})

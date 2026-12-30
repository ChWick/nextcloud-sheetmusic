/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Book, Song } from '../types/song'

export function resolveBookById<T extends { id?: number }>(
	option: T,
	books?: readonly Book[] | null,
): Book | T {
	if (typeof option.id === 'number') {
		return (books ?? []).find((b) => b.id === option.id) ?? option
	}
	return option
}

/**
 * Formats a compact metadata badge for a Book row in EntitiesView
 * (e.g. "G. Schirmer · Medium High · ED 1234").
 */
export function formatBookBadge(
	book: Pick<Book, 'publisher' | 'edition' | 'editor' | 'isbn'>,
): string {
	const parts: string[] = []
	if (book.publisher?.trim()) parts.push(book.publisher.trim())
	if (book.edition?.trim()) parts.push(book.edition.trim())
	if (book.editor?.trim()) parts.push(book.editor.trim())
	if (book.isbn?.trim()) parts.push(book.isbn.trim())
	return parts.join(' · ')
}

/**
 * Formats an inline book label with its metadata in parentheses
 * (e.g. "24 Italian Songs and Arias (G. Schirmer, Medium High)").
 */
export function formatBookOptionLabel(
	book: Pick<Book, 'title' | 'publisher' | 'edition' | 'editor' | 'isbn'>,
): string {
	const base = (book.title ?? '').trim()
	const details: string[] = []
	if (book.publisher?.trim()) details.push(book.publisher.trim())
	if (book.edition?.trim()) details.push(book.edition.trim())
	if (book.editor?.trim()) details.push(book.editor.trim())
	if (book.isbn?.trim()) details.push(book.isbn.trim())
	return details.length > 0 ? `${base} (${details.join(', ')})` : base
}

/**
 * Matches a Book option against a search query across its title, publisher,
 * edition, editor/author, and ISBN/catalog number.
 */
export function matchesBookOptionSearch(
	book: Pick<Book, 'title' | 'publisher' | 'edition' | 'editor' | 'isbn'>,
	search: string,
): boolean {
	const q = search.trim().toLocaleLowerCase()
	if (!q) return true
	return formatBookOptionLabel(book).toLocaleLowerCase().includes(q)
}

export function getEffectiveSongPublisher(song?: Song | null): string {
	if (!song) return ''
	const own = song.publisher?.trim()
	if (own) return own
	for (const book of song.books ?? []) {
		const bPub = book.publisher?.trim()
		if (bPub) return bPub
	}
	return ''
}

export function hasBookMetadata(book?: Partial<Book> | null): boolean {
	if (!book) return false
	return Boolean(
		book.publisher?.trim()
		|| book.edition?.trim()
		|| book.editor?.trim()
		|| book.isbn?.trim(),
	)
}

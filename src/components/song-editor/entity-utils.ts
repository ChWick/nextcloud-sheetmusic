export type EntityLabelField = 'name' | 'title'
export type SongEntityIdField =
	| 'composerIds'
	| 'bookIds'
	| 'workIds'
	| 'artistIds'
	| 'genreIds'
	| 'keyIds'
	| 'tagIds'
	| 'yearIds'
	| 'signatureIds'
	| 'versionLabelIds'
	| 'instrumentIds'
	| 'arrangerIds'

type EntityOption = {
	id: number
	name?: string
	title?: string
}

type SelectedEntity = {
	id?: number
	name?: string
	title?: string
}

export interface SongEntitySelection {
	idField: SongEntityIdField
	endpoint: string
	labelField: EntityLabelField
	selected: readonly SelectedEntity[]
	options: readonly EntityOption[]
}

export function matchSelected<T extends { id: number }>(options: T[], selected?: { id: number }[]): T[] {
	const byId = new Map(options.map((option) => [option.id, option]))
	const seen = new Set<number>()
	const result: T[] = []
	for (const item of selected ?? []) {
		if (seen.has(item.id)) continue
		seen.add(item.id)
		const matched = byId.get(item.id)
		if (matched) result.push(matched)
	}
	return result
}

export function findExistingEntity<T extends { id: number }>(
	options: T[],
	label: string,
	labelOf: (entity: T) => string,
): T | undefined {
	const normalizedLabel = label.trim().toLocaleLowerCase()
	if (normalizedLabel === '') {
		return undefined
	}
	return options.find((option) => labelOf(option).trim().toLocaleLowerCase() === normalizedLabel)
}

export function createEntityTag<T extends { id: number }, TTag>(
	options: T[],
	labelOf: (entity: T) => string,
	makeTag: (name: string) => TTag,
): (name: string) => T | TTag {
	return (name) => findExistingEntity(options, name, labelOf) ?? makeTag(name)
}

export function createNamedTag<T extends { id: number; name: string }>(
	options: T[],
): (name: string) => T | { name: string } {
	return createEntityTag(options, (entity) => entity.name, (name) => ({ name }))
}

export function prefillByName<T extends { id: number }, TTag>(
	names: string[] | undefined,
	options: T[],
	nameOf: (item: T) => string,
	makeTag: (name: string) => TTag,
): Array<T | TTag> {
	return (names ?? []).map((name) =>
		options.find((option) => nameOf(option).toLowerCase() === name.toLowerCase()) ?? makeTag(name),
	)
}

export async function resolveSongEntityIds(
	selections: SongEntitySelection[],
	createEntity: (endpoint: string, labelField: EntityLabelField, label: string) => Promise<number>,
): Promise<Record<SongEntityIdField, number[]>> {
	const idsByField: Record<SongEntityIdField, number[]> = {
		composerIds: [],
		bookIds: [],
		workIds: [],
		artistIds: [],
		genreIds: [],
		keyIds: [],
		tagIds: [],
		yearIds: [],
		signatureIds: [],
		versionLabelIds: [],
		instrumentIds: [],
		arrangerIds: [],
	}

	const pendingByKey = new Map<string, Promise<number>>()
	const pendingPromises: Promise<number>[] = []
	const pendingAssigners: Array<(id: number) => void> = []

	for (const selection of selections) {
		const optionsByLabel = new Map<string, number>()
		for (const option of selection.options) {
			const label = (option[selection.labelField] ?? '').trim().toLocaleLowerCase()
			if (label !== '' && !optionsByLabel.has(label)) {
				optionsByLabel.set(label, option.id)
			}
		}
		const ids: number[] = new Array(selection.selected.length)
		idsByField[selection.idField] = ids

		for (let i = 0; i < selection.selected.length; i++) {
			const selected = selection.selected[i]
			if (typeof selected.id === 'number') {
				ids[i] = selected.id
				continue
			}

			const label = selected[selection.labelField] ?? ''
			const normalizedLabel = label.trim().toLocaleLowerCase()
			const existingId = normalizedLabel === '' ? undefined : optionsByLabel.get(normalizedLabel)
			if (existingId !== undefined) {
				ids[i] = existingId
				continue
			}

			const dedupKey = normalizedLabel === '' ? '' : `${selection.endpoint}:${normalizedLabel}`
			let createPromise = dedupKey === '' ? undefined : pendingByKey.get(dedupKey)
			if (createPromise === undefined) {
				createPromise = createEntity(selection.endpoint, selection.labelField, label)
				if (dedupKey !== '') {
					pendingByKey.set(dedupKey, createPromise)
				}
			}

			const index = i
			pendingPromises.push(createPromise)
			pendingAssigners.push((createdId) => {
				ids[index] = createdId
			})
		}
	}

	if (pendingPromises.length === 1) {
		pendingAssigners[0](await pendingPromises[0])
	} else if (pendingPromises.length > 1) {
		const resolvedIds = await Promise.all(pendingPromises)
		for (let i = 0; i < resolvedIds.length; i++) {
			pendingAssigners[i](resolvedIds[i])
		}
	}

	return idsByField
}

export function getBookNumberKey(book: { id?: number; title?: string }): string {
	return typeof book.id === 'number' && book.id > 0 ? String(book.id) : `title:${(book.title ?? '').trim()}`
}

export function hydrateBookNumbers(books?: Array<{ id: number; title?: string; songNumber?: string | null }>): Record<string, string> {
	const map: Record<string, string> = {}
	for (const book of books ?? []) {
		if (book.songNumber && book.songNumber.trim() !== '') {
			map[getBookNumberKey(book)] = book.songNumber.trim()
		}
	}
	return map
}

export function buildResolvedBookNumbers(
	selectedBooks: ReadonlyArray<{ id?: number; title?: string }>,
	resolvedBookIds: readonly number[],
	bookNumbers: Record<string, string>,
): Record<number, string> {
	const result: Record<number, string> = {}
	for (let i = 0; i < selectedBooks.length; i++) {
		const bookId = resolvedBookIds[i]
		if (!bookId || bookId <= 0) continue
		const raw = bookNumbers[getBookNumberKey(selectedBooks[i])] ?? ''
		const trimmed = raw.trim()
		if (trimmed !== '') {
			result[bookId] = trimmed
		}
	}
	return result
}

export function getWorkNumberKey(work: { id?: number; name?: string }): string {
	return typeof work.id === 'number' && work.id > 0 ? String(work.id) : `name:${(work.name ?? '').trim()}`
}

export function hydrateWorkNumbers(works?: Array<{ id: number; name?: string; partNumber?: string | null }>): Record<string, string> {
	const map: Record<string, string> = {}
	for (const work of works ?? []) {
		if (work.partNumber && work.partNumber.trim() !== '') {
			map[getWorkNumberKey(work)] = work.partNumber.trim()
		}
	}
	return map
}

export function buildResolvedWorkNumbers(
	selectedWorks: ReadonlyArray<{ id?: number; name?: string }>,
	resolvedWorkIds: readonly number[],
	workNumbers: Record<string, string>,
): Record<number, string> {
	const result: Record<number, string> = {}
	for (let i = 0; i < selectedWorks.length; i++) {
		const workId = resolvedWorkIds[i]
		if (!workId || workId <= 0) continue
		const raw = workNumbers[getWorkNumberKey(selectedWorks[i])] ?? ''
		const trimmed = raw.trim()
		if (trimmed !== '') {
			result[workId] = trimmed
		}
	}
	return result
}

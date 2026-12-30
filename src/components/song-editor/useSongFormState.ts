import { ref, type Ref } from 'vue'
import { apiPost } from '../../api/client'
import type {
	Arranger,
	Artist,
	Book,
	Composer,
	Genre,
	Key,
	MidiCommand,
	Signature,
	Song,
	SongPrefill,
	Tag,
	VersionLabel,
	Voice,
	Work,
	Year,
} from '../../types/song'
import { parseMusicalKey } from '../../utils/musical-key'
import { parseTimeSignatureStructured } from '../../utils/time-signature'
import { incrementWorkPartNumber } from '../../utils/work-meta'
import { ENTITY_COLUMNS, type SongEntityProp } from '../songs/song-view-columns'
import {
	buildResolvedBookNumbers,
	buildResolvedWorkNumbers,
	createEntityTag,
	createNamedTag,
	getWorkNumberKey,
	hydrateBookNumbers,
	hydrateWorkNumbers,
	matchSelected,
	prefillByName,
	resolveSongEntityIds,
} from './entity-utils'

export interface EditableNote {
	id?: number
	note: string
	title?: string
}

export interface EditableBookmark {
	id?: number
	name: string
	pageNum: number
	endPage?: number | null
	filePages?: Record<string, { pageNum: number, endPage?: number | null }>
}

export interface SongEntityCatalogs {
	composers: Composer[]
	books: Book[]
	works: Work[]
	artists: Artist[]
	genres: Genre[]
	keys: Key[]
	tags: Tag[]
	years: Year[]
	signatures: Signature[]
	versionLabels: VersionLabel[]
	voices: Voice[]
	arrangers: Arranger[]
}

export interface UseSongFormStateOptions {
	getLibraryId: () => number
	getCatalogs: () => SongEntityCatalogs
	initialSong?: Song | null
	initialPrefill?: SongPrefill | null
	preserveChildIds?: () => boolean
}

function serializeEntityList(items: ReadonlyArray<{ id?: number, name?: string, title?: string }>): string[] {
	return items.map((item) =>
		typeof item.id === 'number' && item.id > 0
			? `id:${item.id}`
			: `label:${(item.title ?? item.name ?? '').trim().toLocaleLowerCase()}`,
	)
}

export function useSongFormState(options: UseSongFormStateOptions) {
	const catalogs = options.getCatalogs()
	const initial = options.initialSong ?? null
	const prefill = options.initialPrefill ?? null
	const preserveIds = () => options.preserveChildIds?.() ?? true

	const createComposerTag = (name: string) => createNamedTag(options.getCatalogs().composers)(name)
	const createBookTag = (title: string) => createEntityTag(options.getCatalogs().books, (b) => b.title, (t) => ({ title: t }))(title)
	const createWorkTag = (name: string) => createNamedTag(options.getCatalogs().works)(name)
	const createArtistTag = (name: string) => createNamedTag(options.getCatalogs().artists)(name)
	const createGenreTag = (name: string) => createNamedTag(options.getCatalogs().genres)(name)
	const createTagOption = (name: string) => createNamedTag(options.getCatalogs().tags)(name)
	const createYearTag = (name: string) => createNamedTag(options.getCatalogs().years)(name)
	const createVersionLabelTag = (name: string) => createNamedTag(options.getCatalogs().versionLabels)(name)
	const createArrangerTag = (name: string) => createNamedTag(options.getCatalogs().arrangers)(name)

	const title = ref(initial?.title ?? prefill?.title ?? '')
	const selectedComposers = ref<Array<Composer | { name: string, id?: number }>>(
		initial
			? matchSelected(catalogs.composers, initial.composers)
			: prefillByName(prefill?.composers, catalogs.composers, (c) => c.name, createComposerTag),
	)
	const selectedBooks = ref<Array<Book | { title: string, id?: number }>>(
		initial
			? matchSelected(catalogs.books, initial.books)
			: prefillByName(prefill?.books, catalogs.books, (b) => b.title, createBookTag),
	)
	const selectedWorks = ref<Array<Work | { name: string, id?: number }>>(
		initial
			? matchSelected(catalogs.works, initial.works)
			: prefillByName(prefill?.works, catalogs.works, (w) => w.name, createWorkTag),
	)
	const selectedArtists = ref<Array<Artist | { name: string, id?: number }>>(
		initial
			? matchSelected(catalogs.artists, initial.artists)
			: prefillByName(prefill?.artists, catalogs.artists, (a) => a.name, createArtistTag),
	)
	const selectedGenres = ref<Array<Genre | { name: string, id?: number }>>(matchSelected(catalogs.genres, initial?.genres))
	const selectedKeys = ref<Array<Key | { name: string, id?: number }>>(matchSelected(catalogs.keys, initial?.keys))
	const selectedTags = ref<Array<Tag | { name: string, id?: number }>>(matchSelected(catalogs.tags, initial?.tags))
	const selectedYears = ref<Array<Year | { name: string, id?: number }>>(matchSelected(catalogs.years, initial?.years))
	const selectedSignatures = ref<Array<Signature | { name: string, id?: number }>>(matchSelected(catalogs.signatures, initial?.signatures))
	const selectedVersionLabels = ref<Array<VersionLabel | { name: string, id?: number }>>(matchSelected(catalogs.versionLabels, initial?.versionLabels))
	const selectedVoices = ref<Array<Voice | { name: string, id?: number }>>(matchSelected(catalogs.voices, initial?.voices))
	const selectedArrangers = ref<Array<Arranger | { name: string, id?: number }>>(matchSelected(catalogs.arrangers, initial?.arrangers))

	const selectedEntitiesByProp: Record<SongEntityProp, Ref<any[]>> = {
		composers: selectedComposers,
		books: selectedBooks,
		works: selectedWorks,
		artists: selectedArtists,
		genres: selectedGenres,
		keys: selectedKeys,
		tags: selectedTags,
		years: selectedYears,
		signatures: selectedSignatures,
		versionLabels: selectedVersionLabels,
		voices: selectedVoices,
		arrangers: selectedArrangers,
	}

	const opus = ref<string>(initial?.opus ?? '')
	const catalogNumber = ref<string>(initial?.catalogNumber ?? '')
	const bookNumbers = ref<Record<string, string>>(hydrateBookNumbers(initial?.books))
	const workNumbers = ref<Record<string, string>>(hydrateWorkNumbers(initial?.works))
	const stars = ref<number | null>(initial?.stars || null)
	const difficulty = ref<number | null>(initial?.difficulty || null)
	const duration = ref<number | null>(initial?.duration || null)
	const keywords = ref<string>(initial?.keywords ?? '')
	const publisher = ref<string>(initial?.publisher ?? '')
	const proId = ref<string>(initial?.proId ?? '')
	const medleyContents = ref<string>(initial?.medleyContents ?? '')
	const custom = ref<string>(initial?.custom ?? '')
	const custom2 = ref<string>(initial?.custom2 ?? '')
	const tempo = ref<number>(initial?.tempos?.[0]?.tempo ?? 0)
	const notes = ref<EditableNote[]>(
		(initial?.notes ?? []).map((n) => ({
			...(preserveIds() && n.id !== undefined ? { id: n.id } : {}),
			note: n.note,
			title: n.title ?? '',
		})),
	)
	const bookmarks = ref<EditableBookmark[]>(
		(initial?.bookmarks ?? []).map((b) => ({
			...(preserveIds() && b.id !== undefined ? { id: b.id } : {}),
			name: b.name,
			pageNum: b.pageNum,
			endPage: b.endPage ?? null,
			filePages: b.filePages ? { ...b.filePages } : undefined,
		})),
	)
	const audioFiles = ref<Array<{ id?: number, title?: string, file: string }>>(
		(initial?.audioFiles ?? []).map((a) => ({
			...(preserveIds() && a.id !== undefined ? { id: a.id } : {}),
			title: a.title,
			file: a.file,
		})),
	)
	const midiCommands = ref<MidiCommand[]>(
		(initial?.midiCommands ?? []).map((c) => ({ ...c })),
	)

	function hydrateFromSong(song: Song | null) {
		const currentCatalogs = options.getCatalogs()
		const keepIds = preserveIds()
		title.value = song?.title ?? ''
		for (const col of ENTITY_COLUMNS) {
			selectedEntitiesByProp[col.songProp].value = matchSelected(
				(currentCatalogs[col.songProp] ?? []) as Array<{ id: number }>,
				song?.[col.songProp] as Array<{ id: number }> | undefined,
			)
		}
		opus.value = song?.opus ?? ''
		catalogNumber.value = song?.catalogNumber ?? ''
		bookNumbers.value = hydrateBookNumbers(song?.books)
		workNumbers.value = hydrateWorkNumbers(song?.works)
		stars.value = song?.stars || null
		difficulty.value = song?.difficulty || null
		duration.value = song?.duration || null
		keywords.value = song?.keywords ?? ''
		publisher.value = song?.publisher ?? ''
		proId.value = song?.proId ?? ''
		medleyContents.value = song?.medleyContents ?? ''
		custom.value = song?.custom ?? ''
		custom2.value = song?.custom2 ?? ''
		tempo.value = song?.tempos?.[0]?.tempo ?? 0
		notes.value = (song?.notes ?? []).map((n) => ({
			...(keepIds && n.id !== undefined ? { id: n.id } : {}),
			note: n.note,
			title: n.title ?? '',
		}))
		bookmarks.value = (song?.bookmarks ?? []).map((b) => ({
			...(keepIds && b.id !== undefined ? { id: b.id } : {}),
			name: b.name,
			pageNum: b.pageNum,
			endPage: b.endPage ?? null,
			filePages: b.filePages ? { ...b.filePages } : undefined,
		}))
		audioFiles.value = (song?.audioFiles ?? []).map((a) => ({
			...(keepIds && a.id !== undefined ? { id: a.id } : {}),
			title: a.title,
			file: a.file,
		}))
		midiCommands.value = (song?.midiCommands ?? []).map((c) => ({ ...c }))
	}

	function applyAsyncWorkPrefill(nextPrefill: SongPrefill | null) {
		if (!nextPrefill) return
		const currentCatalogs = options.getCatalogs()
		if (selectedWorks.value.length === 0 && nextPrefill.works?.length) {
			selectedWorks.value = prefillByName(nextPrefill.works, currentCatalogs.works, (w) => w.name, createWorkTag)
		}
		if (selectedComposers.value.length === 0 && nextPrefill.composers?.length) {
			selectedComposers.value = prefillByName(nextPrefill.composers, currentCatalogs.composers, (c) => c.name, createComposerTag)
		}
	}

	function resetForNextInWork(
		savedWork: Work | { name: string, id?: number } | undefined,
		previousPartNumber: string,
		composerIds: number[],
		updatedComposers?: Composer[],
	) {
		const nextPart = incrementWorkPartNumber(previousPartNumber)
		title.value = ''
		opus.value = ''
		catalogNumber.value = ''
		stars.value = null
		difficulty.value = null
		duration.value = null
		keywords.value = ''
		medleyContents.value = ''
		custom.value = ''
		custom2.value = ''
		tempo.value = 0
		notes.value = []
		bookmarks.value = []
		audioFiles.value = []
		midiCommands.value = []

		if (savedWork) {
			selectedWorks.value = [savedWork]
			const wKey = getWorkNumberKey(savedWork)
			workNumbers.value = nextPart ? { [wKey]: nextPart } : {}
		}
		if (composerIds.length > 0 && updatedComposers) {
			selectedComposers.value = updatedComposers.filter((c) => composerIds.includes(c.id))
		}
	}

	function resolveEntityIds() {
		const libraryId = options.getLibraryId()
		const currentCatalogs = options.getCatalogs()
		return resolveSongEntityIds(
			ENTITY_COLUMNS.map((col) => ({
				idField: col.idField,
				endpoint: col.endpoint as any,
				labelField: col.nameKey,
				selected: selectedEntitiesByProp[col.songProp].value,
				options: (currentCatalogs[col.songProp] ?? []) as Array<{ id: number, name?: string, title?: string }>,
			})),
			async (endpoint, labelField, label) => {
				const response = await apiPost(endpoint as any, {
					libraryId,
					[labelField]: label,
				})
				return (response.data as { ocs: { data: { id: number } } }).ocs.data.id
			},
		)
	}

	function assembleSavePayload(
		entityIds: Awaited<ReturnType<typeof resolveSongEntityIds>>,
		opts?: { includeAudioFiles?: boolean },
	) {
		const libraryId = options.getLibraryId()
		const resolvedBookNumbers = buildResolvedBookNumbers(
			selectedBooks.value,
			entityIds.bookIds,
			bookNumbers.value,
		)
		const resolvedWorkNumbers = buildResolvedWorkNumbers(
			selectedWorks.value,
			entityIds.workIds,
			workNumbers.value,
		)

		const serializedMusicalKeys = selectedKeys.value
			.map((k) => parseMusicalKey(k))
			.filter((parsed): parsed is NonNullable<typeof parsed> => parsed !== null && parsed.canonicalName !== '')
			.map((parsed) => ({
				accidentals: parsed.accidentals,
				mode: parsed.mode,
				customLabel: parsed.customLabel,
				name: parsed.canonicalName,
			}))

		const serializedTimeSignatures = selectedSignatures.value
			.map((s) => parseTimeSignatureStructured(s))
			.filter((parsed): parsed is NonNullable<typeof parsed> => parsed !== null && parsed.canonicalName !== '')
			.map((parsed) => ({
				numerator: parsed.numerator,
				denominator: parsed.denominator,
				symbol: parsed.symbol,
				customLabel: parsed.customLabel,
				name: parsed.canonicalName,
			}))

		const payload = {
			libraryId,
			title: title.value.trim(),
			...entityIds,
			bookNumbers: resolvedBookNumbers,
			...(entityIds.workIds.length > 0 ? { workNumbers: resolvedWorkNumbers } : {}),
			...(serializedMusicalKeys.length > 0 ? { musicalKeys: serializedMusicalKeys } : {}),
			...(serializedTimeSignatures.length > 0 ? { timeSignatures: serializedTimeSignatures } : {}),
			opus: opus.value.trim(),
			catalogNumber: catalogNumber.value.trim(),
			songNumber: Object.values(resolvedBookNumbers)[0] ?? '',
			stars: Number(stars.value) > 0 ? Number(stars.value) : null,
			difficulty: Number(difficulty.value) > 0 ? Number(difficulty.value) : null,
			duration: Number(duration.value) > 0 ? Number(duration.value) : null,
			keywords: keywords.value.trim(),
			publisher: publisher.value.trim(),
			proId: proId.value.trim(),
			medleyContents: medleyContents.value.trim(),
			custom: custom.value.trim(),
			custom2: custom2.value.trim(),
			notes: notes.value.filter((n) => n.note.trim() !== '' || (n.title && n.title.trim() !== '')),
			tempos: Number(tempo.value) > 0 ? [Number(tempo.value)] : [],
			bookmarks: bookmarks.value.filter((b) => b.name.trim() !== ''),
			...(opts?.includeAudioFiles ? { audioFiles: audioFiles.value.filter((a) => a.file.trim() !== '') } : {}),
			midiCommands: midiCommands.value,
		}

		return {
			payload,
			resolvedBookNumbers,
			resolvedWorkNumbers,
		}
	}

	function getFormSnapshotData() {
		return {
			title: title.value,
			composers: serializeEntityList(selectedComposers.value),
			books: serializeEntityList(selectedBooks.value),
			works: serializeEntityList(selectedWorks.value),
			artists: serializeEntityList(selectedArtists.value),
			genres: serializeEntityList(selectedGenres.value),
			keys: serializeEntityList(selectedKeys.value),
			tags: serializeEntityList(selectedTags.value),
			years: serializeEntityList(selectedYears.value),
			signatures: serializeEntityList(selectedSignatures.value),
			versionLabels: serializeEntityList(selectedVersionLabels.value),
			voices: serializeEntityList(selectedVoices.value),
			arrangers: serializeEntityList(selectedArrangers.value),
			opus: opus.value,
			catalogNumber: catalogNumber.value,
			bookNumbers: bookNumbers.value,
			workNumbers: workNumbers.value,
			stars: stars.value,
			difficulty: difficulty.value,
			duration: duration.value,
			keywords: keywords.value,
			publisher: publisher.value,
			proId: proId.value,
			medleyContents: medleyContents.value,
			custom: custom.value,
			custom2: custom2.value,
			tempo: tempo.value,
			notes: notes.value,
			bookmarks: bookmarks.value,
			audioFiles: audioFiles.value,
			midiCommands: midiCommands.value,
		}
	}

	return {
		title,
		selectedComposers,
		selectedBooks,
		selectedWorks,
		selectedArtists,
		selectedGenres,
		selectedKeys,
		selectedTags,
		selectedYears,
		selectedSignatures,
		selectedVersionLabels,
		selectedVoices,
		selectedArrangers,
		selectedEntitiesByProp,
		opus,
		catalogNumber,
		bookNumbers,
		workNumbers,
		stars,
		difficulty,
		duration,
		keywords,
		publisher,
		proId,
		medleyContents,
		custom,
		custom2,
		tempo,
		notes,
		bookmarks,
		audioFiles,
		midiCommands,
		createComposerTag,
		createBookTag,
		createWorkTag,
		createArtistTag,
		createGenreTag,
		createTagOption,
		createYearTag,
		createVersionLabelTag,
		createArrangerTag,
		hydrateFromSong,
		applyAsyncWorkPrefill,
		resetForNextInWork,
		resolveEntityIds,
		assembleSavePayload,
		getFormSnapshotData,
	}
}

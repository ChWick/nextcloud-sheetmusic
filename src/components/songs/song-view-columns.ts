import { translate as t } from '@nextcloud/l10n'
import type { EntityType, FilterEntity, Song, SongColumn } from '../../types/song'
import type { EntityLabelField, SongEntityIdField } from '../song-editor/entity-utils'
import { formatDifficulty, formatDurationHms, formatStars, type SortKey } from '../../utils/song-formatter'
import { getEffectiveSongPublisher } from '../../utils/book-meta'
import { getEffectiveSongCatalogNumber, getEffectiveSongOpus } from '../../utils/work-meta'

export type ViewMode = 'table' | 'cards' | 'list'

export type InlineEditableField =
	| 'title'
	| 'composer'
	| 'book'
	| 'work'
	| 'artist'
	| 'genre'
	| 'key'
	| 'tag'
	| 'year'
	| 'signature'
	| 'versionLabel'
	| 'instrument'
	| 'arranger'
	| 'opus'
	| 'catalogNumber'
	| 'songNumber'
	| 'stars'
	| 'difficulty'
	| 'duration'
	| 'keywords'
	| 'custom'
	| 'custom2'

export type SongEntityProp =
	| 'composers'
	| 'books'
	| 'works'
	| 'artists'
	| 'genres'
	| 'keys'
	| 'tags'
	| 'years'
	| 'signatures'
	| 'versionLabels'
	| 'voices'
	| 'arrangers'

export type SongScalarProp =
	| 'opus'
	| 'catalogNumber'
	| 'songNumber'
	| 'stars'
	| 'difficulty'
	| 'duration'
	| 'keywords'
	| 'publisher'
	| 'proId'
	| 'medleyContents'
	| 'custom'
	| 'custom2'

export interface SongScalarFieldDef {
	key: SongScalarProp
	type: 'text' | 'number'
	min?: number
	max?: number
	editorInputId: string
	label: () => string
	cardLabel: () => string
	inputLabel: () => string
	placeholder: () => string
	formatDisplay: (song?: Song) => string
	formatViewerValue: (song: Song) => string
}

export interface TableColumnDef {
	col: SongColumn
	sortKey: SortKey
	label: () => string
}

export interface EntityColumnDef {
	col: SongColumn
	field: InlineEditableField
	songProp: SongEntityProp
	idField: SongEntityIdField
	endpoint: string
	nameKey: EntityLabelField
	entityType: EntityType
	cardLabel: () => string
	ariaLabel: () => string
	singularLabel: () => string
	pluralLabel: () => string
	editorInputLabel: () => string
	editorPlaceholder: () => string
	selectPlaceholder: () => string
	filterPlaceholder: () => string
	editTitle: () => string
	getItems: (song: Song) => FilterEntity[]
	getItemLabel: (item: FilterEntity) => string
	getFilterTitle: (label: string) => string
	formatEditValue: (song: Song) => string
	parseEditValue: (raw: string) => Array<{ id?: number, name?: string, title?: string }>
}

export interface TextEditableColumnDef {
	col: SongColumn
	field: InlineEditableField
	ariaLabel: () => string
	editTitle: () => string
}

export const TABLE_COLUMNS: TableColumnDef[] = [
	{ col: 'title', sortKey: 'title', label: () => t('sheetmusic', 'Title') },
	{ col: 'composer', sortKey: 'composer', label: () => t('sheetmusic', 'Composer') },
	{ col: 'book', sortKey: 'book', label: () => t('sheetmusic', 'Book') },
	{ col: 'work', sortKey: 'work', label: () => t('sheetmusic', 'Work') },
	{ col: 'artist', sortKey: 'artist', label: () => t('sheetmusic', 'Artist') },
	{ col: 'genre', sortKey: 'genre', label: () => t('sheetmusic', 'Genre') },
	{ col: 'key', sortKey: 'key', label: () => t('sheetmusic', 'Key') },
	{ col: 'tag', sortKey: 'tag', label: () => t('sheetmusic', 'Tag') },
	{ col: 'year', sortKey: 'year', label: () => t('sheetmusic', 'Year') },
	{ col: 'signature', sortKey: 'signature', label: () => t('sheetmusic', 'Time Signature') },
	{ col: 'versionLabel', sortKey: 'versionLabel', label: () => t('sheetmusic', 'Version Label') },
	{ col: 'instrument', sortKey: 'instrument', label: () => t('sheetmusic', 'Voice') },
	{ col: 'arranger', sortKey: 'arranger', label: () => t('sheetmusic', 'Arranger') },
	{ col: 'opus', sortKey: 'opus', label: () => t('sheetmusic', 'Opus') },
	{ col: 'catalogNumber', sortKey: 'catalogNumber', label: () => t('sheetmusic', 'Catalog No.') },
	{ col: 'songNumber', sortKey: 'songNumber', label: () => t('sheetmusic', 'Song No.') },
	{ col: 'stars', sortKey: 'stars', label: () => t('sheetmusic', 'Rating') },
	{ col: 'difficulty', sortKey: 'difficulty', label: () => t('sheetmusic', 'Difficulty') },
	{ col: 'duration', sortKey: 'duration', label: () => t('sheetmusic', 'Duration') },
	{ col: 'keywords', sortKey: 'keywords', label: () => t('sheetmusic', 'Keywords') },
	{ col: 'custom', sortKey: 'custom', label: () => t('sheetmusic', 'Custom') },
	{ col: 'custom2', sortKey: 'custom2', label: () => t('sheetmusic', 'Custom 2') },
	{ col: 'lastModified', sortKey: 'lastModified', label: () => t('sheetmusic', 'Last modified') },
	{ col: 'dateCreated', sortKey: 'dateCreated', label: () => t('sheetmusic', 'Created') },
]

function parseEntityTokens(raw: string, nameKey: EntityLabelField): Array<{ name?: string, title?: string }> {
	const seen = new Set<string>()
	const result: Array<{ name?: string, title?: string }> = []
	for (const part of raw.split(',')) {
		const trimmed = part.trim()
		if (!trimmed) continue
		const lower = trimmed.toLocaleLowerCase()
		if (seen.has(lower)) continue
		seen.add(lower)
		result.push(nameKey === 'title' ? { title: trimmed } : { name: trimmed })
	}
	return result
}

function makeEntityCol(config: {
	col: SongColumn
	field: InlineEditableField
	songProp: SongEntityProp
	idField: SongEntityIdField
	endpoint: string
	nameKey: EntityLabelField
	entityType: EntityType
	cardLabel: () => string
	ariaLabel: () => string
	singularLabel: () => string
	pluralLabel: () => string
	editorInputLabel?: () => string
	editorPlaceholder: () => string
	selectPlaceholder: () => string
	filterPlaceholder: () => string
	editTitle: () => string
	getFilterTitle: (label: string) => string
	getItems?: (song: Song) => FilterEntity[]
}): EntityColumnDef {
	const getItems = config.getItems ?? ((s: Song): FilterEntity[] => ((s as any)[config.songProp] ?? []) as FilterEntity[])
	const getRawLabel = (item: FilterEntity): string => ('title' in item ? item.title : item.name)
	const getItemLabel = (item: FilterEntity): string => {
		if ('title' in item) {
			const num = (item as { songNumber?: string | null }).songNumber?.trim()
			return num ? `${item.title} (${num})` : item.title
		}
		const part = (item as { partNumber?: string | null }).partNumber?.trim()
		return part ? `${item.name} (${part})` : item.name
	}
	return {
		...config,
		editorInputLabel: config.editorInputLabel ?? config.pluralLabel,
		getItems,
		getItemLabel,
		formatEditValue: (song: Song) => getItems(song).map(getRawLabel).filter(Boolean).join(', '),
		parseEditValue: (raw: string) => parseEntityTokens(raw, config.nameKey),
	}
}

export const ENTITY_COLUMNS: EntityColumnDef[] = [
	makeEntityCol({
		col: 'composer',
		field: 'composer',
		songProp: 'composers',
		idField: 'composerIds',
		endpoint: '/api/composers',
		nameKey: 'name',
		entityType: 'composers',
		cardLabel: () => t('sheetmusic', 'Composer:'),
		ariaLabel: () => t('sheetmusic', 'Composer'),
		singularLabel: () => t('sheetmusic', 'composer'),
		pluralLabel: () => t('sheetmusic', 'Composers'),
		editorPlaceholder: () => t('sheetmusic', 'Select or type a composer…'),
		selectPlaceholder: () => t('sheetmusic', 'Select composers…'),
		filterPlaceholder: () => t('sheetmusic', 'Filter by composer…'),
		editTitle: () => t('sheetmusic', 'Edit composer inline'),
		getFilterTitle: (name) => t('sheetmusic', 'Toggle filter for composer {name}', { name }, { escape: false }),
	}),
	makeEntityCol({
		col: 'book',
		field: 'book',
		songProp: 'books',
		idField: 'bookIds',
		endpoint: '/api/books',
		nameKey: 'title',
		entityType: 'books',
		cardLabel: () => t('sheetmusic', 'Book:'),
		ariaLabel: () => t('sheetmusic', 'Book'),
		singularLabel: () => t('sheetmusic', 'book'),
		pluralLabel: () => t('sheetmusic', 'Books'),
		editorInputLabel: () => t('sheetmusic', 'Books / Albums'),
		editorPlaceholder: () => t('sheetmusic', 'Select or type a book/album…'),
		selectPlaceholder: () => t('sheetmusic', 'Select books…'),
		filterPlaceholder: () => t('sheetmusic', 'Filter by book…'),
		editTitle: () => t('sheetmusic', 'Edit book inline'),
		getFilterTitle: (title) => t('sheetmusic', 'Toggle filter for book {title}', { title }, { escape: false }),
	}),
	makeEntityCol({
		col: 'work',
		field: 'work',
		songProp: 'works',
		idField: 'workIds',
		endpoint: '/api/works',
		nameKey: 'name',
		entityType: 'works',
		cardLabel: () => t('sheetmusic', 'Work:'),
		ariaLabel: () => t('sheetmusic', 'Work'),
		singularLabel: () => t('sheetmusic', 'work'),
		pluralLabel: () => t('sheetmusic', 'Works'),
		editorInputLabel: () => t('sheetmusic', 'Work (Opera / Musical / Cycle)'),
		editorPlaceholder: () => t('sheetmusic', 'Select or type a parent work (e.g. Carmen)…'),
		selectPlaceholder: () => t('sheetmusic', 'Select works…'),
		filterPlaceholder: () => t('sheetmusic', 'Filter by work…'),
		editTitle: () => t('sheetmusic', 'Edit work inline'),
		getFilterTitle: (name) => t('sheetmusic', 'Toggle filter for work {name}', { name }, { escape: false }),
	}),
	makeEntityCol({
		col: 'artist',
		field: 'artist',
		songProp: 'artists',
		idField: 'artistIds',
		endpoint: '/api/artists',
		nameKey: 'name',
		entityType: 'artists',
		cardLabel: () => t('sheetmusic', 'Artist:'),
		ariaLabel: () => t('sheetmusic', 'Artist'),
		singularLabel: () => t('sheetmusic', 'artist'),
		pluralLabel: () => t('sheetmusic', 'Artists'),
		editorPlaceholder: () => t('sheetmusic', 'Select or type an artist…'),
		selectPlaceholder: () => t('sheetmusic', 'Select artists…'),
		filterPlaceholder: () => t('sheetmusic', 'Filter by artist…'),
		editTitle: () => t('sheetmusic', 'Edit artist inline'),
		getFilterTitle: (name) => t('sheetmusic', 'Toggle filter for artist {name}', { name }, { escape: false }),
	}),
	makeEntityCol({
		col: 'genre',
		field: 'genre',
		songProp: 'genres',
		idField: 'genreIds',
		endpoint: '/api/genres',
		nameKey: 'name',
		entityType: 'genres',
		cardLabel: () => t('sheetmusic', 'Genre:'),
		ariaLabel: () => t('sheetmusic', 'Genre'),
		singularLabel: () => t('sheetmusic', 'genre'),
		pluralLabel: () => t('sheetmusic', 'Genres'),
		editorPlaceholder: () => t('sheetmusic', 'Select or type a genre…'),
		selectPlaceholder: () => t('sheetmusic', 'Select genres…'),
		filterPlaceholder: () => t('sheetmusic', 'Filter by genre…'),
		editTitle: () => t('sheetmusic', 'Edit genre inline'),
		getFilterTitle: (name) => t('sheetmusic', 'Toggle filter for genre {name}', { name }, { escape: false }),
	}),
	makeEntityCol({
		col: 'key',
		field: 'key',
		songProp: 'keys',
		idField: 'keyIds',
		endpoint: '/api/keys',
		nameKey: 'name',
		entityType: 'keys',
		cardLabel: () => t('sheetmusic', 'Key:'),
		ariaLabel: () => t('sheetmusic', 'Key'),
		singularLabel: () => t('sheetmusic', 'key'),
		pluralLabel: () => t('sheetmusic', 'Keys'),
		editorPlaceholder: () => t('sheetmusic', 'Select or type a key…'),
		selectPlaceholder: () => t('sheetmusic', 'Select keys…'),
		filterPlaceholder: () => t('sheetmusic', 'Filter by key…'),
		editTitle: () => t('sheetmusic', 'Edit key inline'),
		getFilterTitle: (name) => t('sheetmusic', 'Toggle filter for key {name}', { name }, { escape: false }),
	}),
	makeEntityCol({
		col: 'tag',
		field: 'tag',
		songProp: 'tags',
		idField: 'tagIds',
		endpoint: '/api/tags',
		nameKey: 'name',
		entityType: 'tags',
		cardLabel: () => t('sheetmusic', 'Tags:'),
		ariaLabel: () => t('sheetmusic', 'Tag'),
		singularLabel: () => t('sheetmusic', 'tag'),
		pluralLabel: () => t('sheetmusic', 'Tags'),
		editorPlaceholder: () => t('sheetmusic', 'Select or type a tag…'),
		selectPlaceholder: () => t('sheetmusic', 'Select tags…'),
		filterPlaceholder: () => t('sheetmusic', 'Filter by tag…'),
		editTitle: () => t('sheetmusic', 'Edit tag inline'),
		getFilterTitle: (name) => t('sheetmusic', 'Toggle filter for tag {name}', { name }, { escape: false }),
	}),
	makeEntityCol({
		col: 'year',
		field: 'year',
		songProp: 'years',
		idField: 'yearIds',
		endpoint: '/api/years',
		nameKey: 'name',
		entityType: 'years',
		cardLabel: () => t('sheetmusic', 'Year:'),
		ariaLabel: () => t('sheetmusic', 'Year'),
		singularLabel: () => t('sheetmusic', 'year'),
		pluralLabel: () => t('sheetmusic', 'Years'),
		editorPlaceholder: () => t('sheetmusic', 'Select or type a year…'),
		selectPlaceholder: () => t('sheetmusic', 'Select years…'),
		filterPlaceholder: () => t('sheetmusic', 'Filter by year…'),
		editTitle: () => t('sheetmusic', 'Edit year inline'),
		getFilterTitle: (name) => t('sheetmusic', 'Toggle filter for year {name}', { name }, { escape: false }),
	}),
	makeEntityCol({
		col: 'signature',
		field: 'signature',
		songProp: 'signatures',
		idField: 'signatureIds',
		endpoint: '/api/signatures',
		nameKey: 'name',
		entityType: 'signatures',
		cardLabel: () => t('sheetmusic', 'Time Signature:'),
		ariaLabel: () => t('sheetmusic', 'Time Signature'),
		singularLabel: () => t('sheetmusic', 'time signature'),
		pluralLabel: () => t('sheetmusic', 'Time Signatures'),
		editorPlaceholder: () => t('sheetmusic', 'Select or type a time signature (e.g. 4/4)…'),
		selectPlaceholder: () => t('sheetmusic', 'Select time signatures…'),
		filterPlaceholder: () => t('sheetmusic', 'Filter by time signature…'),
		editTitle: () => t('sheetmusic', 'Edit time signature inline'),
		getFilterTitle: (name) => t('sheetmusic', 'Toggle filter for signature {name}', { name }, { escape: false }),
	}),
	makeEntityCol({
		col: 'versionLabel',
		field: 'versionLabel',
		songProp: 'versionLabels',
		idField: 'versionLabelIds',
		endpoint: '/api/versionlabels',
		nameKey: 'name',
		entityType: 'versionlabels',
		cardLabel: () => t('sheetmusic', 'Version Label:'),
		ariaLabel: () => t('sheetmusic', 'Version Label'),
		singularLabel: () => t('sheetmusic', 'version label'),
		pluralLabel: () => t('sheetmusic', 'Version Labels'),
		editorPlaceholder: () => t('sheetmusic', 'e.g. Melodie, Satz, Choralvorspiel…'),
		selectPlaceholder: () => t('sheetmusic', 'Select version labels…'),
		filterPlaceholder: () => t('sheetmusic', 'Filter by version label…'),
		editTitle: () => t('sheetmusic', 'Edit version label inline'),
		getFilterTitle: (name) => t('sheetmusic', 'Toggle filter for version label {name}', { name }, { escape: false }),
	}),
	makeEntityCol({
		col: 'instrument',
		field: 'instrument',
		songProp: 'voices',
		idField: 'instrumentIds',
		endpoint: '/api/voices',
		nameKey: 'name',
		entityType: 'voices',
		cardLabel: () => t('sheetmusic', 'Voice:'),
		ariaLabel: () => t('sheetmusic', 'Voice'),
		singularLabel: () => t('sheetmusic', 'voice'),
		pluralLabel: () => t('sheetmusic', 'Voices'),
		editorPlaceholder: () => t('sheetmusic', 'Select or type a voice…'),
		selectPlaceholder: () => t('sheetmusic', 'Select voices…'),
		filterPlaceholder: () => t('sheetmusic', 'Filter by voice…'),
		editTitle: () => t('sheetmusic', 'Edit voice inline'),
		getFilterTitle: (name) => t('sheetmusic', 'Toggle filter for voice {name}', { name }, { escape: false }),
	}),
	makeEntityCol({
		col: 'arranger',
		field: 'arranger',
		songProp: 'arrangers',
		idField: 'arrangerIds',
		endpoint: '/api/arrangers',
		nameKey: 'name',
		entityType: 'arrangers',
		cardLabel: () => t('sheetmusic', 'Arranger:'),
		ariaLabel: () => t('sheetmusic', 'Arranger'),
		singularLabel: () => t('sheetmusic', 'arranger'),
		pluralLabel: () => t('sheetmusic', 'Arrangers'),
		editorPlaceholder: () => t('sheetmusic', 'Select or type an arranger…'),
		selectPlaceholder: () => t('sheetmusic', 'Select arrangers…'),
		filterPlaceholder: () => t('sheetmusic', 'Filter by arranger…'),
		editTitle: () => t('sheetmusic', 'Edit arranger inline'),
		getFilterTitle: (name) => t('sheetmusic', 'Toggle filter for arranger {name}', { name }, { escape: false }),
	}),
]

/**
 * Single source of truth for all scalar metadata fields of a song (excluding title).
 * Used across SongMergeDialog, SongMergeModeView, SongResolveBothModeView, BatchSongEditorDialog, SongMetadataFields, SongViewerMetadata, etc.
 */
export const SONG_SCALAR_FIELDS: SongScalarFieldDef[] = [
	{
		key: 'opus',
		type: 'text',
		editorInputId: 'song-opus-input',
		label: () => t('sheetmusic', 'Opus'),
		cardLabel: () => t('sheetmusic', 'Opus:'),
		inputLabel: () => t('sheetmusic', 'Opus'),
		placeholder: () => t('sheetmusic', 'Opus (e.g. Op. 28 No. 4)…'),
		formatDisplay: (song?: Song) => getEffectiveSongOpus(song) || '-',
		formatViewerValue: (song: Song) => getEffectiveSongOpus(song),
	},
	{
		key: 'catalogNumber',
		type: 'text',
		editorInputId: 'song-catalog-number-input',
		label: () => t('sheetmusic', 'Catalog Number'),
		cardLabel: () => t('sheetmusic', 'Catalog No.:'),
		inputLabel: () => t('sheetmusic', 'Catalog Number'),
		placeholder: () => t('sheetmusic', 'Catalog No. (BWV, KV, etc.)…'),
		formatDisplay: (song?: Song) => getEffectiveSongCatalogNumber(song) || '-',
		formatViewerValue: (song: Song) => getEffectiveSongCatalogNumber(song),
	},
	{
		key: 'songNumber',
		type: 'text',
		editorInputId: 'song-song-number-input',
		label: () => t('sheetmusic', 'Song Number'),
		cardLabel: () => t('sheetmusic', 'Song No.:'),
		inputLabel: () => t('sheetmusic', 'Song Number'),
		placeholder: () => t('sheetmusic', 'Song No. (e.g. 88 or 104/5)…'),
		formatDisplay: (song?: Song) => {
			if (!song) return '-'
			const nums = (song.books ?? [])
				.map(b => b.songNumber?.trim())
				.filter((n): n is string => Boolean(n))
			if (nums.length > 0) return nums.join(', ')
			return song.songNumber || '-'
		},
		formatViewerValue: (song: Song) => {
			const nums = (song.books ?? [])
				.map(b => b.songNumber?.trim())
				.filter((n): n is string => Boolean(n))
			if (nums.length > 0) return nums.join(', ')
			return song.songNumber || ''
		},
	},
	{
		key: 'stars',
		type: 'number',
		min: 0,
		max: 5,
		editorInputId: 'song-rating-input',
		label: () => t('sheetmusic', 'Rating'),
		cardLabel: () => t('sheetmusic', 'Rating:'),
		inputLabel: () => t('sheetmusic', 'Rating (Stars 0-5)'),
		placeholder: () => t('sheetmusic', '0-5'),
		formatDisplay: (song?: Song) => (song?.stars && song.stars > 0) ? `${formatStars(song.stars)} (${song.stars})` : '-',
		formatViewerValue: (song: Song) => (song.stars && song.stars > 0) ? formatStars(song.stars) : '',
	},
	{
		key: 'difficulty',
		type: 'number',
		min: 0,
		max: 5,
		editorInputId: 'song-difficulty-input',
		label: () => t('sheetmusic', 'Difficulty'),
		cardLabel: () => t('sheetmusic', 'Difficulty:'),
		inputLabel: () => t('sheetmusic', 'Difficulty (0-5)'),
		placeholder: () => t('sheetmusic', '0-5'),
		formatDisplay: (song?: Song) => (song?.difficulty && song.difficulty > 0) ? `${formatDifficulty(song.difficulty)} (${song.difficulty})` : '-',
		formatViewerValue: (song: Song) => (song.difficulty && song.difficulty > 0) ? formatDifficulty(song.difficulty) : '',
	},
	{
		key: 'duration',
		type: 'number',
		min: 0,
		editorInputId: 'song-duration-input',
		label: () => t('sheetmusic', 'Duration'),
		cardLabel: () => t('sheetmusic', 'Duration:'),
		inputLabel: () => t('sheetmusic', 'Duration (seconds)'),
		placeholder: () => t('sheetmusic', 'Seconds (e.g. 180)'),
		formatDisplay: (song?: Song) => (song?.duration && song.duration > 0) ? `${formatDurationHms(song.duration, '-')} (${song.duration}s)` : '-',
		formatViewerValue: (song: Song) => (song.duration && song.duration > 0) ? formatDurationHms(song.duration) : '',
	},
	{
		key: 'keywords',
		type: 'text',
		editorInputId: 'song-keywords-input',
		label: () => t('sheetmusic', 'Keywords'),
		cardLabel: () => t('sheetmusic', 'Keywords:'),
		inputLabel: () => t('sheetmusic', 'Keywords'),
		placeholder: () => t('sheetmusic', 'Keywords / tags…'),
		formatDisplay: (song?: Song) => song?.keywords || '-',
		formatViewerValue: (song: Song) => song.keywords || '',
	},
	{
		key: 'publisher',
		type: 'text',
		editorInputId: 'song-publisher-input',
		label: () => t('sheetmusic', 'Publisher'),
		cardLabel: () => t('sheetmusic', 'Publisher:'),
		inputLabel: () => t('sheetmusic', 'Publisher'),
		placeholder: () => t('sheetmusic', 'e.g. Schott, Hal Leonard, Breitkopf'),
		formatDisplay: (song?: Song) => getEffectiveSongPublisher(song) || '-',
		formatViewerValue: (song: Song) => getEffectiveSongPublisher(song),
	},
	{
		key: 'proId',
		type: 'text',
		editorInputId: 'song-pro-id-input',
		label: () => t('sheetmusic', 'PRO / GEMA ID'),
		cardLabel: () => t('sheetmusic', 'PRO / GEMA ID:'),
		inputLabel: () => t('sheetmusic', 'PRO / GEMA ID'),
		placeholder: () => t('sheetmusic', 'Work registration ID (GEMA / SUISA / ASCAP)'),
		formatDisplay: (song?: Song) => song?.proId || '-',
		formatViewerValue: (song: Song) => song.proId || '',
	},
	{
		key: 'medleyContents',
		type: 'text',
		editorInputId: 'song-medley-contents-input',
		label: () => t('sheetmusic', 'Medley Contents'),
		cardLabel: () => t('sheetmusic', 'Medley:'),
		inputLabel: () => t('sheetmusic', 'Medley Contents'),
		placeholder: () => t('sheetmusic', 'Pieces included in medley (comma-separated)'),
		formatDisplay: (song?: Song) => song?.medleyContents || '-',
		formatViewerValue: (song: Song) => song.medleyContents || '',
	},
	{
		key: 'custom',
		type: 'text',
		editorInputId: 'song-custom-input',
		label: () => t('sheetmusic', 'Custom'),
		cardLabel: () => t('sheetmusic', 'Custom:'),
		inputLabel: () => t('sheetmusic', 'Custom'),
		placeholder: () => t('sheetmusic', 'Custom field…'),
		formatDisplay: (song?: Song) => song?.custom || '-',
		formatViewerValue: (song: Song) => song.custom || '',
	},
	{
		key: 'custom2',
		type: 'text',
		editorInputId: 'song-custom2-input',
		label: () => t('sheetmusic', 'Custom 2'),
		cardLabel: () => t('sheetmusic', 'Custom 2:'),
		inputLabel: () => t('sheetmusic', 'Custom 2'),
		placeholder: () => t('sheetmusic', 'Custom field 2…'),
		formatDisplay: (song?: Song) => song?.custom2 || '-',
		formatViewerValue: (song: Song) => song.custom2 || '',
	},
]

export type EntityListsMap = Record<SongEntityProp, FilterEntity[]>

export function extractEntityLists(source?: Partial<Record<SongEntityProp, FilterEntity[]>> | null): EntityListsMap {
	return Object.fromEntries(
		ENTITY_COLUMNS.map((col) => [col.songProp, source?.[col.songProp] ?? []]),
	) as EntityListsMap
}

export const IDENTIFIER_TEXT_COLUMNS: TextEditableColumnDef[] = [
	{
		col: 'opus',
		field: 'opus',
		ariaLabel: () => t('sheetmusic', 'Opus'),
		editTitle: () => t('sheetmusic', 'Edit opus inline'),
	},
	{
		col: 'catalogNumber',
		field: 'catalogNumber',
		ariaLabel: () => t('sheetmusic', 'Catalog No.'),
		editTitle: () => t('sheetmusic', 'Edit catalog number inline'),
	},
	{
		col: 'songNumber',
		field: 'songNumber',
		ariaLabel: () => t('sheetmusic', 'Song No.'),
		editTitle: () => t('sheetmusic', 'Edit song number inline'),
	},
]

export const EXTRA_TEXT_COLUMNS: TextEditableColumnDef[] = [
	{
		col: 'keywords',
		field: 'keywords',
		ariaLabel: () => t('sheetmusic', 'Keywords'),
		editTitle: () => t('sheetmusic', 'Edit keywords inline'),
	},
	{
		col: 'custom',
		field: 'custom',
		ariaLabel: () => t('sheetmusic', 'Custom'),
		editTitle: () => t('sheetmusic', 'Edit custom field inline'),
	},
	{
		col: 'custom2',
		field: 'custom2',
		ariaLabel: () => t('sheetmusic', 'Custom 2'),
		editTitle: () => t('sheetmusic', 'Edit custom 2 field inline'),
	},
]

export const STAR_SELECT_OPTIONS = [
	{ value: 0, label: '—' },
	...Array.from({ length: 5 }, (_, i) => ({ value: i + 1, label: formatStars(i + 1) })),
]

export const DIFFICULTY_SELECT_OPTIONS = [
	{ value: 0, label: '—' },
	...Array.from({ length: 5 }, (_, i) => ({ value: i + 1, label: formatDifficulty(i + 1) })),
]

export function formatScalarInputValue(field: SongScalarFieldDef, val: unknown): string {
	if (field.type === 'number') {
		return val !== null && val !== undefined && Number(val) > 0 ? String(val) : ''
	}
	return String(val ?? '')
}

export function parseScalarInputValue(field: SongScalarFieldDef, raw: string | number): string | number | null {
	if (field.type === 'number') {
		const num = Number(raw)
		return Number.isFinite(num) && num > 0 ? num : null
	}
	return String(raw ?? '')
}

export function parseDurationInput(raw: string | number): number {
	if (typeof raw === 'number') {
		return Math.max(0, Math.round(raw))
	}
	const trimmed = raw.trim()
	if (!trimmed) return 0
	if (trimmed.includes(':')) {
		const parts = trimmed.split(':').map((p) => Number(p.trim()))
		if (parts.some((n) => Number.isNaN(n) || n < 0)) return 0
		if (parts.length === 2) {
			return Math.round(parts[0] * 60 + parts[1])
		}
		if (parts.length === 3) {
			return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2])
		}
	}
	const num = Number(trimmed)
	return Number.isFinite(num) && num > 0 ? Math.round(num) : 0
}

/** Sort key options shared across song list display controls. */
export function getSongSortOptions(): { value: SortKey; label: string }[] {
	return [
		{ value: 'title', label: t('sheetmusic', 'Title') },
		{ value: 'composer', label: t('sheetmusic', 'Composer') },
		{ value: 'book', label: t('sheetmusic', 'Book') },
		{ value: 'work', label: t('sheetmusic', 'Work') },
		{ value: 'artist', label: t('sheetmusic', 'Artist') },
		{ value: 'instrument', label: t('sheetmusic', 'Voice') },
		{ value: 'arranger', label: t('sheetmusic', 'Arranger') },
		{ value: 'opus', label: t('sheetmusic', 'Opus') },
		{ value: 'catalogNumber', label: t('sheetmusic', 'Catalog Number') },
		{ value: 'songNumber', label: t('sheetmusic', 'Song Number') },
		{ value: 'lastModified', label: t('sheetmusic', 'Last modified') },
		{ value: 'dateCreated', label: t('sheetmusic', 'Date created') },
	]
}

/** Column visibility options shared across song list display controls. */
export function getSongColumnOptions(): { key: SongColumn; label: string }[] {
	return [
		{ key: 'title', label: t('sheetmusic', 'Title') },
		{ key: 'composer', label: t('sheetmusic', 'Composer') },
		{ key: 'book', label: t('sheetmusic', 'Book') },
		{ key: 'work', label: t('sheetmusic', 'Work') },
		{ key: 'artist', label: t('sheetmusic', 'Artist') },
		{ key: 'genre', label: t('sheetmusic', 'Genre') },
		{ key: 'key', label: t('sheetmusic', 'Key') },
		{ key: 'tag', label: t('sheetmusic', 'Tags') },
		{ key: 'year', label: t('sheetmusic', 'Year') },
		{ key: 'signature', label: t('sheetmusic', 'Time Signature') },
		{ key: 'versionLabel', label: t('sheetmusic', 'Version Label') },
		{ key: 'stars', label: t('sheetmusic', 'Rating') },
		{ key: 'difficulty', label: t('sheetmusic', 'Difficulty') },
		{ key: 'duration', label: t('sheetmusic', 'Duration') },
		{ key: 'keywords', label: t('sheetmusic', 'Keywords') },
		{ key: 'custom', label: t('sheetmusic', 'Custom') },
		{ key: 'custom2', label: t('sheetmusic', 'Custom 2') },
		{ key: 'instrument', label: t('sheetmusic', 'Voice') },
		{ key: 'arranger', label: t('sheetmusic', 'Arranger') },
		{ key: 'opus', label: t('sheetmusic', 'Opus') },
		{ key: 'catalogNumber', label: t('sheetmusic', 'Catalog Number (BWV, etc.)') },
		{ key: 'songNumber', label: t('sheetmusic', 'Song Number') },
		{ key: 'lastModified', label: t('sheetmusic', 'Last modified') },
		{ key: 'dateCreated', label: t('sheetmusic', 'Date created') },
	]
}

/** Toggle a column in the visible list while always keeping at least one column visible. */
export function toggleVisibleColumn(
	visibleColumns: SongColumn[],
	key: SongColumn,
	columnOptions: { key: SongColumn }[] = getSongColumnOptions(),
): SongColumn[] {
	const current = new Set(visibleColumns)
	if (current.has(key)) {
		if (current.size > 1) {
			current.delete(key)
		}
	} else {
		current.add(key)
	}
	return columnOptions.map((c) => c.key).filter((k) => current.has(k))
}

/** Whether a song column should be shown given the current visible-columns filter. */
export function isColumnVisible(visibleColumns: SongColumn[] | undefined, col: SongColumn): boolean {
	return !visibleColumns || visibleColumns.includes(col)
}

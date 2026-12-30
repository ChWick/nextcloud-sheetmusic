import type { components } from './api.generated'
import type { NormalizedCropBox } from '../utils/pdfCrop'

export type Composer = components['schemas']['Composer']
export type Book = components['schemas']['Book'] & {
	songNumber?: string | null
	publisher?: string
	edition?: string
	editor?: string
	isbn?: string
}
export type WorkType = '' | 'opera' | 'musical' | 'song_cycle' | 'oratorio' | 'collection' | 'other'
export type Work = {
	id: number
	name: string
	workType?: WorkType
	opus?: string
	catalogNumber?: string
	altTitles?: string
	composerIds?: number[]
	partNumber?: string | null
}
export type Artist = components['schemas']['Artist']
export type Genre = { id: number; name: string }
export type MusicalKeyMode = '' | 'major' | 'minor' | 'dorian' | 'phrygian' | 'lydian' | 'mixolydian' | 'locrian'
export type Key = {
	id: number
	name: string
	accidentals?: number | null
	mode?: MusicalKeyMode
	customLabel?: string
	isPrimary?: boolean
}
export type Tag = { id: number; name: string }
export type Year = { id: number; year: number; name: string }
export type TimeSignatureSymbol = '' | 'common' | 'cut' | 'free'
export type Signature = {
	id: number
	name: string
	numerator?: number | null
	denominator?: number | null
	symbol?: TimeSignatureSymbol
	customLabel?: string
	isPrimary?: boolean
}
export type VersionLabel = { id: number; type: string; name: string }
export type Voice = {
	id: number
	name: string
	clef?: string
	transposition?: string
	role?: string
}
export type Arranger = { id: number; name: string }

export type FileCategory = 'score' | 'audio' | 'source' | 'supplemental'
export type AudioRole = 'full_mix' | 'backing' | 'stem' | 'practice' | 'midi'

export interface MidiCommand {
	id: string
	label: string
	type: 'pc' | 'cc' | 'note' | 'raw'
	channel: number
	data1: number
	data2?: number
	bankMsb?: number
	bankLsb?: number
	rawHex?: string
	trigger: 'on_load' | 'on_page' | 'manual'
	pageNum?: number | null
	voiceId?: number | null
	fileId?: number | null
}

export interface MidiPreset {
	id: string
	label: string
	type: 'pc' | 'cc' | 'note' | 'raw'
	channel: number
	data1: number
	data2?: number
	bankMsb?: number
	bankLsb?: number
	rawHex?: string
}

export type BookmarkFilePage = {
	pageNum: number
	endPage?: number | null
}

export type Bookmark = {
	id?: number
	songId?: number
	name: string
	pageNum: number
	endPage?: number | null
	position?: number
	showInLibrary?: number
	filePages?: Record<string, BookmarkFilePage>
}
export interface FileProvenance {
	edition?: string
	publisher?: string
	editor?: string
	license?: string
	sourceUrl?: string
	externalId?: string
}

export type SongExternalIds = Partial<Record<'imslp' | 'mutopia' | 'wikidata' | 'musicbrainz' | 'rism' | 'cpdl', string>>

export type AudioFile = { id: number; songId: number; title: string; file: string }
export type SongFile = components['schemas']['SongFile'] & {
	fileId?: number
	isPrimary?: boolean
	updatedAt?: number | null
	cropBoxes?: Record<string, NormalizedCropBox> | null
	category?: FileCategory
	audioRole?: AudioRole | null
	voiceIds?: number[]
	provenance?: FileProvenance | null
}

export interface SongEntityLists {
	composers?: Composer[]
	books?: Book[]
	works?: Work[]
	artists?: Artist[]
	genres?: Genre[]
	keys?: Key[]
	tags?: Tag[]
	years?: Year[]
	signatures?: Signature[]
	versionLabels?: VersionLabel[]
	voices?: Voice[]
	arrangers?: Arranger[]
}

export type ReferenceAudioProvider =
	| 'youtube'
	| 'spotify'
	| 'apple-music'
	| 'deezer'
	| 'amazon-music'
	| 'imslp'
	| 'musescore'
	| 'cpdl'
	| 'wikipedia'
	| 'midi'
	| 'url'

export interface ReferenceAudioLink {
	id: string
	url: string
	provider: ReferenceAudioProvider
	comment?: string
}

export interface AudioPageTurnCue {
	time: number
	page: number
}

export type AudioPageTurnCuesMap = Record<string, AudioPageTurnCue[]>

export interface SongNote {
	id?: number
	songId?: number
	note: string
	title?: string
	align?: number
	textSize?: number
}

export interface SongTempo {
	id?: number
	songId?: number
	tempo: number
	index?: number
}

export type Song = Omit<components['schemas']['Song'], 'files' | keyof SongEntityLists> & SongEntityLists & {
	files?: SongFile[]
	notes?: SongNote[]
	tempos?: SongTempo[]
	tempo?: number | null
	updatedAt?: number | null
	parentSongId?: number | null
	bookmarks?: Bookmark[]
	audioFiles?: AudioFile[]
	stars?: number | null
	difficulty?: number | null
	duration?: number | null
	keywords?: string
	custom?: string
	custom2?: string
	sortTitle?: string
	opus?: string
	catalogNumber?: string
	songNumber?: string
	folderId?: number | null
	midiCommands?: MidiCommand[]
	clusterIds?: string[]
	publisher?: string
	proId?: string
	medleyContents?: string
	referenceAudioLinks?: ReferenceAudioLink[]
	audioPageTurnCues?: AudioPageTurnCuesMap
	externalIds?: SongExternalIds
}
export type LibraryData = Omit<components['schemas']['LibraryData'], 'songs' | keyof SongEntityLists> & SongEntityLists & {
	songs: Song[]
}
export type CreatedSongData = Omit<components['schemas']['CreatedSongData'], 'songs' | keyof SongEntityLists> & SongEntityLists & {
	songs: Song[]
}
export type FileLogLevel = components['schemas']['FileLogLevel']
export type FileLogEntry = components['schemas']['FileLogEntry']
export type SongPrefill = Omit<components['schemas']['SongPrefill'], 'collections'> & {
	works?: string[]
	tags?: string[]
}

/** The entity kinds a song or library can carry. */
export type EntityType = 'composers' | 'artists' | 'books' | 'works' | 'genres' | 'keys' | 'tags' | 'years' | 'signatures' | 'versionlabels' | 'voices' | 'instruments' | 'arrangers'

/** Any of the entities a song or library can carry. Books are titled, everything else named. */
export type FilterEntity = Composer | Artist | Book | Work | Genre | Key | Tag | Year | Signature | VersionLabel | Voice | Arranger

/** The columns/fields of a song that can be toggled visible in song views. */
export type SongColumn = 'title' | 'composer' | 'book' | 'work' | 'artist' | 'genre' | 'key' | 'tag' | 'year' | 'signature' | 'versionLabel' | 'stars' | 'difficulty' | 'duration' | 'keywords' | 'custom' | 'custom2' | 'lastModified' | 'dateCreated' | 'voice' | 'instrument' | 'arranger' | 'opus' | 'catalogNumber' | 'songNumber'

export const DEFAULT_VISIBLE_COLUMNS: SongColumn[] = [
	'title',
	'composer',
	'book',
	'work',
	'artist',
	'lastModified',
	'dateCreated',
]

/** Staged attachment from Nextcloud files before saving */
export interface PendingAttachment {
	key: string
	path: string
	name: string
	action: 'copy' | 'move'
	category?: FileCategory
	audioRole?: AudioRole | null
	voiceIds?: number[]
}

/** Staged file upload from local computer before saving */
export interface PendingUpload {
	key: string
	file: File
	name: string
	category?: FileCategory
	audioRole?: AudioRole | null
	voiceIds?: number[]
}

/** Display object for staged addition notices in the editor */
export interface PendingAddition {
	key: string
	name: string
	hint: string
	remove: () => void
}

/** A single issue from the library integrity audit. */
export interface IntegrityIssue {
	type: string
	severity: 'error' | 'warning' | 'info'
	message: string
	songId?: number | null
	songTitle?: string | null
	fileId?: number | null
	path?: string | null
	suggestedPath?: string | null
	fixable: boolean
	details?: {
		songIds?: number[]
		exactDuplicate?: boolean
		entityType?: string
		keepId?: number
		duplicateIds?: number[]
		[key: string]: unknown
	} | null
}

export interface SetlistItem {
	id?: number
	setlistId: number
	songId: number
	bookmarkId?: number | null
	preferredFileId?: number | null
	position: number
	title?: string | null
	songTitle?: string | null
	bookmarkName?: string | null
	pageNum?: number | null
	endPage?: number | null
	duration?: number | null
	artist?: string | null
}

export interface SetlistFile {
	id: number
	setlistId: number
	libraryId: number
	ocFileId: number
	path: string
	filename: string
	mimeType: string
	fileSize: number
	sortOrder: number
	createdAt: number
	updatedAt: number
}

export interface Setlist {
	id: number
	uuid?: string
	name: string
	sortBy?: number
	ascending?: number
	isDraft?: boolean
	referenceBookId?: number | null
	itemCount?: number
	fileCount?: number
	items?: SetlistItem[]
	files?: SetlistFile[]
	createdAt?: number
	updatedAt?: number
}

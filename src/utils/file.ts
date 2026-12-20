import type { FileCategory, SongFile } from '../types/song'

export function getFileName(filePath: string): string {
	const clean = filePath.split('?')[0]
	const raw = clean.split('/').pop() ?? clean
	try {
		return decodeURIComponent(raw)
	} catch {
		return raw
	}
}

export function getFileExtensionLower(filename?: string | null): string {
	const clean = (filename ?? '').split('?')[0].toLowerCase()
	const dot = clean.lastIndexOf('.')
	return dot >= 0 ? clean.slice(dot) : ''
}

export function openFileExternally(filePath: string): void {
	window.open(filePath, '_blank', 'noopener,noreferrer')
}

/**
 * Appends a cache-busting timestamp query parameter to a file path or URL.
 */
export function getCacheBustedFileUrl(filePath: string, version?: number | string | null): string {
	if (!filePath) {
		return filePath
	}
	const v = version ?? Date.now()
	const separator = filePath.includes('?') ? '&' : '?'
	return `${filePath}${separator}t=${v}`
}

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.bmp', '.tif', '.tiff']
const CHORDPRO_EXTENSIONS = ['.cho', '.chopro', '.chordpro', '.crd', '.pro']
const TEXT_SCORE_EXTENSIONS = [...CHORDPRO_EXTENSIONS, '.txt', '.text', '.md', '.markdown']
const MUSICXML_ABC_EXTENSIONS = ['.abc', '.musicxml', '.mxl', '.mxml', '.xml']
const WEBMSCORE_EXTENSIONS = ['.mscz', '.mscx', '.gp', '.gp3', '.gp4', '.gp5', '.gpx', '.gtp', '.ptb']
const MIDI_EXTENSIONS = ['.mid', '.midi', '.kar']
const AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.aac', '.ogg', '.oga', '.opus', '.flac', '.wav', '.weba', '.webm']
const SOURCE_EXTENSIONS = ['.sib', '.musx', '.mus', '.dorico', '.tg', '.ly']

export function isPdfFile(filename?: string | null, mimeType?: string | null): boolean {
	const clean = filename?.split('?')[0].toLowerCase() ?? ''
	return Boolean(clean.endsWith('.pdf') || mimeType === 'application/pdf')
}

export function getPdfFiles(files?: SongFile[] | null): SongFile[] {
	return (files ?? []).filter((f) => isPdfFile(f.path))
}

export function isImageFile(filename?: string | null): boolean {
	return IMAGE_EXTENSIONS.includes(getFileExtensionLower(filename))
}

export function isChordProFile(filename?: string | null): boolean {
	return CHORDPRO_EXTENSIONS.includes(getFileExtensionLower(filename))
}

export function isChordProOrTextFile(filename?: string | null): boolean {
	return TEXT_SCORE_EXTENSIONS.includes(getFileExtensionLower(filename))
}

export function isAbcFile(filename?: string | null): boolean {
	return getFileExtensionLower(filename) === '.abc'
}

export function isMusicXmlOrAbcFile(filename?: string | null): boolean {
	return MUSICXML_ABC_EXTENSIONS.includes(getFileExtensionLower(filename))
}

export function isWebMscoreFile(filename?: string | null): boolean {
	return WEBMSCORE_EXTENSIONS.includes(getFileExtensionLower(filename))
}

export function isNotationScoreFile(filename?: string | null): boolean {
	return isMusicXmlOrAbcFile(filename) || isWebMscoreFile(filename)
}

export function isMidiFile(filename?: string | null): boolean {
	return MIDI_EXTENSIONS.includes(getFileExtensionLower(filename))
}

export function isAudioStreamFile(filename?: string | null): boolean {
	return AUDIO_EXTENSIONS.includes(getFileExtensionLower(filename))
}

export function isSourceNotationFile(filename?: string | null): boolean {
	return SOURCE_EXTENSIONS.includes(getFileExtensionLower(filename))
}

export function getSourceFormatLabel(filename?: string | null): string {
	const ext = getFileExtensionLower(filename)
	switch (ext) {
	case '.sib':
		return 'Sibelius'
	case '.musx':
	case '.mus':
		return 'Finale'
	case '.dorico':
		return 'Dorico'
	case '.mscz':
	case '.mscx':
		return 'MuseScore'
	case '.gp':
	case '.gp3':
	case '.gp4':
	case '.gp5':
	case '.gpx':
	case '.gtp':
		return 'Guitar Pro'
	case '.ptb':
		return 'Power Tab'
	case '.ly':
		return 'LilyPond'
	default:
		return ext ? ext.slice(1).toUpperCase() : 'Source'
	}
}

export function inferFileCategory(file: SongFile | string): FileCategory {
	if (typeof file !== 'string' && file.category) {
		return file.category
	}
	const path = typeof file === 'string' ? file : file.path
	if (isPdfFile(path) || isImageFile(path) || isChordProOrTextFile(path) || isNotationScoreFile(path)) {
		return 'score'
	}
	if (isMidiFile(path) || isAudioStreamFile(path)) {
		return 'audio'
	}
	if (isSourceNotationFile(path)) {
		return 'source'
	}
	return 'supplemental'
}

export function isScorePlayableFile(file?: SongFile | string | null): boolean {
	if (!file) return false
	return inferFileCategory(file) === 'score'
}

export function isPlaybackFile(file?: SongFile | string | null): boolean {
	if (!file) return false
	const path = typeof file === 'string' ? file : file.path
	if (isMidiFile(path) || isAudioStreamFile(path)) {
		return true
	}
	return typeof file !== 'string' && file.category === 'audio'
}

export function pickPrimarySongFile(
	files?: SongFile[] | null,
	preferredFileId?: string | number | null,
): SongFile | null {
	if (!files || files.length === 0) return null
	if (preferredFileId !== undefined && preferredFileId !== null && preferredFileId !== '') {
		const matched = files.find((f) => String(f.id) === String(preferredFileId))
		if (matched && isScorePlayableFile(matched)) return matched
	}
	const scoreFiles = files.filter((f) => isScorePlayableFile(f))
	const pool = scoreFiles.length > 0 ? scoreFiles : files
	return pool.find((f) => isPdfFile(f.path))
		?? pool.find((f) => f.isPrimary)
		?? pool[0]
		?? null
}

export function formatFileSize(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
	if (bytes < 1024) return `${Math.round(bytes)} B`
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function toUint8Array(data: unknown): Uint8Array {
	if (data instanceof Uint8Array) return data
	if (data instanceof ArrayBuffer) return new Uint8Array(data)
	return data as Uint8Array
}

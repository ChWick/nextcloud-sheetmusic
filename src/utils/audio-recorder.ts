/**
 * Helpers for browser MediaRecorder rehearsal-take recording.
 */

const PREFERRED_MIME_TYPES = [
	'audio/webm;codecs=opus',
	'audio/webm',
	'audio/ogg;codecs=opus',
	'audio/mp4',
] as const

export function pickSupportedRecordingMimeType(): string {
	if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
		return ''
	}
	for (const mime of PREFERRED_MIME_TYPES) {
		if (MediaRecorder.isTypeSupported(mime)) {
			return mime
		}
	}
	return ''
}

export function recordingExtensionForMimeType(mimeType: string): string {
	const lower = mimeType.toLowerCase()
	if (lower.includes('ogg')) return '.ogg'
	if (lower.includes('mp4') || lower.includes('m4a') || lower.includes('aac')) return '.m4a'
	if (lower.includes('wav')) return '.wav'
	return '.webm'
}

export function formatRecordingDuration(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
	const total = Math.floor(seconds)
	const mins = Math.floor(total / 60)
	const secs = total % 60
	return `${mins}:${String(secs).padStart(2, '0')}`
}

function sanitizeFilenameSegment(raw: string): string {
	return raw
		.replace(/[\\/:*?"<>|]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 60)
}

/**
 * Build a clean, collision-free filename for a saved rehearsal take.
 */
export function buildRehearsalTakeFilename(
	songTitle: string,
	mimeType: string,
	date: Date = new Date(),
	label?: string,
): string {
	const ext = recordingExtensionForMimeType(mimeType)
	const yyyy = date.getFullYear()
	const mm = String(date.getMonth() + 1).padStart(2, '0')
	const dd = String(date.getDate()).padStart(2, '0')
	const hh = String(date.getHours()).padStart(2, '0')
	const mi = String(date.getMinutes()).padStart(2, '0')
	const ss = String(date.getSeconds()).padStart(2, '0')
	const stamp = `${yyyy}-${mm}-${dd} ${hh}-${mi}-${ss}`

	const cleanLabel = sanitizeFilenameSegment(label ?? '')
	if (cleanLabel) {
		return `${cleanLabel} (${stamp})${ext}`
	}
	const cleanSong = sanitizeFilenameSegment(songTitle)
	return cleanSong
		? `${cleanSong} - Rehearsal Take ${stamp}${ext}`
		: `Rehearsal Take ${stamp}${ext}`
}

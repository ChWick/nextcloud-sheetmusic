/**
 * Injects a missing EBML `Duration` element into MediaRecorder-generated WebM
 * files (Chrome/Chromium omits `Duration`, causing `<audio>` to show `0:00 / 0:00`
 * or `Infinity`).
 */

const ID_EBML = 0x1a45dfa3
const ID_SEGMENT = 0x18538067
const ID_INFO = 0x1549a966
const ID_TIMECODE_SCALE = 0x2ad7b1
const ID_DURATION = 0x4489

interface VintResult {
	value: number
	length: number
	isUnknown: boolean
}

function readElementId(data: Uint8Array, offset: number): { id: number; length: number } | null {
	if (offset >= data.length) return null
	const first = data[offset]
	if (first === 0) return null
	let mask = 0x80
	let length = 1
	while (length <= 4 && (first & mask) === 0) {
		mask >>= 1
		length++
	}
	if (length > 4 || offset + length > data.length) return null
	let id = 0
	for (let i = 0; i < length; i++) {
		id = id * 256 + data[offset + i]
	}
	return { id, length }
}

function readVintSize(data: Uint8Array, offset: number): VintResult | null {
	if (offset >= data.length) return null
	const first = data[offset]
	if (first === 0) return null
	let mask = 0x80
	let length = 1
	while (length <= 8 && (first & mask) === 0) {
		mask >>= 1
		length++
	}
	if (length > 8 || offset + length > data.length) return null

	const firstDataBits = first & (mask - 1)
	let value = firstDataBits
	let allOnes = firstDataBits === mask - 1
	for (let i = 1; i < length; i++) {
		const b = data[offset + i]
		value = value * 256 + b
		if (b !== 0xff) allOnes = false
	}
	return { value, length, isUnknown: allOnes }
}

function encodeVintSize(value: number, minLength = 1): Uint8Array {
	let length = Math.max(1, minLength)
	while (length < 8) {
		// Maximum representable value (excluding all-ones unknown sentinel)
		const maxVal = Math.pow(2, 7 * length) - 2
		if (value <= maxVal) break
		length++
	}
	const out = new Uint8Array(length)
	let remaining = value
	for (let i = length - 1; i >= 0; i--) {
		out[i] = remaining & 0xff
		remaining = Math.floor(remaining / 256)
	}
	out[0] |= 1 << (8 - length)
	return out
}

function readUintBE(data: Uint8Array, offset: number, length: number): number {
	let val = 0
	for (let i = 0; i < length; i++) {
		val = val * 256 + data[offset + i]
	}
	return val
}

/**
 * Injects an EBML `Duration` float64 element into a WebM byte buffer if missing.
 * Returns the original buffer untouched if the input is not WebM, already has a
 * `Duration`, or `durationMs <= 0`.
 */
export function injectWebmDuration(bytes: Uint8Array, durationMs: number): Uint8Array {
	if (!Number.isFinite(durationMs) || durationMs <= 0 || bytes.length < 16) {
		return bytes
	}

	// 1. Verify EBML header at byte 0
	const ebmlId = readElementId(bytes, 0)
	if (!ebmlId || ebmlId.id !== ID_EBML) return bytes
	const ebmlSize = readVintSize(bytes, ebmlId.length)
	if (!ebmlSize || ebmlSize.isUnknown) return bytes

	// 2. Locate Segment immediately after EBML header
	const segOffset = ebmlId.length + ebmlSize.length + ebmlSize.value
	const segId = readElementId(bytes, segOffset)
	if (!segId || segId.id !== ID_SEGMENT) return bytes
	const segSizeOffset = segOffset + segId.length
	const segSize = readVintSize(bytes, segSizeOffset)
	if (!segSize) return bytes

	const segDataStart = segSizeOffset + segSize.length
	const segEnd = segSize.isUnknown ? bytes.length : Math.min(bytes.length, segDataStart + segSize.value)

	// 3. Scan top-level children of Segment to find Info (0x1549A966)
	let cursor = segDataStart
	let infoOffset = -1
	let infoIdLen = 0
	let infoSize: VintResult | null = null

	while (cursor < segEnd) {
		const elId = readElementId(bytes, cursor)
		if (!elId) break
		const elSize = readVintSize(bytes, cursor + elId.length)
		if (!elSize) break
		if (elId.id === ID_INFO) {
			infoOffset = cursor
			infoIdLen = elId.length
			infoSize = elSize
			break
		}
		if (elSize.isUnknown) break
		cursor += elId.length + elSize.length + elSize.value
	}

	if (infoOffset < 0 || !infoSize || infoSize.isUnknown) {
		return bytes
	}

	const infoSizeOffset = infoOffset + infoIdLen
	const infoDataStart = infoSizeOffset + infoSize.length
	const infoDataEnd = infoDataStart + infoSize.value
	if (infoDataEnd > bytes.length) return bytes

	// 4. Inspect Info children for TimecodeScale and existing Duration
	let timecodeScale = 1_000_000 // WebM default: 1ms
	let infoCursor = infoDataStart
	while (infoCursor < infoDataEnd) {
		const childId = readElementId(bytes, infoCursor)
		if (!childId) break
		const childSize = readVintSize(bytes, infoCursor + childId.length)
		if (!childSize || childSize.isUnknown) break
		const childDataStart = infoCursor + childId.length + childSize.length
		if (childId.id === ID_DURATION) {
			// Already has a Duration element
			return bytes
		}
		if (childId.id === ID_TIMECODE_SCALE && childSize.value > 0 && childSize.value <= 8) {
			const parsedScale = readUintBE(bytes, childDataStart, childSize.value)
			if (parsedScale > 0) {
				timecodeScale = parsedScale
			}
		}
		infoCursor = childDataStart + childSize.value
	}

	// 5. Build 11-byte Duration element: [0x44, 0x89, 0x88, <float64 BE>]
	const durationInTicks = (durationMs * 1_000_000) / timecodeScale
	const durationEl = new Uint8Array(11)
	durationEl[0] = (ID_DURATION >> 8) & 0xff
	durationEl[1] = ID_DURATION & 0xff
	durationEl[2] = 0x88 // VINT size = 8
	new DataView(durationEl.buffer).setFloat64(3, durationInTicks, false)

	const newInfoSizeBytes = encodeVintSize(infoSize.value + durationEl.length, infoSize.length)
	const infoDelta = durationEl.length + (newInfoSizeBytes.length - infoSize.length)

	const newSegSizeBytes = segSize.isUnknown
		? bytes.slice(segSizeOffset, segDataStart)
		: encodeVintSize(segSize.value + infoDelta, segSize.length)
	const segDelta = newSegSizeBytes.length - segSize.length

	// 6. Reassemble patched WebM buffer
	const out = new Uint8Array(bytes.length + infoDelta + segDelta)
	let pos = 0

	// Up to Segment size
	out.set(bytes.subarray(0, segSizeOffset), pos)
	pos += segSizeOffset

	// Segment size
	out.set(newSegSizeBytes, pos)
	pos += newSegSizeBytes.length

	// Segment data up to Info size
	out.set(bytes.subarray(segDataStart, infoSizeOffset), pos)
	pos += infoSizeOffset - segDataStart

	// Info size
	out.set(newInfoSizeBytes, pos)
	pos += newInfoSizeBytes.length

	// Existing Info payload
	out.set(bytes.subarray(infoDataStart, infoDataEnd), pos)
	pos += infoDataEnd - infoDataStart

	// Appended Duration element inside Info
	out.set(durationEl, pos)
	pos += durationEl.length

	// Remainder of WebM file
	out.set(bytes.subarray(infoDataEnd), pos)

	return out
}

/**
 * Patches a WebM Blob with its known duration in milliseconds.
 */
export async function fixWebmBlobDuration(blob: Blob, durationMs: number): Promise<Blob> {
	if (!Number.isFinite(durationMs) || durationMs <= 0) return blob
	if (blob.type && !blob.type.toLowerCase().includes('webm')) return blob
	try {
		const buffer = await blob.arrayBuffer()
		const original = new Uint8Array(buffer)
		const patched = injectWebmDuration(original, durationMs)
		if (patched === original) return blob
		return new Blob([patched as Uint8Array<ArrayBuffer>], { type: blob.type || 'audio/webm' })
	} catch {
		return blob
	}
}

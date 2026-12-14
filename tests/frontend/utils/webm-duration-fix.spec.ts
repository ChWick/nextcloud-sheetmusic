import { describe, expect, it } from 'vitest'
import { fixWebmBlobDuration, injectWebmDuration } from '../../../src/utils/webm-duration-fix'

/**
 * Build a minimal valid WebM (EBML + Segment + Info) buffer without a Duration element,
 * matching what Chromium's MediaRecorder emits.
 */
function buildMinimalWebmWithoutDuration(options?: {
	unknownSegmentSize?: boolean
	timecodeScale?: number
	extraInfoBytes?: number
}): Uint8Array {
	const unknownSeg = options?.unknownSegmentSize ?? true
	const scale = options?.timecodeScale ?? 1_000_000
	const extra = options?.extraInfoBytes ?? 0

	// EBML header: ID 0x1A45DFA3, size 0x84 (4 bytes), payload [0x42, 0x86, 0x81, 0x01]
	const ebml = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x86, 0x81, 0x01])

	// TimecodeScale child: ID 0x2AD7B1, size 0x83 (3 bytes), value = scale (24-bit BE)
	const scaleEl = new Uint8Array([
		0x2a, 0xd7, 0xb1,
		0x83,
		(scale >> 16) & 0xff,
		(scale >> 8) & 0xff,
		scale & 0xff,
	])

	// Optional Void padding inside Info to test VINT size expansion across 126 bytes
	const voidPayload = extra > 0 ? new Uint8Array(extra) : new Uint8Array(0)
	const voidEl = extra > 0
		? new Uint8Array([0xec, 0x80 | extra, ...voidPayload])
		: new Uint8Array(0)

	const infoPayloadLen = scaleEl.length + voidEl.length
	const infoSizeByte = infoPayloadLen <= 126
		? new Uint8Array([0x80 | infoPayloadLen])
		: new Uint8Array([0x40 | ((infoPayloadLen >> 8) & 0x3f), infoPayloadLen & 0xff])

	const info = new Uint8Array([
		0x15, 0x49, 0xa9, 0x66,
		...infoSizeByte,
		...scaleEl,
		...voidEl,
	])

	// Trailing fake Cluster bytes
	const cluster = new Uint8Array([0x1f, 0x43, 0xb6, 0x75, 0x82, 0x00, 0x00])

	const segPayloadLen = info.length + cluster.length
	const segSizeBytes = unknownSeg
		? new Uint8Array([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff])
		: (segPayloadLen <= 126
			? new Uint8Array([0x80 | segPayloadLen])
			: new Uint8Array([0x40 | ((segPayloadLen >> 8) & 0x3f), segPayloadLen & 0xff]))

	return new Uint8Array([
		...ebml,
		0x18, 0x53, 0x80, 0x67,
		...segSizeBytes,
		...info,
		...cluster,
	])
}

describe('webm-duration-fix', () => {
	it('injects an 11-byte EBML Duration element into Chromium-style unknown-size WebM', () => {
		const raw = buildMinimalWebmWithoutDuration({ unknownSegmentSize: true })
		const patched = injectWebmDuration(raw, 4250)

		expect(patched.length).toBe(raw.length + 11)

		// Find Duration element ID 0x44 0x89 0x88 and verify float64 BE == 4250.0
		const idx = patched.findIndex((_, i) =>
			patched[i] === 0x44 && patched[i + 1] === 0x89 && patched[i + 2] === 0x88,
		)
		expect(idx).toBeGreaterThan(0)
		const durationVal = new DataView(patched.buffer, patched.byteOffset + idx + 3, 8).getFloat64(0, false)
		expect(durationVal).toBeCloseTo(4250, 4)

		// Running a second time is a no-op (idempotent)
		expect(injectWebmDuration(patched, 9999)).toBe(patched)
	})

	it('respects custom TimecodeScale and updates known Segment sizes', () => {
		// TimecodeScale = 500,000 ns (0.5ms per tick) => 2000ms = 4000 ticks
		const raw = buildMinimalWebmWithoutDuration({ unknownSegmentSize: false, timecodeScale: 500_000 })
		const patched = injectWebmDuration(raw, 2000)

		expect(patched.length).toBe(raw.length + 11)
		const idx = patched.findIndex((_, i) =>
			patched[i] === 0x44 && patched[i + 1] === 0x89 && patched[i + 2] === 0x88,
		)
		expect(idx).toBeGreaterThan(0)
		const ticks = new DataView(patched.buffer, patched.byteOffset + idx + 3, 8).getFloat64(0, false)
		expect(ticks).toBeCloseTo(4000, 4)
	})

	it('expands Info VINT size from 1 byte to 2 bytes when crossing 126 bytes', () => {
		// 6 bytes TimecodeScale + 2 bytes Void header + 112 bytes Void payload = 120 bytes (1-byte VINT)
		// Adding 11-byte Duration => 131 bytes (requires 2-byte VINT => +12 bytes total)
		const raw = buildMinimalWebmWithoutDuration({ unknownSegmentSize: true, extraInfoBytes: 112 })
		const patched = injectWebmDuration(raw, 3000)
		expect(patched.length).toBe(raw.length + 12)
	})

	it('leaves non-WebM buffers and invalid durations untouched', async () => {
		const notWebm = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00])
		expect(injectWebmDuration(notWebm, 5000)).toBe(notWebm)
		expect(injectWebmDuration(buildMinimalWebmWithoutDuration(), 0)).toHaveLength(buildMinimalWebmWithoutDuration().length)

		const mp4Blob = new Blob([notWebm], { type: 'audio/mp4' })
		expect(await fixWebmBlobDuration(mp4Blob, 5000)).toBe(mp4Blob)
	})
})

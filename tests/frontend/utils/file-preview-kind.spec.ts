import { describe, expect, it } from 'vitest'
import { classifyPreviewFileKind, requiresBinaryPreload } from '../../../src/utils/file-preview-kind'

describe('file-preview-kind', () => {
	it('classifies all supported preview formats and query-suffixed paths', () => {
		expect(classifyPreviewFileKind('/Music/score.pdf?v=123')).toBe('pdf')
		expect(classifyPreviewFileKind('/Music/page.PNG')).toBe('image')
		expect(classifyPreviewFileKind('/Music/notes.docx')).toBe('docx')
		expect(classifyPreviewFileKind('/Music/setlist.xlsx')).toBe('xlsx')
		expect(classifyPreviewFileKind('/Music/setlist.csv')).toBe('xlsx')
		expect(classifyPreviewFileKind('/Music/song.cho')).toBe('text')
		expect(classifyPreviewFileKind('/Music/piece.musicxml')).toBe('notation')
		expect(classifyPreviewFileKind('/Music/backing.mid')).toBe('midi')
		expect(classifyPreviewFileKind('/Music/track.mp3')).toBe('audio')
		expect(classifyPreviewFileKind('/Music/engraving.sib')).toBe('source')
		expect(classifyPreviewFileKind('/Music/archive.zip')).toBe('unsupported')
	})

	it('prefers explicit fileName over filePath when classifying', () => {
		expect(classifyPreviewFileKind('/api/download/42', 'Concert.pdf')).toBe('pdf')
	})

	it('identifies which preview kinds require binary preload', () => {
		expect(requiresBinaryPreload('pdf')).toBe(true)
		expect(requiresBinaryPreload('docx')).toBe(true)
		expect(requiresBinaryPreload('xlsx')).toBe(true)
		expect(requiresBinaryPreload('text')).toBe(true)
		expect(requiresBinaryPreload('notation')).toBe(true)
		expect(requiresBinaryPreload('midi')).toBe(true)
		expect(requiresBinaryPreload('image')).toBe(false)
		expect(requiresBinaryPreload('audio')).toBe(false)
		expect(requiresBinaryPreload('source')).toBe(false)
		expect(requiresBinaryPreload('unsupported')).toBe(false)
	})
})

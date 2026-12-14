import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import type { PublicDomainSearchResult } from '../../../src/api/publicDomain'
import {
	groupResultsByWork,
	mergeMovementPdfsWithBookmarks,
	parseWorkAndMovement,
	pickPreferredPdfFile,
} from '../../../src/utils/public-domain-grouping'

async function makePdf(pages: number): Promise<Uint8Array> {
	const doc = await PDFDocument.create()
	for (let i = 0; i < pages; i++) {
		doc.addPage([200, 300])
	}
	return doc.save()
}

function makeMutopiaItem(id: string, title: string, opus: string): PublicDomainSearchResult {
	return {
		source: 'mutopia',
		externalId: id,
		title,
		composer: 'L. V. Beethoven',
		opus,
		key: '',
		year: '1795',
		genre: 'Classical',
		instrumentation: 'Piano',
		publisher: 'Breitkopf',
		license: 'Public Domain',
		sourceUrl: `https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=${id}`,
		previewUrl: `https://www.mutopiaproject.org/ftp/test/${id}-preview.png`,
		directDownloadSupported: true,
		files: [
			{ label: 'A4 PDF', url: `https://www.mutopiaproject.org/ftp/test/${id}-a4.pdf`, format: 'pdf', paperSize: 'a4' },
			{ label: 'Letter PDF', url: `https://www.mutopiaproject.org/ftp/test/${id}-let.pdf`, format: 'pdf', paperSize: 'letter' },
		],
	}
}

describe('public-domain-grouping', () => {
	it('parses work title, movement label, and movement order from Mutopia titles', () => {
		expect(parseWorkAndMovement('Sonata No. 1 (1st Movement: Allegro)')).toEqual({
			workTitle: 'Sonata No. 1',
			movementLabel: '1st Movement: Allegro',
			movementOrder: 1,
		})
		expect(parseWorkAndMovement('Sonata No. 8 “Pathétique” (2nd Movement: Adagio cantabile)')).toEqual({
			workTitle: 'Sonata No. 8 “Pathétique”',
			movementLabel: '2nd Movement: Adagio cantabile',
			movementOrder: 2,
		})
	})

	it('groups movements by work/opus and orders them naturally', () => {
		const items = [
			makeMutopiaItem('3', 'Sonata No. 1 (3rd Movement: Allegretto)', 'Op. 2, No. 1'),
			makeMutopiaItem('1', 'Sonata No. 1 (1st Movement: Allegro)', 'Op. 2, No. 1'),
			makeMutopiaItem('2', 'Sonata No. 1 (2nd Movement: Adagio)', 'Op. 2, No. 1'),
			makeMutopiaItem('5', 'Sonata No. 6 (1st Movement: Allegro)', 'Op. 10, No. 2'),
		]

		const groups = groupResultsByWork(items)
		expect(groups).toHaveLength(2)
		expect(groups[0].workTitle).toBe('Sonata No. 1')
		expect(groups[0].items.map((m) => m.movementOrder)).toEqual([1, 2, 3])
		expect(groups[1].workTitle).toBe('Sonata No. 6')
		expect(groups[1].items).toHaveLength(1)
	})

	it('picks preferred paper size PDF', () => {
		const item = makeMutopiaItem('1', 'Sonata No. 1', 'Op. 2, No. 1')
		expect(pickPreferredPdfFile(item.files, 'a4')?.paperSize).toBe('a4')
		expect(pickPreferredPdfFile(item.files, 'letter')?.paperSize).toBe('letter')
	})

	it('merges movement PDFs with pdf-lib and computes exact per-movement bookmarks', async () => {
		const pdf1 = await makePdf(3)
		const pdf2 = await makePdf(2)
		const pdf3 = await makePdf(4)
		const bytesByUrl: Record<string, Uint8Array> = {
			'https://www.mutopiaproject.org/ftp/m1.pdf': pdf1,
			'https://www.mutopiaproject.org/ftp/m2.pdf': pdf2,
			'https://www.mutopiaproject.org/ftp/m3.pdf': pdf3,
		}

		const merged = await mergeMovementPdfsWithBookmarks(
			'Sonata No. 1',
			[
				{ label: '1st Movement: Allegro', pdfUrl: 'https://www.mutopiaproject.org/ftp/m1.pdf' },
				{ label: '2nd Movement: Adagio', pdfUrl: 'https://www.mutopiaproject.org/ftp/m2.pdf' },
				{ label: '3rd Movement: Allegretto', pdfUrl: 'https://www.mutopiaproject.org/ftp/m3.pdf' },
			],
			async (url) => bytesByUrl[url],
		)

		expect(merged.totalPages).toBe(9)
		expect(merged.fileName).toBe('Sonata_No._1.pdf')
		expect(merged.bookmarks).toEqual([
			{ name: '1st Movement: Allegro', pageNum: 1, endPage: 3 },
			{ name: '2nd Movement: Adagio', pageNum: 4, endPage: 5 },
			{ name: '3rd Movement: Allegretto', pageNum: 6, endPage: 9 },
		])

		const parsedDoc = await PDFDocument.load(merged.mergedBytes)
		expect(parsedDoc.getPageCount()).toBe(9)
	})
})

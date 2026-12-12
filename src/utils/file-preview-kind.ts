import {
	isAudioStreamFile,
	isChordProOrTextFile,
	isImageFile,
	isMidiFile,
	isNotationScoreFile,
	isPdfFile,
	isSourceNotationFile,
} from './file'

export type PreviewFileKind =
	| 'pdf'
	| 'image'
	| 'docx'
	| 'xlsx'
	| 'text'
	| 'notation'
	| 'midi'
	| 'audio'
	| 'source'
	| 'unsupported'

export function classifyPreviewFileKind(filePath: string, fileName?: string): PreviewFileKind {
	const target = (fileName || filePath || '').split('?')[0].toLowerCase()
	if (isPdfFile(target)) return 'pdf'
	if (isImageFile(target)) return 'image'
	if (target.endsWith('.docx')) return 'docx'
	if (target.endsWith('.xlsx') || target.endsWith('.xls') || target.endsWith('.csv') || target.endsWith('.ods')) return 'xlsx'
	if (isChordProOrTextFile(target)) return 'text'
	if (isNotationScoreFile(target)) return 'notation'
	if (isMidiFile(target)) return 'midi'
	if (isAudioStreamFile(target)) return 'audio'
	if (isSourceNotationFile(target)) return 'source'
	return 'unsupported'
}

export function requiresBinaryPreload(kind: PreviewFileKind): boolean {
	return kind === 'pdf'
		|| kind === 'docx'
		|| kind === 'xlsx'
		|| kind === 'text'
		|| kind === 'notation'
		|| kind === 'midi'
}

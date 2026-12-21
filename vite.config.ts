import { createAppConfig } from '@nextcloud/vite-config'
import { join, resolve } from 'path'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'

function cleanMatchingFiles(dir: string, pattern: RegExp): void {
	if (!existsSync(dir)) return
	for (const entry of readdirSync(dir)) {
		if (pattern.test(entry)) {
			rmSync(join(dir, entry), { force: true })
		}
	}
}

export default createAppConfig(
	{
		main: resolve(join('src', 'main.ts')),
		pwa: resolve(join('src', 'pwa-init.ts')),
	},
	{
		minify: true,
		createEmptyCSSEntryPoints: true,
		extractLicenseInformation: false,
		thirdPartyLicense: false,
		config: {
			define: {
				__SHEETMUSIC_BUILD_TIME__: JSON.stringify(new Date().toISOString()),
			},
			build: {
				reportCompressedSize: false,
				sourcemap: false,
				rollupOptions: {
					output: {
						manualChunks(id) {
							if (id.includes('node_modules/pdfjs-dist')) {
								return 'pdfjs'
							}
							if (id.includes('node_modules/pdf-lib') || id.includes('node_modules/@pdf-lib')) {
								return 'pdflib'
							}
							if (id.includes('node_modules/date-fns')) {
								return 'date-fns'
							}
							if (id.includes('node_modules/opensheetmusicdisplay') || id.includes('node_modules/vexflow')) {
								return 'osmd'
							}
							if (id.includes('node_modules/@tonejs/midi') || id.includes('node_modules/midi-file')) {
								return 'midi'
							}
							if (
								id.includes('node_modules/highlight.js')
								|| id.includes('node_modules/lowlight')
								|| id.includes('node_modules/micromark')
								|| id.includes('node_modules/mdast')
								|| id.includes('node_modules/hast')
								|| id.includes('node_modules/remark')
								|| id.includes('node_modules/rehype')
								|| id.includes('node_modules/unified')
							) {
								return 'richtext-vendor'
							}
							if (id.includes('src/utils/handwritingTemplates')) {
								return 'handwriting-templates'
							}
						},
					},
				},
			},
			plugins: [
				{
					name: 'clean-old-chunks',
					buildStart() {
						cleanMatchingFiles('js', /\.chunk\.mjs$/)
						cleanMatchingFiles('css', /\.chunk\.css$/)
						cleanMatchingFiles('dist', /\.(mjs|js|css)$/)
					},
				},
				{
					name: 'copy-pdfjs-assets',
					closeBundle() {
						cpSync('node_modules/pdfjs-dist/wasm', 'js/pdfjs/wasm', { recursive: true })
						cpSync('node_modules/pdfjs-dist/cmaps', 'js/pdfjs/cmaps', { recursive: true })
						cpSync('node_modules/pdfjs-dist/standard_fonts', 'js/pdfjs/standard_fonts', { recursive: true })
					},
				},
				{
					name: 'copy-webmscore-assets',
					closeBundle() {
						const srcDir = 'node_modules/webmscore'
						const destDir = 'js/webmscore'
						if (!existsSync(srcDir)) return
						mkdirSync(destDir, { recursive: true })
						for (const file of ['webmscore.lib.wasm', 'webmscore.lib.data', 'webmscore.lib.mem.wasm']) {
							const src = join(srcDir, file)
							if (existsSync(src)) {
								cpSync(src, join(destDir, file))
							}
						}
						const moduleSrc = join(srcDir, 'webmscore.mjs')
						if (existsSync(moduleSrc)) {
							const patched = readFileSync(moduleSrc, 'utf-8').replace(
								'const MSCORE_SCRIPT_URL$1 = getSelfURL();',
								'const MSCORE_SCRIPT_URL$1 = import.meta.url;',
							)
							writeFileSync(join(destDir, 'webmscore.mjs'), patched, 'utf-8')
						}
					},
				},
			],
		},
	},
)


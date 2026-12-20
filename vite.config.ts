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
		main: resolve(join('src', 'main.js')),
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
						cleanMatchingFiles('dist', /^pdf\.worker\.min-.*\.mjs$/)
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


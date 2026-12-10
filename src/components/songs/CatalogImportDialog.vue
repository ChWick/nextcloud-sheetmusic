<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import UploadIcon from 'vue-material-design-icons/Upload.vue'
import { apiPost } from '../../api/client'
import type { Arranger, Composer, LibraryData } from '../../types/song'
import {
	autoDetectCatalogMapping,
	parseCatalogSpreadsheet,
	parseDurationToSeconds,
	type CatalogColumnMapping,
	type CatalogImportField,
	type ParsedSpreadsheetCatalog,
} from '../../utils/catalog-spreadsheet'

const props = defineProps<{
	open: boolean
	libraryId: number
	composers: Composer[]
	arrangers: Arranger[]
}>()

const emit = defineEmits<{
	close: []
	imported: [data: LibraryData]
}>()

const parsed = ref<ParsedSpreadsheetCatalog | null>(null)
const mapping = ref<CatalogColumnMapping>({
	title: '',
	composer: '',
	arranger: '',
	publisher: '',
	proId: '',
	medleyContents: '',
	duration: '',
	keywords: '',
	opus: '',
	catalogNumber: '',
})
const fileName = ref('')
const errorMessage = ref('')
const isImporting = ref(false)
const importedCount = ref(0)

const FIELD_DEFS: Array<{ key: CatalogImportField; label: () => string; required?: boolean }> = [
	{ key: 'title', label: () => t('sheetmusic', 'Title'), required: true },
	{ key: 'composer', label: () => t('sheetmusic', 'Composer') },
	{ key: 'arranger', label: () => t('sheetmusic', 'Arranger') },
	{ key: 'publisher', label: () => t('sheetmusic', 'Publisher') },
	{ key: 'proId', label: () => t('sheetmusic', 'PRO / GEMA ID') },
	{ key: 'medleyContents', label: () => t('sheetmusic', 'Medley Contents') },
	{ key: 'duration', label: () => t('sheetmusic', 'Duration') },
	{ key: 'keywords', label: () => t('sheetmusic', 'Keywords') },
	{ key: 'opus', label: () => t('sheetmusic', 'Opus') },
	{ key: 'catalogNumber', label: () => t('sheetmusic', 'Catalog Number') },
]

const headerOptions = computed(() => [
	{ id: '', label: t('sheetmusic', '— Ignore —') },
	...(parsed.value?.headers ?? []).map((h) => ({ id: h, label: h })),
])

const previewRows = computed(() => (parsed.value?.rows ?? []).slice(0, 5))
const canImport = computed(() =>
	!isImporting.value
	&& Boolean(parsed.value && parsed.value.rows.length > 0 && mapping.value.title),
)

async function handleFileSelect(event: Event) {
	errorMessage.value = ''
	const input = event.target as HTMLInputElement | null
	const file = input?.files?.[0]
	if (!file) return
	fileName.value = file.name
	try {
		const buf = new Uint8Array(await file.arrayBuffer())
		const result = await parseCatalogSpreadsheet(buf)
		if (result.rows.length === 0) {
			errorMessage.value = t('sheetmusic', 'No data rows found in the selected spreadsheet.')
			parsed.value = null
			return
		}
		parsed.value = result
		mapping.value = autoDetectCatalogMapping(result.headers)
	} catch {
		errorMessage.value = t('sheetmusic', 'Could not read the selected spreadsheet file.')
		parsed.value = null
	}
}

function getSelectedHeaderOption(field: CatalogImportField) {
	const current = mapping.value[field]
	return headerOptions.value.find((o) => o.id === current) ?? headerOptions.value[0]
}

function updateMapping(field: CatalogImportField, opt: { id: string } | null) {
	mapping.value = {
		...mapping.value,
		[field]: opt?.id ?? '',
	}
}

async function resolveEntityIds(
	rawValue: string,
	cache: Map<string, number>,
	endpoint: '/api/composers' | '/api/arrangers',
): Promise<number[]> {
	const names = rawValue.split(/[;,]/).map((s) => s.trim()).filter(Boolean)
	const ids: number[] = []
	for (const name of names) {
		const key = name.toLowerCase()
		let id = cache.get(key)
		if (!id) {
			const res = await apiPost(endpoint, { libraryId: props.libraryId, name })
			id = Number(res.data?.ocs?.data?.id)
			if (id > 0) cache.set(key, id)
		}
		if (id && id > 0) ids.push(id)
	}
	return ids
}

async function handleImport() {
	if (!parsed.value || !mapping.value.title || isImporting.value) return
	isImporting.value = true
	errorMessage.value = ''
	importedCount.value = 0

	const composerCache = new Map<string, number>(
		props.composers.map((c) => [c.name.trim().toLowerCase(), c.id]),
	)
	const arrangerCache = new Map<string, number>(
		props.arrangers.map((a) => [a.name.trim().toLowerCase(), a.id]),
	)

	let latestData: LibraryData | null = null
	try {
		for (const row of parsed.value.rows) {
			const title = (row[mapping.value.title] ?? '').trim()
			if (!title) continue

			const composerIds = mapping.value.composer
				? await resolveEntityIds(row[mapping.value.composer] ?? '', composerCache, '/api/composers')
				: []
			const arrangerIds = mapping.value.arranger
				? await resolveEntityIds(row[mapping.value.arranger] ?? '', arrangerCache, '/api/arrangers')
				: []

			const res = await apiPost('/api/songs', {
				libraryId: props.libraryId,
				title,
				composerIds,
				arrangerIds,
				publisher: mapping.value.publisher ? (row[mapping.value.publisher] ?? '').trim() : '',
				proId: mapping.value.proId ? (row[mapping.value.proId] ?? '').trim() : '',
				medleyContents: mapping.value.medleyContents ? (row[mapping.value.medleyContents] ?? '').trim() : '',
				duration: mapping.value.duration ? parseDurationToSeconds(row[mapping.value.duration] ?? '') : null,
				keywords: mapping.value.keywords ? (row[mapping.value.keywords] ?? '').trim() : '',
				opus: mapping.value.opus ? (row[mapping.value.opus] ?? '').trim() : '',
				catalogNumber: mapping.value.catalogNumber ? (row[mapping.value.catalogNumber] ?? '').trim() : '',
			})
			latestData = (res.data?.ocs?.data as LibraryData | undefined) ?? latestData
			importedCount.value++
		}
		if (latestData) {
			emit('imported', latestData)
		}
		emit('close')
	} catch {
		errorMessage.value = t('sheetmusic', 'Import failed after {count} songs.', { count: importedCount.value })
	} finally {
		isImporting.value = false
	}
}
</script>

<template>
	<NcDialog
		v-if="open"
		:name="t('sheetmusic', 'Import Catalog Spreadsheet')"
		size="large"
		data-test="catalog-import-dialog"
		@closing="emit('close')">
		<div :class="$style.body">
			<p :class="$style.hint">
				{{ t('sheetmusic', 'Upload an .xlsx, .ods, or .csv spreadsheet to bulk-create songs with metadata.') }}
			</p>

			<label :class="$style.fileDrop">
				<UploadIcon :size="20" />
				<span>{{ fileName || t('sheetmusic', 'Choose .xlsx, .ods, or .csv file') }}</span>
				<input
					type="file"
					accept=".xlsx,.ods,.csv"
					:class="$style.hiddenInput"
					data-test="catalog-import-file-input"
					@change="handleFileSelect">
			</label>

			<p v-if="errorMessage" :class="$style.error" role="alert">
				{{ errorMessage }}
			</p>

			<template v-if="parsed">
				<div :class="$style.mappingGrid">
					<div v-for="field in FIELD_DEFS" :key="field.key" :class="$style.mappingItem">
						<span :class="$style.mappingLabel">
							{{ field.label() }}<span v-if="field.required"> *</span>
						</span>
						<NcSelect
							:options="headerOptions"
							label="label"
							:model-value="getSelectedHeaderOption(field.key)"
							:clearable="false"
							@update:model-value="updateMapping(field.key, $event)" />
					</div>
				</div>

				<div v-if="previewRows.length > 0" :class="$style.previewWrap">
					<span :class="$style.previewTitle">
						{{ t('sheetmusic', 'Preview ({shown} of {total} rows)', { shown: previewRows.length, total: parsed.rows.length }) }}
					</span>
					<table :class="$style.previewTable">
						<thead>
							<tr>
								<th>{{ t('sheetmusic', 'Title') }}</th>
								<th>{{ t('sheetmusic', 'Composer') }}</th>
								<th>{{ t('sheetmusic', 'Publisher') }}</th>
								<th>{{ t('sheetmusic', 'PRO / GEMA ID') }}</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="(row, idx) in previewRows" :key="idx">
								<td>{{ mapping.title ? row[mapping.title] : '' }}</td>
								<td>{{ mapping.composer ? row[mapping.composer] : '' }}</td>
								<td>{{ mapping.publisher ? row[mapping.publisher] : '' }}</td>
								<td>{{ mapping.proId ? row[mapping.proId] : '' }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</template>
		</div>

		<template #actions>
			<NcButton variant="tertiary" :disabled="isImporting" @click="emit('close')">
				{{ t('sheetmusic', 'Cancel') }}
			</NcButton>
			<NcButton
				variant="primary"
				:disabled="!canImport"
				data-test="catalog-import-submit-btn"
				@click="handleImport">
				{{ isImporting
					? t('sheetmusic', 'Importing ({count})…', { count: importedCount })
					: t('sheetmusic', 'Import {count} songs', { count: parsed?.rows.length ?? 0 }) }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style module>
.body {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 8px 4px;
}

.hint {
	margin: 0;
	font-size: 0.88rem;
	color: var(--color-text-maxcontrast);
}

.fileDrop {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	padding: 10px 14px;
	border: 1px dashed var(--color-border-dark, var(--color-border));
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-background-hover);
	color: var(--color-main-text);
	cursor: pointer;
}

.fileDrop:hover {
	border-color: var(--color-primary-element);
}

.hiddenInput {
	display: none;
}

.mappingGrid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
	gap: 10px;
}

.mappingItem {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.mappingLabel {
	font-size: 0.8rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.previewWrap {
	display: flex;
	flex-direction: column;
	gap: 6px;
	overflow-x: auto;
}

.previewTitle {
	font-size: 0.82rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.previewTable {
	width: 100%;
	border-collapse: collapse;
	font-size: 0.82rem;
}

.previewTable th,
.previewTable td {
	padding: 5px 8px;
	border-bottom: 1px solid var(--color-border);
	text-align: left;
}

.error {
	margin: 0;
	color: var(--color-error-text, var(--color-element-error));
	font-size: 0.85rem;
}
</style>

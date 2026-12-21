<!--
  - SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
  -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'

export type XlsxCellValue = string | number | boolean | null | undefined

export interface XlsxSheet {
	name: string
	rows?: XlsxCellValue[][]
	/** @deprecated Legacy HTML table fallback parsed safely into plain text cells without v-html. */
	html?: string
}

const MAX_RENDERED_ROWS = 1000
const MAX_RENDERED_COLS = 100

const props = defineProps<{
	sheets: XlsxSheet[]
}>()

const activeSheetIndex = ref(0)

watch(
	() => props.sheets,
	() => {
		activeSheetIndex.value = 0
	},
)

function parseLegacyHtmlRows(rawHtml: string): string[][] {
	if (!rawHtml || typeof DOMParser === 'undefined') {
		return []
	}
	const doc = new DOMParser().parseFromString(rawHtml, 'text/html')
	const trs = Array.from(doc.querySelectorAll('tr'))
	return trs.slice(0, MAX_RENDERED_ROWS).map((tr) =>
		Array.from(tr.querySelectorAll('th, td'))
			.slice(0, MAX_RENDERED_COLS)
			.map((cell) => cell.textContent ?? ''),
	)
}

const activeRows = computed<string[][]>(() => {
	const sheet = props.sheets[activeSheetIndex.value]
	if (!sheet) {
		return []
	}
	if (Array.isArray(sheet.rows)) {
		return sheet.rows.slice(0, MAX_RENDERED_ROWS).map((row) =>
			(Array.isArray(row) ? row : [])
				.slice(0, MAX_RENDERED_COLS)
				.map((cell) => (cell === null || cell === undefined ? '' : String(cell))),
		)
	}
	if (typeof sheet.html === 'string') {
		return parseLegacyHtmlRows(sheet.html)
	}
	return []
})
</script>

<template>
	<div :class="$style.xlsxContainer">
		<div v-if="props.sheets.length > 1" :class="$style.xlsxTabs" role="tablist">
			<button
				v-for="(sheet, idx) in props.sheets"
				:key="sheet.name"
				type="button"
				role="tab"
				:aria-selected="activeSheetIndex === idx"
				:class="[$style.xlsxTab, activeSheetIndex === idx && $style.xlsxTabActive]"
				@click="activeSheetIndex = idx">
				{{ sheet.name }}
			</button>
		</div>
		<div
			v-if="props.sheets[activeSheetIndex]"
			:class="$style.xlsxSheetContent">
			<table v-if="activeRows.length > 0">
				<tbody>
					<tr v-for="(row, rIdx) in activeRows" :key="rIdx">
						<td v-for="(cell, cIdx) in row" :key="cIdx">{{ cell }}</td>
					</tr>
				</tbody>
			</table>
		</div>
	</div>
</template>

<style module>
.xlsxContainer {
	display: flex;
	flex-direction: column;
	flex: 1;
	min-height: 0;
	overflow: hidden;
	background-color: var(--color-main-background);
}

.xlsxTabs {
	display: flex;
	gap: 4px;
	padding: 8px 12px;
	border-bottom: 1px solid var(--color-border);
	background-color: var(--color-background-hover);
	overflow-x: auto;
	flex-shrink: 0;
}

.xlsxTab {
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius);
	background: var(--color-main-background);
	color: var(--color-main-text);
	padding: 4px 12px;
	font-size: 0.85rem;
	cursor: pointer;
	white-space: nowrap;
}

.xlsxTabActive {
	background-color: var(--color-primary-element);
	color: var(--color-primary-element-text);
	border-color: var(--color-primary-element);
	font-weight: 600;
}

.xlsxSheetContent {
	flex: 1;
	min-height: 0;
	overflow: auto;
	padding: 16px;
}

.xlsxSheetContent :global(table) {
	border-collapse: collapse;
	width: 100%;
	font-size: 0.9rem;
}

.xlsxSheetContent :global(td),
.xlsxSheetContent :global(th) {
	border: 1px solid var(--color-border);
	padding: 6px 10px;
	text-align: left;
	vertical-align: top;
}

.xlsxSheetContent :global(tr:nth-child(even)) {
	background-color: var(--color-background-hover);
}
</style>

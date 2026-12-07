<!--
  - SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import CropPortrait from 'vue-material-design-icons/CropPortrait.vue'
import CropLandscape from 'vue-material-design-icons/CropLandscape.vue'
import ViewAgendaOutline from 'vue-material-design-icons/ViewAgendaOutline.vue'
import ViewSplitVertical from 'vue-material-design-icons/ViewSplitVertical.vue'
import SwapHorizontal from 'vue-material-design-icons/SwapHorizontal.vue'
import RestoreIcon from 'vue-material-design-icons/Restore.vue'
import type { PageCrop } from './crop-types'
import type { JoinLayout, JoinPagePlacementBox } from './pdf-join-engine'
import {
	PAPER_SIZE_LIST,
	type PageOrientation,
	type PaperSizeId,
} from './pdf-place-on-page-engine'

const props = defineProps<{
	pageA: number
	pageB: number
	totalPages: number
	pageCrops: Record<number, PageCrop>
	paperSize: PaperSizeId
	orientation: PageOrientation
	layout: JoinLayout
	targetDim: { width: number; height: number }
	boxA: JoinPagePlacementBox
	boxB: JoinPagePlacementBox
	selectedSlot: 'a' | 'b'
}>()

const emit = defineEmits<{
	'update:pageA': [value: number]
	'update:pageB': [value: number]
	'update:paperSize': [value: PaperSizeId]
	'update:orientation': [value: PageOrientation]
	'update:layout': [value: JoinLayout]
	'update:selectedSlot': [slot: 'a' | 'b']
	'swapPages': []
	'alignSizes': []
	'resetLayout': []
}>()

function formatPageLabel(p: number): string {
	const base = t('sheetmusic', 'Page {p}', { p }, { escape: false })
	return props.pageCrops[p] ? `${base} (${t('sheetmusic', 'Cropped')})` : base
}

function formatBoxSize(box: JoinPagePlacementBox): string {
	const w = Math.round(box.width * props.targetDim.width)
	const h = Math.round(box.height * props.targetDim.height)
	return `${w} × ${h} pt`
}
</script>

<template>
	<div :class="$style.controlsColumn">
		<!-- 1. Select Pages -->
		<div :class="$style.sectionGroup">
			<div :class="$style.sectionHeaderRow">
				<span :class="$style.sectionLabel">{{ t('sheetmusic', 'Pages to Join:') }}</span>
				<button
					type="button"
					:class="$style.smallActionBtn"
					:title="t('sheetmusic', 'Swap first and second page')"
					data-test="swap-pages-btn"
					@click="emit('swapPages')">
					<SwapHorizontal :size="14" />
					<span>{{ t('sheetmusic', 'Swap') }}</span>
				</button>
			</div>
			<div :class="$style.pagePickerRow">
				<div :class="$style.pickerCol">
					<span :class="$style.pickerLabel">{{ t('sheetmusic', 'First Page:') }}</span>
					<NcActions
						:menu-name="formatPageLabel(pageA)"
						:inline="0"
						type="secondary"
						data-test="page-a-picker">
						<NcActionButton
							v-for="p in totalPages"
							:key="`a-${p}`"
							:disabled="p === pageB"
							:close-after-click="true"
							@click="emit('update:pageA', p)">
							{{ formatPageLabel(p) }}
						</NcActionButton>
					</NcActions>
				</div>
				<div :class="$style.pickerCol">
					<span :class="$style.pickerLabel">{{ t('sheetmusic', 'Second Page:') }}</span>
					<NcActions
						:menu-name="formatPageLabel(pageB)"
						:inline="0"
						type="secondary"
						data-test="page-b-picker">
						<NcActionButton
							v-for="p in totalPages"
							:key="`b-${p}`"
							:disabled="p === pageA"
							:close-after-click="true"
							@click="emit('update:pageB', p)">
							{{ formatPageLabel(p) }}
						</NcActionButton>
					</NcActions>
				</div>
			</div>
		</div>

		<!-- 2. Output Page Size & Orientation -->
		<div :class="$style.sectionGroup">
			<span :class="$style.sectionLabel">{{ t('sheetmusic', 'Output Page Size:') }}</span>
			<div :class="$style.paperGrid" role="group" :aria-label="t('sheetmusic', 'Output paper size')">
				<button
					v-for="spec in PAPER_SIZE_LIST"
					:key="spec.id"
					type="button"
					:class="[$style.paperBtn, paperSize === spec.id && $style.btnActive]"
					:data-test="`join-paper-${spec.id}`"
					@click="emit('update:paperSize', spec.id)">
					<span :class="$style.paperName">{{ spec.label }}</span>
					<span :class="$style.paperMetric">{{ spec.metricLabel }}</span>
				</button>
			</div>
			<div :class="$style.segmentedRow" role="group" :aria-label="t('sheetmusic', 'Output page orientation')">
				<button
					type="button"
					:class="[$style.segmentBtn, orientation === 'portrait' && $style.btnActive]"
					data-test="join-orient-portrait"
					@click="emit('update:orientation', 'portrait')">
					<CropPortrait :size="16" />
					<span>{{ t('sheetmusic', 'Portrait') }}</span>
				</button>
				<button
					type="button"
					:class="[$style.segmentBtn, orientation === 'landscape' && $style.btnActive]"
					data-test="join-orient-landscape"
					@click="emit('update:orientation', 'landscape')">
					<CropLandscape :size="16" />
					<span>{{ t('sheetmusic', 'Landscape') }}</span>
				</button>
			</div>
		</div>

		<!-- 3. 50/50 Placement Preset -->
		<div :class="$style.sectionGroup">
			<div :class="$style.sectionHeaderRow">
				<span :class="$style.sectionLabel">{{ t('sheetmusic', '50 / 50 Layout:') }}</span>
				<div :class="$style.quickButtons">
					<button
						type="button"
						:class="$style.smallActionBtn"
						data-test="align-sizes-btn"
						@click="emit('alignSizes')">
						{{ layout === 'vertical' ? t('sheetmusic', 'Align Widths') : t('sheetmusic', 'Align Heights') }}
					</button>
					<button
						type="button"
						:class="$style.smallActionBtn"
						data-test="reset-layout-btn"
						@click="emit('resetLayout')">
						<RestoreIcon :size="14" />
						<span>{{ t('sheetmusic', 'Reset 50/50') }}</span>
					</button>
				</div>
			</div>
			<div :class="$style.segmentedRow" role="group" :aria-label="t('sheetmusic', 'Page stacking layout')">
				<button
					type="button"
					:class="[$style.segmentBtn, layout === 'vertical' && $style.btnActive]"
					data-test="layout-vertical-btn"
					@click="emit('update:layout', 'vertical')">
					<ViewAgendaOutline :size="16" />
					<span>{{ t('sheetmusic', 'Top / Bottom') }}</span>
				</button>
				<button
					type="button"
					:class="[$style.segmentBtn, layout === 'horizontal' && $style.btnActive]"
					data-test="layout-horizontal-btn"
					@click="emit('update:layout', 'horizontal')">
					<ViewSplitVertical :size="16" />
					<span>{{ t('sheetmusic', 'Side by Side') }}</span>
				</button>
			</div>
		</div>

		<!-- 4. Bounding Box Readout -->
		<div :class="$style.sectionGroup">
			<span :class="$style.sectionLabel">{{ t('sheetmusic', 'Placed Page Boxes:') }}</span>
			<div :class="$style.boxReadoutList">
				<button
					type="button"
					:class="[$style.boxReadoutCard, selectedSlot === 'a' && $style.btnActive]"
					data-test="select-slot-a"
					@click="emit('update:selectedSlot', 'a')">
					<strong>{{ t('sheetmusic', 'Page {p}', { p: pageA }, { escape: false }) }}</strong>
					<span :class="$style.boxReadoutMeta">{{ formatBoxSize(boxA) }}</span>
				</button>
				<button
					type="button"
					:class="[$style.boxReadoutCard, selectedSlot === 'b' && $style.btnActive]"
					data-test="select-slot-b"
					@click="emit('update:selectedSlot', 'b')">
					<strong>{{ t('sheetmusic', 'Page {p}', { p: pageB }, { escape: false }) }}</strong>
					<span :class="$style.boxReadoutMeta">{{ formatBoxSize(boxB) }}</span>
				</button>
			</div>
			<div :class="$style.outputDimHint">
				{{ t('sheetmusic', 'Output canvas: {w} × {h} pt', {
					w: Math.round(targetDim.width),
					h: Math.round(targetDim.height),
				}, { escape: false }) }}
			</div>
		</div>
	</div>
</template>

<style module>
.controlsColumn {
	flex: 0.95;
	display: flex;
	flex-direction: column;
	gap: 14px;
	min-width: 280px;
}

.sectionGroup {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.sectionHeaderRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.sectionLabel {
	font-size: 13px;
	font-weight: 600;
	color: var(--color-main-text);
}

.pagePickerRow {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 8px;
}

.pickerCol {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}

.pickerLabel {
	font-size: 11px;
	color: var(--color-text-maxcontrast);
}

.paperGrid {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 6px;
}

.paperBtn {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 1px;
	padding: 6px 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
	text-align: left;
	transition: background-color 0.15s ease, border-color 0.15s ease;
}

.paperBtn:hover {
	background-color: var(--color-background-hover);
}

.paperName {
	font-size: 12px;
	font-weight: 600;
}

.paperMetric {
	font-size: 11px;
	color: var(--color-text-maxcontrast);
}

.segmentedRow {
	display: flex;
	gap: 6px;
}

.segmentBtn {
	flex: 1;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	padding: 6px 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 12px;
	font-weight: 500;
	cursor: pointer;
	transition: background-color 0.15s ease, border-color 0.15s ease;
}

.segmentBtn:hover {
	background-color: var(--color-background-hover);
}

.btnActive {
	border-color: var(--color-primary-element);
	box-shadow: inset 0 0 0 1px var(--color-primary-element);
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	font-weight: 600;
}

.btnActive:hover {
	background-color: var(--color-primary-element-light-hover, var(--color-primary-element-light));
}

.btnActive .paperMetric,
.btnActive .boxReadoutMeta {
	color: var(--color-primary-element-light-text, var(--color-text-maxcontrast));
	opacity: 0.85;
}

.quickButtons {
	display: inline-flex;
	align-items: center;
	gap: 6px;
}

.smallActionBtn {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	font-size: 11px;
	padding: 3px 8px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 4px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
}

.smallActionBtn:hover {
	background-color: var(--color-background-hover);
}

.boxReadoutList {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 6px;
}

.boxReadoutCard {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 2px;
	padding: 6px 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 12px;
	cursor: pointer;
	text-align: left;
}

.boxReadoutCard:hover {
	background-color: var(--color-background-hover);
}

.boxReadoutMeta {
	font-size: 11px;
	color: var(--color-text-maxcontrast);
}

.outputDimHint {
	font-size: 11px;
	color: var(--color-text-maxcontrast);
}
</style>

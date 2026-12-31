<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { computed, ref, watch } from 'vue'
import {
	TIME_SIG_COMMON_PRESETS,
	TIME_SIG_EXTENDED_PRESETS,
	VALID_TIME_SIG_DENOMINATORS,
	buildStructuredTimeSignature,
	formatTimeSignature,
	parseTimeSignatureStructured,
	timeSignatureIdentityString,
	type StructuredTimeSignature,
} from '../../utils/time-signature'
import type { StructuredPickerTarget } from './StructuredAttributePickerShell.vue'
import TimeSignatureStaffSvg from './TimeSignatureStaffSvg.vue'

const props = withDefaults(defineProps<{
	target: StructuredPickerTarget
	selectedSignature?: StructuredTimeSignature | null
}>(), {
	selectedSignature: null,
})

const emit = defineEmits<{
	'select': [signature: StructuredTimeSignature]
	'promote-main': []
}>()

const quickQuery = ref(props.selectedSignature?.customLabel || '')
const customNumerator = ref(props.selectedSignature?.numerator ?? 4)
const customDenominator = ref(props.selectedSignature?.denominator ?? 4)
const previewSignature = ref<StructuredTimeSignature>(
	props.selectedSignature ?? { numerator: 4, denominator: 4, symbol: '', customLabel: '', canonicalName: '4/4' },
)

watch(() => props.selectedSignature, (next) => {
	if (next) {
		previewSignature.value = next
		quickQuery.value = next.customLabel || ''
		if (next.numerator !== null) customNumerator.value = next.numerator
		if (next.denominator !== null) customDenominator.value = next.denominator
	} else {
		quickQuery.value = ''
	}
}, { immediate: true })

const popoverTitle = computed(() => {
	if (props.target === 'add-secondary') return t('sheetmusic', 'Add secondary time signature')
	if (props.target === 'edit-secondary') return t('sheetmusic', 'Edit secondary time signature')
	return t('sheetmusic', 'Select time signature')
})

const parsedQuickInput = computed<StructuredTimeSignature | null>(() => {
	const trimmed = quickQuery.value.trim()
	return trimmed ? parseTimeSignatureStructured(trimmed) : null
})

watch(parsedQuickInput, (parsed) => {
	if (parsed) {
		previewSignature.value = parsed
		if (parsed.numerator !== null) customNumerator.value = parsed.numerator
		if (parsed.denominator !== null) customDenominator.value = parsed.denominator
	}
})

const customBuilt = computed(() =>
	buildStructuredTimeSignature(customNumerator.value, customDenominator.value),
)

function stepNumerator(delta: number) {
	customNumerator.value = Math.max(1, Math.min(32, customNumerator.value + delta))
	if (customBuilt.value) previewSignature.value = customBuilt.value
}

function selectDenominator(den: number) {
	customDenominator.value = den
	if (customBuilt.value) previewSignature.value = customBuilt.value
}

function applyCustomMeter() {
	if (customBuilt.value) emit('select', customBuilt.value)
}

function applyQuickInput() {
	if (parsedQuickInput.value) emit('select', parsedQuickInput.value)
}

function isPresetSelected(preset: StructuredTimeSignature): boolean {
	if (!props.selectedSignature) return false
	return timeSignatureIdentityString(props.selectedSignature) === timeSignatureIdentityString(preset)
}

function resetPreview() {
	previewSignature.value = parsedQuickInput.value
		?? props.selectedSignature
		?? { numerator: 4, denominator: 4, symbol: '', customLabel: '', canonicalName: '4/4' }
}
</script>

<template>
	<div :class="$style.panel" role="dialog" :aria-label="popoverTitle">
		<div :class="$style.header">
			<span :class="$style.title">{{ popoverTitle }}</span>
		</div>

		<div :class="$style.quickInputRow">
			<NcTextField
				v-model="quickQuery"
				:label="t('sheetmusic', 'Type meter or custom label')"
				:placeholder="t('sheetmusic', 'e.g. 6/8, 3+2/8, 3/2 + 2/2, alla breve, Free')"
				data-test="time-sig-quick-input"
				@keyup.enter="applyQuickInput" />
			<button
				v-if="parsedQuickInput"
				type="button"
				:class="$style.quickApplyBtn"
				data-test="time-sig-quick-apply"
				@click="applyQuickInput">
				<span>
					{{ t('sheetmusic', 'Apply: {sig}', { sig: formatTimeSignature(parsedQuickInput) }, { escape: false }) }}
				</span>
			</button>
		</div>

		<div :class="$style.staffSection">
			<TimeSignatureStaffSvg :signature="previewSignature" />

			<div
				:class="$style.presetGrid"
				role="group"
				:aria-label="t('sheetmusic', 'Common time signatures')"
				@mouseleave="resetPreview">
				<button
					v-for="preset in TIME_SIG_COMMON_PRESETS"
					:key="preset.structured.canonicalName"
					type="button"
					:class="[$style.presetBtn, isPresetSelected(preset.structured) && $style.presetBtnActive]"
					:data-test="`time-sig-preset-${preset.structured.canonicalName}`"
					@mouseenter="previewSignature = preset.structured"
					@click="emit('select', preset.structured)">
					<span :class="$style.presetLabel">{{ preset.label }}</span>
					<span v-if="preset.badge" :class="$style.presetSub">{{ preset.badge }}</span>
				</button>
			</div>

			<div
				:class="$style.presetGrid"
				role="group"
				:aria-label="t('sheetmusic', 'Compound, odd, and free time signatures')"
				@mouseleave="resetPreview">
				<button
					v-for="preset in TIME_SIG_EXTENDED_PRESETS"
					:key="preset.structured.canonicalName"
					type="button"
					:class="[$style.presetBtn, isPresetSelected(preset.structured) && $style.presetBtnActive]"
					:data-test="`time-sig-preset-${preset.structured.canonicalName}`"
					@mouseenter="previewSignature = preset.structured"
					@click="emit('select', preset.structured)">
					<span :class="$style.presetLabel">{{ preset.label }}</span>
				</button>
			</div>
		</div>

		<!-- Custom numerator / denominator builder -->
		<div :class="$style.customSection">
			<div :class="$style.sectionSubLabel">{{ t('sheetmusic', 'Custom meter') }}</div>
			<div :class="$style.customBuilderRow">
				<div :class="$style.stepperGroup">
					<button
						type="button"
						:class="$style.stepBtn"
						:disabled="customNumerator <= 1"
						:aria-label="t('sheetmusic', 'Decrease beats')"
						data-test="time-sig-num-dec"
						@click="stepNumerator(-1)">
						−
					</button>
					<span :class="$style.numDisplay" data-test="time-sig-num-value">{{ customNumerator }}</span>
					<button
						type="button"
						:class="$style.stepBtn"
						:disabled="customNumerator >= 32"
						:aria-label="t('sheetmusic', 'Increase beats')"
						data-test="time-sig-num-inc"
						@click="stepNumerator(1)">
						+
					</button>
				</div>

				<span :class="$style.slashSep">/</span>

				<div :class="$style.denomRow" role="group" :aria-label="t('sheetmusic', 'Beat unit')">
					<button
						v-for="den in VALID_TIME_SIG_DENOMINATORS"
						:key="den"
						type="button"
						:class="[$style.denomBtn, customDenominator === den && $style.denomBtnActive]"
						:data-test="`time-sig-den-${den}`"
						@click="selectDenominator(den)">
						{{ den }}
					</button>
				</div>

				<button
					type="button"
					:class="$style.applyCustomBtn"
					data-test="time-sig-custom-apply"
					@click="applyCustomMeter">
					{{ t('sheetmusic', 'Apply') }}
				</button>
			</div>
		</div>

		<div v-if="target === 'edit-secondary'" :class="$style.popoverFooter">
			<button
				type="button"
				:class="$style.promoteMainBtn"
				data-test="time-sig-promote-main"
				@click="emit('promote-main')">
				{{ t('sheetmusic', 'Make main time signature') }}
			</button>
		</div>
	</div>
</template>

<style module>
.panel {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.title {
	font-size: 0.85rem;
	font-weight: 700;
	color: var(--color-main-text);
}

.quickInputRow {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.quickInputRow :deep(.input-field),
.quickInputRow :deep(.input-field__main-wrapper) {
	width: 100%;
	margin: 0;
}

button[type='button'].quickApplyBtn {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	width: 100%;
	min-height: 34px;
	margin: 0;
	padding: 6px 10px;
	border: 1px solid var(--color-primary-element);
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	font-size: 0.85rem;
	font-weight: 600;
	cursor: pointer;
}

.staffSection {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 8px 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 8px);
	background-color: var(--color-background-dark);
}

.presetGrid {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 4px;
}

button[type='button'].presetBtn {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	min-width: 0;
	min-height: 34px;
	margin: 0;
	padding: 4px 2px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.82rem;
	font-weight: 600;
	white-space: nowrap;
	cursor: pointer;
	transition: background-color 0.12s ease, border-color 0.12s ease;
}

button[type='button'].presetBtn:hover {
	border-color: var(--color-primary-element);
	background-color: var(--color-background-hover);
}

button[type='button'].presetBtnActive,
button[type='button'].presetBtnActive:hover,
button[type='button'].presetBtnActive:focus-visible {
	background-color: var(--color-primary-element);
	border-color: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

.presetLabel {
	line-height: 1.1;
}

.presetSub {
	font-size: 0.66rem;
	font-weight: 500;
	opacity: 0.8;
}

.customSection {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.sectionSubLabel {
	font-size: 0.74rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	text-transform: uppercase;
	letter-spacing: 0.04em;
}

.customBuilderRow {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-wrap: wrap;
}

.stepperGroup {
	display: inline-flex;
	align-items: center;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	overflow: hidden;
}

button[type='button'].stepBtn {
	min-width: 26px;
	min-height: 28px;
	margin: 0;
	padding: 0 6px;
	border: 0;
	border-radius: 0;
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.85rem;
	font-weight: 700;
	cursor: pointer;
}

button[type='button'].stepBtn:hover:not(:disabled) {
	background-color: var(--color-background-hover);
}

.numDisplay {
	min-width: 24px;
	text-align: center;
	font-size: 0.85rem;
	font-weight: 700;
	color: var(--color-main-text);
}

.slashSep {
	font-weight: 700;
	color: var(--color-text-maxcontrast);
}

.denomRow {
	display: inline-flex;
	gap: 3px;
}

button[type='button'].denomBtn {
	min-width: 26px;
	min-height: 28px;
	margin: 0;
	padding: 2px 5px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.76rem;
	font-weight: 600;
	cursor: pointer;
}

button[type='button'].denomBtn:hover {
	border-color: var(--color-primary-element);
	background-color: var(--color-background-hover);
}

button[type='button'].denomBtnActive,
button[type='button'].denomBtnActive:hover,
button[type='button'].denomBtnActive:focus-visible {
	background-color: var(--color-primary-element);
	border-color: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

button[type='button'].applyCustomBtn {
	margin: 0 0 0 auto;
	min-width: 0;
	min-height: 28px;
	padding: 4px 10px;
	border: 1px solid var(--color-primary-element);
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	font-size: 0.78rem;
	font-weight: 600;
	cursor: pointer;
}

.popoverFooter {
	display: flex;
	justify-content: flex-end;
	padding-top: 8px;
	border-top: 1px solid var(--color-border);
}

button[type='button'].promoteMainBtn {
	min-width: 0;
	min-height: 30px;
	margin: 0;
	padding: 4px 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.8rem;
	font-weight: 600;
	cursor: pointer;
}

button[type='button'].promoteMainBtn:hover {
	border-color: var(--color-primary-element);
	background-color: var(--color-background-hover);
}
</style>

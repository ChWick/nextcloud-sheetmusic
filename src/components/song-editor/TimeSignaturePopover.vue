<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import { computed, ref, watch } from 'vue'
import {
	TIME_SIG_COMMON_PRESETS,
	TIME_SIG_EXTENDED_PRESETS,
	formatTimeSignature,
	parseTimeSignatureStructured,
	timeSignatureIdentityString,
	type StructuredTimeSignature,
} from '../../utils/time-signature'
import type { StructuredPickerTarget } from './StructuredAttributePickerShell.vue'
import StructuredQuickInput, { type QuickInputExampleGroup } from './StructuredQuickInput.vue'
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

const ALL_PRESET_IDENTITIES = new Set(
	[...TIME_SIG_COMMON_PRESETS, ...TIME_SIG_EXTENDED_PRESETS].map((p) =>
		timeSignatureIdentityString(p.structured),
	),
)

function initialCustomQuery(sig?: StructuredTimeSignature | null): string {
	if (!sig) return ''
	if (sig.customLabel) return sig.customLabel
	return ALL_PRESET_IDENTITIES.has(timeSignatureIdentityString(sig)) ? '' : sig.canonicalName
}

const quickQuery = ref(initialCustomQuery(props.selectedSignature))
const previewSignature = ref<StructuredTimeSignature>(
	props.selectedSignature ?? { numerator: 4, denominator: 4, symbol: '', customLabel: '', canonicalName: '4/4' },
)

watch(() => props.selectedSignature, (next) => {
	if (next) {
		previewSignature.value = next
		quickQuery.value = initialCustomQuery(next)
	} else {
		quickQuery.value = ''
	}
}, { immediate: true })

const popoverTitle = computed(() => {
	if (props.target === 'add-secondary') return t('sheetmusic', 'Add secondary time signature')
	if (props.target === 'edit-secondary') return t('sheetmusic', 'Edit secondary time signature')
	return t('sheetmusic', 'Select time signature')
})

const meterExamples = computed<QuickInputExampleGroup[]>(() => [
	{ category: t('sheetmusic', 'Standard'), samples: ['7/4', '11/8', '3/16'] },
	{ category: t('sheetmusic', 'Additive'), samples: ['3+2/8', '3+2+2/8'] },
	{ category: t('sheetmusic', 'Combined'), samples: ['3/2 + 2/2', '3/4 + 6/8'] },
	{ category: t('sheetmusic', 'Symbols & free'), samples: ['alla breve', 'Senza misura'] },
])

const parsedQuickInput = computed<StructuredTimeSignature | null>(() => {
	const trimmed = quickQuery.value.trim()
	return trimmed ? parseTimeSignatureStructured(trimmed) : null
})

const quickApplyLabel = computed(() =>
	parsedQuickInput.value
		? t('sheetmusic', 'Apply: {sig}', { sig: formatTimeSignature(parsedQuickInput.value) }, { escape: false })
		: '',
)

watch(parsedQuickInput, (parsed) => {
	if (parsed) {
		previewSignature.value = parsed
	}
})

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

		<StructuredQuickInput
			v-model="quickQuery"
			:label="t('sheetmusic', 'Custom meter')"
			:placeholder="t('sheetmusic', 'e.g. 7/4, 3+2/8, 3/2 + 2/2')"
			:help-label="t('sheetmusic', 'Show meter examples')"
			:apply-label="quickApplyLabel"
			:examples="meterExamples"
			input-test-id="time-sig-quick-input"
			apply-test-id="time-sig-quick-apply"
			help-test-id="time-sig-help-btn"
			examples-test-id="time-sig-examples"
			example-prefix="time-sig-example"
			@apply="applyQuickInput" />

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

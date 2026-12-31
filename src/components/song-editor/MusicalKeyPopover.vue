<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { computed, ref, watch } from 'vue'
import type { MusicalKeyMode } from '../../types/song'
import {
	CHURCH_MODES,
	PRIMARY_MODES,
	formatKeyAccidentals,
	formatMusicalKey,
	getKeysForSignature,
	parseMusicalKey,
	useKeyNotation,
	type MusicalKeyNotation,
	type StructuredMusicalKey,
} from '../../utils/musical-key'
import MusicalKeyStaffSvg from './MusicalKeyStaffSvg.vue'

export type KeyPickerTarget = 'main' | 'add-secondary' | 'edit-secondary'

const props = withDefaults(defineProps<{
	target: KeyPickerTarget
	accidentals: number
	selectedKey?: StructuredMusicalKey | null
}>(), {
	selectedKey: null,
})

const emit = defineEmits<{
	'update:accidentals': [value: number]
	'select': [key: StructuredMusicalKey]
	'promote-main': []
}>()

const popoverTitle = computed(() => {
	if (props.target === 'add-secondary') return t('sheetmusic', 'Add secondary key')
	if (props.target === 'edit-secondary') return t('sheetmusic', 'Edit secondary key')
	return t('sheetmusic', 'Select key')
})

const { notation, setNotation } = useKeyNotation()

const SHARP_STEPS = [0, 1, 2, 3, 4, 5, 6, 7] as const
const FLAT_STEPS = [-1, -2, -3, -4, -5, -6, -7] as const

const NOTATION_OPTIONS: ReadonlyArray<{ id: MusicalKeyNotation, label: string }> = [
	{ id: 'english', label: 'B♭ / Fm' },
	{ id: 'english_full', label: 'B♭ major' },
	{ id: 'german', label: 'B-Dur / f-Moll' },
]

const quickQuery = ref(props.selectedKey?.customLabel || '')

watch(() => props.selectedKey, (next) => {
	quickQuery.value = next?.customLabel || ''
}, { immediate: true })

const signatureModes = computed(() => getKeysForSignature(props.accidentals, notation.value))
const primaryModeEntries = computed(() =>
	signatureModes.value.filter((entry) => (PRIMARY_MODES as readonly string[]).includes(entry.mode)),
)
const churchModeEntries = computed(() =>
	signatureModes.value.filter((entry) => (CHURCH_MODES as readonly string[]).includes(entry.mode)),
)

const parsedQuickInput = computed<StructuredMusicalKey | null>(() => {
	const trimmed = quickQuery.value.trim()
	return trimmed ? parseMusicalKey(trimmed) : null
})

watch(parsedQuickInput, (parsed) => {
	if (parsed && parsed.accidentals !== null) {
		emit('update:accidentals', parsed.accidentals)
	}
})

function selectSignatureMode(accidentals: number, mode: Exclude<MusicalKeyMode, ''>) {
	const parsed = parseMusicalKey({ accidentals, mode })
	if (parsed) emit('select', parsed)
}

function applyQuickInput() {
	if (parsedQuickInput.value) emit('select', parsedQuickInput.value)
}

function isModeSelected(accidentals: number, mode: Exclude<MusicalKeyMode, ''>): boolean {
	return Boolean(
		props.selectedKey
		&& props.selectedKey.accidentals === accidentals
		&& props.selectedKey.mode === mode,
	)
}
</script>

<template>
	<div :class="$style.panel" role="dialog" :aria-label="popoverTitle">
		<div :class="$style.header">
			<span :class="$style.title">
				{{ popoverTitle }}
			</span>
			<div :class="$style.notationToggle" role="group" :aria-label="t('sheetmusic', 'Key notation')">
				<button
					v-for="opt in NOTATION_OPTIONS"
					:key="opt.id"
					type="button"
					:class="[$style.notationBtn, notation === opt.id && $style.notationBtnActive]"
					:data-test="`key-notation-${opt.id}`"
					@click="setNotation(opt.id)">
					{{ opt.label }}
				</button>
			</div>
		</div>

		<div :class="$style.quickInputRow">
			<NcTextField
				v-model="quickQuery"
				:label="t('sheetmusic', 'Type key or custom label')"
				:placeholder="t('sheetmusic', 'e.g. F#m, 3b, D Dorian, B-Dur, Atonal')"
				data-test="key-picker-quick-input"
				@keyup.enter="applyQuickInput" />
			<button
				v-if="parsedQuickInput"
				type="button"
				:class="$style.quickApplyBtn"
				data-test="key-picker-quick-apply"
				@click="applyQuickInput">
				<span>
					{{ t('sheetmusic', 'Apply: {key}', { key: formatMusicalKey(parsedQuickInput, notation) }, { escape: false }) }}
				</span>
				<span v-if="parsedQuickInput.accidentals !== null" :class="$style.quickApplyAcc">
					{{ formatKeyAccidentals(parsedQuickInput.accidentals) }}
				</span>
			</button>
		</div>

		<div :class="$style.signatureSection">
			<MusicalKeyStaffSvg :accidentals="accidentals" />

			<div :class="$style.signatureRow" role="group" :aria-label="t('sheetmusic', 'Natural and sharp key signatures')">
				<button
					v-for="acc in SHARP_STEPS"
					:key="acc"
					type="button"
					:class="[$style.sigBtn, accidentals === acc && $style.sigBtnActive]"
					:data-test="`key-sig-${acc}`"
					@click="emit('update:accidentals', acc)">
					{{ acc === 0 ? '0♮' : `${acc}♯` }}
				</button>
			</div>

			<div :class="$style.signatureRow" role="group" :aria-label="t('sheetmusic', 'Flat key signatures')">
				<button
					v-for="acc in FLAT_STEPS"
					:key="acc"
					type="button"
					:class="[$style.sigBtn, accidentals === acc && $style.sigBtnActive]"
					:data-test="`key-sig-${acc}`"
					@click="emit('update:accidentals', acc)">
					{{ `${Math.abs(acc)}♭` }}
				</button>
			</div>
		</div>

		<div :class="$style.modesSection">
			<div :class="$style.primaryModesGrid">
				<button
					v-for="entry in primaryModeEntries"
					:key="entry.mode"
					type="button"
					:class="[$style.primaryModeBtn, isModeSelected(entry.accidentals, entry.mode) && $style.modeBtnActive]"
					:data-test="`key-mode-${entry.mode}`"
					@click="selectSignatureMode(entry.accidentals, entry.mode)">
					<span :class="$style.modeKeyLabel">{{ entry.label }}</span>
					<span :class="$style.modeNameSub">{{ entry.modeLabel }}</span>
				</button>
			</div>

			<div :class="$style.churchModesLabel">{{ t('sheetmusic', 'Modes') }}</div>
			<div :class="$style.churchModesGrid">
				<button
					v-for="entry in churchModeEntries"
					:key="entry.mode"
					type="button"
					:class="[$style.churchModeBtn, isModeSelected(entry.accidentals, entry.mode) && $style.modeBtnActive]"
					:data-test="`key-mode-${entry.mode}`"
					@click="selectSignatureMode(entry.accidentals, entry.mode)">
					{{ entry.label }}
				</button>
			</div>
		</div>

		<div v-if="target === 'edit-secondary'" :class="$style.popoverFooter">
			<button
				type="button"
				:class="$style.promoteMainBtn"
				data-test="key-picker-promote-main"
				@click="emit('promote-main')">
				{{ t('sheetmusic', 'Make main key') }}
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
	white-space: nowrap;
}

.notationToggle {
	display: inline-flex;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	overflow: hidden;
	flex-shrink: 0;
}

button[type='button'].notationBtn {
	min-width: 0;
	min-height: 26px;
	margin: 0;
	padding: 2px 7px;
	border: 0;
	border-right: 1px solid var(--color-border);
	border-radius: 0;
	background: var(--color-main-background);
	color: var(--color-text-maxcontrast);
	font-size: 0.72rem;
	font-weight: 600;
	white-space: nowrap;
	cursor: pointer;
}

button[type='button'].notationBtn:last-child {
	border-right: 0;
}

button[type='button'].notationBtn:hover {
	background-color: var(--color-background-hover);
	color: var(--color-main-text);
}

button[type='button'].notationBtnActive,
button[type='button'].notationBtnActive:hover,
button[type='button'].notationBtnActive:focus-visible {
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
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

.quickApplyAcc {
	font-size: 0.76rem;
}

.signatureSection {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 8px 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 8px);
	background-color: var(--color-background-dark);
}

.signatureRow {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(34px, 1fr));
	gap: 4px;
}

button[type='button'].sigBtn {
	min-width: 0;
	min-height: 30px;
	margin: 0;
	padding: 4px 2px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.78rem;
	font-weight: 600;
	white-space: nowrap;
	cursor: pointer;
	transition: background-color 0.12s ease, border-color 0.12s ease;
}

button[type='button'].sigBtn:hover {
	border-color: var(--color-primary-element);
	background-color: var(--color-background-hover);
}

button[type='button'].sigBtnActive,
button[type='button'].sigBtnActive:hover,
button[type='button'].sigBtnActive:focus-visible {
	background-color: var(--color-primary-element);
	border-color: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

.modesSection {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.primaryModesGrid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 8px;
}

button[type='button'].primaryModeBtn {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 2px;
	min-width: 0;
	min-height: 48px;
	margin: 0;
	padding: 8px 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 8px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
	transition: background-color 0.12s ease, border-color 0.12s ease;
}

button[type='button'].primaryModeBtn:hover {
	border-color: var(--color-primary-element);
	background-color: var(--color-background-hover);
}

.modeKeyLabel {
	font-size: 1rem;
	font-weight: 700;
}

.modeNameSub {
	font-size: 0.74rem;
	color: var(--color-text-maxcontrast);
}

.churchModesLabel {
	font-size: 0.74rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	text-transform: uppercase;
	letter-spacing: 0.04em;
}

.churchModesGrid {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

button[type='button'].churchModeBtn {
	min-width: 0;
	min-height: 30px;
	margin: 0;
	padding: 4px 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.8rem;
	font-weight: 500;
	cursor: pointer;
	transition: background-color 0.12s ease, border-color 0.12s ease;
}

button[type='button'].churchModeBtn:hover {
	border-color: var(--color-primary-element);
	background-color: var(--color-background-hover);
}

button[type='button'].modeBtnActive,
button[type='button'].modeBtnActive:hover,
button[type='button'].modeBtnActive:focus-visible {
	border-color: var(--color-primary-element);
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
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

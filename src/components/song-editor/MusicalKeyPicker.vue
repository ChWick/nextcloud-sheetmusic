<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import ChevronDownIcon from 'vue-material-design-icons/ChevronDown.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import MusicNoteIcon from 'vue-material-design-icons/MusicNote.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Key, MusicalKeyMode } from '../../types/song'
import {
	CHURCH_MODES,
	PRIMARY_MODES,
	formatKeyAccidentals,
	formatMusicalKey,
	getKeyStaffPositions,
	getKeysForSignature,
	keyIdentityString,
	parseMusicalKey,
	useKeyNotation,
	type MusicalKeyNotation,
	type StructuredMusicalKey,
} from '../../utils/musical-key'

export type KeySelectionItem = Partial<Key> & { name: string }

const props = withDefaults(defineProps<{
	modelValue: KeySelectionItem[]
	existingKeys?: Key[]
	label?: string
	disabled?: boolean
}>(), {
	existingKeys: () => [],
	label: '',
	disabled: false,
})

const emit = defineEmits<{
	'update:modelValue': [value: KeySelectionItem[]]
}>()

const { notation, setNotation } = useKeyNotation()

const SHARP_STEPS = [0, 1, 2, 3, 4, 5, 6, 7] as const
const FLAT_STEPS = [-1, -2, -3, -4, -5, -6, -7] as const

const NOTATION_OPTIONS: ReadonlyArray<{ id: MusicalKeyNotation, label: string }> = [
	{ id: 'english', label: 'B♭ / Fm' },
	{ id: 'english_full', label: 'B♭ major' },
	{ id: 'german', label: 'B-Dur / f-Moll' },
]

const rootRef = ref<HTMLElement | null>(null)
const controlRef = ref<HTMLElement | null>(null)
const popoverRef = ref<HTMLElement | null>(null)

const isOpen = ref(false)
const pickerTarget = ref<'main' | 'secondary'>('main')
const activeAccidentals = ref(0)
const quickQuery = ref('')
const popoverStyle = ref<{ top: string, left: string }>({ top: '0px', left: '0px' })

const mainKey = computed<KeySelectionItem | null>(() => props.modelValue[0] ?? null)
const secondaryKeys = computed<KeySelectionItem[]>(() => props.modelValue.slice(1))

const mainKeyParsed = computed(() => parseMusicalKey(mainKey.value))

const currentEditingParsed = computed(() =>
	pickerTarget.value === 'main' ? mainKeyParsed.value : null,
)

const signatureModes = computed(() => getKeysForSignature(activeAccidentals.value, notation.value))
const primaryModeEntries = computed(() =>
	signatureModes.value.filter((entry) => (PRIMARY_MODES as readonly string[]).includes(entry.mode)),
)
const churchModeEntries = computed(() =>
	signatureModes.value.filter((entry) => (CHURCH_MODES as readonly string[]).includes(entry.mode)),
)

const staffPositions = computed(() => getKeyStaffPositions(activeAccidentals.value))

const signatureDescription = computed(() => {
	const acc = activeAccidentals.value
	if (acc === 0) return t('sheetmusic', 'No sharps or flats')
	if (acc > 0) {
		return acc === 1
			? t('sheetmusic', '1 sharp')
			: t('sheetmusic', '{n} sharps', { n: String(acc) })
	}
	const count = Math.abs(acc)
	return count === 1
		? t('sheetmusic', '1 flat')
		: t('sheetmusic', '{n} flats', { n: String(count) })
})

const parsedQuickInput = computed<StructuredMusicalKey | null>(() => {
	const trimmed = quickQuery.value.trim()
	if (!trimmed) return null
	return parseMusicalKey(trimmed)
})

watch(parsedQuickInput, (parsed) => {
	if (parsed && parsed.accidentals !== null) {
		activeAccidentals.value = parsed.accidentals
	}
})

function buildKeySelectionItem(structured: StructuredMusicalKey): KeySelectionItem {
	const normLower = structured.canonicalName.toLocaleLowerCase()
	const matched = (props.existingKeys ?? []).find((k) => {
		const existingParsed = parseMusicalKey(k)
		if (existingParsed && structured.accidentals !== null && existingParsed.accidentals !== null) {
			return existingParsed.accidentals === structured.accidentals && existingParsed.mode === structured.mode
		}
		return k.name.trim().toLocaleLowerCase() === normLower
	})

	return {
		...(matched ? { id: matched.id } : {}),
		name: structured.canonicalName,
		accidentals: structured.accidentals,
		mode: structured.mode,
		customLabel: structured.customLabel,
	}
}

function positionPopover() {
	const anchor = controlRef.value
	if (!anchor || typeof window === 'undefined') return
	const rect = anchor.getBoundingClientRect()
	const popoverWidth = 370
	const popoverHeight = 380
	const margin = 8
	const fitsBelow = rect.bottom + margin + popoverHeight <= window.innerHeight
	const top = fitsBelow
		? rect.bottom + margin
		: Math.max(margin, rect.top - popoverHeight - margin)
	const left = Math.min(
		Math.max(margin, rect.left),
		Math.max(margin, window.innerWidth - popoverWidth - margin),
	)
	popoverStyle.value = {
		top: `${Math.round(top)}px`,
		left: `${Math.round(left)}px`,
	}
}

function openPicker(target: 'main' | 'secondary') {
	if (props.disabled) return
	pickerTarget.value = target
	quickQuery.value = ''
	if (target === 'main' && mainKeyParsed.value && mainKeyParsed.value.accidentals !== null) {
		activeAccidentals.value = mainKeyParsed.value.accidentals
	} else {
		activeAccidentals.value = 0
	}
	isOpen.value = true
	void nextTick(() => {
		positionPopover()
	})
}

function closePicker() {
	isOpen.value = false
	quickQuery.value = ''
}

function applyStructuredKey(structured: StructuredMusicalKey) {
	const nextItem = buildKeySelectionItem(structured)
	const nextIdentity = keyIdentityString(structured)

	if (pickerTarget.value === 'main') {
		const remainingSecondary = secondaryKeys.value.filter(
			(k) => keyIdentityString(k) !== nextIdentity,
		)
		emit('update:modelValue', [nextItem, ...remainingSecondary])
	} else {
		const existing = props.modelValue.filter(
			(k) => keyIdentityString(k) !== nextIdentity,
		)
		emit('update:modelValue', [...existing, nextItem])
	}
	closePicker()
}

function selectSignatureMode(accidentals: number, mode: Exclude<MusicalKeyMode, ''>) {
	const parsed = parseMusicalKey({ accidentals, mode })
	if (parsed) {
		applyStructuredKey(parsed)
	}
}

function applyQuickInput() {
	if (parsedQuickInput.value) {
		applyStructuredKey(parsedQuickInput.value)
	}
}

function clearMainKey() {
	if (props.disabled) return
	if (secondaryKeys.value.length > 0) {
		emit('update:modelValue', [...secondaryKeys.value])
	} else {
		emit('update:modelValue', [])
	}
}

function promoteSecondaryToMain(indexInSecondary: number) {
	if (props.disabled) return
	const target = secondaryKeys.value[indexInSecondary]
	if (!target) return
	const others = props.modelValue.filter((_, idx) => idx !== indexInSecondary + 1)
	emit('update:modelValue', [target, ...others])
}

function removeSecondaryKey(indexInSecondary: number) {
	if (props.disabled) return
	emit('update:modelValue', props.modelValue.filter((_, idx) => idx !== indexInSecondary + 1))
}

function isModeSelected(accidentals: number, mode: Exclude<MusicalKeyMode, ''>): boolean {
	const current = currentEditingParsed.value
	return Boolean(current && current.accidentals === accidentals && current.mode === mode)
}

function handleDocumentPointerDown(event: MouseEvent) {
	if (!isOpen.value) return
	const target = event.target as Node | null
	if (!target) return
	if (rootRef.value?.contains(target) || popoverRef.value?.contains(target)) {
		return
	}
	closePicker()
}

function handleDocumentKeydown(event: KeyboardEvent) {
	if (isOpen.value && event.key === 'Escape') {
		event.preventDefault()
		closePicker()
	}
}

function handleViewportChange() {
	if (isOpen.value) {
		positionPopover()
	}
}

onMounted(() => {
	document.addEventListener('mousedown', handleDocumentPointerDown)
	document.addEventListener('keydown', handleDocumentKeydown)
	window.addEventListener('resize', handleViewportChange)
	window.addEventListener('scroll', handleViewportChange, true)
})

onBeforeUnmount(() => {
	document.removeEventListener('mousedown', handleDocumentPointerDown)
	document.removeEventListener('keydown', handleDocumentKeydown)
	window.removeEventListener('resize', handleViewportChange)
	window.removeEventListener('scroll', handleViewportChange, true)
})
</script>

<template>
	<div ref="rootRef" :class="$style.keyPicker" data-test="musical-key-picker">
		<span v-if="label" :class="$style.fieldLabel">{{ label }}</span>

		<div :class="$style.mainRow">
			<div
				ref="controlRef"
				:class="[$style.controlBox, isOpen && $style.controlBoxOpen, disabled && $style.controlBoxDisabled]">
				<button
					type="button"
					:class="$style.mainTrigger"
					:disabled="disabled"
					:aria-expanded="isOpen && pickerTarget === 'main'"
					data-test="key-picker-trigger"
					@click="isOpen && pickerTarget === 'main' ? closePicker() : openPicker('main')">
					<MusicNoteIcon :size="18" :class="$style.controlIcon" />
					<template v-if="mainKey">
						<span :class="$style.mainKeyText" data-test="main-key-display">
							{{ formatMusicalKey(mainKey, notation) }}
						</span>
						<span
							v-if="mainKeyParsed && mainKeyParsed.accidentals !== null"
							:class="$style.accidentalPill"
							data-test="main-key-accidentals">
							{{ formatKeyAccidentals(mainKeyParsed.accidentals) }}
						</span>
					</template>
					<span v-else :class="$style.placeholder">
						{{ t('sheetmusic', 'Select key…') }}
					</span>
					<ChevronDownIcon :size="18" :class="$style.chevronIcon" />
				</button>

				<button
					v-if="mainKey && !disabled"
					type="button"
					:class="$style.clearBtn"
					:title="t('sheetmusic', 'Clear key')"
					:aria-label="t('sheetmusic', 'Clear key')"
					data-test="key-picker-clear"
					@click.stop="clearMainKey">
					<CloseIcon :size="16" />
				</button>
			</div>

			<NcButton
				v-if="mainKey && !disabled"
				type="button"
				variant="tertiary"
				:class="$style.addSecondaryBtn"
				:title="t('sheetmusic', 'Add secondary key (modulation / medley)')"
				:aria-label="t('sheetmusic', 'Add secondary key')"
				data-test="add-secondary-key-btn"
				@click="openPicker('secondary')">
				<template #icon>
					<PlusIcon :size="20" />
				</template>
			</NcButton>
		</div>

		<!-- Optional Secondary Keys -->
		<div
			v-if="secondaryKeys.length > 0"
			:class="$style.secondaryRow"
			data-test="secondary-keys-list">
			<span :class="$style.secondaryLabel">{{ t('sheetmusic', 'Secondary:') }}</span>
			<span
				v-for="(secKey, idx) in secondaryKeys"
				:key="`${keyIdentityString(secKey)}-${idx}`"
				:class="$style.secondaryChip"
				:data-test="`secondary-key-chip-${idx}`">
				<button
					type="button"
					:class="$style.secondaryPromoteBtn"
					:disabled="disabled"
					:title="t('sheetmusic', 'Make main key')"
					@click="promoteSecondaryToMain(idx)">
					<span>{{ formatMusicalKey(secKey, notation) }}</span>
					<span v-if="parseMusicalKey(secKey)?.accidentals !== null" :class="$style.secondaryAcc">
						{{ formatKeyAccidentals(parseMusicalKey(secKey)?.accidentals) }}
					</span>
				</button>
				<button
					v-if="!disabled"
					type="button"
					:class="$style.secondaryRemoveBtn"
					:title="t('sheetmusic', 'Remove secondary key')"
					:aria-label="t('sheetmusic', 'Remove secondary key')"
					:data-test="`remove-secondary-key-${idx}`"
					@click="removeSecondaryKey(idx)">
					<CloseIcon :size="14" />
				</button>
			</span>
		</div>

		<Teleport to="body">
			<div
				v-if="isOpen"
				ref="popoverRef"
				:class="$style.popover"
				:style="popoverStyle"
				role="dialog"
				:aria-label="pickerTarget === 'secondary' ? t('sheetmusic', 'Add secondary key') : t('sheetmusic', 'Select key')"
				data-test="key-picker-popover">
				<div :class="$style.popoverHeader">
					<span :class="$style.popoverTitle">
						{{ pickerTarget === 'secondary' ? t('sheetmusic', 'Add secondary key') : t('sheetmusic', 'Select key') }}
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

				<!-- Quick type / custom key search -->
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

				<!-- Mini SVG Treble Clef Key Signature + Accidental Selector -->
				<div :class="$style.signatureSection">
					<div :class="$style.staffPreviewRow">
						<svg
							viewBox="0 0 156 44"
							width="156"
							height="44"
							:class="$style.staffSvg"
							aria-hidden="true"
							data-test="key-signature-staff">
							<!-- 5 staff lines (F5 = y:10, D5 = y:16, B4 = y:22, G4 = y:28, E4 = y:34) -->
							<line v-for="lineIdx in 5" :key="lineIdx" x1="4" :y1="4 + lineIdx * 6" x2="152" :y2="4 + lineIdx * 6" :class="$style.staffLine" />
							<!-- Treble clef glyph -->
							<text x="8" y="34" :class="$style.clefGlyph">𝄞</text>
							<!-- Sharps or flats placed at exact treble-clef diatonic steps -->
							<text
								v-for="pos in staffPositions"
								:key="`${pos.symbol}-${pos.index}`"
								:x="34 + pos.index * 14"
								:y="14 + pos.step * 3"
								:class="$style.accidentalGlyph">
								{{ pos.symbol }}
							</text>
						</svg>
						<span :class="$style.signatureDesc" data-test="key-signature-desc">
							{{ signatureDescription }}
						</span>
					</div>

					<!-- 0 + Sharps row -->
					<div :class="$style.signatureRow" role="group" :aria-label="t('sheetmusic', 'Natural and sharp key signatures')">
						<button
							v-for="acc in SHARP_STEPS"
							:key="acc"
							type="button"
							:class="[$style.sigBtn, activeAccidentals === acc && $style.sigBtnActive]"
							:data-test="`key-sig-${acc}`"
							@click="activeAccidentals = acc">
							{{ acc === 0 ? '0♮' : `${acc}♯` }}
						</button>
					</div>

					<!-- Flats row -->
					<div :class="$style.signatureRow" role="group" :aria-label="t('sheetmusic', 'Flat key signatures')">
						<button
							v-for="acc in FLAT_STEPS"
							:key="acc"
							type="button"
							:class="[$style.sigBtn, activeAccidentals === acc && $style.sigBtnActive]"
							:data-test="`key-sig-${acc}`"
							@click="activeAccidentals = acc">
							{{ `${Math.abs(acc)}♭` }}
						</button>
					</div>
				</div>

				<!-- Primary Modes: Major & Minor -->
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

					<!-- Church Modes: Dorian, Phrygian, Lydian, Mixolydian, Locrian -->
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
			</div>
		</Teleport>
	</div>
</template>

<style module>
.keyPicker {
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 0;
}

.fieldLabel {
	font-size: 0.82rem;
	font-weight: 600;
	color: var(--color-main-text);
}

.mainRow {
	display: flex;
	align-items: center;
	gap: 4px;
	min-width: 0;
}

.controlBox {
	flex: 1 1 auto;
	min-width: 0;
	min-height: 44px;
	display: flex;
	align-items: center;
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-large, 10px);
	background-color: var(--color-main-background);
	transition: border-color 0.15s ease;
}

.controlBox:hover {
	border-color: var(--color-primary-element);
}

.controlBoxOpen {
	border-color: var(--color-primary-element);
}

.controlBoxDisabled {
	opacity: 0.6;
}

.mainTrigger {
	flex: 1 1 auto;
	min-width: 0;
	min-height: 42px;
	display: flex;
	align-items: center;
	gap: 8px;
	margin: 0;
	padding: 0 10px 0 12px;
	border: 0;
	background: transparent;
	color: var(--color-main-text);
	text-align: left;
	cursor: pointer;
}

.controlIcon {
	color: var(--color-text-maxcontrast);
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
}

.mainKeyText {
	font-size: 0.95rem;
	font-weight: 600;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.accidentalPill {
	display: inline-flex;
	align-items: center;
	padding: 1px 7px;
	border: 1px solid var(--color-primary-element);
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	font-size: 0.74rem;
	font-weight: 600;
	white-space: nowrap;
	flex-shrink: 0;
}

.placeholder {
	color: var(--color-text-maxcontrast);
	font-size: 0.9rem;
}

.chevronIcon {
	margin-inline-start: auto;
	color: var(--color-text-maxcontrast);
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
}

.clearBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 30px;
	height: 30px;
	margin: 0 6px 0 0;
	padding: 0;
	border: 0;
	border-radius: var(--border-radius-pill, 999px);
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
	flex-shrink: 0;
}

.clearBtn:hover {
	background-color: var(--color-background-hover);
	color: var(--color-main-text);
}

.addSecondaryBtn {
	flex-shrink: 0;
}

.secondaryRow {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
}

.secondaryLabel {
	font-size: 0.76rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.secondaryChip {
	display: inline-flex;
	align-items: center;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-background-dark);
	font-size: 0.8rem;
}

.secondaryPromoteBtn {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	margin: 0;
	padding: 3px 6px 3px 9px;
	border: 0;
	background: transparent;
	color: var(--color-main-text);
	font-size: inherit;
	font-weight: 500;
	cursor: pointer;
}

.secondaryPromoteBtn:hover {
	color: var(--color-primary-element);
}

.secondaryAcc {
	font-size: 0.72rem;
	color: var(--color-text-maxcontrast);
}

.secondaryRemoveBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 22px;
	height: 22px;
	margin: 0 3px 0 0;
	padding: 0;
	border: 0;
	border-radius: var(--border-radius-pill, 999px);
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
}

.secondaryRemoveBtn:hover {
	background-color: var(--color-background-hover);
	color: var(--color-main-text);
}

.popover {
	position: fixed;
	z-index: 100050;
	width: min(370px, calc(100vw - 16px));
	padding: 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 10px);
	background-color: var(--color-main-background);
	box-shadow: 0 8px 28px var(--color-box-shadow, rgba(0, 0, 0, 0.24));
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.popoverHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.popoverTitle {
	font-size: 0.85rem;
	font-weight: 700;
	color: var(--color-main-text);
}

.notationToggle {
	display: inline-flex;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	overflow: hidden;
}

.notationBtn {
	margin: 0;
	padding: 3px 7px;
	border: 0;
	border-right: 1px solid var(--color-border);
	background: var(--color-main-background);
	color: var(--color-text-maxcontrast);
	font-size: 0.72rem;
	font-weight: 600;
	cursor: pointer;
}

.notationBtn:last-child {
	border-right: 0;
}

.notationBtnActive {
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

.quickApplyBtn {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	width: 100%;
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

.staffPreviewRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
}

.staffSvg {
	flex-shrink: 0;
}

.staffLine {
	stroke: var(--color-text-maxcontrast);
	stroke-width: 1;
	opacity: 0.55;
}

.clefGlyph {
	font-size: 32px;
	fill: var(--color-main-text);
}

.accidentalGlyph {
	font-size: 15px;
	font-weight: 700;
	fill: var(--color-main-text);
}

.signatureDesc {
	font-size: 0.8rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	text-align: right;
}

.signatureRow {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(36px, 1fr));
	gap: 4px;
}

.sigBtn {
	margin: 0;
	padding: 5px 2px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.78rem;
	font-weight: 600;
	cursor: pointer;
	transition: background-color 0.12s ease, border-color 0.12s ease;
}

.sigBtn:hover {
	border-color: var(--color-primary-element);
	background-color: var(--color-background-hover);
}

.sigBtnActive {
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

.primaryModeBtn {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 2px;
	margin: 0;
	padding: 8px 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 8px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
	transition: background-color 0.12s ease, border-color 0.12s ease;
}

.primaryModeBtn:hover {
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

.churchModeBtn {
	margin: 0;
	padding: 5px 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.8rem;
	font-weight: 500;
	cursor: pointer;
	transition: background-color 0.12s ease, border-color 0.12s ease;
}

.churchModeBtn:hover {
	border-color: var(--color-primary-element);
	background-color: var(--color-background-hover);
}

.modeBtnActive {
	border-color: var(--color-primary-element);
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
}
</style>

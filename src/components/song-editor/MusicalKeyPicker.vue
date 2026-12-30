<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import ChevronDownIcon from 'vue-material-design-icons/ChevronDown.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import MusicNoteIcon from 'vue-material-design-icons/MusicNote.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import { computed, ref } from 'vue'
import type { Key } from '../../types/song'
import {
	formatKeyAccidentals,
	formatMusicalKey,
	keyIdentityString,
	parseMusicalKey,
	useKeyNotation,
	type StructuredMusicalKey,
} from '../../utils/musical-key'
import ViewportPopover from '../ViewportPopover.vue'
import MusicalKeyPopover, { type KeyPickerTarget } from './MusicalKeyPopover.vue'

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

const { notation } = useKeyNotation()

const isOpen = ref(false)
const pickerTarget = ref<KeyPickerTarget>('main')
const editingSecondaryIndex = ref<number | null>(null)
const activeAccidentals = ref(0)

const mainKey = computed<KeySelectionItem | null>(() => props.modelValue[0] ?? null)
const secondaryKeys = computed<KeySelectionItem[]>(() => props.modelValue.slice(1))
const mainKeyParsed = computed(() => parseMusicalKey(mainKey.value))
const currentEditingParsed = computed(() => {
	if (pickerTarget.value === 'main') return mainKeyParsed.value
	if (pickerTarget.value === 'edit-secondary' && editingSecondaryIndex.value !== null) {
		return parseMusicalKey(secondaryKeys.value[editingSecondaryIndex.value] ?? null)
	}
	return null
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

function openPicker(target: KeyPickerTarget, secondaryIdx: number | null = null) {
	if (props.disabled) return
	pickerTarget.value = target
	editingSecondaryIndex.value = target === 'edit-secondary' ? secondaryIdx : null
	const parsed = target === 'main'
		? mainKeyParsed.value
		: (target === 'edit-secondary' && secondaryIdx !== null
			? parseMusicalKey(secondaryKeys.value[secondaryIdx] ?? null)
			: null)
	activeAccidentals.value = parsed?.accidentals !== null && parsed?.accidentals !== undefined
		? parsed.accidentals
		: 0
	isOpen.value = true
}

function applyStructuredKey(structured: StructuredMusicalKey) {
	const nextItem = buildKeySelectionItem(structured)
	const nextIdentity = keyIdentityString(structured)

	if (pickerTarget.value === 'main') {
		const remainingSecondary = secondaryKeys.value.filter(
			(k) => keyIdentityString(k) !== nextIdentity,
		)
		emit('update:modelValue', [nextItem, ...remainingSecondary])
	} else if (pickerTarget.value === 'edit-secondary' && editingSecondaryIndex.value !== null) {
		const targetPos = editingSecondaryIndex.value + 1
		const replaced = props.modelValue.map((k, idx) => (idx === targetPos ? nextItem : k))
		const seen = new Set<string>()
		const deduped = replaced.filter((k) => {
			const id = keyIdentityString(k)
			if (seen.has(id)) return false
			seen.add(id)
			return true
		})
		emit('update:modelValue', deduped)
	} else {
		const existing = props.modelValue.filter(
			(k) => keyIdentityString(k) !== nextIdentity,
		)
		emit('update:modelValue', [...existing, nextItem])
	}
	isOpen.value = false
	editingSecondaryIndex.value = null
}

function clearMainKey() {
	if (props.disabled) return
	emit('update:modelValue', secondaryKeys.value.length > 0 ? [...secondaryKeys.value] : [])
}

function promoteEditingSecondaryToMain() {
	if (props.disabled || editingSecondaryIndex.value === null) return
	const target = secondaryKeys.value[editingSecondaryIndex.value]
	if (!target) return
	const others = props.modelValue.filter((_, idx) => idx !== editingSecondaryIndex.value! + 1)
	emit('update:modelValue', [target, ...others])
	isOpen.value = false
	editingSecondaryIndex.value = null
}

function removeSecondaryKey(indexInSecondary: number) {
	if (props.disabled) return
	emit('update:modelValue', props.modelValue.filter((_, idx) => idx !== indexInSecondary + 1))
}
</script>

<template>
	<div :class="$style.keyPicker" data-test="musical-key-picker">
		<span v-if="label" :class="$style.fieldLabel">{{ label }}</span>

		<ViewportPopover
			v-model:open="isOpen"
			:class="$style.popoverHost"
			pane-test-id="key-picker-popover"
			:pane-class="$style.popoverPane"
			:margin="8"
			:gap="6"
			teleport>
			<template #trigger>
				<div :class="$style.triggerStack">
					<div :class="$style.mainRow">
						<div :class="[$style.controlBox, isOpen && $style.controlBoxOpen, disabled && $style.controlBoxDisabled]">
							<button
								type="button"
								:class="$style.mainTrigger"
								:disabled="disabled"
								:aria-expanded="isOpen && pickerTarget === 'main'"
								data-test="key-picker-trigger"
								@click.stop="isOpen && pickerTarget === 'main' ? (isOpen = false) : openPicker('main')">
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
							@click.stop="openPicker('add-secondary')">
							<template #icon>
								<PlusIcon :size="20" />
							</template>
						</NcButton>
					</div>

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
								:class="$style.secondaryEditBtn"
								:disabled="disabled"
								:title="t('sheetmusic', 'Edit secondary key')"
								:data-test="`edit-secondary-key-${idx}`"
								@click.stop="openPicker('edit-secondary', idx)">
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
								@click.stop="removeSecondaryKey(idx)">
								<CloseIcon :size="14" />
							</button>
						</span>
					</div>
				</div>
			</template>

			<MusicalKeyPopover
				v-model:accidentals="activeAccidentals"
				:target="pickerTarget"
				:selected-key="currentEditingParsed"
				@select="applyStructuredKey"
				@promote-main="promoteEditingSecondaryToMain" />
		</ViewportPopover>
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

.popoverHost {
	display: flex;
	width: 100%;
	min-width: 0;
}

.popoverPane {
	width: min(370px, calc(100vw - 16px));
	padding: 12px;
}

.triggerStack {
	display: flex;
	flex-direction: column;
	gap: 6px;
	width: 100%;
	min-width: 0;
}

.mainRow {
	display: flex;
	align-items: center;
	gap: 4px;
	width: 100%;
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

.controlBox:hover,
.controlBoxOpen {
	border-color: var(--color-primary-element);
}

.controlBoxDisabled {
	opacity: 0.6;
}

button[type='button'].mainTrigger {
	flex: 1 1 auto;
	min-width: 0;
	min-height: 42px;
	display: flex;
	align-items: center;
	gap: 8px;
	margin: 0;
	padding: 0 10px 0 12px;
	border: 0;
	border-radius: var(--border-radius-large, 10px);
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

button[type='button'].clearBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 0;
	min-height: 0;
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

button[type='button'].clearBtn:hover {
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

button[type='button'].secondaryEditBtn {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	min-width: 0;
	min-height: 26px;
	margin: 0;
	padding: 3px 6px 3px 9px;
	border: 0;
	background: transparent;
	color: var(--color-main-text);
	font-size: inherit;
	font-weight: 500;
	cursor: pointer;
}

button[type='button'].secondaryEditBtn:hover {
	color: var(--color-primary-element);
}

.secondaryAcc {
	font-size: 0.72rem;
	color: var(--color-text-maxcontrast);
}

button[type='button'].secondaryRemoveBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 0;
	min-height: 0;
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

button[type='button'].secondaryRemoveBtn:hover {
	background-color: var(--color-background-hover);
	color: var(--color-main-text);
}
</style>

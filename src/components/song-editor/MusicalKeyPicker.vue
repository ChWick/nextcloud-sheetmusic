<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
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
import MusicalKeyPopover from './MusicalKeyPopover.vue'
import StructuredAttributePickerShell, {
	type SecondaryChipEntry,
	type StructuredPickerTarget,
} from './StructuredAttributePickerShell.vue'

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
const pickerTarget = ref<StructuredPickerTarget>('main')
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

const secondaryChipItems = computed<SecondaryChipEntry[]>(() =>
	secondaryKeys.value.map((secKey, idx) => {
		const parsed = parseMusicalKey(secKey)
		return {
			key: `${keyIdentityString(secKey)}-${idx}`,
			label: formatMusicalKey(secKey, notation.value),
			badge: parsed && parsed.accidentals !== null ? formatKeyAccidentals(parsed.accidentals) : '',
		}
	}),
)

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

function openPicker(target: StructuredPickerTarget, secondaryIdx: number | null = null) {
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
		emit('update:modelValue', replaced.filter((k) => {
			const id = keyIdentityString(k)
			if (seen.has(id)) return false
			seen.add(id)
			return true
		}))
	} else {
		const existing = props.modelValue.filter((k) => keyIdentityString(k) !== nextIdentity)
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
	<StructuredAttributePickerShell
		v-model:open="isOpen"
		:has-main="Boolean(mainKey)"
		:secondary-items="secondaryChipItems"
		:is-main-expanded="isOpen && pickerTarget === 'main'"
		:disabled="disabled"
		:aria-label="label || t('sheetmusic', 'Key')"
		:placeholder="t('sheetmusic', 'Select key…')"
		:clear-title="t('sheetmusic', 'Clear key')"
		:add-secondary-title="t('sheetmusic', 'Add secondary key (modulation / medley)')"
		:edit-secondary-title="t('sheetmusic', 'Edit secondary key')"
		:remove-secondary-title="t('sheetmusic', 'Remove secondary key')"
		root-test-id="musical-key-picker"
		trigger-test-id="key-picker-trigger"
		clear-test-id="key-picker-clear"
		add-secondary-test-id="add-secondary-key-btn"
		secondary-list-test-id="secondary-keys-list"
		secondary-chip-prefix="secondary-key-chip"
		edit-secondary-prefix="edit-secondary-key"
		remove-secondary-prefix="remove-secondary-key"
		popover-test-id="key-picker-popover"
		@toggle-main="isOpen && pickerTarget === 'main' ? (isOpen = false) : openPicker('main')"
		@clear-main="clearMainKey"
		@open-add-secondary="openPicker('add-secondary')"
		@open-edit-secondary="openPicker('edit-secondary', $event)"
		@remove-secondary="removeSecondaryKey">
		<template #mainDisplay>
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

		<template #popover>
			<MusicalKeyPopover
				v-model:accidentals="activeAccidentals"
				:target="pickerTarget"
				:selected-key="currentEditingParsed"
				@select="applyStructuredKey"
				@promote-main="promoteEditingSecondaryToMain" />
		</template>
	</StructuredAttributePickerShell>
</template>

<style module>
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
</style>

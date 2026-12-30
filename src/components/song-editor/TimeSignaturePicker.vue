<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import { computed, ref } from 'vue'
import type { Signature } from '../../types/song'
import {
	formatTimeSignature,
	formatTimeSignatureBadge,
	parseTimeSignatureStructured,
	timeSignatureIdentityString,
	type StructuredTimeSignature,
} from '../../utils/time-signature'
import StructuredAttributePickerShell, {
	type SecondaryChipEntry,
	type StructuredPickerTarget,
} from './StructuredAttributePickerShell.vue'
import TimeSignaturePopover from './TimeSignaturePopover.vue'

export type TimeSignatureSelectionItem = Partial<Signature> & { name: string }

const props = withDefaults(defineProps<{
	modelValue: TimeSignatureSelectionItem[]
	existingSignatures?: Signature[]
	label?: string
	disabled?: boolean
}>(), {
	existingSignatures: () => [],
	label: '',
	disabled: false,
})

const emit = defineEmits<{
	'update:modelValue': [value: TimeSignatureSelectionItem[]]
}>()

const isOpen = ref(false)
const pickerTarget = ref<StructuredPickerTarget>('main')
const editingSecondaryIndex = ref<number | null>(null)

const mainSig = computed<TimeSignatureSelectionItem | null>(() => props.modelValue[0] ?? null)
const secondarySigs = computed<TimeSignatureSelectionItem[]>(() => props.modelValue.slice(1))
const mainSigParsed = computed(() => parseTimeSignatureStructured(mainSig.value))
const mainSigBadge = computed(() => formatTimeSignatureBadge(mainSigParsed.value))

const currentEditingParsed = computed(() => {
	if (pickerTarget.value === 'main') return mainSigParsed.value
	if (pickerTarget.value === 'edit-secondary' && editingSecondaryIndex.value !== null) {
		return parseTimeSignatureStructured(secondarySigs.value[editingSecondaryIndex.value] ?? null)
	}
	return null
})

const secondaryChipItems = computed<SecondaryChipEntry[]>(() =>
	secondarySigs.value.map((secSig, idx) => ({
		key: `${timeSignatureIdentityString(secSig)}-${idx}`,
		label: formatTimeSignature(secSig),
		badge: formatTimeSignatureBadge(secSig),
	})),
)

function buildSignatureSelectionItem(structured: StructuredTimeSignature): TimeSignatureSelectionItem {
	const targetId = timeSignatureIdentityString(structured)
	const matched = (props.existingSignatures ?? []).find(
		(s) => timeSignatureIdentityString(s) === targetId,
	)

	return {
		...(matched ? { id: matched.id } : {}),
		name: structured.canonicalName,
		numerator: structured.numerator,
		denominator: structured.denominator,
		symbol: structured.symbol,
		customLabel: structured.customLabel,
	}
}

function openPicker(target: StructuredPickerTarget, secondaryIdx: number | null = null) {
	if (props.disabled) return
	pickerTarget.value = target
	editingSecondaryIndex.value = target === 'edit-secondary' ? secondaryIdx : null
	isOpen.value = true
}

function applyStructuredSignature(structured: StructuredTimeSignature) {
	const nextItem = buildSignatureSelectionItem(structured)
	const nextIdentity = timeSignatureIdentityString(structured)

	if (pickerTarget.value === 'main') {
		const remainingSecondary = secondarySigs.value.filter(
			(s) => timeSignatureIdentityString(s) !== nextIdentity,
		)
		emit('update:modelValue', [nextItem, ...remainingSecondary])
	} else if (pickerTarget.value === 'edit-secondary' && editingSecondaryIndex.value !== null) {
		const targetPos = editingSecondaryIndex.value + 1
		const replaced = props.modelValue.map((s, idx) => (idx === targetPos ? nextItem : s))
		const seen = new Set<string>()
		emit('update:modelValue', replaced.filter((s) => {
			const id = timeSignatureIdentityString(s)
			if (seen.has(id)) return false
			seen.add(id)
			return true
		}))
	} else {
		const existing = props.modelValue.filter((s) => timeSignatureIdentityString(s) !== nextIdentity)
		emit('update:modelValue', [...existing, nextItem])
	}
	isOpen.value = false
	editingSecondaryIndex.value = null
}

function clearMainSignature() {
	if (props.disabled) return
	emit('update:modelValue', secondarySigs.value.length > 0 ? [...secondarySigs.value] : [])
}

function promoteEditingSecondaryToMain() {
	if (props.disabled || editingSecondaryIndex.value === null) return
	const target = secondarySigs.value[editingSecondaryIndex.value]
	if (!target) return
	const others = props.modelValue.filter((_, idx) => idx !== editingSecondaryIndex.value! + 1)
	emit('update:modelValue', [target, ...others])
	isOpen.value = false
	editingSecondaryIndex.value = null
}

function removeSecondarySignature(indexInSecondary: number) {
	if (props.disabled) return
	emit('update:modelValue', props.modelValue.filter((_, idx) => idx !== indexInSecondary + 1))
}
</script>

<template>
	<StructuredAttributePickerShell
		v-model:open="isOpen"
		:has-main="Boolean(mainSig)"
		:secondary-items="secondaryChipItems"
		:is-main-expanded="isOpen && pickerTarget === 'main'"
		:disabled="disabled"
		:aria-label="label || t('sheetmusic', 'Time signature')"
		:placeholder="t('sheetmusic', 'Select time signature…')"
		:clear-title="t('sheetmusic', 'Clear time signature')"
		:add-secondary-title="t('sheetmusic', 'Add secondary time signature (meter change / medley)')"
		:edit-secondary-title="t('sheetmusic', 'Edit secondary time signature')"
		:remove-secondary-title="t('sheetmusic', 'Remove secondary time signature')"
		root-test-id="time-signature-picker"
		trigger-test-id="time-sig-picker-trigger"
		clear-test-id="time-sig-picker-clear"
		add-secondary-test-id="add-secondary-time-sig-btn"
		secondary-list-test-id="secondary-time-sigs-list"
		secondary-chip-prefix="secondary-time-sig-chip"
		edit-secondary-prefix="edit-secondary-time-sig"
		remove-secondary-prefix="remove-secondary-time-sig"
		popover-test-id="time-sig-picker-popover"
		@toggle-main="isOpen && pickerTarget === 'main' ? (isOpen = false) : openPicker('main')"
		@clear-main="clearMainSignature"
		@open-add-secondary="openPicker('add-secondary')"
		@open-edit-secondary="openPicker('edit-secondary', $event)"
		@remove-secondary="removeSecondarySignature">
		<template #mainDisplay>
			<span :class="$style.mainSigText" data-test="main-time-sig-display">
				{{ formatTimeSignature(mainSig) }}
			</span>
			<span
				v-if="mainSigBadge"
				:class="$style.meterPill"
				data-test="main-time-sig-badge">
				{{ mainSigBadge }}
			</span>
		</template>

		<template #popover>
			<TimeSignaturePopover
				:target="pickerTarget"
				:selected-signature="currentEditingParsed"
				@select="applyStructuredSignature"
				@promote-main="promoteEditingSecondaryToMain" />
		</template>
	</StructuredAttributePickerShell>
</template>

<style module>
.mainSigText {
	font-size: 0.95rem;
	font-weight: 600;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.meterPill {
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

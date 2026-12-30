<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import ChevronDownIcon from 'vue-material-design-icons/ChevronDown.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import ViewportPopover from '../ViewportPopover.vue'

export type StructuredPickerTarget = 'main' | 'add-secondary' | 'edit-secondary'

export interface SecondaryChipEntry {
	key: string
	label: string
	badge?: string
}

withDefaults(defineProps<{
	open: boolean
	hasMain: boolean
	secondaryItems: ReadonlyArray<SecondaryChipEntry>
	isMainExpanded?: boolean
	disabled?: boolean
	ariaLabel: string
	placeholder: string
	clearTitle: string
	addSecondaryTitle: string
	editSecondaryTitle: string
	removeSecondaryTitle: string
	rootTestId: string
	triggerTestId: string
	clearTestId: string
	addSecondaryTestId: string
	secondaryListTestId: string
	secondaryChipPrefix: string
	editSecondaryPrefix: string
	removeSecondaryPrefix: string
	popoverTestId: string
}>(), {
	isMainExpanded: false,
	disabled: false,
})

const emit = defineEmits<{
	'update:open': [value: boolean]
	'toggle-main': []
	'clear-main': []
	'open-add-secondary': []
	'open-edit-secondary': [index: number]
	'remove-secondary': [index: number]
}>()
</script>

<template>
	<div :class="$style.picker" :data-test="rootTestId">
		<ViewportPopover
			:open="open"
			:class="$style.popoverHost"
			:pane-test-id="popoverTestId"
			:pane-class="$style.popoverPane"
			:margin="8"
			:gap="6"
			teleport
			@update:open="emit('update:open', $event)">
			<template #trigger>
				<div :class="$style.triggerStack">
					<div :class="$style.mainRow">
						<div :class="[$style.controlBox, open && $style.controlBoxOpen, disabled && $style.controlBoxDisabled]">
							<button
								type="button"
								:class="$style.mainTrigger"
								:disabled="disabled"
								:aria-label="ariaLabel"
								:aria-expanded="isMainExpanded"
								:data-test="triggerTestId"
								@click.stop="emit('toggle-main')">
								<slot v-if="hasMain" name="mainDisplay" />
								<span v-else :class="$style.placeholder">
									{{ placeholder }}
								</span>
								<ChevronDownIcon :size="18" :class="$style.chevronIcon" />
							</button>

							<button
								v-if="hasMain && !disabled"
								type="button"
								:class="$style.clearBtn"
								:title="clearTitle"
								:aria-label="clearTitle"
								:data-test="clearTestId"
								@click.stop="emit('clear-main')">
								<CloseIcon :size="16" />
							</button>
						</div>

						<NcButton
							v-if="hasMain && !disabled"
							type="button"
							variant="tertiary"
							:class="$style.addSecondaryBtn"
							:title="addSecondaryTitle"
							:aria-label="addSecondaryTitle"
							:data-test="addSecondaryTestId"
							@click.stop="emit('open-add-secondary')">
							<template #icon>
								<PlusIcon :size="20" />
							</template>
						</NcButton>
					</div>

					<div
						v-if="secondaryItems.length > 0"
						:class="$style.secondaryRow"
						:data-test="secondaryListTestId">
						<span :class="$style.secondaryLabel">{{ t('sheetmusic', 'Secondary:') }}</span>
						<span
							v-for="(item, idx) in secondaryItems"
							:key="item.key"
							:class="$style.secondaryChip"
							:data-test="`${secondaryChipPrefix}-${idx}`">
							<button
								type="button"
								:class="$style.secondaryEditBtn"
								:disabled="disabled"
								:title="editSecondaryTitle"
								:data-test="`${editSecondaryPrefix}-${idx}`"
								@click.stop="emit('open-edit-secondary', idx)">
								<span>{{ item.label }}</span>
								<span v-if="item.badge" :class="$style.secondaryBadge">
									{{ item.badge }}
								</span>
							</button>
							<button
								v-if="!disabled"
								type="button"
								:class="$style.secondaryRemoveBtn"
								:title="removeSecondaryTitle"
								:aria-label="removeSecondaryTitle"
								:data-test="`${removeSecondaryPrefix}-${idx}`"
								@click.stop="emit('remove-secondary', idx)">
								<CloseIcon :size="14" />
							</button>
						</span>
					</div>
				</div>
			</template>

			<slot name="popover" />
		</ViewportPopover>
	</div>
</template>

<style module>
.picker {
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 0;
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

.secondaryBadge {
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

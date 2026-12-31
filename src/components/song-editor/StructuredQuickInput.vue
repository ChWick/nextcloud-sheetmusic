<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import NcButton from '@nextcloud/vue/components/NcButton'
import NcPopover from '@nextcloud/vue/components/NcPopover'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { ref } from 'vue'
import HelpCircleOutlineIcon from 'vue-material-design-icons/HelpCircleOutline.vue'

export interface QuickInputExampleGroup {
	category: string
	samples: ReadonlyArray<string>
}

withDefaults(defineProps<{
	modelValue: string
	label: string
	placeholder: string
	helpLabel: string
	applyLabel?: string
	applyBadge?: string
	examples: ReadonlyArray<QuickInputExampleGroup>
	inputTestId: string
	applyTestId: string
	helpTestId: string
	examplesTestId: string
	examplePrefix: string
}>(), {
	applyLabel: '',
	applyBadge: '',
})

const emit = defineEmits<{
	'update:modelValue': [value: string]
	'apply': []
}>()

const showExamples = ref(false)

function pickExample(sample: string) {
	emit('update:modelValue', sample)
	showExamples.value = false
}
</script>

<template>
	<div :class="$style.customInputBlock">
		<div :class="$style.inputWithHelp">
			<NcTextField
				:model-value="modelValue"
				:class="$style.customTextField"
				:label="label"
				:placeholder="placeholder"
				:data-test="inputTestId"
				@update:model-value="emit('update:modelValue', String($event ?? ''))"
				@keyup.enter="emit('apply')" />
			<NcPopover
				v-model:shown="showExamples"
				:triggers="['click']"
				:popover-base-class="$style.examplesPopover"
				placement="top-end"
				no-focus-trap>
				<template #trigger>
					<NcButton
						type="button"
						variant="tertiary"
						:class="$style.helpBtn"
						:aria-label="helpLabel"
						:title="helpLabel"
						:data-test="helpTestId">
						<template #icon>
							<HelpCircleOutlineIcon :size="20" />
						</template>
					</NcButton>
				</template>

				<div
					:class="$style.examplesBox"
					:data-test="examplesTestId"
					@click.stop>
					<div :class="$style.examplesTitle">{{ helpLabel }}</div>
					<div
						v-for="group in examples"
						:key="group.category"
						:class="$style.exampleRow">
						<span :class="$style.exampleCategory">{{ group.category }}</span>
						<div :class="$style.examplePills">
							<button
								v-for="sample in group.samples"
								:key="sample"
								type="button"
								:class="$style.examplePill"
								:data-test="`${examplePrefix}-${sample}`"
								@click.stop="pickExample(sample)">
								{{ sample }}
							</button>
						</div>
					</div>
				</div>
			</NcPopover>
		</div>

		<button
			v-if="applyLabel"
			type="button"
			:class="$style.quickApplyBtn"
			:data-test="applyTestId"
			@click="emit('apply')">
			<span>{{ applyLabel }}</span>
			<span v-if="applyBadge" :class="$style.quickApplyBadge">{{ applyBadge }}</span>
		</button>
	</div>
</template>

<style module>
.customInputBlock {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.inputWithHelp {
	display: flex;
	align-items: center;
	gap: 4px;
}

.customTextField {
	flex: 1 1 auto;
	min-width: 0;
}

.inputWithHelp :deep(.input-field),
.inputWithHelp :deep(.input-field__main-wrapper) {
	width: 100%;
	margin: 0;
}

.helpBtn {
	flex-shrink: 0;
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

.quickApplyBadge {
	font-size: 0.76rem;
}

.examplesPopover {
	/* Render above ViewportPopover (100050) and SongInspectorDrawer (100025) */
	z-index: 100100 !important;
}

.examplesBox {
	display: flex;
	flex-direction: column;
	gap: 6px;
	width: min(320px, calc(100vw - 24px));
	padding: 10px 12px;
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-element, 8px);
	background-color: var(--color-main-background);
}

.examplesTitle {
	font-size: 0.78rem;
	font-weight: 700;
	color: var(--color-main-text);
	padding-bottom: 4px;
	border-bottom: 1px solid var(--color-border);
}

.exampleRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.exampleCategory {
	font-size: 0.74rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
}

.examplePills {
	display: flex;
	flex-wrap: wrap;
	justify-content: flex-end;
	gap: 4px;
}

button[type='button'].examplePill {
	min-width: 0;
	min-height: 24px;
	margin: 0;
	padding: 2px 7px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-background-dark);
	color: var(--color-main-text);
	font-size: 0.74rem;
	font-weight: 600;
	cursor: pointer;
}

button[type='button'].examplePill:hover {
	border-color: var(--color-primary-element);
	background-color: var(--color-background-hover);
}
</style>

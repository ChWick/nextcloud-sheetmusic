<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import type { SongScalarFieldDef } from '../songs/song-view-columns'
import { formatScalarInputValue, parseScalarInputValue } from '../songs/song-view-columns'

const props = withDefaults(defineProps<{
	field: SongScalarFieldDef
	placeholder?: string
	duplicateHint?: string
}>(), {
	placeholder: '',
	duplicateHint: '',
})

const emit = defineEmits<{
	'clear-duplicate': []
}>()

const modelValue = defineModel<string | number | null>({ required: true })

function onUpdate(raw: string | number) {
	modelValue.value = parseScalarInputValue(props.field, raw)
}
</script>

<template>
	<div :class="$style.scalarGroup">
		<NcTextField
			:id="field.editorInputId"
			:model-value="formatScalarInputValue(field, modelValue)"
			:type="field.type"
			:placeholder="placeholder || field.placeholder()"
			:label="field.inputLabel()"
			@update:model-value="onUpdate" />
		<div
			v-if="duplicateHint"
			:class="$style.duplicateHintRow"
			:data-test="`scalar-duplicate-hint-${field.key}`">
			<span :class="$style.duplicateHint">{{ duplicateHint }}</span>
			<button
				type="button"
				:class="$style.clearDuplicateBtn"
				:data-test="`clear-duplicate-${field.key}`"
				@click="emit('clear-duplicate')">
				{{ t('sheetmusic', 'Clear duplicate') }}
			</button>
		</div>
	</div>
</template>

<style module>
.scalarGroup {
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 0;
}

.scalarGroup :deep(.input-field),
.scalarGroup :deep(.input-field__main-wrapper) {
	min-width: 0;
	max-width: 100%;
	width: 100%;
	margin: 0;
}

.duplicateHintRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 6px 10px;
}

.duplicateHint {
	font-size: 0.78rem;
	color: var(--color-warning-text, var(--color-text-maxcontrast));
}

.clearDuplicateBtn {
	padding: 2px 8px;
	margin: 0;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.75rem;
	font-weight: 600;
	cursor: pointer;
}

.clearDuplicateBtn:hover {
	background-color: var(--color-background-hover);
	border-color: var(--color-primary-element);
}
</style>

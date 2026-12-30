<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import NcSelect from '@nextcloud/vue/components/NcSelect'

export interface EntitySelectFieldConfig {
	options: any[]
	createOption?: (val: string) => any
	inputLabel: string
	label: string
	placeholder: string
}

defineProps<{
	modelValue: any[]
	field: EntitySelectFieldConfig
}>()

const emit = defineEmits<{
	'update:modelValue': [value: any[]]
}>()
</script>

<template>
	<NcSelect
		:model-value="modelValue"
		:options="field.options"
		:multiple="true"
		:taggable="true"
		:create-option="field.createOption"
		:close-on-select="false"
		:input-label="field.inputLabel"
		:label="field.label"
		:track-by="field.label"
		:placeholder="field.placeholder"
		@update:model-value="emit('update:modelValue', $event ?? [])" />
</template>

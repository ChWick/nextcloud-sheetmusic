<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import type { Voice } from '../../types/song'

defineProps<{
	voices: Voice[]
	modelValue: number | null
}>()

const emit = defineEmits<{
	'update:modelValue': [voiceId: number | null]
}>()

function onChange(event: Event) {
	const raw = (event.target as HTMLSelectElement).value
	emit('update:modelValue', raw ? Number(raw) : null)
}
</script>

<template>
	<label v-if="voices.length > 0" :class="$style.voicePill">
		<span :class="$style.voicePillLabel">{{ t('sheetmusic', 'My Voice:') }}</span>
		<select
			:value="modelValue ?? ''"
			:class="$style.voicePillSelect"
			:aria-label="t('sheetmusic', 'Select my voice')"
			data-test="my-voice-selector"
			@change="onChange">
			<option value="">{{ t('sheetmusic', 'All / Full Score') }}</option>
			<option v-for="v in voices" :key="v.id" :value="v.id">{{ v.name }}</option>
		</select>
	</label>
</template>

<style module>
.voicePill {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 2px 8px;
	border: 1px solid var(--color-border);
	border-radius: 999px;
	background: var(--color-background-hover);
	font-size: 0.82rem;
}

.voicePillLabel {
	color: var(--color-text-maxcontrast);
	font-weight: 600;
}

.voicePillSelect {
	border: none;
	background: transparent;
	color: var(--color-main-text);
	font-size: 0.82rem;
	padding: 2px 4px;
	cursor: pointer;
}
</style>

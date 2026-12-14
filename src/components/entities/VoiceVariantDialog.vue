<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import type { Voice } from '../../types/song'
import type { VoiceClef, VoiceRole } from '../../utils/voice-variant'

const props = defineProps<{
	open: boolean
	voice: Voice | null
	isSaving?: boolean
}>()

const emit = defineEmits<{
	close: []
	save: [payload: { clef: VoiceClef; transposition: string; role: VoiceRole }]
}>()

const CLEF_OPTIONS: Array<{ id: VoiceClef; label: string }> = [
	{ id: '', label: t('sheetmusic', 'Not specified') },
	{ id: 'G', label: t('sheetmusic', 'Treble (G clef)') },
	{ id: 'F', label: t('sheetmusic', 'Bass (F clef)') },
	{ id: 'C', label: t('sheetmusic', 'Alto / Tenor (C clef)') },
]

const ROLE_OPTIONS: Array<{ id: VoiceRole; label: string }> = [
	{ id: '', label: t('sheetmusic', 'Standard part') },
	{ id: 'part', label: t('sheetmusic', 'Instrument / Vocal Part') },
	{ id: 'full_score', label: t('sheetmusic', 'Conductor Full Score') },
	{ id: 'condensed_score', label: t('sheetmusic', 'Condensed / Piano Score') },
	{ id: 'vocal_score', label: t('sheetmusic', 'Vocal / Piano Score') },
	{ id: 'lead_sheet', label: t('sheetmusic', 'Lead Sheet') },
]

const selectedClef = ref(CLEF_OPTIONS[0])
const transposition = ref('')
const selectedRole = ref(ROLE_OPTIONS[0])

watch(
	() => [props.open, props.voice] as const,
	([isOpen, voice]) => {
		if (!isOpen || !voice) return
		selectedClef.value = CLEF_OPTIONS.find((o) => o.id === (voice.clef ?? '')) ?? CLEF_OPTIONS[0]
		transposition.value = voice.transposition ?? ''
		selectedRole.value = ROLE_OPTIONS.find((o) => o.id === (voice.role ?? '')) ?? ROLE_OPTIONS[0]
	},
	{ immediate: true },
)

function handleSave() {
	emit('save', {
		clef: selectedClef.value?.id ?? '',
		transposition: transposition.value.trim(),
		role: selectedRole.value?.id ?? '',
	})
}
</script>

<template>
	<NcDialog
		v-if="open && voice"
		:name="t('sheetmusic', 'Part Variant — {name}', { name: voice.name })"
		size="small"
		data-test="voice-variant-dialog"
		@closing="emit('close')">
		<div :class="$style.body">
			<div :class="$style.field">
				<span :class="$style.label">{{ t('sheetmusic', 'Score Role') }}</span>
				<NcSelect
					v-model="selectedRole"
					:options="ROLE_OPTIONS"
					label="label"
					:clearable="false"
					data-test="voice-variant-role-select" />
			</div>
			<NcTextField
				v-model="transposition"
				:label="t('sheetmusic', 'Transposition / Key (e.g. C, Bb, Eb, F)')"
				:placeholder="t('sheetmusic', 'e.g. Bb')"
				data-test="voice-variant-transposition-input" />
			<div :class="$style.field">
				<span :class="$style.label">{{ t('sheetmusic', 'Clef') }}</span>
				<NcSelect
					v-model="selectedClef"
					:options="CLEF_OPTIONS"
					label="label"
					:clearable="false"
					data-test="voice-variant-clef-select" />
			</div>
		</div>

		<template #actions>
			<NcButton variant="tertiary" :disabled="isSaving" @click="emit('close')">
				{{ t('sheetmusic', 'Cancel') }}
			</NcButton>
			<NcButton
				variant="primary"
				:disabled="isSaving"
				data-test="voice-variant-save-btn"
				@click="handleSave">
				{{ t('sheetmusic', 'Save') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style module>
.body {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 8px 4px;
}

.field {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.label {
	font-size: 0.82rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}
</style>

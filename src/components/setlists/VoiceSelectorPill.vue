<script setup lang="ts">
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import AccountVoiceIcon from 'vue-material-design-icons/AccountVoice.vue'
import type { Voice } from '../../types/song'

const props = defineProps<{
	voices: Voice[]
	modelValue: number | null
}>()

const emit = defineEmits<{
	'update:modelValue': [voiceId: number | null]
}>()

const activeVoiceLabel = computed(() => {
	const match = props.voices.find((v) => v.id === props.modelValue)
	return match
		? `${t('sheetmusic', 'My Voice:')} ${match.name}`
		: `${t('sheetmusic', 'My Voice:')} ${t('sheetmusic', 'All / Full Score')}`
})
</script>

<template>
	<NcActions
		v-if="voices.length > 0"
		:force-name="true"
		:primary="false"
		:menu-name="activeVoiceLabel"
		:aria-label="t('sheetmusic', 'Select my voice')"
		data-test="my-voice-selector">
		<template #icon>
			<AccountVoiceIcon :size="18" />
		</template>
		<NcActionButton
			:close-after-click="true"
			data-test="my-voice-option-all"
			@click="emit('update:modelValue', null)">
			{{ t('sheetmusic', 'All / Full Score') }}
		</NcActionButton>
		<NcActionButton
			v-for="v in voices"
			:key="v.id"
			:close-after-click="true"
			:data-test="`my-voice-option-${v.id}`"
			@click="emit('update:modelValue', v.id)">
			{{ v.name }}
		</NcActionButton>
	</NcActions>
</template>

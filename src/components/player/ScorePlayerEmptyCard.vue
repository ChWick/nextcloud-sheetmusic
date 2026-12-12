<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'

defineProps<{
	songTitle: string
	keyLabel?: string | null
	tempo?: number | null
	signatureName?: string | null
}>()
</script>

<template>
	<div :class="$style.stageCard" data-test="player-empty-score-card">
		<h2 :class="$style.stageCardTitle">{{ songTitle }}</h2>
		<div :class="$style.stageCardPills">
			<span v-if="keyLabel" :class="$style.stageCardPill">{{ t('sheetmusic', 'Key: {key}', { key: keyLabel }) }}</span>
			<span v-if="tempo" :class="$style.stageCardPill">{{ tempo }} BPM</span>
			<span v-if="signatureName" :class="$style.stageCardPill">{{ signatureName }}</span>
		</div>
		<p :class="$style.stageCardEmptyHint">
			{{ t('sheetmusic', 'No visual score file attached to this song.') }}
		</p>
	</div>
</template>

<style module>
.stageCard {
	margin: auto;
	max-width: min(640px, calc(100vw - 32px));
	padding: 28px 32px;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14px;
	text-align: center;
	border: 1px solid var(--color-border);
	border-radius: 16px;
	background: var(--color-background-hover);
}

.stageCardTitle {
	margin: 0;
	font-size: 1.5rem;
	font-weight: 700;
}

.stageCardPills {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 8px;
}

.stageCardPill {
	padding: 3px 10px;
	border-radius: 999px;
	background: var(--color-main-background);
	border: 1px solid var(--color-border);
	font-size: 0.85rem;
	font-weight: 600;
}

.stageCardEmptyHint {
	margin: 0;
	color: var(--color-text-maxcontrast);
}
</style>

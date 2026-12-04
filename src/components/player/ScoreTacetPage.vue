<script setup lang="ts">
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'

const props = withDefaults(defineProps<{
	songTitle: string
	voiceName: string
	scoreColorMode?: string
	scoreSepia?: number
	scoreBrightness?: number
}>(), {
	scoreColorMode: 'normal',
	scoreSepia: 0,
	scoreBrightness: 100,
})

const emit = defineEmits<{
	showFallback: []
}>()

const pageThemeClass = computed(() => {
	if (props.scoreColorMode === 'dark' || props.scoreColorMode === 'invert' || props.scoreColorMode === 'night') {
		return 'dark'
	}
	if (props.scoreColorMode === 'sepia' || (props.scoreSepia ?? 0) >= 20) {
		return 'sepia'
	}
	return 'light'
})

const pageStyle = computed(() => {
	const brightness = Math.max(40, Math.min(130, props.scoreBrightness ?? 100))
	return brightness !== 100 ? { filter: `brightness(${brightness}%)` } : undefined
})
</script>

<template>
	<div :class="$style.tacetWrapper" data-test="player-tacet-page">
		<div
			:class="[
				$style.tacetSheet,
				pageThemeClass === 'dark' && $style.themeDark,
				pageThemeClass === 'sepia' && $style.themeSepia,
				pageThemeClass === 'light' && $style.themeLight,
			]"
			:style="pageStyle">
			<div :class="$style.sheetHeader">
				<span :class="$style.voiceLabel">{{ voiceName }}</span>
				<h2 :class="$style.songTitle">{{ songTitle }}</h2>
			</div>

			<div :class="$style.tacetCenter">
				<div :class="$style.tacetWord">TACET</div>
				<p :class="$style.tacetSubtitle">
					{{ t('sheetmusic', '{voice} is tacet in this piece.', { voice: voiceName }, { escape: false }) }}
				</p>
			</div>

			<div :class="$style.sheetFooter" @click.stop>
				<NcButton
					variant="tertiary"
					size="small"
					data-test="tacet-show-fallback-btn"
					@click.stop="emit('showFallback')">
					{{ t('sheetmusic', 'View another part') }}
				</NcButton>
			</div>
		</div>
	</div>
</template>

<style module>
.tacetWrapper {
	width: 100%;
	height: 100%;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 24px;
	box-sizing: border-box;
}

.tacetSheet {
	width: min(680px, 100%);
	aspect-ratio: 210 / 297;
	max-height: 100%;
	display: flex;
	flex-direction: column;
	justify-content: space-between;
	padding: 40px 36px 28px;
	border-radius: 4px;
	box-shadow: 0 8px 32px rgba(0, 0, 0, 0.28);
	box-sizing: border-box;
	text-align: center;
}

.themeLight {
	background-color: #ffffff;
	color: #1a1a1a;
	border: 1px solid #d9d9d9;
}

.themeSepia {
	background-color: #f4ead5;
	color: #3a2d1b;
	border: 1px solid #d9c7a3;
}

.themeDark {
	background-color: #181818;
	color: #eaeaea;
	border: 1px solid #333333;
}

.sheetHeader {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
}

.voiceLabel {
	font-size: 0.9rem;
	font-weight: 700;
	letter-spacing: 0.08em;
	text-transform: uppercase;
	opacity: 0.72;
}

.songTitle {
	margin: 0;
	font-size: 1.5rem;
	font-weight: 600;
	font-family: Georgia, 'Times New Roman', serif;
	color: inherit;
}

.tacetCenter {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14px;
	margin: auto 0;
}

.tacetWord {
	font-family: Georgia, 'Times New Roman', serif;
	font-size: clamp(2.4rem, 6vw, 4rem);
	font-weight: 700;
	letter-spacing: 0.24em;
	padding-left: 0.24em;
	color: inherit;
}

.tacetSubtitle {
	margin: 0;
	font-size: 1rem;
	opacity: 0.78;
}

.sheetFooter {
	display: flex;
	justify-content: center;
}
</style>

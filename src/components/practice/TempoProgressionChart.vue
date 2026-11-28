<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import type { TempoProgressPoint } from '../../utils/practice-tracker'

const props = withDefaults(defineProps<{
	points: TempoProgressPoint[]
	targetBpm?: number | null
	compact?: boolean
}>(), {
	targetBpm: null,
	compact: false,
})

const CHART_W = 240
const CHART_H = computed(() => (props.compact ? 64 : 84))
const PAD_X = 12
const PAD_Y = 10

const validTarget = computed(() =>
	typeof props.targetBpm === 'number' && Number.isFinite(props.targetBpm) && props.targetBpm >= 20 && props.targetBpm <= 320
		? Math.round(props.targetBpm)
		: null,
)

const bounds = computed(() => {
	const bpms = props.points.map((p) => p.tempoBpm)
	if (validTarget.value !== null) {
		bpms.push(validTarget.value)
	}
	const rawMin = Math.min(...bpms)
	const rawMax = Math.max(...bpms)
	const pad = Math.max(5, Math.round((rawMax - rawMin) * 0.15))
	return {
		min: Math.max(20, rawMin - pad),
		max: Math.min(340, rawMax + pad),
	}
})

function mapY(bpm: number): number {
	const { min, max } = bounds.value
	const span = Math.max(1, max - min)
	const innerH = CHART_H.value - PAD_Y * 2
	return Math.round((PAD_Y + innerH * (1 - (bpm - min) / span)) * 10) / 10
}

const plottedPoints = computed(() => {
	const count = props.points.length
	const innerW = CHART_W - PAD_X * 2
	return props.points.map((p, idx) => {
		const x = count === 1
			? CHART_W / 2
			: Math.round((PAD_X + (innerW * idx) / (count - 1)) * 10) / 10
		return {
			...p,
			x,
			y: mapY(p.tempoBpm),
		}
	})
})

const polylinePoints = computed(() =>
	plottedPoints.value.map((p) => `${p.x},${p.y}`).join(' '),
)

const targetY = computed(() =>
	validTarget.value !== null ? mapY(validTarget.value) : null,
)

const firstBpm = computed(() => props.points[0]?.tempoBpm ?? 0)
const latestBpm = computed(() => props.points[props.points.length - 1]?.tempoBpm ?? 0)
const bestBpm = computed(() => Math.max(...props.points.map((p) => p.tempoBpm)))
const deltaBpm = computed(() => latestBpm.value - firstBpm.value)

const deltaLabel = computed(() => {
	if (props.points.length < 2) return ''
	if (deltaBpm.value > 0) return `+${deltaBpm.value} BPM`
	if (deltaBpm.value < 0) return `${deltaBpm.value} BPM`
	return '0 BPM'
})
</script>

<template>
	<div
		v-if="points.length > 0"
		:class="[$style.wrap, compact && $style.compact]"
		data-test="tempo-progression-chart">
		<div :class="$style.header">
			<span :class="$style.summary" data-test="tempo-progression-summary">
				<strong v-if="points.length > 1">{{ firstBpm }} → {{ latestBpm }} BPM</strong>
				<strong v-else>{{ latestBpm }} BPM</strong>
				<span v-if="bestBpm > latestBpm" :class="$style.meta">
					· {{ t('sheetmusic', 'Peak {bpm}', { bpm: bestBpm }) }}
				</span>
				<span v-if="validTarget" :class="$style.meta">
					· {{ t('sheetmusic', 'Target {bpm}', { bpm: validTarget }) }}
				</span>
			</span>
			<span
				v-if="deltaLabel"
				:class="[
					$style.delta,
					deltaBpm > 0 && $style.deltaUp,
					deltaBpm < 0 && $style.deltaDown,
				]"
				data-test="tempo-progression-delta">
				{{ deltaLabel }}
			</span>
		</div>

		<svg
			:viewBox="`0 0 ${CHART_W} ${CHART_H}`"
			:class="$style.svg"
			role="img"
			:aria-label="t('sheetmusic', 'Tempo progression from {first} to {latest} BPM', { first: firstBpm, latest: latestBpm })">
			<line
				v-if="targetY !== null"
				:x1="PAD_X"
				:x2="CHART_W - PAD_X"
				:y1="targetY"
				:y2="targetY"
				:class="$style.targetLine"
				data-test="tempo-target-line" />

			<polyline
				v-if="plottedPoints.length > 1"
				:points="polylinePoints"
				:class="$style.line"
				data-test="tempo-progression-line" />

			<circle
				v-for="pt in plottedPoints"
				:key="pt.sessionId"
				:cx="pt.x"
				:cy="pt.y"
				:r="compact ? 3 : 3.5"
				:class="$style.dot"
				data-test="tempo-progression-dot">
				<title>{{ pt.tempoBpm }} BPM · {{ pt.label }}</title>
			</circle>
		</svg>
	</div>
</template>

<style module>
.wrap {
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 8px 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	background: var(--color-background-hover);
}

.compact {
	padding: 6px 8px;
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	font-size: 0.78rem;
}

.summary {
	color: var(--color-main-text);
	font-variant-numeric: tabular-nums;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.meta {
	color: var(--color-text-maxcontrast);
	font-weight: 400;
}

.delta {
	font-size: 0.72rem;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	padding: 1px 6px;
	border-radius: var(--border-radius-pill);
	background: var(--color-background-dark);
	color: var(--color-main-text);
	flex-shrink: 0;
}

.deltaUp {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
}

.deltaDown {
	background: var(--color-background-dark);
	color: var(--color-text-maxcontrast);
}

.svg {
	width: 100%;
	height: 84px;
	max-height: 84px;
	display: block;
	overflow: visible;
}

.compact .svg {
	height: 64px;
	max-height: 64px;
}

.targetLine {
	stroke: var(--color-text-maxcontrast);
	stroke-width: 1;
	stroke-dasharray: 3 3;
	opacity: 0.65;
}

.line {
	fill: none;
	stroke: var(--color-primary-element);
	stroke-width: 2;
	stroke-linecap: round;
	stroke-linejoin: round;
}

.dot {
	fill: var(--color-primary-element);
	stroke: var(--color-main-background);
	stroke-width: 1.5;
}
</style>

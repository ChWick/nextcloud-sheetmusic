<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import { computed } from 'vue'
import { getKeyStaffPositions } from '../../utils/musical-key'

const props = defineProps<{
	accidentals: number
}>()

const staffPositions = computed(() => getKeyStaffPositions(props.accidentals))

const description = computed(() => {
	const acc = props.accidentals
	if (acc === 0) return t('sheetmusic', 'No sharps or flats')
	if (acc > 0) {
		return acc === 1
			? t('sheetmusic', '1 sharp')
			: t('sheetmusic', '{n} sharps', { n: String(acc) })
	}
	const count = Math.abs(acc)
	return count === 1
		? t('sheetmusic', '1 flat')
		: t('sheetmusic', '{n} flats', { n: String(count) })
})
</script>

<template>
	<div :class="$style.staffPreviewRow">
		<svg
			viewBox="0 0 156 44"
			width="156"
			height="44"
			:class="$style.staffSvg"
			aria-hidden="true"
			data-test="key-signature-staff">
			<line
				v-for="lineIdx in 5"
				:key="lineIdx"
				x1="4"
				:y1="4 + lineIdx * 6"
				x2="152"
				:y2="4 + lineIdx * 6"
				:class="$style.staffLine" />
			<text x="8" y="34" :class="$style.clefGlyph">𝄞</text>
			<text
				v-for="pos in staffPositions"
				:key="`${pos.symbol}-${pos.index}`"
				:x="34 + pos.index * 14"
				:y="14 + pos.step * 3"
				:class="$style.accidentalGlyph">
				{{ pos.symbol }}
			</text>
		</svg>
		<span :class="$style.signatureDesc" data-test="key-signature-desc">
			{{ description }}
		</span>
	</div>
</template>

<style module>
.staffPreviewRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
}

.staffSvg {
	flex-shrink: 0;
}

.staffLine {
	stroke: var(--color-text-maxcontrast);
	stroke-width: 1;
	opacity: 0.55;
}

.clefGlyph {
	font-size: 32px;
	fill: var(--color-main-text);
}

.accidentalGlyph {
	font-size: 15px;
	font-weight: 700;
	fill: var(--color-main-text);
}

.signatureDesc {
	font-size: 0.8rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	text-align: right;
}
</style>

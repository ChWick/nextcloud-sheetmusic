<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { translate as t } from '@nextcloud/l10n'
import { computed } from 'vue'
import { getKeyStaffPositions } from '../../utils/musical-key'
import {
	FLAT_PATH,
	SHARP_PATH,
	STAFF_FONT_UNITS_PER_SPACE,
	TREBLE_CLEF_PATH,
} from './musical-staff-glyphs'

const props = defineProps<{
	accidentals: number
}>()

const STAFF_TOP_Y = 14
const STAFF_SPACE = 6
const GLYPH_SCALE = STAFF_SPACE / STAFF_FONT_UNITS_PER_SPACE
const G4_LINE_Y = STAFF_TOP_Y + STAFF_SPACE * 3 // 2nd line from bottom (y = 32)
const STAFF_LINE_YS = [0, 1, 2, 3, 4].map((i) => STAFF_TOP_Y + i * STAFF_SPACE)
const CLEF_TRANSFORM = `translate(8 ${G4_LINE_Y}) scale(${GLYPH_SCALE.toFixed(5)})`

const staffGlyphs = computed(() =>
	getKeyStaffPositions(props.accidentals).map((pos) => {
		const isSharp = pos.symbol === '♯'
		const x = 30 + pos.index * (isSharp ? 10 : 8.5)
		const y = STAFF_TOP_Y + pos.step * (STAFF_SPACE / 2)
		return {
			key: `${pos.symbol}-${pos.index}`,
			d: isSharp ? SHARP_PATH : FLAT_PATH,
			transform: `translate(${x} ${y}) scale(${GLYPH_SCALE.toFixed(5)})`,
		}
	}),
)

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
			viewBox="0 0 156 50"
			width="156"
			height="50"
			:class="$style.staffSvg"
			aria-hidden="true"
			data-test="key-signature-staff">
			<line
				v-for="y in STAFF_LINE_YS"
				:key="y"
				x1="4"
				:y1="y"
				x2="152"
				:y2="y"
				:class="$style.staffLine" />
			<path
				:d="TREBLE_CLEF_PATH"
				:transform="CLEF_TRANSFORM"
				:class="$style.clefPath"
				data-test="key-signature-clef" />
			<path
				v-for="glyph in staffGlyphs"
				:key="glyph.key"
				:d="glyph.d"
				:transform="glyph.transform"
				:class="$style.accidentalPath"
				data-test="key-signature-accidental" />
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

.clefPath,
.accidentalPath {
	fill: var(--color-main-text);
}

.signatureDesc {
	font-size: 0.8rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	text-align: right;
}
</style>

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

// Vector paths from Material Design Icons (24×24 viewBox) so clef & accidentals render crisply without OS music fonts.
const TREBLE_CLEF_PATH = 'M13 11V7.5L15.2 5.29C16 4.5 16.15 3.24 15.59 2.26C15.14 1.47 14.32 1 13.45 1C13.24 1 13 1.03 12.81 1.09C11.73 1.38 11 2.38 11 3.5V6.74L7.86 9.91C6.2 11.6 5.7 14.13 6.61 16.34C7.38 18.24 9.06 19.55 11 19.89V20.5C11 20.76 10.77 21 10.5 21H9V23H10.5C11.85 23 13 21.89 13 20.5V20C15.03 20 17.16 18.08 17.16 15.25C17.16 12.95 15.24 11 13 11M13 3.5C13 3.27 13.11 3.09 13.32 3.03C13.54 2.97 13.77 3.06 13.88 3.26C14 3.46 13.96 3.71 13.8 3.87L13 4.73V3.5M11 11.5C10.03 12.14 9.3 13.24 9.04 14.26L11 14.78V17.83C9.87 17.53 8.9 16.71 8.43 15.57C7.84 14.11 8.16 12.45 9.26 11.33L11 9.5V11.5M13 18V12.94C14.17 12.94 15.18 14.04 15.18 15.25C15.18 17 13.91 18 13 18Z'
const SHARP_PATH = 'M17 9.5V7.5L15 8.1V5.5H13V8.7L11 9.3V6.5H9V9.9L7 10.5V12.5L9 11.9V13.9L7 14.5V16.5L9 15.9V18.5H11V15.3L13 14.7V17.5H15V14.1L17 13.5V11.5L15 12.1V10.1L17 9.5M13 12.7L11 13.3V11.3L13 10.7V12.7Z'
const FLAT_PATH = 'M8.5 19C13.36 16.26 15.5 13.91 15.5 12C15.5 10.59 14.79 9 12.5 9C11.8 9 11.11 9.28 10.5 9.67V5H8.5M10.5 15.38V12.26C11.12 11.59 11.95 11 12.5 11C13.09 11 13.5 11.07 13.5 12C13.5 12.15 13.4 13.3 10.5 15.38Z'

const staffGlyphs = computed(() =>
	getKeyStaffPositions(props.accidentals).map((pos) => {
		const isSharp = pos.symbol === '♯'
		const cx = 36 + pos.index * 13
		const cy = 10 + pos.step * 3
		return {
			key: `${pos.symbol}-${pos.index}`,
			d: isSharp ? SHARP_PATH : FLAT_PATH,
			transform: isSharp
				? `translate(${cx} ${cy}) scale(1.15) translate(-12 -12)`
				: `translate(${cx} ${cy}) scale(1.18) translate(-11.5 -13.2)`,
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
			<path
				:d="TREBLE_CLEF_PATH"
				transform="translate(-2 -0.2) scale(1.82)"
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

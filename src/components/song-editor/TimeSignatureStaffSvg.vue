<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed } from 'vue'
import {
	describeTimeSignature,
	type StructuredTimeSignature,
} from '../../utils/time-signature'
import {
	STAFF_FONT_UNITS_PER_SPACE,
	TIME_SIG_COMMON_GLYPH,
	TIME_SIG_CUT_GLYPH,
	TIME_SIG_DIGITS,
	TREBLE_CLEF_PATH,
} from './musical-staff-glyphs'

const props = defineProps<{
	signature: StructuredTimeSignature | null
}>()

const STAFF_TOP_Y = 14
const STAFF_SPACE = 6
const GLYPH_SCALE = STAFF_SPACE / STAFF_FONT_UNITS_PER_SPACE
const G4_LINE_Y = STAFF_TOP_Y + STAFF_SPACE * 3 // y = 32
const MIDDLE_LINE_Y = STAFF_TOP_Y + STAFF_SPACE * 2 // y = 26
const BOTTOM_LINE_Y = STAFF_TOP_Y + STAFF_SPACE * 4 // y = 38
const STAFF_LINE_YS = [0, 1, 2, 3, 4].map((i) => STAFF_TOP_Y + i * STAFF_SPACE)
const CLEF_TRANSFORM = `translate(8 ${G4_LINE_Y}) scale(${GLYPH_SCALE.toFixed(5)})`
const SIG_CENTER_X = 46

interface PositionedGlyph {
	key: string
	d: string
	transform: string
}

function layoutDigitString(digits: string, baselineY: number): PositionedGlyph[] {
	const glyphs = digits.split('').map((ch) => TIME_SIG_DIGITS[ch]).filter(Boolean)
	if (glyphs.length === 0) return []
	const totalUnits = glyphs.reduce((sum, g) => sum + g.w, 0)
	const totalPx = totalUnits * GLYPH_SCALE
	let cursorX = SIG_CENTER_X - totalPx / 2
	return glyphs.map((g, idx) => {
		const transform = `translate(${cursorX.toFixed(2)} ${baselineY}) scale(${GLYPH_SCALE.toFixed(5)})`
		cursorX += g.w * GLYPH_SCALE
		return { key: `${digits}-${baselineY}-${idx}`, d: g.d, transform }
	})
}

const timeSigGlyphs = computed<PositionedGlyph[]>(() => {
	const sig = props.signature
	if (!sig) return []
	if (sig.symbol === 'common') {
		const x = SIG_CENTER_X - (TIME_SIG_COMMON_GLYPH.w * GLYPH_SCALE) / 2
		return [{
			key: 'common',
			d: TIME_SIG_COMMON_GLYPH.d,
			transform: `translate(${x.toFixed(2)} ${MIDDLE_LINE_Y}) scale(${GLYPH_SCALE.toFixed(5)})`,
		}]
	}
	if (sig.symbol === 'cut') {
		const x = SIG_CENTER_X - (TIME_SIG_CUT_GLYPH.w * GLYPH_SCALE) / 2
		return [{
			key: 'cut',
			d: TIME_SIG_CUT_GLYPH.d,
			transform: `translate(${x.toFixed(2)} ${MIDDLE_LINE_Y}) scale(${GLYPH_SCALE.toFixed(5)})`,
		}]
	}
	if (sig.numerator !== null && sig.denominator !== null && !sig.customLabel) {
		return [
			...layoutDigitString(String(sig.numerator), MIDDLE_LINE_Y),
			...layoutDigitString(String(sig.denominator), BOTTOM_LINE_Y),
		]
	}
	return []
})

const customStaffText = computed(() => {
	const sig = props.signature
	if (!sig || timeSigGlyphs.value.length > 0) return ''
	return sig.canonicalName
})

const description = computed(() => describeTimeSignature(props.signature))
</script>

<template>
	<div :class="$style.staffPreviewRow">
		<svg
			viewBox="0 0 156 50"
			width="156"
			height="50"
			:class="$style.staffSvg"
			aria-hidden="true"
			data-test="time-signature-staff">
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
				data-test="time-signature-clef" />
			<path
				v-for="glyph in timeSigGlyphs"
				:key="glyph.key"
				:d="glyph.d"
				:transform="glyph.transform"
				:class="$style.sigPath"
				data-test="time-signature-glyph" />
			<text
				v-if="customStaffText"
				x="34"
				y="30"
				:class="$style.customText"
				data-test="time-signature-custom-text">
				{{ customStaffText }}
			</text>
		</svg>
		<span :class="$style.signatureDesc" data-test="time-signature-desc">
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
.sigPath {
	fill: var(--color-main-text);
}

.customText {
	font-size: 13px;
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

<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed } from 'vue'
import {
	describeTimeSignature,
	getTimeSignatureDisplayGroups,
	type StructuredTimeSignature,
} from '../../utils/time-signature'
import {
	STAFF_FONT_UNITS_PER_SPACE,
	TIME_SIG_COMMON_GLYPH,
	TIME_SIG_CUT_GLYPH,
	TIME_SIG_DIGITS,
	TIME_SIG_PLUS_GLYPH,
	TREBLE_CLEF_PATH,
	type EngravedGlyph,
} from './musical-staff-glyphs'

const props = defineProps<{
	signature: StructuredTimeSignature | null
}>()

const STAFF_TOP_Y = 14
const STAFF_SPACE = 6
const GLYPH_SCALE = STAFF_SPACE / STAFF_FONT_UNITS_PER_SPACE
const G4_LINE_Y = STAFF_TOP_Y + STAFF_SPACE * 3 // y = 32
const TOP_BAND_CENTER_Y = STAFF_TOP_Y + STAFF_SPACE // y = 20 (center of top two staff spaces)
const MIDDLE_LINE_Y = STAFF_TOP_Y + STAFF_SPACE * 2 // y = 26
const BOTTOM_BAND_CENTER_Y = STAFF_TOP_Y + STAFF_SPACE * 3 // y = 32 (center of bottom two staff spaces)
const DIGIT_VISUAL_CENTER_UNITS = 346
const STAFF_LINE_YS = [0, 1, 2, 3, 4].map((i) => STAFF_TOP_Y + i * STAFF_SPACE)
const CLEF_TRANSFORM = `translate(8 ${G4_LINE_Y}) scale(${GLYPH_SCALE.toFixed(5)})`
const SIG_START_X = 32
const GROUP_GAP_PX = 2.5

interface PositionedGlyph {
	key: string
	d: string
	transform: string
}

function tokenizeRowGlyphs(parts: string[]): EngravedGlyph[] {
	const glyphs: EngravedGlyph[] = []
	parts.forEach((part, partIdx) => {
		if (partIdx > 0) glyphs.push(TIME_SIG_PLUS_GLYPH)
		for (const ch of part) {
			const g = TIME_SIG_DIGITS[ch]
			if (g) glyphs.push(g)
		}
	})
	return glyphs
}

function rowWidthPx(glyphs: EngravedGlyph[], scale = GLYPH_SCALE): number {
	return glyphs.reduce((sum, g) => sum + g.w, 0) * scale
}

function placeGlyphRow(
	glyphs: EngravedGlyph[],
	centerX: number,
	baselineY: number,
	keyPrefix: string,
	scale = GLYPH_SCALE,
): PositionedGlyph[] {
	let cursorX = centerX - rowWidthPx(glyphs, scale) / 2
	return glyphs.map((g, idx) => {
		const transform = `translate(${cursorX.toFixed(2)} ${baselineY.toFixed(2)}) scale(${scale.toFixed(5)})`
		cursorX += g.w * scale
		return { key: `${keyPrefix}-${idx}`, d: g.d, transform }
	})
}

const timeSigGlyphs = computed<PositionedGlyph[]>(() => {
	const groups = getTimeSignatureDisplayGroups(props.signature)
	if (groups.length === 0) return []

	const plusPx = TIME_SIG_PLUS_GLYPH.w * GLYPH_SCALE
	const measured = groups.map((group) => {
		if (group.kind === 'symbol') {
			const g = group.symbol === 'common' ? TIME_SIG_COMMON_GLYPH : TIME_SIG_CUT_GLYPH
			return { group, width: g.w * GLYPH_SCALE, topGlyphs: [g], bottomGlyphs: [] as EngravedGlyph[] }
		}
		const topGlyphs = tokenizeRowGlyphs(group.numeratorParts)
		const bottomGlyphs = tokenizeRowGlyphs([group.denominator])
		const width = Math.max(rowWidthPx(topGlyphs), rowWidthPx(bottomGlyphs))
		return { group, width, topGlyphs, bottomGlyphs }
	})

	const totalWidth = measured.reduce((sum, m) => sum + m.width, 0)
		+ Math.max(0, measured.length - 1) * (plusPx + GROUP_GAP_PX * 2)
	const availableWidth = 148 - SIG_START_X
	const fitRatio = totalWidth > availableWidth ? availableWidth / totalWidth : 1
	const scale = GLYPH_SCALE * fitRatio

	const numBaselineY = TOP_BAND_CENTER_Y + DIGIT_VISUAL_CENTER_UNITS * scale
	const denBaselineY = BOTTOM_BAND_CENTER_Y + DIGIT_VISUAL_CENTER_UNITS * scale
	const midPlusBaselineY = MIDDLE_LINE_Y + DIGIT_VISUAL_CENTER_UNITS * scale

	const out: PositionedGlyph[] = []
	let cursorX = SIG_START_X

	measured.forEach((entry, groupIdx) => {
		if (groupIdx > 0) {
			cursorX += GROUP_GAP_PX * fitRatio
			out.push({
				key: `sep-${groupIdx}`,
				d: TIME_SIG_PLUS_GLYPH.d,
				transform: `translate(${cursorX.toFixed(2)} ${midPlusBaselineY.toFixed(2)}) scale(${scale.toFixed(5)})`,
			})
			cursorX += TIME_SIG_PLUS_GLYPH.w * scale + GROUP_GAP_PX * fitRatio
		}

		const groupW = entry.width * fitRatio
		const centerX = cursorX + groupW / 2
		if (entry.group.kind === 'symbol') {
			out.push(...placeGlyphRow(entry.topGlyphs, centerX, MIDDLE_LINE_Y, `sym-${groupIdx}`, scale))
		} else {
			out.push(...placeGlyphRow(entry.topGlyphs, centerX, numBaselineY, `num-${groupIdx}`, scale))
			out.push(...placeGlyphRow(entry.bottomGlyphs, centerX, denBaselineY, `den-${groupIdx}`, scale))
		}
		cursorX += groupW
	})

	return out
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
			<g v-if="customStaffText" data-test="time-signature-custom-badge">
				<rect
					x="31"
					y="17"
					:width="Math.min(118, Math.max(40, customStaffText.length * 7.5 + 14))"
					height="18"
					rx="9"
					:class="$style.customPillBg" />
				<text
					x="38"
					y="30"
					:class="$style.customText"
					data-test="time-signature-custom-text">
					{{ customStaffText }}
				</text>
			</g>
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

.customPillBg {
	fill: var(--color-main-background);
	stroke: var(--color-border);
	stroke-width: 1;
}

.customText {
	font-size: 11px;
	font-weight: 600;
	fill: var(--color-main-text);
}

.signatureDesc {
	font-size: 0.8rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	text-align: right;
}
</style>

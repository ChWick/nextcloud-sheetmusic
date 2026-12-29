<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import AutoFixIcon from 'vue-material-design-icons/AutoFix.vue'
import BookmarkPlusOutlineIcon from 'vue-material-design-icons/BookmarkPlusOutline.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import PencilOutlineIcon from 'vue-material-design-icons/PencilOutline.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import type { Song } from '../../types/song'
import {
	countMatchingSmartCollection,
	type SmartCollection,
} from '../../utils/smart-collections'

const props = defineProps<{
	collections: SmartCollection[]
	activeId: string | null
	songs: Song[]
	canSavePreset: boolean
	canPlayActive?: boolean
	lastPracticedBySongId?: Map<number, number>
	lastOpenedBySongId?: Map<number, number>
}>()

const emit = defineEmits<{
	select: [collection: SmartCollection | null]
	create: []
	edit: [collection: SmartCollection]
	delete: [id: string]
	play: []
	'save-preset': [name: string]
}>()

const isNamingPreset = ref(false)
const presetName = ref('')

const countsById = computed<Record<string, number>>(() => {
	const map: Record<string, number> = {}
	const evalCtx = (props.lastPracticedBySongId || props.lastOpenedBySongId)
		? { lastPracticedBySongId: props.lastPracticedBySongId, lastOpenedBySongId: props.lastOpenedBySongId }
		: undefined
	for (const col of props.collections ?? []) {
		if (col.rules.length > 0) {
			map[col.id] = countMatchingSmartCollection(props.songs, col, evalCtx)
		}
	}
	return map
})

function startSavePreset() {
	presetName.value = ''
	isNamingPreset.value = true
}

function submitSavePreset() {
	const trimmed = presetName.value.trim()
	if (!trimmed) return
	emit('save-preset', trimmed)
	presetName.value = ''
	isNamingPreset.value = false
}

function cancelSavePreset() {
	presetName.value = ''
	isNamingPreset.value = false
}
</script>

<template>
	<div :class="$style.bar" data-test="smart-collections-bar">
		<span :class="$style.heading">
			<AutoFixIcon :size="15" />
			<span>{{ t('sheetmusic', 'Smart') }}</span>
		</span>

		<button
			type="button"
			:class="[$style.chip, !activeId && $style.chipActive]"
			:aria-pressed="!activeId"
			data-test="smart-collection-all"
			@click="emit('select', null)">
			<span>{{ t('sheetmusic', 'All') }}</span>
			<span :class="$style.badge">{{ songs.length }}</span>
		</button>

		<div
			v-for="col in collections"
			:key="col.id"
			:class="[$style.chipWrap, activeId === col.id && $style.chipWrapActive]">
			<button
				type="button"
				:class="[$style.chip, activeId === col.id && $style.chipActive]"
				:aria-pressed="activeId === col.id"
				:data-test="`smart-collection-chip-${col.id}`"
				@click="emit('select', activeId === col.id ? null : col)">
				<span>{{ col.name }}</span>
				<span v-if="countsById[col.id] !== undefined" :class="$style.badge">{{ countsById[col.id] }}</span>
			</button>

			<button
				v-if="!col.builtIn && col.rules.length > 0"
				type="button"
				:class="$style.iconBtn"
				:aria-label="t('sheetmusic', 'Edit {name}', { name: col.name }, { escape: false })"
				:data-test="`smart-collection-edit-${col.id}`"
				@click.stop="emit('edit', col)">
				<PencilOutlineIcon :size="13" />
			</button>

			<button
				v-if="!col.builtIn"
				type="button"
				:class="$style.iconBtn"
				:aria-label="t('sheetmusic', 'Delete {name}', { name: col.name }, { escape: false })"
				:data-test="`smart-collection-delete-${col.id}`"
				@click.stop="emit('delete', col.id)">
				<CloseIcon :size="13" />
			</button>
		</div>

		<form
			v-if="isNamingPreset"
			:class="$style.presetForm"
			data-test="save-preset-form"
			@submit.prevent="submitSavePreset">
			<input
				v-model="presetName"
				type="text"
				:placeholder="t('sheetmusic', 'Preset name…')"
				:class="$style.presetInput"
				data-test="save-preset-name-input">
			<button type="submit" :class="$style.actionBtn" data-test="save-preset-confirm">
				{{ t('sheetmusic', 'Save') }}
			</button>
			<button type="button" :class="$style.actionBtn" @click="cancelSavePreset">
				{{ t('sheetmusic', 'Cancel') }}
			</button>
		</form>

		<button
			v-else-if="canSavePreset"
			type="button"
			:class="$style.actionBtn"
			data-test="save-filter-preset-button"
			@click="startSavePreset">
			<BookmarkPlusOutlineIcon :size="14" />
			<span>{{ t('sheetmusic', 'Save preset') }}</span>
		</button>

		<button
			v-if="activeId && canPlayActive"
			type="button"
			:class="$style.actionBtn"
			data-test="smart-collection-play-button"
			@click="emit('play')">
			<PlayIcon :size="14" />
			<span>{{ t('sheetmusic', 'Play') }}</span>
		</button>

		<button
			type="button"
			:class="$style.actionBtn"
			data-test="new-smart-collection-button"
			@click="emit('create')">
			<PlusIcon :size="14" />
			<span>{{ t('sheetmusic', 'Smart collection') }}</span>
		</button>
	</div>
</template>

<style module>
.bar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
	margin-bottom: 10px;
}

.heading {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	font-size: 0.8rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	margin-right: 4px;
}

.chipWrap {
	display: inline-flex;
	align-items: center;
	border-radius: 999px;
	border: 1px solid var(--color-border-dark);
	background: var(--color-main-background);
	overflow: hidden;
}

.chipWrapActive {
	border-color: var(--color-primary-element);
	background: var(--color-primary-element-light);
}

button[type='button'].chip {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin: 0;
	padding: 4px 10px;
	border: 1px solid var(--color-border-dark);
	border-radius: 999px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.82rem;
	font-weight: 500;
	cursor: pointer;
}

.chipWrap button[type='button'].chip {
	border: none;
	border-radius: 0;
	background: transparent;
}

button[type='button'].chipActive {
	border-color: var(--color-primary-element);
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	font-weight: 600;
}

.badge {
	padding: 0 5px;
	border-radius: 999px;
	background: var(--color-background-dark);
	color: var(--color-text-maxcontrast);
	font-size: 0.74rem;
}

button[type='button'].iconBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	margin: 0;
	padding: 4px 6px 4px 2px;
	border: none;
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
}

button[type='button'].iconBtn:hover {
	color: var(--color-main-text);
}

button[type='button'].actionBtn,
button[type='submit'].actionBtn {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	margin: 0;
	padding: 4px 10px;
	border: 1px dashed var(--color-border-dark);
	border-radius: 999px;
	background: transparent;
	color: var(--color-text-maxcontrast);
	font-size: 0.8rem;
	cursor: pointer;
}

button[type='button'].actionBtn:hover,
button[type='submit'].actionBtn:hover {
	border-color: var(--color-primary-element);
	color: var(--color-main-text);
}

.presetForm {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}

.presetInput {
	width: 140px;
	padding: 3px 8px;
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius, 6px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.82rem;
}
</style>

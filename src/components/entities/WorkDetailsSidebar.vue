<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcAppSidebar from '@nextcloud/vue/components/NcAppSidebar'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import BookmarkMultipleIcon from 'vue-material-design-icons/BookmarkMultiple.vue'
import ContentSaveOutlineIcon from 'vue-material-design-icons/ContentSaveOutline.vue'
import MusicNoteIcon from 'vue-material-design-icons/MusicNote.vue'
import type { Composer, Song, Work, WorkType } from '../../types/song'
import { WORK_TYPE_OPTIONS } from '../../utils/work-meta'
import { createNamedTag } from '../song-editor/entity-utils'

type ComposerEntry = Composer | { id?: number, name: string }

const props = withDefaults(defineProps<{
	open: boolean
	work: Work | null
	composers: Composer[]
	isSaving?: boolean
	suggestedComposers?: ComposerEntry[]
	suggestedOpus?: string
	suggestedCatalogNumber?: string
	allSongs?: Song[]
	currentSongId?: number | null
	/** Render inline inside a viewport-height flex row (e.g. SongViewer) instead of a right-edge overlay. */
	docked?: boolean
}>(), {
	composers: () => [],
	isSaving: false,
	suggestedComposers: () => [],
	suggestedOpus: '',
	suggestedCatalogNumber: '',
	allSongs: () => [],
	currentSongId: null,
	docked: false,
})

const emit = defineEmits<{
	close: []
	save: [payload: {
		name?: string
		workType: WorkType
		opus: string
		catalogNumber: string
		altTitles: string
		composerIds: number[]
		newComposerNames?: string[]
		syncSongComposers: boolean
		clearSongOpus?: boolean
		clearSongCatalogNumber?: boolean
	}]
}>()

const isCreateMode = computed(() => !props.work?.id || props.work.id <= 0)
const sidebarTitle = computed(() => {
	const name = workName.value.trim() || props.work?.name?.trim() || ''
	if (isCreateMode.value) {
		return name || t('sheetmusic', 'New Work')
	}
	return name || t('sheetmusic', 'Work Details')
})

const workName = ref('')
const workType = ref<WorkType>('')
const opus = ref('')
const catalogNumber = ref('')
const altTitles = ref('')
const selectedComposers = ref<ComposerEntry[]>([])
const syncSongComposers = ref(false)
const moveCatalogFromSong = ref(false)

const typeOptions = computed(() =>
	WORK_TYPE_OPTIONS.map((opt) => ({ id: opt.id, label: opt.label() })),
)

const selectedType = computed({
	get: () => typeOptions.value.find((o) => o.id === workType.value) ?? typeOptions.value[0],
	set: (val: { id: WorkType, label: string } | null) => {
		workType.value = val?.id ?? ''
	},
})

const createComposerTag = (name: string) => createNamedTag(props.composers)(name)

const hasSuggestedCatalog = computed(() =>
	isCreateMode.value && Boolean(props.suggestedOpus.trim() || props.suggestedCatalogNumber.trim()),
)

const canSyncSongComposers = computed(() =>
	!isCreateMode.value && selectedComposers.value.length > 0,
)

const linkedSongs = computed(() => {
	const wid = props.work?.id
	if (!wid || wid <= 0) return []
	const rows: Array<{ id: number, title: string, partNumber: string }> = []
	for (const song of props.allSongs ?? []) {
		const match = (song.works ?? []).find((w) => w.id === wid)
		if (match) {
			rows.push({
				id: song.id,
				title: song.title,
				partNumber: (match.partNumber ?? '').trim(),
			})
		}
	}
	return rows.sort((a, b) => {
		if (a.partNumber && b.partNumber) {
			const cmp = a.partNumber.localeCompare(b.partNumber, undefined, { numeric: true, sensitivity: 'base' })
			if (cmp !== 0) return cmp
		} else if (a.partNumber || b.partNumber) {
			return a.partNumber ? -1 : 1
		}
		return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' })
	})
})

watch(
	() => [props.open, props.work] as const,
	([isOpen, work]) => {
		if (!isOpen || !work) return
		const isNew = !work.id || work.id <= 0
		workName.value = work.name ?? ''
		workType.value = (work.workType ?? '') as WorkType
		opus.value = work.opus || (isNew ? props.suggestedOpus.trim() : '')
		catalogNumber.value = work.catalogNumber || (isNew ? props.suggestedCatalogNumber.trim() : '')
		moveCatalogFromSong.value = isNew && Boolean(props.suggestedOpus.trim() || props.suggestedCatalogNumber.trim())
		altTitles.value = work.altTitles ?? ''
		const ids = new Set(work.composerIds ?? [])
		const existing = props.composers.filter((c) => ids.has(c.id))
		selectedComposers.value = existing.length > 0
			? existing
			: (isNew && props.suggestedComposers.length > 0 ? [...props.suggestedComposers] : [])
		syncSongComposers.value = false
	},
	{ immediate: true },
)

function handleSave() {
	const trimmedName = workName.value.trim()
	if (!trimmedName) return

	const composerIds: number[] = []
	const newComposerNames: string[] = []
	const seenNew = new Set<string>()

	for (const entry of selectedComposers.value) {
		if (typeof entry.id === 'number' && entry.id > 0) {
			if (!composerIds.includes(entry.id)) {
				composerIds.push(entry.id)
			}
			continue
		}
		const trimmed = entry.name?.trim() ?? ''
		if (!trimmed) continue
		const existing = props.composers.find(
			(c) => c.name.trim().toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
		)
		if (existing) {
			if (!composerIds.includes(existing.id)) {
				composerIds.push(existing.id)
			}
		} else {
			const norm = trimmed.toLocaleLowerCase()
			if (!seenNew.has(norm)) {
				seenNew.add(norm)
				newComposerNames.push(trimmed)
			}
		}
	}

	const originalName = (props.work?.name ?? '').trim()
	const renamed = isCreateMode.value || trimmedName !== originalName
	const clearSongOpus = Boolean(
		moveCatalogFromSong.value
		&& props.suggestedOpus.trim()
		&& opus.value.trim().toLocaleLowerCase() === props.suggestedOpus.trim().toLocaleLowerCase(),
	)
	const clearSongCatalogNumber = Boolean(
		moveCatalogFromSong.value
		&& props.suggestedCatalogNumber.trim()
		&& catalogNumber.value.trim().toLocaleLowerCase() === props.suggestedCatalogNumber.trim().toLocaleLowerCase(),
	)

	emit('save', {
		...(renamed ? { name: trimmedName } : {}),
		workType: selectedType.value?.id ?? '',
		opus: opus.value.trim(),
		catalogNumber: catalogNumber.value.trim(),
		altTitles: altTitles.value.trim(),
		composerIds,
		...(newComposerNames.length > 0 ? { newComposerNames } : {}),
		syncSongComposers: canSyncSongComposers.value && syncSongComposers.value,
		...(clearSongOpus ? { clearSongOpus: true } : {}),
		...(clearSongCatalogNumber ? { clearSongCatalogNumber: true } : {}),
	})
}
</script>

<template>
	<div
		v-if="open && work"
		:class="docked ? $style.dockedShell : $style.overlayBackdrop"
		data-test="work-details-sidebar"
		@click.self="!docked && emit('close')">
		<div :class="docked ? $style.dockedInner : $style.overlayPanel">
			<NcAppSidebar
				:name="sidebarTitle"
				:subname="t('sheetmusic', 'Work')"
				:class="$style.sidebar"
				@close="emit('close')">
				<template #header>
					<div :class="$style.sidebarHeaderBadge">
						<BookmarkMultipleIcon :size="16" />
						<span>{{ t('sheetmusic', 'Changes update this work across all linked songs.') }}</span>
					</div>
				</template>

				<form :class="$style.body" @submit.prevent="handleSave">
					<NcTextField
						v-model="workName"
						:label="t('sheetmusic', 'Work Title')"
						:placeholder="t('sheetmusic', 'e.g. Die Zauberflöte')"
						data-test="work-sidebar-name-input"
						required />

					<div :class="$style.field">
						<NcSelect
							v-model="selectedType"
							:options="typeOptions"
							:input-label="t('sheetmusic', 'Work Type')"
							label="label"
							:clearable="false"
							data-test="work-sidebar-type-select" />
					</div>

					<div :class="$style.field">
						<NcSelect
							v-model="selectedComposers"
							:options="composers"
							:input-label="t('sheetmusic', 'Composer(s)')"
							label="name"
							track-by="name"
							:multiple="true"
							:taggable="true"
							:create-option="createComposerTag"
							:close-on-select="false"
							:placeholder="t('sheetmusic', 'Select or type composer(s)…')"
							data-test="work-sidebar-composers-select" />
						<span :class="$style.hint">
							{{ t('sheetmusic', 'Leave empty for multi-composer works (e.g. jukebox musicals, anthologies).') }}
						</span>
					</div>

					<NcCheckboxRadioSwitch
						v-if="canSyncSongComposers"
						:model-value="syncSongComposers"
						type="checkbox"
						data-test="work-sidebar-sync-checkbox"
						@update:model-value="syncSongComposers = Boolean($event)">
						{{ t('sheetmusic', 'Also update composers on existing songs of this work') }}
					</NcCheckboxRadioSwitch>

					<NcCheckboxRadioSwitch
						v-if="hasSuggestedCatalog"
						:model-value="moveCatalogFromSong"
						type="checkbox"
						data-test="work-sidebar-move-catalog-checkbox"
						@update:model-value="moveCatalogFromSong = Boolean($event)">
						{{ t('sheetmusic', 'Move Opus / Catalog No. from song to this work (avoid duplicate)') }}
					</NcCheckboxRadioSwitch>

					<NcTextField
						v-model="opus"
						:label="t('sheetmusic', 'Opus')"
						:placeholder="t('sheetmusic', 'e.g. Op. 89')"
						data-test="work-sidebar-opus-input" />

					<NcTextField
						v-model="catalogNumber"
						:label="t('sheetmusic', 'Catalog No.')"
						:placeholder="t('sheetmusic', 'e.g. K. 620, BWV 244, D. 911')"
						data-test="work-sidebar-catalog-input" />

					<NcTextField
						v-model="altTitles"
						:label="t('sheetmusic', 'Alternate / Translated Titles')"
						:placeholder="t('sheetmusic', 'e.g. The Magic Flute')"
						data-test="work-sidebar-alttitles-input" />

					<div :class="$style.actions">
						<NcButton
							type="button"
							variant="tertiary"
							:disabled="isSaving"
							data-test="work-sidebar-cancel-btn"
							@click="emit('close')">
							{{ t('sheetmusic', 'Cancel') }}
						</NcButton>
						<NcButton
							type="submit"
							variant="primary"
							:disabled="isSaving || !workName.trim()"
							data-test="work-sidebar-save-btn">
							<template #icon>
								<ContentSaveOutlineIcon :size="20" />
							</template>
							{{ isCreateMode ? t('sheetmusic', 'Create work') : t('sheetmusic', 'Save work') }}
						</NcButton>
					</div>

					<section
						v-if="linkedSongs.length > 0"
						:class="$style.songsSection"
						data-test="work-sidebar-songs-list">
						<h4 :class="$style.songsHeading">
							<MusicNoteIcon :size="16" />
							<span>{{ t('sheetmusic', 'Songs in this work ({count})', { count: String(linkedSongs.length) }) }}</span>
						</h4>
						<ul :class="$style.songsList">
							<li
								v-for="entry in linkedSongs"
								:key="entry.id"
								:class="[$style.songItem, entry.id === currentSongId && $style.songItemCurrent]">
								<span v-if="entry.partNumber" :class="$style.partBadge">
									{{ entry.partNumber }}
								</span>
								<span :class="$style.songItemTitle" :title="entry.title">{{ entry.title }}</span>
								<span v-if="entry.id === currentSongId" :class="$style.currentPill">
									{{ t('sheetmusic', 'Current') }}
								</span>
							</li>
						</ul>
					</section>
				</form>
			</NcAppSidebar>
		</div>
	</div>
</template>

<style module>
.dockedShell {
	flex: 0 0 380px;
	width: 380px;
	max-width: 45%;
	min-width: 300px;
	height: 100%;
	min-height: 0;
	display: flex;
	border-left: 1px solid var(--color-border);
	background: var(--color-main-background);
}

.dockedInner {
	flex: 1 1 auto;
	min-width: 0;
	min-height: 0;
	display: flex;
}

.overlayBackdrop {
	position: fixed;
	inset: 0;
	z-index: 100030;
	background: rgba(0, 0, 0, 0.35);
	display: flex;
	justify-content: flex-end;
}

.overlayPanel {
	width: min(400px, 92vw);
	max-width: 100vw;
	height: 100%;
	background: var(--color-main-background);
	display: flex;
	box-shadow: -6px 0 24px rgba(0, 0, 0, 0.24);
}

.sidebar {
	flex: 1 1 auto;
	width: 100%;
	min-width: 0;
	height: 100%;
}

.sidebarHeaderBadge {
	display: flex;
	align-items: flex-start;
	gap: 8px;
	margin: 0 14px 8px;
	padding: 8px 10px;
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-background-dark);
	color: var(--color-text-maxcontrast);
	font-size: 0.8rem;
	line-height: 1.35;
}

.body {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 12px 14px 20px;
	min-width: 0;
}

.body :deep(.input-field),
.body :deep(.input-field__main-wrapper),
.body :deep(.select),
.body :deep(.multiselect) {
	min-width: 0;
	max-width: 100%;
	width: 100%;
	margin: 0;
}

.field {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}

.hint {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
}

.actions {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 8px;
	padding-top: 6px;
}

.songsSection {
	display: flex;
	flex-direction: column;
	gap: 8px;
	margin-top: 8px;
	padding-top: 12px;
	border-top: 1px solid var(--color-border);
}

.songsHeading {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin: 0;
	font-size: 0.82rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.songsList {
	display: flex;
	flex-direction: column;
	list-style: none;
	margin: 0;
	padding: 0;
	gap: 4px;
}

.songItem {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 6px 8px;
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-background-dark);
	font-size: 0.85rem;
	min-width: 0;
}

.songItemCurrent {
	border: 1px solid var(--color-primary-element);
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
}

.partBadge {
	flex-shrink: 0;
	font-size: 0.75rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.songItemTitle {
	flex: 1 1 auto;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.currentPill {
	flex-shrink: 0;
	padding: 1px 6px;
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.72rem;
	font-weight: 600;
}
</style>

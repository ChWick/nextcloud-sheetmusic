<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import BookOpenPageVariantOutlineIcon from 'vue-material-design-icons/BookOpenPageVariantOutline.vue'
import BookmarkMultipleIcon from 'vue-material-design-icons/BookmarkMultiple.vue'
import SwapHorizontalIcon from 'vue-material-design-icons/SwapHorizontal.vue'
import type { Book, Composer, Work, WorkType } from '../../types/song'
import {
	WORK_TYPE_OPTIONS,
	formatWorkTypeLabel,
	indexComposersById,
	resolveWorkComposerNames,
} from '../../utils/work-meta'
import { createNamedTag } from '../song-editor/entity-utils'
import type { ComposerEntry } from './useEntityMetaForms'

export type ConvertEntityConfirmPayload =
	| {
		targetType: 'work'
		name: string
		workType: WorkType
		opus: string
		catalogNumber: string
		altTitles: string
		composerIds: number[]
		newComposerNames?: string[]
		syncSongComposers: boolean
	}
	| {
		targetType: 'book'
		title: string
		publisher: string
		edition: string
		editor: string
		isbn: string
	}

const props = withDefaults(defineProps<{
	open: boolean
	entity: Book | Work | null
	sourceType: 'book' | 'work'
	songCount: number
	composers?: Composer[]
	suggestedComposers?: ComposerEntry[]
	conflictingSongs?: Array<{ id: number; title: string }>
	isConverting?: boolean
	error?: string
}>(), {
	composers: () => [],
	suggestedComposers: () => [],
	conflictingSongs: () => [],
	isConverting: false,
	error: '',
})

const emit = defineEmits<{
	close: []
	confirm: [payload: ConvertEntityConfirmPayload]
}>()

// Target form state (shared title + target-specific metadata)
const targetName = ref('')
// Target = Work fields
const targetWorkType = ref<WorkType>('')
const targetOpus = ref('')
const targetCatalogNumber = ref('')
const targetAltTitles = ref('')
const targetComposers = ref<ComposerEntry[]>([])
const syncSongComposers = ref(false)
// Target = Book fields
const targetPublisher = ref('')
const targetEdition = ref('')
const targetEditor = ref('')
const targetIsbn = ref('')

const composersById = computed(() => indexComposersById(props.composers))

const workTypeOptions = computed(() =>
	WORK_TYPE_OPTIONS.map((opt) => ({ id: opt.id, label: opt.label() })),
)

const selectedWorkType = computed({
	get: () => workTypeOptions.value.find((o) => o.id === targetWorkType.value) ?? workTypeOptions.value[0],
	set: (val: { id: WorkType; label: string } | null) => {
		targetWorkType.value = val?.id ?? ''
	},
})

const createComposerTag = (name: string) => createNamedTag(props.composers)(name)

const entityLabel = computed(() => {
	if (!props.entity) return ''
	return 'title' in props.entity ? props.entity.title : props.entity.name
})

const dialogTitle = computed(() =>
	props.sourceType === 'book'
		? t('sheetmusic', 'Convert Book to Work')
		: t('sheetmusic', 'Convert Work to Book'),
)

const confirmLabel = computed(() =>
	props.sourceType === 'book'
		? t('sheetmusic', 'Convert to work')
		: t('sheetmusic', 'Convert to book'),
)

const hasConflicts = computed(() => props.sourceType === 'book' && props.conflictingSongs.length > 0)

const canSyncSongComposers = computed(() =>
	props.sourceType === 'book' && props.songCount > 0 && targetComposers.value.length > 0,
)

const sourceMetadataItems = computed<Array<{ label: string; value: string }>>(() => {
	if (!props.entity) return []
	if (props.sourceType === 'book') {
		const book = props.entity as Book
		const items: Array<{ label: string; value: string }> = []
		if (book.publisher?.trim()) items.push({ label: t('sheetmusic', 'Publisher'), value: book.publisher.trim() })
		if (book.edition?.trim()) items.push({ label: t('sheetmusic', 'Edition / Volume'), value: book.edition.trim() })
		if (book.editor?.trim()) items.push({ label: t('sheetmusic', 'Editor / Author'), value: book.editor.trim() })
		if (book.isbn?.trim()) items.push({ label: t('sheetmusic', 'ISBN / Catalog No.'), value: book.isbn.trim() })
		return items
	}
	const work = props.entity as Work
	const items: Array<{ label: string; value: string }> = []
	const typeLabel = formatWorkTypeLabel(work.workType)
	if (typeLabel) items.push({ label: t('sheetmusic', 'Work Type'), value: typeLabel })
	const compNames = resolveWorkComposerNames(work, composersById.value)
	if (compNames.length > 0) {
		items.push({ label: t('sheetmusic', 'Composer(s)'), value: compNames.join(', ') })
	} else if ((work.composerIds ?? []).length > 0) {
		items.push({
			label: t('sheetmusic', 'Composer(s)'),
			value: t('sheetmusic', '{count} assigned', { count: (work.composerIds ?? []).length }, { escape: false }),
		})
	}
	if (work.opus?.trim()) items.push({ label: t('sheetmusic', 'Opus'), value: work.opus.trim() })
	if (work.catalogNumber?.trim()) items.push({ label: t('sheetmusic', 'Catalog No.'), value: work.catalogNumber.trim() })
	if (work.altTitles?.trim()) items.push({ label: t('sheetmusic', 'Alternate / Translated Titles'), value: work.altTitles.trim() })
	return items
})

const visibleConflictSamples = computed(() => props.conflictingSongs.slice(0, 5))
const remainingConflictCount = computed(() => Math.max(0, props.conflictingSongs.length - visibleConflictSamples.value.length))

const songCountBadge = computed(() => {
	if (props.songCount === 0) return t('sheetmusic', '0 songs')
	if (props.songCount === 1) return t('sheetmusic', '1 song')
	return t('sheetmusic', '{count} songs', { count: props.songCount }, { escape: false })
})

watch(
	() => [props.open, props.entity?.id ?? null, props.sourceType] as const,
	([isOpen]) => {
		if (!isOpen || !props.entity) return
		targetName.value = entityLabel.value
		targetWorkType.value = ''
		targetOpus.value = ''
		targetCatalogNumber.value = ''
		targetAltTitles.value = ''
		targetComposers.value = props.sourceType === 'book' && props.suggestedComposers.length > 0
			? [...props.suggestedComposers]
			: []
		syncSongComposers.value = false
		targetPublisher.value = ''
		targetEdition.value = ''
		targetEditor.value = ''
		targetIsbn.value = ''
	},
	{ immediate: true },
)

function buildConfirmPayload(): ConvertEntityConfirmPayload | null {
	const trimmedName = targetName.value.trim()
	if (!trimmedName) return null

	if (props.sourceType === 'book') {
		const composerIds: number[] = []
		const newComposerNames: string[] = []
		const seenNew = new Set<string>()

		for (const entry of targetComposers.value) {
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

		return {
			targetType: 'work',
			name: trimmedName,
			workType: selectedWorkType.value?.id ?? '',
			opus: targetOpus.value.trim(),
			catalogNumber: targetCatalogNumber.value.trim(),
			altTitles: targetAltTitles.value.trim(),
			composerIds,
			...(newComposerNames.length > 0 ? { newComposerNames } : {}),
			syncSongComposers: canSyncSongComposers.value && syncSongComposers.value,
		}
	}

	return {
		targetType: 'book',
		title: trimmedName,
		publisher: targetPublisher.value.trim(),
		edition: targetEdition.value.trim(),
		editor: targetEditor.value.trim(),
		isbn: targetIsbn.value.trim(),
	}
}

function handleConfirm() {
	if (props.isConverting || hasConflicts.value) return
	const payload = buildConfirmPayload()
	if (!payload) return
	emit('confirm', payload)
}

function handleClose() {
	if (props.isConverting) return
	emit('close')
}
</script>

<template>
	<NcDialog
		v-if="open && entity"
		:name="dialogTitle"
		size="normal"
		data-test="convert-entity-dialog"
		@closing="handleClose"
		@close="handleClose">
		<div :class="$style.body">
			<section :class="$style.sourceCard" data-test="convert-source-info">
				<div :class="$style.sourceHeader">
					<span :class="$style.sourceKind">
						<BookOpenPageVariantOutlineIcon v-if="sourceType === 'book'" :size="18" />
						<BookmarkMultipleIcon v-else :size="18" />
						<span>
							{{ sourceType === 'book'
								? t('sheetmusic', 'Current Book')
								: t('sheetmusic', 'Current Work') }}
						</span>
					</span>
					<span :class="$style.songCountBadge">{{ songCountBadge }}</span>
				</div>

				<p :class="$style.sourceTitle">{{ entityLabel }}</p>

				<dl v-if="sourceMetadataItems.length > 0" :class="$style.metaGrid" data-test="convert-source-metadata">
					<template v-for="item in sourceMetadataItems" :key="item.label">
						<dt :class="$style.metaLabel">{{ item.label }}</dt>
						<dd :class="$style.metaValue">{{ item.value }}</dd>
					</template>
				</dl>

				<p v-if="songCount === 0" :class="$style.detail">
					{{ sourceType === 'book'
						? t('sheetmusic', 'No songs are currently linked to this book.')
						: t('sheetmusic', 'No songs are currently linked to this work.') }}
				</p>
				<p v-else :class="$style.detail">
					{{ sourceType === 'book'
						? (songCount === 1
							? t('sheetmusic', '1 linked song will be updated. Any book number will be kept as its movement/part number.')
							: t('sheetmusic', 'All {count} linked songs will be updated. Existing book numbers will be kept as movement/part numbers.', { count: songCount }, { escape: false }))
						: (songCount === 1
							? t('sheetmusic', '1 linked song will be updated. Any movement/part number will be kept as its book number.')
							: t('sheetmusic', 'All {count} linked songs will be updated. Existing movement/part numbers will be kept as book numbers.', { count: songCount }, { escape: false })) }}
				</p>

				<div
					v-if="sourceMetadataItems.length > 0"
					:class="$style.warningBox"
					data-test="convert-metadata-warning">
					{{ sourceType === 'book'
						? t('sheetmusic', 'Book-specific details above will be cleared on conversion.')
						: t('sheetmusic', 'Work-specific details above will be cleared on conversion.') }}
				</div>
			</section>

			<div
				v-if="hasConflicts"
				:class="$style.conflictBox"
				role="alert"
				data-test="convert-conflicts-box">
				<p :class="$style.conflictTitle">
					{{ conflictingSongs.length === 1
						? t('sheetmusic', 'Cannot convert to work because 1 song already has a work assigned:')
						: t('sheetmusic', 'Cannot convert to work because {count} songs already have a work assigned:', { count: conflictingSongs.length }, { escape: false }) }}
				</p>
				<ul :class="$style.conflictList">
					<li v-for="song in visibleConflictSamples" :key="song.id">
						{{ song.title }}
					</li>
					<li v-if="remainingConflictCount > 0">
						{{ t('sheetmusic', '+ {count} more', { count: remainingConflictCount }, { escape: false }) }}
					</li>
				</ul>
			</div>

			<section v-if="!hasConflicts" :class="$style.targetSection" data-test="convert-target-form">
				<h3 :class="$style.sectionHeading">
					{{ sourceType === 'book'
						? t('sheetmusic', 'Target Work Details')
						: t('sheetmusic', 'Target Book Details') }}
				</h3>

				<template v-if="sourceType === 'book'">
					<NcTextField
						v-model="targetName"
						:label="t('sheetmusic', 'Work Title')"
						:placeholder="t('sheetmusic', 'e.g. Die Zauberflöte')"
						data-test="convert-target-name-input"
						required />

					<div :class="$style.field">
						<NcSelect
							v-model="selectedWorkType"
							:options="workTypeOptions"
							:input-label="t('sheetmusic', 'Work Type')"
							label="label"
							:clearable="false"
							data-test="convert-target-work-type-select" />
					</div>

					<div :class="$style.field">
						<NcSelect
							v-model="targetComposers"
							:options="composers"
							:input-label="t('sheetmusic', 'Composer(s)')"
							label="name"
							track-by="name"
							:multiple="true"
							:taggable="true"
							:create-option="createComposerTag"
							:close-on-select="false"
							:placeholder="t('sheetmusic', 'Select or type composer(s)…')"
							data-test="convert-target-composers-select" />
						<span :class="$style.hint">
							{{ t('sheetmusic', 'Leave empty for multi-composer works (e.g. jukebox musicals, anthologies).') }}
						</span>
					</div>

					<NcCheckboxRadioSwitch
						v-if="canSyncSongComposers"
						:model-value="syncSongComposers"
						type="checkbox"
						data-test="convert-target-sync-composers-checkbox"
						@update:model-value="syncSongComposers = Boolean($event)">
						{{ t('sheetmusic', 'Also update composer on all {count} song(s) in this work', { count: songCount }, { escape: false }) }}
					</NcCheckboxRadioSwitch>

					<div :class="$style.twoColRow">
						<NcTextField
							v-model="targetOpus"
							:label="t('sheetmusic', 'Opus (e.g. Op. 89)')"
							:placeholder="t('sheetmusic', 'e.g. Op. 89')"
							data-test="convert-target-opus-input" />

						<NcTextField
							v-model="targetCatalogNumber"
							:label="t('sheetmusic', 'Catalog No. (e.g. K. 620, D. 911)')"
							:placeholder="t('sheetmusic', 'e.g. K. 620')"
							data-test="convert-target-catalog-input" />
					</div>

					<NcTextField
						v-model="targetAltTitles"
						:label="t('sheetmusic', 'Alternate / Translated Titles')"
						:placeholder="t('sheetmusic', 'e.g. The Magic Flute')"
						data-test="convert-target-alt-titles-input" />
				</template>

				<template v-else>
					<NcTextField
						v-model="targetName"
						:label="t('sheetmusic', 'Book / Album Title')"
						:placeholder="t('sheetmusic', 'e.g. Real Book Vol. 1')"
						data-test="convert-target-name-input"
						required />

					<div :class="$style.twoColRow">
						<NcTextField
							v-model="targetPublisher"
							:label="t('sheetmusic', 'Publisher')"
							:placeholder="t('sheetmusic', 'e.g. Schott, Hal Leonard')"
							data-test="convert-target-publisher-input" />

						<NcTextField
							v-model="targetEdition"
							:label="t('sheetmusic', 'Edition / Volume')"
							:placeholder="t('sheetmusic', 'e.g. 6th Ed., Medium High')"
							data-test="convert-target-edition-input" />
					</div>

					<div :class="$style.twoColRow">
						<NcTextField
							v-model="targetEditor"
							:label="t('sheetmusic', 'Editor / Author')"
							:placeholder="t('sheetmusic', 'e.g. John Glenn Paton')"
							data-test="convert-target-editor-input" />

						<NcTextField
							v-model="targetIsbn"
							:label="t('sheetmusic', 'ISBN / Catalog No.')"
							:placeholder="t('sheetmusic', 'e.g. ED 1234, 978-…')"
							data-test="convert-target-isbn-input" />
					</div>
				</template>
			</section>

			<p
				v-if="error"
				:class="$style.error"
				role="alert"
				data-test="convert-entity-error">
				{{ error }}
			</p>
		</div>

		<template #actions>
			<NcButton
				type="button"
				variant="tertiary"
				:disabled="isConverting"
				data-test="convert-entity-cancel-btn"
				@click="handleClose">
				{{ t('sheetmusic', 'Cancel') }}
			</NcButton>
			<NcButton
				type="button"
				variant="primary"
				:disabled="isConverting || hasConflicts || !targetName.trim()"
				data-test="convert-entity-confirm-btn"
				@click="handleConfirm">
				<template v-if="isConverting" #icon>
					<NcLoadingIcon :size="18" />
				</template>
				<template v-else #icon>
					<SwapHorizontalIcon :size="18" />
				</template>
				{{ confirmLabel }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style module>
.body {
	display: flex;
	flex-direction: column;
	gap: 14px;
	padding: 8px 4px;
	min-width: 0;
}

.sourceCard {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 12px;
	border-radius: var(--border-radius-large, 10px);
	border: 1px solid var(--color-border);
	background-color: var(--color-background-dark);
	min-width: 0;
}

.sourceHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.sourceKind {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-size: 0.82rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

.songCountBadge {
	padding: 2px 8px;
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-main-background);
	border: 1px solid var(--color-border);
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
}

.sourceTitle {
	margin: 0;
	font-size: 1rem;
	font-weight: 600;
	color: var(--color-main-text);
}

.metaGrid {
	display: grid;
	grid-template-columns: max-content minmax(0, 1fr);
	gap: 4px 12px;
	margin: 0;
	font-size: 0.86rem;
}

.metaLabel {
	color: var(--color-text-maxcontrast);
	font-weight: 600;
}

.metaValue {
	margin: 0;
	color: var(--color-main-text);
	word-break: break-word;
}

.detail {
	margin: 0;
	color: var(--color-text-maxcontrast);
	font-size: 0.86rem;
}

.warningBox {
	padding: 8px 10px;
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-warning);
	color: var(--color-warning-text);
	border: 1px solid var(--color-element-warning, var(--color-warning-text));
	font-size: 0.84rem;
}

.targetSection {
	display: flex;
	flex-direction: column;
	gap: 12px;
	min-width: 0;
}

.sectionHeading {
	margin: 0;
	font-size: 0.92rem;
	font-weight: 600;
	color: var(--color-main-text);
}

.field {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}

.field :deep(.input-field),
.field :deep(.input-field__main-wrapper),
.field :deep(.vs__dropdown-toggle) {
	min-width: 0;
	max-width: 100%;
	width: 100%;
	margin: 0;
}

.twoColRow {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
	gap: 10px;
	min-width: 0;
}

.hint {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
}

.conflictBox {
	padding: 10px 12px;
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-error);
	color: var(--color-error-text);
	border: 1px solid var(--color-element-error, var(--color-error-text));
	font-size: 0.88rem;
}

.conflictTitle {
	margin: 0 0 6px;
	font-weight: 600;
}

.conflictList {
	margin: 0;
	padding-left: 18px;
}

.error {
	margin: 0;
	color: var(--color-error-text);
	font-size: 0.88rem;
}
</style>

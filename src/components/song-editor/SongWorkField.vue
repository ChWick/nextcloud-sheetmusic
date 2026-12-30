<script setup lang="ts">
import type { Composer, Work } from '../../types/song'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import BookmarkMultipleIcon from 'vue-material-design-icons/BookmarkMultiple.vue'
import ChevronRightIcon from 'vue-material-design-icons/ChevronRight.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import { computed, ref } from 'vue'
import { formatWorkBadge, formatWorkOptionLabel, matchesWorkOptionSearch, resolveWorkById } from '../../utils/work-meta'
import { getWorkNumberKey } from './entity-utils'

type WorkTag = { name: string, id?: number }

const props = withDefaults(defineProps<{
	works: Work[]
	composersById: Map<number, Composer>
	createWorkTag?: (name: string) => Work | WorkTag
	inputLabel: string
	placeholder: string
	canEditEntities?: boolean
	activeWorkKey?: string
}>(), {
	works: () => [],
	createWorkTag: undefined,
	canEditEntities: false,
	activeWorkKey: '',
})

const emit = defineEmits<{
	'edit-work': [work: Work | WorkTag]
	'select-work': [work: Work | WorkTag | null]
}>()

const selectedWorks = defineModel<Array<Work | WorkTag>>('selectedWorks', { default: () => [] })
const workNumbers = defineModel<Record<string, string>>('workNumbers', { default: () => ({}) })

const isAddDialogOpen = ref(false)
const pendingWork = ref<Work | WorkTag | null>(null)
const pendingPartNumber = ref('')

const selectedWork = computed<Work | WorkTag | null>(() => selectedWorks.value[0] ?? null)

const selectedWorkResolved = computed<Work | WorkTag | null>(() =>
	selectedWork.value ? resolveWorkById(selectedWork.value, props.works) : null,
)

const selectedWorkSubtitle = computed(() => {
	const full = selectedWorkResolved.value
	if (!full) return ''
	const parts: string[] = []
	if ('workType' in full || 'composerIds' in full || 'opus' in full || 'catalogNumber' in full) {
		const badge = formatWorkBadge(full as Work, props.composersById)
		if (badge) parts.push(badge)
	}
	if ('altTitles' in full && full.altTitles?.trim()) {
		parts.push(t('sheetmusic', 'Also known as: {titles}', { titles: full.altTitles.trim() }, { escape: false }))
	}
	return parts.join(' · ')
})

function getWorkOptionLabel(option: Work | WorkTag): string {
	if (!option) return ''
	const full = resolveWorkById(option, props.works)
	if ('composerIds' in full || 'opus' in full || 'catalogNumber' in full) {
		return formatWorkOptionLabel(full as Work, props.composersById)
	}
	return full.name ?? ''
}

function filterWorkOption(option: Work | WorkTag, _label: string, search: string): boolean {
	if (!option) return false
	return matchesWorkOptionSearch(resolveWorkById(option, props.works) as Work, search, props.composersById)
}

function getSelectedWorkPartNumber(): string {
	if (!selectedWork.value) return ''
	return workNumbers.value[getWorkNumberKey(selectedWork.value)] ?? ''
}

function setSelectedWorkPartNumber(value: string | number) {
	if (!selectedWork.value) return
	const key = getWorkNumberKey(selectedWork.value)
	workNumbers.value = {
		...workNumbers.value,
		[key]: String(value ?? ''),
	}
}

function openAddDialog() {
	pendingWork.value = null
	pendingPartNumber.value = ''
	isAddDialogOpen.value = true
}

function closeAddDialog() {
	isAddDialogOpen.value = false
	pendingWork.value = null
	pendingPartNumber.value = ''
}

function confirmAddWork() {
	const work = pendingWork.value
	if (!work || !work.name?.trim()) return
	emit('select-work', work)
	const trimmedPart = pendingPartNumber.value.trim()
	if (trimmedPart) {
		const key = getWorkNumberKey(work)
		workNumbers.value = {
			...workNumbers.value,
			[key]: trimmedPart,
		}
	}
	closeAddDialog()
}

function removeWork() {
	if (selectedWork.value) {
		const key = getWorkNumberKey(selectedWork.value)
		if (key in workNumbers.value) {
			const next = { ...workNumbers.value }
			delete next[key]
			workNumbers.value = next
		}
	}
	emit('select-work', null)
}
</script>

<template>
	<section :class="$style.sectionCard" data-test="metadata-section-work">
		<header :class="$style.sectionHeader">
			<div :class="$style.sectionHeaderLeft">
				<BookmarkMultipleIcon :size="18" :class="$style.sectionIcon" />
				<h3 :class="$style.sectionTitle">{{ t('sheetmusic', 'Work') }}</h3>
			</div>
			<NcButton
				v-if="!selectedWork"
				variant="tertiary"
				:class="$style.addWorkBtn"
				:title="t('sheetmusic', 'Add work')"
				:aria-label="t('sheetmusic', 'Add work')"
				data-test="add-work-btn"
				@click="openAddDialog">
				<template #icon>
					<PlusIcon :size="20" />
				</template>
			</NcButton>
		</header>

		<div :class="$style.sectionBody" data-test="work-field-group">
			<p v-if="!selectedWork" :class="$style.emptyState" data-test="work-empty-state">
				{{ t('sheetmusic', 'No work linked yet.') }}
			</p>
			<div
				v-else
				:class="[$style.workRow, activeWorkKey === getWorkNumberKey(selectedWork) && $style.workRowActive]"
				data-test="work-details-row">
				<div :class="$style.workRowInfo">
					<button
						v-if="canEditEntities"
						type="button"
						:class="$style.workEntryBtn"
						:title="t('sheetmusic', 'Open work details for {work}', { work: selectedWork.name }, { escape: false })"
						:aria-label="t('sheetmusic', 'Open work details for {work}', { work: selectedWork.name }, { escape: false })"
						data-test="edit-selected-work-btn"
						@click="emit('edit-work', resolveWorkById(selectedWork, props.works))">
						<span :class="$style.workRowText">
							<span :class="$style.workRowName" data-test="work-selected-label">{{ selectedWork.name }}</span>
							<span
								v-if="selectedWorkSubtitle"
								:class="$style.workRowMeta"
								data-test="work-selected-subtitle"
								:title="selectedWorkSubtitle">
								{{ selectedWorkSubtitle }}
							</span>
						</span>
						<ChevronRightIcon :size="18" :class="$style.workEntryChevron" />
					</button>
					<div v-else :class="$style.workRowText">
						<span :class="$style.workRowName" data-test="work-selected-label" :title="selectedWork.name">
							{{ selectedWork.name }}
						</span>
						<span
							v-if="selectedWorkSubtitle"
							:class="$style.workRowMeta"
							data-test="work-selected-subtitle"
							:title="selectedWorkSubtitle">
							{{ selectedWorkSubtitle }}
						</span>
					</div>
				</div>
				<div :class="$style.workRowPartField">
					<NcTextField
						id="song-work-part-number-input"
						:model-value="getSelectedWorkPartNumber()"
						:label="t('sheetmusic', 'Part / No. in work')"
						:placeholder="t('sheetmusic', 'e.g. No. 1, Act II No. 14')"
						data-test="work-part-number-input"
						@update:model-value="setSelectedWorkPartNumber($event)" />
				</div>
				<div :class="$style.workRowActions">
					<NcButton
						variant="tertiary"
						:class="$style.iconActionBtn"
						:title="t('sheetmusic', 'Remove {work}', { work: selectedWork.name }, { escape: false })"
						:aria-label="t('sheetmusic', 'Remove {work}', { work: selectedWork.name }, { escape: false })"
						data-test="remove-work-btn"
						@click="removeWork">
						<template #icon>
							<CloseIcon :size="20" />
						</template>
					</NcButton>
				</div>
			</div>
		</div>

		<NcDialog
			v-if="isAddDialogOpen"
			:name="t('sheetmusic', 'Add work')"
			size="small"
			data-test="add-work-dialog"
			@closing="closeAddDialog">
			<div :class="$style.dialogBody">
				<div :class="$style.dialogField">
					<NcSelect
						v-model="pendingWork"
						:options="works"
						:multiple="false"
						:taggable="true"
						:create-option="createWorkTag"
						:filter-by="filterWorkOption"
						:clearable="true"
						:input-label="inputLabel"
						label="name"
						track-by="name"
						:placeholder="placeholder"
						data-test="add-work-select">
						<template #option="option">
							<span :class="$style.optionLabel" :title="getWorkOptionLabel(option)">
								{{ getWorkOptionLabel(option) }}
							</span>
						</template>
						<template #selected-option="option">
							<span :class="$style.optionLabel" :title="getWorkOptionLabel(option)">
								{{ getWorkOptionLabel(option) }}
							</span>
						</template>
					</NcSelect>
				</div>
				<NcTextField
					v-model="pendingPartNumber"
					:label="t('sheetmusic', 'Part / No. in work (optional)')"
					:placeholder="t('sheetmusic', 'e.g. No. 1, Act II No. 14')"
					data-test="add-work-part-input"
					@keyup.enter="confirmAddWork" />
			</div>

			<template #actions>
				<NcButton
					variant="tertiary"
					data-test="add-work-cancel-btn"
					@click="closeAddDialog">
					{{ t('sheetmusic', 'Cancel') }}
				</NcButton>
				<NcButton
					variant="primary"
					:disabled="!pendingWork || !pendingWork.name?.trim()"
					data-test="add-work-confirm-btn"
					@click="confirmAddWork">
					{{ t('sheetmusic', 'Add work') }}
				</NcButton>
			</template>
		</NcDialog>
	</section>
</template>

<style module>
.sectionCard {
	display: flex;
	flex-direction: column;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 10px);
	background-color: var(--color-main-background);
	min-width: 0;
}

.sectionHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	min-height: 44px;
	padding: 4px 8px 4px 14px;
	border-bottom: 1px solid var(--color-border);
	background-color: var(--color-background-dark);
	border-radius: var(--border-radius-large, 10px) var(--border-radius-large, 10px) 0 0;
}

.sectionHeaderLeft {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
}

.sectionIcon {
	color: var(--color-text-maxcontrast);
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
}

.sectionTitle {
	margin: 0;
	font-size: 0.9rem;
	font-weight: 600;
	color: var(--color-main-text);
}

.addWorkBtn {
	flex-shrink: 0;
}

.sectionBody {
	display: flex;
	flex-direction: column;
	padding: 10px 14px 12px;
	min-width: 0;
}

.sectionBody :deep(.input-field),
.sectionBody :deep(.input-field__main-wrapper) {
	min-width: 0;
	max-width: 100%;
	width: 100%;
	margin: 0;
}

.emptyState {
	margin: 2px 0;
	font-size: 0.85rem;
	color: var(--color-text-maxcontrast);
}

.optionLabel {
	display: block;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.workRow {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	grid-template-areas:
		'info actions'
		'part part';
	align-items: center;
	gap: 6px 10px;
	padding: 2px;
	transition: background-color 0.15s ease;
}

@container (min-width: 480px) {
	.workRow {
		grid-template-columns: minmax(0, 1fr) 170px auto;
		grid-template-areas: 'info part actions';
	}
}

.workRowActive {
	background-color: var(--color-primary-element-light);
	border-radius: var(--border-radius, 6px);
	padding-inline: 6px;
}

.workRowInfo {
	grid-area: info;
	display: flex;
	align-items: center;
	min-width: 0;
}

.workEntryBtn {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 6px;
	width: 100%;
	min-width: 0;
	margin: 0;
	padding: 6px 8px;
	border: 1px solid transparent;
	border-radius: var(--border-radius, 6px);
	background: transparent;
	color: inherit;
	text-align: left;
	cursor: pointer;
	transition: background-color 0.15s ease, border-color 0.15s ease;
}

.workEntryBtn:hover,
.workEntryBtn:focus-visible {
	background-color: var(--color-background-hover);
	border-color: var(--color-primary-element);
}

.workEntryBtn:hover .workRowName,
.workEntryBtn:focus-visible .workRowName {
	color: var(--color-primary-element);
}

.workEntryChevron {
	color: var(--color-text-maxcontrast);
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
	transition: transform 0.15s ease, color 0.15s ease;
}

.workEntryBtn:hover .workEntryChevron,
.workEntryBtn:focus-visible .workEntryChevron {
	color: var(--color-primary-element);
	transform: translateX(2px);
}

.workRowText {
	display: flex;
	flex-direction: column;
	min-width: 0;
}

.workRowName {
	font-size: 0.9rem;
	font-weight: 500;
	color: var(--color-main-text);
	line-height: 1.3;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.workRowMeta {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
	line-height: 1.3;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.workRowPartField {
	grid-area: part;
	min-width: 0;
}

.workRowActions {
	grid-area: actions;
	display: inline-flex;
	align-items: center;
	gap: 2px;
	flex-shrink: 0;
}

.iconActionBtn {
	flex-shrink: 0;
}

.dialogBody {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 8px 4px;
}

.dialogField {
	min-width: 0;
}

.dialogField :deep(.select),
.dialogField :deep(.multiselect),
.dialogField :deep(.input-field),
.dialogField :deep(.input-field__main-wrapper) {
	min-width: 0;
	max-width: 100%;
	width: 100%;
	margin: 0;
}
</style>

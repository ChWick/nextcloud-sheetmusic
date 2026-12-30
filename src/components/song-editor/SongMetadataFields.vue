<script setup lang="ts">
import type { Arranger, Artist, Book, Composer, Genre, Key, Signature, Tag, VersionLabel, Voice, Work, Year } from '../../types/song'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import BookOpenPageVariantOutlineIcon from 'vue-material-design-icons/BookOpenPageVariantOutline.vue'
import BookmarkMultipleIcon from 'vue-material-design-icons/BookmarkMultiple.vue'
import ChevronDownIcon from 'vue-material-design-icons/ChevronDown.vue'
import ChevronRightIcon from 'vue-material-design-icons/ChevronRight.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import InformationOutlineIcon from 'vue-material-design-icons/InformationOutline.vue'
import MusicNoteIcon from 'vue-material-design-icons/MusicNote.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import StarIcon from 'vue-material-design-icons/Star.vue'
import StarOutlineIcon from 'vue-material-design-icons/StarOutline.vue'
import TagIcon from 'vue-material-design-icons/Tag.vue'
import TuneIcon from 'vue-material-design-icons/Tune.vue'
import { computed, ref, watch, type Ref } from 'vue'
import { getBookNumberKey, getWorkNumberKey } from './entity-utils'
import { formatBookOptionLabel, hasBookMetadata, matchesBookOptionSearch } from '../../utils/book-meta'
import { formatWorkBadge, formatWorkOptionLabel, hasWorkMetadata, matchesWorkOptionSearch } from '../../utils/work-meta'
import DurationInput from './DurationInput.vue'
import {
	ENTITY_COLUMNS,
	SONG_SCALAR_FIELDS,
	formatScalarInputValue,
	parseScalarInputValue,
	type SongEntityProp,
	type SongScalarFieldDef,
	type SongScalarProp,
} from '../songs/song-view-columns'

type NamedTag = { name: string, id?: number }
type BookTag = { title: string, id?: number }

const props = withDefaults(defineProps<{
	composers: Composer[]
	books: Book[]
	works?: Work[]
	artists: Artist[]
	genres: Genre[]
	keys: Key[]
	tags?: Tag[]
	years: Year[]
	signatures: Signature[]
	versionLabels?: VersionLabel[]
	voices?: Voice[]
	arrangers?: Arranger[]
	createComposerTag: (name: string) => Composer | NamedTag
	createBookTag: (title: string) => Book | BookTag
	createWorkTag?: (name: string) => Work | NamedTag
	createArtistTag: (name: string) => Artist | NamedTag
	createGenreTag: (name: string) => Genre | NamedTag
	createKeyTag: (name: string) => Key | NamedTag
	createTagOption?: (name: string) => Tag | NamedTag
	createYearTag: (name: string) => Year | NamedTag
	createSignatureTag: (name: string) => Signature | NamedTag
	createVersionLabelTag?: (name: string) => VersionLabel | NamedTag
	createVoiceTag?: (name: string) => Voice | NamedTag
	createArrangerTag?: (name: string) => Arranger | NamedTag
	/** Show inline edit buttons next to the selected Work and Books. */
	canEditEntities?: boolean
}>(), {
	composers: () => [],
	books: () => [],
	works: () => [],
	artists: () => [],
	genres: () => [],
	keys: () => [],
	tags: () => [],
	years: () => [],
	signatures: () => [],
	versionLabels: () => [],
	voices: () => [],
	arrangers: () => [],
	createWorkTag: undefined,
	createTagOption: undefined,
	createVersionLabelTag: undefined,
	createVoiceTag: undefined,
	createArrangerTag: undefined,
	canEditEntities: false,
})

const emit = defineEmits<{
	'edit-work': [work: Work | NamedTag]
	'edit-book': [book: Book | BookTag]
}>()

const selectedComposers = defineModel<Array<Composer | NamedTag>>('selectedComposers', { required: true })
const selectedBooks = defineModel<Array<Book | BookTag>>('selectedBooks', { required: true })
const selectedWorks = defineModel<Array<Work | NamedTag>>('selectedWorks', { default: () => [] })
const selectedArtists = defineModel<Array<Artist | NamedTag>>('selectedArtists', { required: true })
const selectedGenres = defineModel<Array<Genre | NamedTag>>('selectedGenres', { required: true })
const selectedKeys = defineModel<Array<Key | NamedTag>>('selectedKeys', { required: true })
const selectedTags = defineModel<Array<Tag | NamedTag>>('selectedTags', { default: () => [] })
const selectedYears = defineModel<Array<Year | NamedTag>>('selectedYears', { required: true })
const selectedSignatures = defineModel<Array<Signature | NamedTag>>('selectedSignatures', { required: true })
const selectedVersionLabels = defineModel<Array<VersionLabel | NamedTag>>('selectedVersionLabels', { default: () => [] })
const selectedVoices = defineModel<Array<Voice | NamedTag>>('selectedVoices', { default: () => [] })
const selectedArrangers = defineModel<Array<Arranger | NamedTag>>('selectedArrangers', { default: () => [] })

const opus = defineModel<string>('opus', { default: '' })
const catalogNumber = defineModel<string>('catalogNumber', { default: '' })
const songNumber = defineModel<string>('songNumber', { default: '' })
const stars = defineModel<number | null>('stars', { default: null })
const difficulty = defineModel<number | null>('difficulty', { default: null })
const duration = defineModel<number | null>('duration', { default: null })
const keywords = defineModel<string>('keywords', { required: true })
const publisher = defineModel<string>('publisher', { default: '' })
const proId = defineModel<string>('proId', { default: '' })
const medleyContents = defineModel<string>('medleyContents', { default: '' })
const custom = defineModel<string>('custom', { required: true })
const custom2 = defineModel<string>('custom2', { required: true })
const tempo = defineModel<number>('tempo', { required: true })
const bookNumbers = defineModel<Record<string, string>>('bookNumbers', { default: () => ({}) })
const workNumbers = defineModel<Record<string, string>>('workNumbers', { default: () => ({}) })

const composersById = computed(() => {
	const map = new Map<number, Composer>()
	for (const c of props.composers ?? []) {
		map.set(c.id, c)
	}
	return map
})

const selectedWork = computed<Work | NamedTag | null>(() => selectedWorks.value[0] ?? null)

const selectedWorkFull = computed<Work | null>(() => {
	const current = selectedWork.value
	if (!current) return null
	if (typeof current.id === 'number') {
		return (props.works ?? []).find((w) => w.id === current.id) ?? (current as Work)
	}
	return null
})

const selectedWorkNeedsDetails = computed(() => {
	if (!selectedWork.value) return false
	if (typeof selectedWork.value.id !== 'number' || selectedWork.value.id <= 0) return true
	return !hasWorkMetadata(selectedWorkFull.value)
})

const selectedWorkSummary = computed(() => {
	if (!selectedWorkFull.value) return ''
	return formatWorkBadge(selectedWorkFull.value, composersById.value)
})

const selectedWorkAltTitles = computed(() => selectedWorkFull.value?.altTitles?.trim() ?? '')

const composerAutoFilledFromWork = ref('')

function bookNeedsDetails(book: Book | BookTag): boolean {
	if (typeof book.id !== 'number' || book.id <= 0) return true
	return !hasBookMetadata(resolveBookForDisplay(book) as Book)
}

function onComposersModelUpdate(next: Array<Composer | NamedTag>) {
	selectedComposers.value = next
	composerAutoFilledFromWork.value = ''
}

function resolveWorkForDisplay(option: Work | NamedTag): Work | NamedTag {
	if (typeof option.id === 'number') {
		return (props.works ?? []).find((w) => w.id === option.id) ?? option
	}
	return option
}

function getWorkOptionLabel(option: Work | NamedTag): string {
	if (!option) return ''
	const full = resolveWorkForDisplay(option)
	if ('composerIds' in full || 'opus' in full || 'catalogNumber' in full) {
		return formatWorkOptionLabel(full as Work, composersById.value)
	}
	return full.name ?? ''
}

function filterWorkOption(option: Work | NamedTag, _label: string, search: string): boolean {
	if (!option) return false
	const full = resolveWorkForDisplay(option)
	return matchesWorkOptionSearch(full as Work, search, composersById.value)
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

function onSelectWork(val: Work | NamedTag | null) {
	const prevWork = selectedWorkFull.value
	selectedWorks.value = val ? [val] : []

	if (!val) {
		composerAutoFilledFromWork.value = ''
		return
	}
	if (typeof val.id !== 'number') {
		return
	}
	const fullNext = (props.works ?? []).find((w) => w.id === val.id) ?? (val as Work)
	const nextCompIds = fullNext.composerIds ?? []
	if (nextCompIds.length === 0) {
		composerAutoFilledFromWork.value = ''
		return
	}

	// Auto-fill composers when currently empty, or when they matched the previous work's default composers
	const currentCompIds = selectedComposers.value
		.map((c) => c.id)
		.filter((id): id is number => typeof id === 'number')
		.sort((a, b) => a - b)
	const prevWorkCompIds = [...(prevWork?.composerIds ?? [])].sort((a, b) => a - b)
	const matchesPrevWork = prevWorkCompIds.length > 0
		&& currentCompIds.length === prevWorkCompIds.length
		&& currentCompIds.every((id, idx) => id === prevWorkCompIds[idx])

	if (selectedComposers.value.length === 0 || matchesPrevWork) {
		const matched = nextCompIds
			.map((cid) => composersById.value.get(cid))
			.filter((c): c is Composer => Boolean(c))
		if (matched.length > 0) {
			selectedComposers.value = matched
			composerAutoFilledFromWork.value = fullNext.name
		}
	}
}

function resolveBookForDisplay(option: Book | BookTag): Book | BookTag {
	if (typeof option.id === 'number') {
		return (props.books ?? []).find((b) => b.id === option.id) ?? option
	}
	return option
}

function getBookOptionLabel(option: Book | BookTag): string {
	if (!option) return ''
	const full = resolveBookForDisplay(option)
	if ('publisher' in full || 'edition' in full || 'editor' in full || 'isbn' in full) {
		return formatBookOptionLabel(full as Book)
	}
	return full.title ?? ''
}

function filterBookOption(option: Book | BookTag, _label: string, search: string): boolean {
	if (!option) return false
	const full = resolveBookForDisplay(option)
	return matchesBookOptionSearch(full as Book, search)
}

const firstBookPublisher = computed(() => {
	for (const b of selectedBooks.value) {
		const full = resolveBookForDisplay(b) as Book
		const pub = full.publisher?.trim()
		if (pub) return pub
	}
	return ''
})

function getBookNumberValue(book: Book | BookTag): string {
	return bookNumbers.value[getBookNumberKey(book)] ?? ''
}

function setBookNumberValue(book: Book | BookTag, value: string | number) {
	const key = getBookNumberKey(book)
	bookNumbers.value = {
		...bookNumbers.value,
		[key]: String(value ?? ''),
	}
}

const unselectedBookOptions = computed<Book[]>(() => {
	const selectedKeys = new Set(selectedBooks.value.map((b) => getBookNumberKey(b)))
	const selectedTitles = new Set(selectedBooks.value.map((b) => b.title.trim().toLocaleLowerCase()))
	return (props.books ?? []).filter((b) =>
		!selectedKeys.has(getBookNumberKey(b))
		&& !selectedTitles.has(b.title.trim().toLocaleLowerCase()),
	)
})

function onAddBook(book: Book | BookTag | null) {
	if (!book || !book.title?.trim()) return
	const normTitle = book.title.trim().toLocaleLowerCase()
	const alreadyAdded = selectedBooks.value.some((b) =>
		(b.id && book.id && b.id === book.id)
		|| b.title.trim().toLocaleLowerCase() === normTitle,
	)
	if (!alreadyAdded) {
		selectedBooks.value = [...selectedBooks.value, book]
	}
}

function removeBook(book: Book | BookTag) {
	const targetKey = getBookNumberKey(book)
	selectedBooks.value = selectedBooks.value.filter((b) => getBookNumberKey(b) !== targetKey)
	if (targetKey in bookNumbers.value) {
		const next = { ...bookNumbers.value }
		delete next[targetKey]
		bookNumbers.value = next
	}
}

interface EntityFieldConfig {
	key: SongEntityProp
	model: Ref<any[]>
	options: any[]
	createOption?: (val: string) => any
	inputLabel: string
	label: string
	placeholder: string
}

const entityModels: Record<SongEntityProp, Ref<any[]>> = {
	composers: selectedComposers,
	books: selectedBooks,
	works: selectedWorks,
	artists: selectedArtists,
	genres: selectedGenres,
	keys: selectedKeys,
	tags: selectedTags,
	years: selectedYears,
	signatures: selectedSignatures,
	versionLabels: selectedVersionLabels,
	voices: selectedVoices,
	arrangers: selectedArrangers,
}

const entityFieldsByKey = computed<Record<SongEntityProp, EntityFieldConfig>>(() => {
	const createTagHandlers: Record<SongEntityProp, ((val: string) => any) | undefined> = {
		composers: props.createComposerTag,
		books: props.createBookTag,
		works: props.createWorkTag,
		artists: props.createArtistTag,
		genres: props.createGenreTag,
		keys: props.createKeyTag,
		tags: props.createTagOption,
		years: props.createYearTag,
		signatures: props.createSignatureTag,
		versionLabels: props.createVersionLabelTag,
		voices: props.createVoiceTag,
		arrangers: props.createArrangerTag,
	}
	const map = {} as Record<SongEntityProp, EntityFieldConfig>
	for (const col of ENTITY_COLUMNS) {
		map[col.songProp] = {
			key: col.songProp,
			model: entityModels[col.songProp],
			options: props[col.songProp] ?? [],
			createOption: createTagHandlers[col.songProp],
			inputLabel: col.editorInputLabel(),
			label: col.nameKey,
			placeholder: col.editorPlaceholder(),
		}
	}
	return map
})

const scalarFieldsByKey = computed<Record<SongScalarProp, SongScalarFieldDef>>(() => {
	const map = {} as Record<SongScalarProp, SongScalarFieldDef>
	for (const field of SONG_SCALAR_FIELDS) {
		map[field.key] = field
	}
	return map
})

const scalarModels: Record<SongScalarProp, Ref<any>> = {
	opus,
	catalogNumber,
	songNumber,
	stars,
	difficulty,
	duration,
	keywords,
	publisher,
	proId,
	medleyContents,
	custom,
	custom2,
}

function getScalarPlaceholder(field: SongScalarFieldDef): string {
	if (field.key === 'opus' && selectedWorkFull.value?.opus?.trim()) {
		return t(
			'sheetmusic',
			'From work: {val} (leave blank unless song differs)',
			{ val: selectedWorkFull.value.opus.trim() },
			{ escape: false },
		)
	}
	if (field.key === 'catalogNumber' && selectedWorkFull.value?.catalogNumber?.trim()) {
		return t(
			'sheetmusic',
			'From work: {val} (leave blank unless song differs)',
			{ val: selectedWorkFull.value.catalogNumber.trim() },
			{ escape: false },
		)
	}
	if (field.key === 'publisher' && firstBookPublisher.value) {
		return t(
			'sheetmusic',
			'From book: {val} (leave blank unless song differs)',
			{ val: firstBookPublisher.value },
			{ escape: false },
		)
	}
	return field.placeholder()
}

function getScalarDuplicateHint(field: SongScalarFieldDef): string {
	if (field.key === 'opus') {
		const wVal = selectedWorkFull.value?.opus?.trim()
		const sVal = opus.value.trim()
		if (wVal && sVal && sVal.toLocaleLowerCase() === wVal.toLocaleLowerCase()) {
			return t('sheetmusic', 'Already set on this work — leave blank to avoid duplicating.')
		}
	}
	if (field.key === 'catalogNumber') {
		const wVal = selectedWorkFull.value?.catalogNumber?.trim()
		const sVal = catalogNumber.value.trim()
		if (wVal && sVal && sVal.toLocaleLowerCase() === wVal.toLocaleLowerCase()) {
			return t('sheetmusic', 'Already set on this work — leave blank to avoid duplicating.')
		}
	}
	if (field.key === 'publisher') {
		const bVal = firstBookPublisher.value
		const sVal = publisher.value.trim()
		if (bVal && sVal && sVal.toLocaleLowerCase() === bVal.toLocaleLowerCase()) {
			return t('sheetmusic', 'Already set on this book — leave blank to avoid duplicating.')
		}
	}
	return ''
}

function clearDuplicateScalar(key: 'opus' | 'catalogNumber' | 'publisher') {
	scalarModels[key].value = ''
}

function getScalarModelValue(field: SongScalarFieldDef): string {
	return formatScalarInputValue(field, scalarModels[field.key].value)
}

function onScalarInput(field: SongScalarFieldDef, raw: string | number) {
	scalarModels[field.key].value = parseScalarInputValue(field, raw)
}

// Interactive 5-star Rating & 5-level Difficulty helpers
const RATING_LEVELS = [1, 2, 3, 4, 5] as const

const difficultyLabels = computed<Record<number, string>>(() => ({
	1: t('sheetmusic', 'Very Easy'),
	2: t('sheetmusic', 'Easy'),
	3: t('sheetmusic', 'Medium'),
	4: t('sheetmusic', 'Hard'),
	5: t('sheetmusic', 'Very Hard'),
}))

function toggleRating(level: number) {
	stars.value = stars.value === level ? null : level
}

function toggleDifficulty(level: number) {
	difficulty.value = difficulty.value === level ? null : level
}

// Collapsible section state (auto-expands when data is populated)
const catalogFilledCount = computed(() => {
	let count = 0
	if (opus.value.trim()) count++
	if (catalogNumber.value.trim()) count++
	if (publisher.value.trim()) count++
	if (selectedYears.value.length > 0) count++
	if (selectedArtists.value.length > 0) count++
	if (selectedVersionLabels.value.length > 0) count++
	return count
})

const catalogInheritedSummary = computed(() => {
	const parts: string[] = []
	if (!opus.value.trim() && selectedWorkFull.value?.opus?.trim()) {
		parts.push(selectedWorkFull.value.opus.trim())
	}
	if (!catalogNumber.value.trim() && selectedWorkFull.value?.catalogNumber?.trim()) {
		parts.push(selectedWorkFull.value.catalogNumber.trim())
	}
	if (!publisher.value.trim() && firstBookPublisher.value) {
		parts.push(firstBookPublisher.value)
	}
	return parts.join(' · ')
})

const hasCatalogDuplicateWarning = computed(() =>
	Boolean(
		getScalarDuplicateHint(scalarFieldsByKey.value.opus)
		|| getScalarDuplicateHint(scalarFieldsByKey.value.catalogNumber)
		|| getScalarDuplicateHint(scalarFieldsByKey.value.publisher),
	),
)

const additionalFilledCount = computed(() => {
	let count = 0
	if (keywords.value.trim()) count++
	if (proId.value.trim()) count++
	if (medleyContents.value.trim()) count++
	if (custom.value.trim()) count++
	if (custom2.value.trim()) count++
	return count
})

const catalogUserToggled = ref<boolean | null>(null)
const additionalUserToggled = ref<boolean | null>(null)

const isCatalogExpanded = computed(() => {
	if (catalogUserToggled.value !== null) return catalogUserToggled.value
	return catalogFilledCount.value > 0 || hasCatalogDuplicateWarning.value
})

const isAdditionalExpanded = computed(() => {
	if (additionalUserToggled.value !== null) return additionalUserToggled.value
	return additionalFilledCount.value > 0
})

watch(hasCatalogDuplicateWarning, (hasWarning) => {
	if (hasWarning) {
		catalogUserToggled.value = true
	}
})
</script>

<template>
	<div :class="$style.metadataSections">
		<!-- Section 1: Work, Credits & Books -->
		<section :class="$style.sectionCard" data-test="metadata-section-core">
			<header :class="$style.sectionHeaderStatic">
				<BookmarkMultipleIcon :size="18" :class="$style.sectionIcon" />
				<h3 :class="$style.sectionTitle">{{ t('sheetmusic', 'Work, Credits & Books') }}</h3>
			</header>

			<div :class="$style.sectionBody">
				<!-- Work + Part / No. + Edit -->
				<div :class="$style.formGroup">
					<div :class="$style.workFieldGroup" data-test="work-field-group">
						<div :class="$style.workSelectWrap">
							<NcSelect
								:model-value="selectedWorks[0] ?? null"
								:options="entityFieldsByKey.works.options"
								:multiple="false"
								:taggable="true"
								:clearable="true"
								:create-option="entityFieldsByKey.works.createOption"
								:filter-by="filterWorkOption"
								:input-label="entityFieldsByKey.works.inputLabel"
								:label="entityFieldsByKey.works.label"
								:track-by="entityFieldsByKey.works.label"
								:placeholder="entityFieldsByKey.works.placeholder"
								@update:model-value="onSelectWork">
								<template #option="option">
									<span :class="$style.workOptionLabel" :title="getWorkOptionLabel(option)">
										{{ getWorkOptionLabel(option) }}
									</span>
								</template>
								<template #selected-option="option">
									<span :class="$style.workOptionLabel" data-test="work-selected-label" :title="getWorkOptionLabel(option)">
										{{ getWorkOptionLabel(option) }}
									</span>
								</template>
							</NcSelect>
						</div>
						<NcButton
							v-if="selectedWork && canEditEntities"
							:variant="selectedWorkNeedsDetails ? 'secondary' : 'tertiary'"
							:class="$style.editEntityBtn"
							:title="selectedWorkNeedsDetails ? t('sheetmusic', 'Add work details') : t('sheetmusic', 'Edit work details')"
							:aria-label="selectedWorkNeedsDetails ? t('sheetmusic', 'Add work details') : t('sheetmusic', 'Edit work details')"
							data-test="edit-selected-work-btn"
							@click="emit('edit-work', resolveWorkForDisplay(selectedWork))">
							<template #icon>
								<PencilIcon :size="20" />
							</template>
							<template v-if="selectedWorkNeedsDetails">
								{{ t('sheetmusic', 'Add work details') }}
							</template>
						</NcButton>
						<div v-if="selectedWork" :class="$style.workPartNumberField" data-test="work-details-row">
							<NcTextField
								id="song-work-part-number-input"
								:value="getSelectedWorkPartNumber()"
								:model-value="getSelectedWorkPartNumber()"
								:label="t('sheetmusic', 'Part / No. in work')"
								:placeholder="t('sheetmusic', 'e.g. No. 1, Act II No. 14')"
								data-test="work-part-number-input"
								@update:value="setSelectedWorkPartNumber($event)"
								@update:model-value="setSelectedWorkPartNumber($event)" />
						</div>
					</div>
					<div
						v-if="selectedWorkSummary || selectedWorkAltTitles"
						:class="$style.workContextStrip"
						data-test="work-context-strip">
						<InformationOutlineIcon :size="15" :class="$style.workContextIcon" />
						<span :class="$style.workContextText">
							<template v-if="selectedWorkSummary">{{ selectedWorkSummary }}</template>
							<template v-if="selectedWorkSummary && selectedWorkAltTitles"> · </template>
							<template v-if="selectedWorkAltTitles">
								{{ t('sheetmusic', 'Also known as: {titles}', { titles: selectedWorkAltTitles }, { escape: false }) }}
							</template>
						</span>
					</div>
				</div>

				<!-- Composers & Arrangers -->
				<div :class="$style.twoColGrid">
					<div :class="$style.formGroup">
						<div :class="$style.composerFieldGroup">
							<NcSelect
								:model-value="selectedComposers"
								:options="entityFieldsByKey.composers.options"
								:multiple="true"
								:taggable="true"
								:create-option="entityFieldsByKey.composers.createOption"
								:close-on-select="false"
								:input-label="entityFieldsByKey.composers.inputLabel"
								:label="entityFieldsByKey.composers.label"
								:track-by="entityFieldsByKey.composers.label"
								:placeholder="entityFieldsByKey.composers.placeholder"
								@update:model-value="onComposersModelUpdate($event ?? [])" />
							<span
								v-if="composerAutoFilledFromWork"
								:class="$style.autoFillHint"
								data-test="composer-autofill-hint">
								{{ t('sheetmusic', 'Auto-filled from "{work}" — change if this piece has another composer.', { work: composerAutoFilledFromWork }, { escape: false }) }}
							</span>
						</div>
					</div>
					<div :class="$style.formGroup">
						<NcSelect
							v-model="selectedArrangers"
							:options="entityFieldsByKey.arrangers.options"
							:multiple="true"
							:taggable="true"
							:create-option="entityFieldsByKey.arrangers.createOption"
							:close-on-select="false"
							:input-label="entityFieldsByKey.arrangers.inputLabel"
							:label="entityFieldsByKey.arrangers.label"
							:track-by="entityFieldsByKey.arrangers.label"
							:placeholder="entityFieldsByKey.arrangers.placeholder" />
					</div>
				</div>

				<!-- Books / Albums -->
				<div :class="$style.formGroup">
					<div :class="[$style.booksGroupBox, selectedBooks.length === 0 && $style.booksGroupBoxEmpty]" data-test="books-group-box">
						<span v-if="selectedBooks.length > 0" :class="$style.booksFieldLabel">{{ entityFieldsByKey.books.inputLabel }}</span>
						<div
							v-if="selectedBooks.length > 0"
							:class="$style.bookRowsTable"
							data-test="book-numbers-list">
							<div
								v-for="book in selectedBooks"
								:key="getBookNumberKey(book)"
								:class="$style.bookRow"
								:data-test="`book-row-${book.id ?? book.title}`">
								<span :class="$style.bookRowTitle" :title="getBookOptionLabel(book)">
									<BookOpenPageVariantOutlineIcon :size="16" :class="$style.bookRowIcon" />
									<span :class="$style.bookRowName">{{ getBookOptionLabel(book) }}</span>
								</span>
								<div :class="$style.bookRowNumberField">
									<NcTextField
										:id="`book-number-${getBookNumberKey(book)}`"
										:value="getBookNumberValue(book)"
										:model-value="getBookNumberValue(book)"
										:label="t('sheetmusic', 'No.')"
										:placeholder="t('sheetmusic', 'No. (e.g. 201)')"
										:data-test="`book-number-input-${book.id ?? book.title}`"
										@update:value="setBookNumberValue(book, $event)"
										@update:model-value="setBookNumberValue(book, $event)" />
								</div>
								<NcButton
									v-if="canEditEntities"
									:variant="bookNeedsDetails(book) ? 'secondary' : 'tertiary'"
									:title="t('sheetmusic', 'Edit details for {book}', { book: book.title }, { escape: false })"
									:aria-label="t('sheetmusic', 'Edit details for {book}', { book: book.title }, { escape: false })"
									:data-test="`edit-book-${book.id ?? book.title}`"
									@click="emit('edit-book', resolveBookForDisplay(book))">
									<template #icon>
										<PencilIcon :size="20" />
									</template>
									<template v-if="bookNeedsDetails(book)">
										{{ t('sheetmusic', 'Add details') }}
									</template>
								</NcButton>
								<NcButton
									variant="tertiary"
									:title="t('sheetmusic', 'Remove {book}', { book: book.title }, { escape: false })"
									:aria-label="t('sheetmusic', 'Remove {book}', { book: book.title }, { escape: false })"
									:data-test="`remove-book-${book.id ?? book.title}`"
									@click="removeBook(book)">
									<template #icon>
										<CloseIcon :size="20" />
									</template>
								</NcButton>
							</div>
						</div>
						<div :class="$style.addBookSelectWrap">
							<NcSelect
								:model-value="null"
								:options="unselectedBookOptions"
								:multiple="false"
								:taggable="true"
								:create-option="createBookTag"
								:filter-by="filterBookOption"
								:clearable="false"
								:input-label="t('sheetmusic', 'Add book')"
								label="title"
								track-by="title"
								:placeholder="selectedBooks.length > 0 ? t('sheetmusic', 'Add another book…') : entityFieldsByKey.books.placeholder"
								@update:model-value="onAddBook">
								<template #option="option">
									<span :class="$style.workOptionLabel" :title="getBookOptionLabel(option)">
										{{ getBookOptionLabel(option) }}
									</span>
								</template>
								<template #selected-option="option">
									<span :class="$style.workOptionLabel" :title="getBookOptionLabel(option)">
										{{ getBookOptionLabel(option) }}
									</span>
								</template>
							</NcSelect>
						</div>
					</div>
				</div>
			</div>
		</section>

		<!-- Section 2: Musical Details -->
		<section :class="$style.sectionCard" data-test="metadata-section-musical">
			<header :class="$style.sectionHeaderStatic">
				<MusicNoteIcon :size="18" :class="$style.sectionIcon" />
				<h3 :class="$style.sectionTitle">{{ t('sheetmusic', 'Musical Details') }}</h3>
			</header>

			<div :class="$style.sectionBody">
				<div :class="$style.twoColGrid">
					<div :class="$style.formGroup">
						<NcSelect
							v-model="selectedKeys"
							:options="entityFieldsByKey.keys.options"
							:multiple="true"
							:taggable="true"
							:create-option="entityFieldsByKey.keys.createOption"
							:close-on-select="false"
							:input-label="entityFieldsByKey.keys.inputLabel"
							:label="entityFieldsByKey.keys.label"
							:track-by="entityFieldsByKey.keys.label"
							:placeholder="entityFieldsByKey.keys.placeholder" />
					</div>
					<div :class="$style.formGroup">
						<NcSelect
							v-model="selectedSignatures"
							:options="entityFieldsByKey.signatures.options"
							:multiple="true"
							:taggable="true"
							:create-option="entityFieldsByKey.signatures.createOption"
							:close-on-select="false"
							:input-label="entityFieldsByKey.signatures.inputLabel"
							:label="entityFieldsByKey.signatures.label"
							:track-by="entityFieldsByKey.signatures.label"
							:placeholder="entityFieldsByKey.signatures.placeholder" />
					</div>
				</div>

				<div :class="$style.twoColGrid">
					<div :class="$style.formGroup">
						<NcTextField
							id="song-tempo-input"
							:model-value="tempo ? String(tempo) : ''"
							type="number"
							:placeholder="t('sheetmusic', 'Tempo (BPM)…')"
							:label="t('sheetmusic', 'Tempo (BPM)')"
							@update:model-value="tempo = Number($event) || 0" />
					</div>
					<div :class="$style.formGroup">
						<DurationInput
							:id="scalarFieldsByKey.duration.editorInputId"
							v-model="duration"
							:label="t('sheetmusic', 'Duration (hh:mm:ss)')" />
					</div>
				</div>

				<div :class="$style.twoColGrid">
					<div :class="$style.formGroup">
						<NcSelect
							v-model="selectedGenres"
							:options="entityFieldsByKey.genres.options"
							:multiple="true"
							:taggable="true"
							:create-option="entityFieldsByKey.genres.createOption"
							:close-on-select="false"
							:input-label="entityFieldsByKey.genres.inputLabel"
							:label="entityFieldsByKey.genres.label"
							:track-by="entityFieldsByKey.genres.label"
							:placeholder="entityFieldsByKey.genres.placeholder" />
					</div>
					<div :class="$style.formGroup">
						<NcSelect
							v-model="selectedTags"
							:options="entityFieldsByKey.tags.options"
							:multiple="true"
							:taggable="true"
							:create-option="entityFieldsByKey.tags.createOption"
							:close-on-select="false"
							:input-label="entityFieldsByKey.tags.inputLabel"
							:label="entityFieldsByKey.tags.label"
							:track-by="entityFieldsByKey.tags.label"
							:placeholder="entityFieldsByKey.tags.placeholder" />
					</div>
				</div>

				<!-- Interactive Rating & Difficulty pickers -->
				<div :class="$style.twoColGrid">
					<div :class="$style.pickerBox" data-test="rating-picker">
						<div :class="$style.pickerHeader">
							<span :class="$style.pickerLabel">{{ t('sheetmusic', 'Rating') }}</span>
							<span v-if="stars" :class="$style.pickerValue">{{ t('sheetmusic', '{n} / 5', { n: String(stars) }) }}</span>
							<button
								v-if="stars"
								type="button"
								:class="$style.pickerClearBtn"
								:title="t('sheetmusic', 'Clear rating')"
								:aria-label="t('sheetmusic', 'Clear rating')"
								data-test="rating-clear"
								@click="stars = null">
								<CloseIcon :size="14" />
							</button>
						</div>
						<div
							:class="$style.starsRow"
							role="radiogroup"
							:aria-label="t('sheetmusic', 'Rating')">
							<button
								v-for="level in RATING_LEVELS"
								:key="level"
								type="button"
								role="radio"
								:aria-checked="stars === level"
								:aria-label="t('sheetmusic', '{n} stars', { n: String(level) })"
								:class="[$style.starBtn, (stars ?? 0) >= level && $style.starBtnActive]"
								:data-test="`rating-star-${level}`"
								@click="toggleRating(level)">
								<StarIcon v-if="(stars ?? 0) >= level" :size="20" />
								<StarOutlineIcon v-else :size="20" />
							</button>
						</div>
					</div>

					<div :class="$style.pickerBox" data-test="difficulty-picker">
						<div :class="$style.pickerHeader">
							<span :class="$style.pickerLabel">{{ t('sheetmusic', 'Difficulty') }}</span>
							<span v-if="difficulty" :class="$style.pickerValue">{{ difficultyLabels[difficulty] }}</span>
							<button
								v-if="difficulty"
								type="button"
								:class="$style.pickerClearBtn"
								:title="t('sheetmusic', 'Clear difficulty')"
								:aria-label="t('sheetmusic', 'Clear difficulty')"
								data-test="difficulty-clear"
								@click="difficulty = null">
								<CloseIcon :size="14" />
							</button>
						</div>
						<div
							:class="$style.difficultyRow"
							role="radiogroup"
							:aria-label="t('sheetmusic', 'Difficulty')">
							<button
								v-for="level in RATING_LEVELS"
								:key="level"
								type="button"
								role="radio"
								:aria-checked="difficulty === level"
								:aria-label="difficultyLabels[level]"
								:title="difficultyLabels[level]"
								:class="[$style.difficultyBtn, (difficulty ?? 0) >= level && $style.difficultyBtnActive]"
								:data-test="`difficulty-level-${level}`"
								@click="toggleDifficulty(level)">
								{{ level }}
							</button>
						</div>
					</div>
				</div>
			</div>
		</section>

		<!-- Section 3: Catalog, Publishing & Performers (Collapsible) -->
		<section :class="$style.sectionCard" data-test="metadata-section-catalog">
			<button
				type="button"
				:class="$style.sectionToggle"
				:aria-expanded="isCatalogExpanded"
				data-test="toggle-section-catalog"
				@click="catalogUserToggled = !isCatalogExpanded">
				<span :class="$style.sectionToggleLeft">
					<ChevronDownIcon v-if="isCatalogExpanded" :size="18" :class="$style.sectionChevron" />
					<ChevronRightIcon v-else :size="18" :class="$style.sectionChevron" />
					<TagIcon :size="17" :class="$style.sectionIcon" />
					<span :class="$style.sectionTitle">{{ t('sheetmusic', 'Catalog, Publishing & Performers') }}</span>
				</span>
				<span :class="$style.sectionToggleMeta">
					<span v-if="catalogFilledCount > 0" :class="$style.sectionPill">
						{{ t('sheetmusic', '{n} filled', { n: String(catalogFilledCount) }) }}
					</span>
					<span v-else-if="catalogInheritedSummary" :class="$style.sectionPillMuted" data-test="catalog-inherited-pill">
						{{ t('sheetmusic', 'Inherited: {summary}', { summary: catalogInheritedSummary }, { escape: false }) }}
					</span>
				</span>
			</button>

			<div v-show="isCatalogExpanded" :class="$style.sectionBody">
				<div :class="$style.twoColGrid">
					<div :class="$style.formGroup">
						<NcTextField
							:id="scalarFieldsByKey.opus.editorInputId"
							:value="getScalarModelValue(scalarFieldsByKey.opus)"
							:model-value="getScalarModelValue(scalarFieldsByKey.opus)"
							:type="scalarFieldsByKey.opus.type"
							:placeholder="getScalarPlaceholder(scalarFieldsByKey.opus)"
							:label="scalarFieldsByKey.opus.inputLabel()"
							@update:value="onScalarInput(scalarFieldsByKey.opus, $event)"
							@update:model-value="onScalarInput(scalarFieldsByKey.opus, $event)" />
						<div
							v-if="getScalarDuplicateHint(scalarFieldsByKey.opus)"
							:class="$style.duplicateHintRow"
							data-test="scalar-duplicate-hint-opus">
							<span :class="$style.duplicateHint">{{ getScalarDuplicateHint(scalarFieldsByKey.opus) }}</span>
							<button
								type="button"
								:class="$style.clearDuplicateBtn"
								data-test="clear-duplicate-opus"
								@click="clearDuplicateScalar('opus')">
								{{ t('sheetmusic', 'Clear duplicate') }}
							</button>
						</div>
					</div>
					<div :class="$style.formGroup">
						<NcTextField
							:id="scalarFieldsByKey.catalogNumber.editorInputId"
							:value="getScalarModelValue(scalarFieldsByKey.catalogNumber)"
							:model-value="getScalarModelValue(scalarFieldsByKey.catalogNumber)"
							:type="scalarFieldsByKey.catalogNumber.type"
							:placeholder="getScalarPlaceholder(scalarFieldsByKey.catalogNumber)"
							:label="scalarFieldsByKey.catalogNumber.inputLabel()"
							@update:value="onScalarInput(scalarFieldsByKey.catalogNumber, $event)"
							@update:model-value="onScalarInput(scalarFieldsByKey.catalogNumber, $event)" />
						<div
							v-if="getScalarDuplicateHint(scalarFieldsByKey.catalogNumber)"
							:class="$style.duplicateHintRow"
							data-test="scalar-duplicate-hint-catalogNumber">
							<span :class="$style.duplicateHint">{{ getScalarDuplicateHint(scalarFieldsByKey.catalogNumber) }}</span>
							<button
								type="button"
								:class="$style.clearDuplicateBtn"
								data-test="clear-duplicate-catalogNumber"
								@click="clearDuplicateScalar('catalogNumber')">
								{{ t('sheetmusic', 'Clear duplicate') }}
							</button>
						</div>
					</div>
				</div>

				<div :class="$style.twoColGrid">
					<div :class="$style.formGroup">
						<NcTextField
							:id="scalarFieldsByKey.publisher.editorInputId"
							:value="getScalarModelValue(scalarFieldsByKey.publisher)"
							:model-value="getScalarModelValue(scalarFieldsByKey.publisher)"
							:type="scalarFieldsByKey.publisher.type"
							:placeholder="getScalarPlaceholder(scalarFieldsByKey.publisher)"
							:label="scalarFieldsByKey.publisher.inputLabel()"
							@update:value="onScalarInput(scalarFieldsByKey.publisher, $event)"
							@update:model-value="onScalarInput(scalarFieldsByKey.publisher, $event)" />
						<div
							v-if="getScalarDuplicateHint(scalarFieldsByKey.publisher)"
							:class="$style.duplicateHintRow"
							data-test="scalar-duplicate-hint-publisher">
							<span :class="$style.duplicateHint">{{ getScalarDuplicateHint(scalarFieldsByKey.publisher) }}</span>
							<button
								type="button"
								:class="$style.clearDuplicateBtn"
								data-test="clear-duplicate-publisher"
								@click="clearDuplicateScalar('publisher')">
								{{ t('sheetmusic', 'Clear duplicate') }}
							</button>
						</div>
					</div>
					<div :class="$style.formGroup">
						<NcSelect
							v-model="selectedYears"
							:options="entityFieldsByKey.years.options"
							:multiple="true"
							:taggable="true"
							:create-option="entityFieldsByKey.years.createOption"
							:close-on-select="false"
							:input-label="entityFieldsByKey.years.inputLabel"
							:label="entityFieldsByKey.years.label"
							:track-by="entityFieldsByKey.years.label"
							:placeholder="entityFieldsByKey.years.placeholder" />
					</div>
				</div>

				<div :class="$style.twoColGrid">
					<div :class="$style.formGroup">
						<NcSelect
							v-model="selectedArtists"
							:options="entityFieldsByKey.artists.options"
							:multiple="true"
							:taggable="true"
							:create-option="entityFieldsByKey.artists.createOption"
							:close-on-select="false"
							:input-label="entityFieldsByKey.artists.inputLabel"
							:label="entityFieldsByKey.artists.label"
							:track-by="entityFieldsByKey.artists.label"
							:placeholder="entityFieldsByKey.artists.placeholder" />
					</div>
					<div :class="$style.formGroup">
						<NcSelect
							v-model="selectedVersionLabels"
							:options="entityFieldsByKey.versionLabels.options"
							:multiple="true"
							:taggable="true"
							:create-option="entityFieldsByKey.versionLabels.createOption"
							:close-on-select="false"
							:input-label="entityFieldsByKey.versionLabels.inputLabel"
							:label="entityFieldsByKey.versionLabels.label"
							:track-by="entityFieldsByKey.versionLabels.label"
							:placeholder="entityFieldsByKey.versionLabels.placeholder" />
					</div>
				</div>
			</div>
		</section>

		<!-- Section 4: Additional & Custom Fields (Collapsible) -->
		<section :class="$style.sectionCard" data-test="metadata-section-additional">
			<button
				type="button"
				:class="$style.sectionToggle"
				:aria-expanded="isAdditionalExpanded"
				data-test="toggle-section-additional"
				@click="additionalUserToggled = !isAdditionalExpanded">
				<span :class="$style.sectionToggleLeft">
					<ChevronDownIcon v-if="isAdditionalExpanded" :size="18" :class="$style.sectionChevron" />
					<ChevronRightIcon v-else :size="18" :class="$style.sectionChevron" />
					<TuneIcon :size="17" :class="$style.sectionIcon" />
					<span :class="$style.sectionTitle">{{ t('sheetmusic', 'Additional & Custom Fields') }}</span>
				</span>
				<span v-if="additionalFilledCount > 0" :class="$style.sectionPill">
					{{ t('sheetmusic', '{n} filled', { n: String(additionalFilledCount) }) }}
				</span>
			</button>

			<div v-show="isAdditionalExpanded" :class="$style.sectionBody">
				<div :class="$style.formGroup">
					<NcTextField
						:id="scalarFieldsByKey.keywords.editorInputId"
						:value="getScalarModelValue(scalarFieldsByKey.keywords)"
						:model-value="getScalarModelValue(scalarFieldsByKey.keywords)"
						:type="scalarFieldsByKey.keywords.type"
						:placeholder="getScalarPlaceholder(scalarFieldsByKey.keywords)"
						:label="scalarFieldsByKey.keywords.inputLabel()"
						@update:value="onScalarInput(scalarFieldsByKey.keywords, $event)"
						@update:model-value="onScalarInput(scalarFieldsByKey.keywords, $event)" />
				</div>

				<div :class="$style.twoColGrid">
					<div :class="$style.formGroup">
						<NcTextField
							:id="scalarFieldsByKey.proId.editorInputId"
							:value="getScalarModelValue(scalarFieldsByKey.proId)"
							:model-value="getScalarModelValue(scalarFieldsByKey.proId)"
							:type="scalarFieldsByKey.proId.type"
							:placeholder="getScalarPlaceholder(scalarFieldsByKey.proId)"
							:label="scalarFieldsByKey.proId.inputLabel()"
							@update:value="onScalarInput(scalarFieldsByKey.proId, $event)"
							@update:model-value="onScalarInput(scalarFieldsByKey.proId, $event)" />
					</div>
					<div :class="$style.formGroup">
						<NcTextField
							:id="scalarFieldsByKey.medleyContents.editorInputId"
							:value="getScalarModelValue(scalarFieldsByKey.medleyContents)"
							:model-value="getScalarModelValue(scalarFieldsByKey.medleyContents)"
							:type="scalarFieldsByKey.medleyContents.type"
							:placeholder="getScalarPlaceholder(scalarFieldsByKey.medleyContents)"
							:label="scalarFieldsByKey.medleyContents.inputLabel()"
							@update:value="onScalarInput(scalarFieldsByKey.medleyContents, $event)"
							@update:model-value="onScalarInput(scalarFieldsByKey.medleyContents, $event)" />
					</div>
				</div>

				<div :class="$style.twoColGrid">
					<div :class="$style.formGroup">
						<NcTextField
							:id="scalarFieldsByKey.custom.editorInputId"
							:value="getScalarModelValue(scalarFieldsByKey.custom)"
							:model-value="getScalarModelValue(scalarFieldsByKey.custom)"
							:type="scalarFieldsByKey.custom.type"
							:placeholder="getScalarPlaceholder(scalarFieldsByKey.custom)"
							:label="scalarFieldsByKey.custom.inputLabel()"
							@update:value="onScalarInput(scalarFieldsByKey.custom, $event)"
							@update:model-value="onScalarInput(scalarFieldsByKey.custom, $event)" />
					</div>
					<div :class="$style.formGroup">
						<NcTextField
							:id="scalarFieldsByKey.custom2.editorInputId"
							:value="getScalarModelValue(scalarFieldsByKey.custom2)"
							:model-value="getScalarModelValue(scalarFieldsByKey.custom2)"
							:type="scalarFieldsByKey.custom2.type"
							:placeholder="getScalarPlaceholder(scalarFieldsByKey.custom2)"
							:label="scalarFieldsByKey.custom2.inputLabel()"
							@update:value="onScalarInput(scalarFieldsByKey.custom2, $event)"
							@update:model-value="onScalarInput(scalarFieldsByKey.custom2, $event)" />
					</div>
				</div>
			</div>
		</section>
	</div>
</template>

<style module>
.metadataSections {
	display: flex;
	flex-direction: column;
	gap: 14px;
	min-width: 0;
	container-type: inline-size;
}

.sectionCard {
	display: flex;
	flex-direction: column;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 10px);
	background-color: var(--color-main-background);
	min-width: 0;
}

.sectionHeaderStatic {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 10px 14px;
	border-bottom: 1px solid var(--color-border);
	background-color: var(--color-background-dark);
	border-radius: var(--border-radius-large, 10px) var(--border-radius-large, 10px) 0 0;
}

.sectionToggle {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	width: 100%;
	margin: 0;
	padding: 10px 14px;
	border: 0;
	border-radius: var(--border-radius-large, 10px);
	background-color: var(--color-background-dark);
	color: var(--color-main-text);
	cursor: pointer;
	text-align: left;
	transition: background-color 0.15s ease;
}

.sectionToggle:hover {
	background-color: var(--color-background-hover);
}

.sectionToggle[aria-expanded='true'] {
	border-bottom: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 10px) var(--border-radius-large, 10px) 0 0;
}

.sectionToggleLeft {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
}

.sectionToggleMeta {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	flex-shrink: 0;
	max-width: 55%;
}

.sectionChevron,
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

.sectionPill {
	display: inline-flex;
	align-items: center;
	padding: 2px 8px;
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-text-dark, var(--color-main-text));
	font-size: 0.75rem;
	font-weight: 600;
	white-space: nowrap;
}

.sectionPillMuted {
	display: inline-flex;
	align-items: center;
	padding: 2px 8px;
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-main-background);
	border: 1px solid var(--color-border);
	color: var(--color-text-maxcontrast);
	font-size: 0.75rem;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	max-width: 100%;
}

.sectionBody {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 12px 14px 14px;
	min-width: 0;
}

.twoColGrid {
	display: grid;
	grid-template-columns: 1fr;
	gap: 12px;
	min-width: 0;
}

@container (min-width: 520px) {
	.twoColGrid {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
}

.formGroup {
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 0;
	position: relative;
}

.formGroup:focus-within {
	z-index: 10;
}

.formGroup :deep(.input-field),
.formGroup :deep(.input-field__main-wrapper),
.formGroup :deep(.vs__dropdown-toggle) {
	min-width: 0;
	max-width: 100%;
	width: 100%;
	margin: 0;
}

.workFieldGroup {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-end;
	gap: 8px 12px;
	min-width: 0;
}

.workSelectWrap {
	flex: 1 1 240px;
	min-width: 0;
}

.workOptionLabel {
	display: block;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.workPartNumberField {
	flex: 0 1 200px;
	min-width: 150px;
}

.editEntityBtn {
	flex-shrink: 0;
}

.workContextStrip {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 5px 10px;
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-background-dark);
	color: var(--color-text-maxcontrast);
	font-size: 0.8rem;
	line-height: 1.35;
}

.workContextIcon {
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
}

.workContextText {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
}

.composerFieldGroup {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}

.autoFillHint {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
}

.booksGroupBox {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 10px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background-color: var(--color-background-dark);
}

.booksGroupBoxEmpty {
	padding: 0;
	border: 0;
	background-color: transparent;
}

.booksFieldLabel {
	font-size: 0.85rem;
	font-weight: 600;
	color: var(--color-main-text);
}

.addBookSelectWrap {
	min-width: 0;
}

.bookRowsTable {
	display: flex;
	flex-direction: column;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background-color: var(--color-main-background);
	overflow: hidden;
}

.bookRow {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px 8px;
	padding: 6px 8px 6px 12px;
	transition: background-color 0.15s ease;
}

.bookRow + .bookRow {
	border-top: 1px solid var(--color-border);
}

.bookRow:hover {
	background-color: var(--color-background-hover);
}

.bookRowTitle {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	flex: 1 1 180px;
	min-width: 0;
	font-size: 0.9rem;
	font-weight: 500;
	color: var(--color-main-text);
}

.bookRowIcon {
	color: var(--color-text-maxcontrast);
	flex-shrink: 0;
}

.bookRowName {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.bookRowNumberField {
	flex: 0 1 130px;
	min-width: 100px;
}

.pickerBox {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 8px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background-color: var(--color-background-dark);
	min-width: 0;
}

.pickerHeader {
	display: flex;
	align-items: center;
	gap: 6px;
	min-height: 20px;
}

.pickerLabel {
	font-size: 0.82rem;
	font-weight: 600;
	color: var(--color-main-text);
}

.pickerValue {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
	margin-inline-start: auto;
}

.pickerClearBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 20px;
	height: 20px;
	padding: 0;
	margin: 0;
	border: 0;
	border-radius: var(--border-radius-pill, 999px);
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
}

.pickerClearBtn:hover {
	background-color: var(--color-background-hover);
	color: var(--color-main-text);
}

.starsRow {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}

.starBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: var(--default-clickable-area, 40px);
	height: var(--default-clickable-area, 40px);
	padding: 0;
	margin: 0;
	border: 1px solid transparent;
	border-radius: var(--border-radius, 6px);
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
	transition: background-color 0.12s ease, color 0.12s ease;
}

.starBtn:hover {
	background-color: var(--color-background-hover);
	color: var(--color-primary-element);
}

.starBtnActive {
	color: var(--color-warning);
}

.difficultyRow {
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	gap: 6px;
}

.difficultyBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-height: var(--default-clickable-area, 40px);
	padding: 0;
	margin: 0;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.9rem;
	font-weight: 600;
	cursor: pointer;
	transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}

.difficultyBtn:hover {
	background-color: var(--color-background-hover);
	border-color: var(--color-primary-element);
}

.difficultyBtnActive {
	background-color: var(--color-primary-element);
	border-color: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

.duplicateHintRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 6px 10px;
}

.duplicateHint {
	font-size: 0.78rem;
	color: var(--color-warning-text, var(--color-text-maxcontrast));
}

.clearDuplicateBtn {
	padding: 2px 8px;
	margin: 0;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 0.75rem;
	font-weight: 600;
	cursor: pointer;
}

.clearDuplicateBtn:hover {
	background-color: var(--color-background-hover);
	border-color: var(--color-primary-element);
}
</style>

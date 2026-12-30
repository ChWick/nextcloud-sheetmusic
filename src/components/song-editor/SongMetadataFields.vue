<script setup lang="ts">
import type { Arranger, Artist, Book, Composer, Genre, Key, Signature, Tag, VersionLabel, Voice, Work, Year } from '../../types/song'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import BookmarkMultipleIcon from 'vue-material-design-icons/BookmarkMultiple.vue'
import ChevronDownIcon from 'vue-material-design-icons/ChevronDown.vue'
import ChevronRightIcon from 'vue-material-design-icons/ChevronRight.vue'
import MusicNoteIcon from 'vue-material-design-icons/MusicNote.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import TagIcon from 'vue-material-design-icons/Tag.vue'
import TuneIcon from 'vue-material-design-icons/Tune.vue'
import { computed, ref, watch, type Ref } from 'vue'
import { resolveBookById } from '../../utils/book-meta'
import { formatWorkOptionLabel, hasWorkMetadata, indexComposersById, matchesWorkOptionSearch, resolveWorkById } from '../../utils/work-meta'
import {
	ENTITY_COLUMNS,
	SONG_SCALAR_FIELDS,
	type SongEntityProp,
	type SongScalarFieldDef,
	type SongScalarProp,
} from '../songs/song-view-columns'
import DurationInput from './DurationInput.vue'
import SongBooksField from './SongBooksField.vue'
import SongRatingDifficultyPickers from './SongRatingDifficultyPickers.vue'
import SongScalarField from './SongScalarField.vue'
import { getWorkNumberKey } from './entity-utils'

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
	/** Show inline edit buttons next to the selected Work and clickable Book entries. */
	canEditEntities?: boolean
	/** Key of the book currently open in the BookDetailsSidebar (for active row styling). */
	activeBookKey?: string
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
	activeBookKey: '',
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

const composersById = computed(() => indexComposersById(props.composers))

const selectedWork = computed<Work | NamedTag | null>(() => selectedWorks.value[0] ?? null)

const selectedWorkFull = computed<Work | null>(() => {
	const current = selectedWork.value
	if (!current || typeof current.id !== 'number') return null
	return resolveWorkById(current, props.works) as Work
})

const selectedWorkNeedsDetails = computed(() => {
	if (!selectedWork.value) return false
	if (typeof selectedWork.value.id !== 'number' || selectedWork.value.id <= 0) return true
	return !hasWorkMetadata(selectedWorkFull.value)
})

const selectedWorkAltTitles = computed(() => selectedWorkFull.value?.altTitles?.trim() ?? '')

const composerAutoFilledFromWork = ref('')

function onComposersModelUpdate(next: Array<Composer | NamedTag>) {
	selectedComposers.value = next
	composerAutoFilledFromWork.value = ''
}

function getWorkOptionLabel(option: Work | NamedTag): string {
	if (!option) return ''
	const full = resolveWorkById(option, props.works)
	if ('composerIds' in full || 'opus' in full || 'catalogNumber' in full) {
		return formatWorkOptionLabel(full as Work, composersById.value)
	}
	return full.name ?? ''
}

function filterWorkOption(option: Work | NamedTag, _label: string, search: string): boolean {
	if (!option) return false
	return matchesWorkOptionSearch(resolveWorkById(option, props.works) as Work, search, composersById.value)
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
	const fullNext = resolveWorkById(val, props.works) as Work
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

const firstBookPublisher = computed(() => {
	for (const b of selectedBooks.value) {
		const full = resolveBookById(b, props.books) as Book
		const pub = full.publisher?.trim()
		if (pub) return pub
	}
	return ''
})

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

const opusPlaceholder = computed(() => {
	const wVal = selectedWorkFull.value?.opus?.trim()
	return wVal
		? t('sheetmusic', 'From work: {val} (leave blank unless song differs)', { val: wVal }, { escape: false })
		: scalarFieldsByKey.value.opus.placeholder()
})

const catalogNumberPlaceholder = computed(() => {
	const wVal = selectedWorkFull.value?.catalogNumber?.trim()
	return wVal
		? t('sheetmusic', 'From work: {val} (leave blank unless song differs)', { val: wVal }, { escape: false })
		: scalarFieldsByKey.value.catalogNumber.placeholder()
})

const publisherPlaceholder = computed(() => {
	const bVal = firstBookPublisher.value
	return bVal
		? t('sheetmusic', 'From book: {val} (leave blank unless song differs)', { val: bVal }, { escape: false })
		: scalarFieldsByKey.value.publisher.placeholder()
})

const opusDuplicateHint = computed(() => {
	const wVal = selectedWorkFull.value?.opus?.trim()
	const sVal = opus.value.trim()
	return wVal && sVal && sVal.toLocaleLowerCase() === wVal.toLocaleLowerCase()
		? t('sheetmusic', 'Already set on this work — leave blank to avoid duplicating.')
		: ''
})

const catalogNumberDuplicateHint = computed(() => {
	const wVal = selectedWorkFull.value?.catalogNumber?.trim()
	const sVal = catalogNumber.value.trim()
	return wVal && sVal && sVal.toLocaleLowerCase() === wVal.toLocaleLowerCase()
		? t('sheetmusic', 'Already set on this work — leave blank to avoid duplicating.')
		: ''
})

const publisherDuplicateHint = computed(() => {
	const bVal = firstBookPublisher.value
	const sVal = publisher.value.trim()
	return bVal && sVal && sVal.toLocaleLowerCase() === bVal.toLocaleLowerCase()
		? t('sheetmusic', 'Already set on this book — leave blank to avoid duplicating.')
		: ''
})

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
	Boolean(opusDuplicateHint.value || catalogNumberDuplicateHint.value || publisherDuplicateHint.value),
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
		<!-- Section 1: Work & Credits -->
		<section :class="$style.sectionCard" data-test="metadata-section-core">
			<header :class="$style.sectionHeaderStatic">
				<BookmarkMultipleIcon :size="18" :class="$style.sectionIcon" />
				<h3 :class="$style.sectionTitle">{{ t('sheetmusic', 'Work & Credits') }}</h3>
			</header>

			<div :class="$style.sectionBody">
				<!-- Work + Part / No. in work -->
				<div :class="$style.formGroup">
					<div
						:class="[$style.workRow, selectedWork && $style.workRowWithPart]"
						data-test="work-field-group">
						<div :class="$style.workSelectRow">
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
								variant="tertiary"
								:class="$style.iconActionBtn"
								:title="selectedWorkNeedsDetails ? t('sheetmusic', 'Add work details') : t('sheetmusic', 'Edit work details')"
								:aria-label="selectedWorkNeedsDetails ? t('sheetmusic', 'Add work details') : t('sheetmusic', 'Edit work details')"
								data-test="edit-selected-work-btn"
								@click="emit('edit-work', resolveWorkById(selectedWork, props.works))">
								<template #icon>
									<PencilIcon :size="20" />
								</template>
							</NcButton>
						</div>
						<div v-if="selectedWork" :class="$style.workPartNumberField" data-test="work-details-row">
							<NcTextField
								id="song-work-part-number-input"
								:model-value="getSelectedWorkPartNumber()"
								:label="t('sheetmusic', 'Part / No. in work')"
								:placeholder="t('sheetmusic', 'e.g. No. 1, Act II No. 14')"
								data-test="work-part-number-input"
								@update:model-value="setSelectedWorkPartNumber($event)" />
						</div>
					</div>
					<span
						v-if="selectedWorkAltTitles"
						:class="$style.fieldCaption"
						data-test="work-alt-titles-hint">
						{{ t('sheetmusic', 'Also known as: {titles}', { titles: selectedWorkAltTitles }, { escape: false }) }}
					</span>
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
								:class="$style.fieldCaption"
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
			</div>
		</section>

		<!-- Section 2: Books / Albums -->
		<SongBooksField
			v-model:selected-books="selectedBooks"
			v-model:book-numbers="bookNumbers"
			:books="books"
			:create-book-tag="createBookTag"
			:input-label="entityFieldsByKey.books.inputLabel"
			:placeholder="entityFieldsByKey.books.placeholder"
			:can-edit-entities="canEditEntities"
			:active-book-key="activeBookKey"
			@edit-book="emit('edit-book', $event)" />

		<!-- Section 3: Musical Details -->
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

				<SongRatingDifficultyPickers
					v-model:stars="stars"
					v-model:difficulty="difficulty" />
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
					<SongScalarField
						v-model="opus"
						:field="scalarFieldsByKey.opus"
						:placeholder="opusPlaceholder"
						:duplicate-hint="opusDuplicateHint"
						@clear-duplicate="opus = ''" />
					<SongScalarField
						v-model="catalogNumber"
						:field="scalarFieldsByKey.catalogNumber"
						:placeholder="catalogNumberPlaceholder"
						:duplicate-hint="catalogNumberDuplicateHint"
						@clear-duplicate="catalogNumber = ''" />
				</div>

				<div :class="$style.twoColGrid">
					<SongScalarField
						v-model="publisher"
						:field="scalarFieldsByKey.publisher"
						:placeholder="publisherPlaceholder"
						:duplicate-hint="publisherDuplicateHint"
						@clear-duplicate="publisher = ''" />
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
				<SongScalarField
					v-model="keywords"
					:field="scalarFieldsByKey.keywords" />

				<div :class="$style.twoColGrid">
					<SongScalarField
						v-model="proId"
						:field="scalarFieldsByKey.proId" />
					<SongScalarField
						v-model="medleyContents"
						:field="scalarFieldsByKey.medleyContents" />
				</div>

				<div :class="$style.twoColGrid">
					<SongScalarField
						v-model="custom"
						:field="scalarFieldsByKey.custom" />
					<SongScalarField
						v-model="custom2"
						:field="scalarFieldsByKey.custom2" />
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
	border: 1px solid var(--color-primary-element);
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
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
.formGroup :deep(.vs__dropdown-toggle),
.formGroup :deep(.select),
.formGroup :deep(.multiselect) {
	min-width: 0;
	max-width: 100%;
	width: 100%;
	margin: 0;
}

.workRow {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	align-items: center;
	gap: 10px 12px;
	min-width: 0;
}

@container (min-width: 520px) {
	.workRowWithPart {
		grid-template-columns: minmax(0, 1fr) minmax(170px, 220px);
	}
}

.workSelectRow {
	display: flex;
	align-items: center;
	gap: 4px;
	min-width: 0;
}

.workSelectWrap {
	flex: 1 1 auto;
	min-width: 0;
}

.workOptionLabel {
	display: block;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.workPartNumberField {
	min-width: 0;
}

.iconActionBtn {
	flex-shrink: 0;
}

.fieldCaption {
	font-size: 0.78rem;
	line-height: 1.35;
	color: var(--color-text-maxcontrast);
}

.composerFieldGroup {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}
</style>

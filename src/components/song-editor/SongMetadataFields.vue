<script setup lang="ts">
import type { Arranger, Artist, Book, Composer, Genre, Key, Signature, Tag, VersionLabel, Voice, Work, Year } from '../../types/song'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import BookOpenPageVariantOutlineIcon from 'vue-material-design-icons/BookOpenPageVariantOutline.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import { computed, type Ref } from 'vue'
import { getBookNumberKey } from './entity-utils'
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
})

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

const visibleScalarFields = computed(() =>
	SONG_SCALAR_FIELDS.filter((field) => field.key !== 'songNumber'),
)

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

const entityFields = computed(() => {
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
	return ENTITY_COLUMNS
		.filter((col) => col.songProp !== 'voices')
		.map((col) => ({
			key: col.songProp,
			model: entityModels[col.songProp],
			options: props[col.songProp] ?? [],
			createOption: createTagHandlers[col.songProp],
			inputLabel: col.editorInputLabel(),
			label: col.nameKey,
			placeholder: col.editorPlaceholder(),
		}))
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

function getScalarModelValue(field: SongScalarFieldDef): string {
	return formatScalarInputValue(field, scalarModels[field.key].value)
}

function onScalarInput(field: SongScalarFieldDef, raw: string | number) {
	scalarModels[field.key].value = parseScalarInputValue(field, raw)
}
</script>

<template>
	<div>
		<div v-for="field in entityFields" :key="field.key" :class="$style.formGroup">
			<div v-if="field.key === 'books'" :class="$style.booksGroupBox" data-test="books-group-box">
				<span :class="$style.booksFieldLabel">{{ field.inputLabel }}</span>
				<div
					v-if="selectedBooks.length > 0"
					:class="$style.bookRowsTable"
					data-test="book-numbers-list">
					<div
						v-for="book in selectedBooks"
						:key="getBookNumberKey(book)"
						:class="$style.bookRow"
						:data-test="`book-row-${book.id ?? book.title}`">
						<span :class="$style.bookRowTitle" :title="book.title">
							<BookOpenPageVariantOutlineIcon :size="16" :class="$style.bookRowIcon" />
							<span :class="$style.bookRowName">{{ book.title }}</span>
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
							size="small"
							variant="tertiary"
							:title="t('sheetmusic', 'Remove {book}', { book: book.title }, { escape: false })"
							:aria-label="t('sheetmusic', 'Remove {book}', { book: book.title }, { escape: false })"
							:data-test="`remove-book-${book.id ?? book.title}`"
							@click="removeBook(book)">
							<template #icon>
								<CloseIcon :size="16" />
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
						:clearable="false"
						:input-label="t('sheetmusic', 'Add book')"
						label="title"
						track-by="title"
						:placeholder="selectedBooks.length > 0 ? t('sheetmusic', 'Add another book…') : field.placeholder"
						@update:model-value="onAddBook" />
				</div>
			</div>
			<NcSelect
				v-else-if="field.key === 'works'"
				:model-value="selectedWorks[0] ?? null"
				:options="field.options"
				:multiple="false"
				:taggable="true"
				:clearable="true"
				:create-option="field.createOption"
				:input-label="field.inputLabel"
				:label="field.label"
				:track-by="field.label"
				:placeholder="field.placeholder"
				@update:model-value="(val: any) => { selectedWorks = val ? [val] : [] }" />
			<NcSelect
				v-else
				v-model="field.model.value"
				:options="field.options"
				:multiple="true"
				:taggable="true"
				:create-option="field.createOption"
				:close-on-select="false"
				:input-label="field.inputLabel"
				:label="field.label"
				:track-by="field.label"
				:placeholder="field.placeholder" />
		</div>

		<div :class="$style.attributesGrid">
			<div v-for="field in visibleScalarFields" :key="field.key" :class="$style.formGroup">
				<DurationInput
					v-if="field.key === 'duration'"
					:id="field.editorInputId"
					v-model="duration"
					:label="t('sheetmusic', 'Duration (hh:mm:ss)')" />
				<NcTextField
					v-else
					:id="field.editorInputId"
					:value="getScalarModelValue(field)"
					:model-value="getScalarModelValue(field)"
					:type="field.type"
					:min="field.min"
					:max="field.max"
					:placeholder="field.placeholder()"
					:label="field.inputLabel()"
					@update:value="onScalarInput(field, $event)"
					@update:model-value="onScalarInput(field, $event)" />
			</div>
			<div :class="$style.formGroup">
				<NcTextField
					id="song-tempo-input"
					:model-value="tempo ? String(tempo) : ''"
					type="number"
					:placeholder="t('sheetmusic', 'Tempo (BPM)…')"
					:label="t('sheetmusic', 'Tempo (BPM)')"
					@update:model-value="tempo = Number($event) || 0" />
			</div>
		</div>
	</div>
</template>

<style module>
.formGroup {
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 0;
	position: relative;
}

.attributesGrid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
	gap: 12px;
}

.formGroup:focus-within {
	z-index: 10;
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
	align-items: center;
	gap: 8px;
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
	flex: 1 1 auto;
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
	flex: 0 0 140px;
	min-width: 110px;
}
</style>

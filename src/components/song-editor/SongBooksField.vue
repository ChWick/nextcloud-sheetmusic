<script setup lang="ts">
import type { Book } from '../../types/song'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import BookOpenPageVariantOutlineIcon from 'vue-material-design-icons/BookOpenPageVariantOutline.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import { computed } from 'vue'
import { formatBookBadge, formatBookOptionLabel, hasBookMetadata, matchesBookOptionSearch, resolveBookById } from '../../utils/book-meta'
import { getBookNumberKey } from './entity-utils'

type BookTag = { title: string, id?: number }

const props = withDefaults(defineProps<{
	books: Book[]
	createBookTag: (title: string) => Book | BookTag
	inputLabel: string
	placeholder: string
	canEditEntities?: boolean
}>(), {
	books: () => [],
	canEditEntities: false,
})

const emit = defineEmits<{
	'edit-book': [book: Book | BookTag]
}>()

const selectedBooks = defineModel<Array<Book | BookTag>>('selectedBooks', { required: true })
const bookNumbers = defineModel<Record<string, string>>('bookNumbers', { default: () => ({}) })

function resolveBook(option: Book | BookTag): Book | BookTag {
	return resolveBookById(option, props.books)
}

function bookNeedsDetails(book: Book | BookTag): boolean {
	if (typeof book.id !== 'number' || book.id <= 0) return true
	return !hasBookMetadata(resolveBook(book) as Book)
}

function getBookMetadataSubtitle(book: Book | BookTag): string {
	const full = resolveBook(book)
	if ('publisher' in full || 'edition' in full || 'editor' in full || 'isbn' in full) {
		return formatBookBadge(full as Book)
	}
	return ''
}

function getBookOptionLabel(option: Book | BookTag): string {
	if (!option) return ''
	const full = resolveBook(option)
	if ('publisher' in full || 'edition' in full || 'editor' in full || 'isbn' in full) {
		return formatBookOptionLabel(full as Book)
	}
	return full.title ?? ''
}

function filterBookOption(option: Book | BookTag, _label: string, search: string): boolean {
	if (!option) return false
	return matchesBookOptionSearch(resolveBook(option) as Book, search)
}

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
</script>

<template>
	<div :class="$style.booksField" data-test="books-section">
		<div :class="$style.booksSelectWrap">
			<NcSelect
				:model-value="null"
				:options="unselectedBookOptions"
				:multiple="false"
				:taggable="true"
				:create-option="createBookTag"
				:filter-by="filterBookOption"
				:clearable="false"
				:input-label="inputLabel"
				label="title"
				track-by="title"
				:placeholder="selectedBooks.length > 0 ? t('sheetmusic', 'Add another book…') : placeholder"
				@update:model-value="onAddBook">
				<template #option="option">
					<span :class="$style.optionLabel" :title="getBookOptionLabel(option)">
						{{ getBookOptionLabel(option) }}
					</span>
				</template>
				<template #selected-option="option">
					<span :class="$style.optionLabel" :title="getBookOptionLabel(option)">
						{{ getBookOptionLabel(option) }}
					</span>
				</template>
			</NcSelect>
		</div>
		<ul
			v-if="selectedBooks.length > 0"
			:class="$style.bookList"
			data-test="book-numbers-list">
			<li
				v-for="book in selectedBooks"
				:key="getBookNumberKey(book)"
				:class="$style.bookRow"
				:data-test="`book-row-${book.id ?? book.title}`">
				<div :class="$style.bookRowInfo">
					<BookOpenPageVariantOutlineIcon :size="18" :class="$style.bookRowIcon" />
					<div :class="$style.bookRowText">
						<span :class="$style.bookRowName" :title="book.title">{{ book.title }}</span>
						<span
							v-if="getBookMetadataSubtitle(book)"
							:class="$style.bookRowMeta"
							:title="getBookMetadataSubtitle(book)">
							{{ getBookMetadataSubtitle(book) }}
						</span>
					</div>
				</div>
				<div :class="$style.bookRowNumberField">
					<NcTextField
						:id="`book-number-${getBookNumberKey(book)}`"
						:model-value="getBookNumberValue(book)"
						:label="t('sheetmusic', 'No.')"
						:placeholder="t('sheetmusic', 'e.g. 201')"
						:data-test="`book-number-input-${book.id ?? book.title}`"
						@update:model-value="setBookNumberValue(book, $event)" />
				</div>
				<div :class="$style.bookRowActions">
					<NcButton
						v-if="canEditEntities"
						variant="tertiary"
						:class="$style.iconActionBtn"
						:title="bookNeedsDetails(book)
							? t('sheetmusic', 'Add details for {book}', { book: book.title }, { escape: false })
							: t('sheetmusic', 'Edit details for {book}', { book: book.title }, { escape: false })"
						:aria-label="bookNeedsDetails(book)
							? t('sheetmusic', 'Add details for {book}', { book: book.title }, { escape: false })
							: t('sheetmusic', 'Edit details for {book}', { book: book.title }, { escape: false })"
						:data-test="`edit-book-${book.id ?? book.title}`"
						@click="emit('edit-book', resolveBook(book))">
						<template #icon>
							<PencilIcon :size="20" />
						</template>
					</NcButton>
					<NcButton
						variant="tertiary"
						:class="$style.iconActionBtn"
						:title="t('sheetmusic', 'Remove {book}', { book: book.title }, { escape: false })"
						:aria-label="t('sheetmusic', 'Remove {book}', { book: book.title }, { escape: false })"
						:data-test="`remove-book-${book.id ?? book.title}`"
						@click="removeBook(book)">
						<template #icon>
							<CloseIcon :size="20" />
						</template>
					</NcButton>
				</div>
			</li>
		</ul>
	</div>
</template>

<style module>
.booksField {
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 0;
	position: relative;
}

.booksField:focus-within {
	z-index: 10;
}

.booksField :deep(.input-field),
.booksField :deep(.input-field__main-wrapper),
.booksField :deep(.vs__dropdown-toggle),
.booksField :deep(.select),
.booksField :deep(.multiselect) {
	min-width: 0;
	max-width: 100%;
	width: 100%;
	margin: 0;
}

.booksSelectWrap {
	min-width: 0;
}

.optionLabel {
	display: block;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.bookList {
	display: flex;
	flex-direction: column;
	list-style: none;
	margin: 2px 0 0;
	padding: 0;
}

.bookRow {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	grid-template-areas:
		'info actions'
		'number number';
	align-items: center;
	gap: 6px 10px;
	padding: 8px 2px;
	border-bottom: 1px solid var(--color-border);
	transition: background-color 0.15s ease;
}

.bookRow:last-child {
	border-bottom: 0;
	padding-bottom: 0;
}

@container (min-width: 480px) {
	.bookRow {
		grid-template-columns: minmax(0, 1fr) 124px auto;
		grid-template-areas: 'info number actions';
		padding: 6px 2px;
	}
}

.bookRowInfo {
	grid-area: info;
	display: flex;
	align-items: center;
	gap: 10px;
	min-width: 0;
}

.bookRowIcon {
	color: var(--color-text-maxcontrast);
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
}

.bookRowText {
	display: flex;
	flex-direction: column;
	min-width: 0;
}

.bookRowName {
	font-size: 0.9rem;
	font-weight: 500;
	color: var(--color-main-text);
	line-height: 1.3;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.bookRowMeta {
	font-size: 0.78rem;
	color: var(--color-text-maxcontrast);
	line-height: 1.3;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.bookRowNumberField {
	grid-area: number;
	min-width: 0;
}

.bookRowActions {
	grid-area: actions;
	display: inline-flex;
	align-items: center;
	gap: 2px;
	flex-shrink: 0;
}

.iconActionBtn {
	flex-shrink: 0;
}
</style>

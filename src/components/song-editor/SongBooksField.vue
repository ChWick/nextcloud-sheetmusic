<script setup lang="ts">
import type { Book } from '../../types/song'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import BookOpenPageVariantOutlineIcon from 'vue-material-design-icons/BookOpenPageVariantOutline.vue'
import ChevronRightIcon from 'vue-material-design-icons/ChevronRight.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import { computed, ref } from 'vue'
import { formatBookBadge, formatBookOptionLabel, matchesBookOptionSearch, resolveBookById } from '../../utils/book-meta'
import { getBookNumberKey } from './entity-utils'

type BookTag = { title: string, id?: number }

const props = withDefaults(defineProps<{
	books: Book[]
	createBookTag: (title: string) => Book | BookTag
	inputLabel: string
	placeholder: string
	canEditEntities?: boolean
	activeBookKey?: string
}>(), {
	books: () => [],
	canEditEntities: false,
	activeBookKey: '',
})

const emit = defineEmits<{
	'edit-book': [book: Book | BookTag]
}>()

const selectedBooks = defineModel<Array<Book | BookTag>>('selectedBooks', { required: true })
const bookNumbers = defineModel<Record<string, string>>('bookNumbers', { default: () => ({}) })

const isAddDialogOpen = ref(false)
const pendingBook = ref<Book | BookTag | null>(null)
const pendingBookNumber = ref('')

function resolveBook(option: Book | BookTag): Book | BookTag {
	return resolveBookById(option, props.books)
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

function openAddDialog() {
	pendingBook.value = null
	pendingBookNumber.value = ''
	isAddDialogOpen.value = true
}

function closeAddDialog() {
	isAddDialogOpen.value = false
	pendingBook.value = null
	pendingBookNumber.value = ''
}

function confirmAddBook() {
	const book = pendingBook.value
	if (!book || !book.title?.trim()) return
	const normTitle = book.title.trim().toLocaleLowerCase()
	const alreadyAdded = selectedBooks.value.some((b) =>
		(b.id && book.id && b.id === book.id)
		|| b.title.trim().toLocaleLowerCase() === normTitle,
	)
	if (!alreadyAdded) {
		selectedBooks.value = [...selectedBooks.value, book]
	}
	const trimmedNum = pendingBookNumber.value.trim()
	if (trimmedNum) {
		setBookNumberValue(book, trimmedNum)
	}
	closeAddDialog()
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
	<section :class="$style.sectionCard" data-test="metadata-section-books">
		<header :class="$style.sectionHeader">
			<div :class="$style.sectionHeaderLeft">
				<BookOpenPageVariantOutlineIcon :size="18" :class="$style.sectionIcon" />
				<h3 :class="$style.sectionTitle">{{ inputLabel }}</h3>
				<span v-if="selectedBooks.length > 0" :class="$style.sectionPill" data-test="books-count-pill">
					{{ selectedBooks.length }}
				</span>
			</div>
			<NcButton
				variant="tertiary"
				:class="$style.addBookBtn"
				:title="t('sheetmusic', 'Add book')"
				:aria-label="t('sheetmusic', 'Add book')"
				data-test="add-book-btn"
				@click="openAddDialog">
				<template #icon>
					<PlusIcon :size="20" />
				</template>
			</NcButton>
		</header>

		<div :class="$style.sectionBody" data-test="books-section">
			<p v-if="selectedBooks.length === 0" :class="$style.emptyState" data-test="books-empty-state">
				{{ t('sheetmusic', 'No books linked yet.') }}
			</p>
			<ul
				v-else
				:class="$style.bookList"
				data-test="book-numbers-list">
				<li
					v-for="book in selectedBooks"
					:key="getBookNumberKey(book)"
					:class="[$style.bookRow, activeBookKey === getBookNumberKey(book) && $style.bookRowActive]"
					:data-test="`book-row-${book.id ?? book.title}`">
					<div :class="$style.bookRowInfo">
						<button
							v-if="canEditEntities"
							type="button"
							:class="$style.bookEntryBtn"
							:title="t('sheetmusic', 'Open book details for {book}', { book: book.title }, { escape: false })"
							:aria-label="t('sheetmusic', 'Open book details for {book}', { book: book.title }, { escape: false })"
							:data-test="`edit-book-${book.id ?? book.title}`"
							@click="emit('edit-book', resolveBook(book))">
							<span :class="$style.bookRowText">
								<span :class="$style.bookRowName">{{ book.title }}</span>
								<span
									v-if="getBookMetadataSubtitle(book)"
									:class="$style.bookRowMeta"
									:title="getBookMetadataSubtitle(book)">
									{{ getBookMetadataSubtitle(book) }}
								</span>
							</span>
							<ChevronRightIcon :size="18" :class="$style.bookEntryChevron" />
						</button>
						<div v-else :class="$style.bookRowText">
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

		<NcDialog
			v-if="isAddDialogOpen"
			:name="t('sheetmusic', 'Add book')"
			size="small"
			data-test="add-book-dialog"
			@closing="closeAddDialog">
			<div :class="$style.dialogBody">
				<div :class="$style.dialogField">
					<NcSelect
						v-model="pendingBook"
						:options="unselectedBookOptions"
						:multiple="false"
						:taggable="true"
						:create-option="createBookTag"
						:filter-by="filterBookOption"
						:clearable="true"
						:input-label="inputLabel"
						label="title"
						track-by="title"
						:placeholder="placeholder"
						data-test="add-book-select">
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
				<NcTextField
					v-model="pendingBookNumber"
					:label="t('sheetmusic', 'No. in book (optional)')"
					:placeholder="t('sheetmusic', 'e.g. 201')"
					data-test="add-book-number-input"
					@keyup.enter="confirmAddBook" />
			</div>

			<template #actions>
				<NcButton
					variant="tertiary"
					data-test="add-book-cancel-btn"
					@click="closeAddDialog">
					{{ t('sheetmusic', 'Cancel') }}
				</NcButton>
				<NcButton
					variant="primary"
					:disabled="!pendingBook || !pendingBook.title?.trim()"
					data-test="add-book-confirm-btn"
					@click="confirmAddBook">
					{{ t('sheetmusic', 'Add book') }}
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

.sectionPill {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 22px;
	padding: 2px 8px;
	border: 1px solid var(--color-primary-element);
	border-radius: var(--border-radius-pill, 999px);
	background-color: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	font-size: 0.75rem;
	font-weight: 600;
	white-space: nowrap;
}

.addBookBtn {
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

.bookList {
	display: flex;
	flex-direction: column;
	list-style: none;
	margin: 0;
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

.bookRow:first-child {
	padding-top: 2px;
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

.bookRowActive {
	background-color: var(--color-primary-element-light);
	border-radius: var(--border-radius, 6px);
	padding-inline: 6px;
}

.bookRowInfo {
	grid-area: info;
	display: flex;
	align-items: center;
	min-width: 0;
}

.bookEntryBtn {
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

.bookEntryBtn:hover,
.bookEntryBtn:focus-visible {
	background-color: var(--color-background-hover);
	border-color: var(--color-primary-element);
}

.bookEntryBtn:hover .bookRowName,
.bookEntryBtn:focus-visible .bookRowName {
	color: var(--color-primary-element);
}

.bookEntryChevron {
	color: var(--color-text-maxcontrast);
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
	transition: transform 0.15s ease, color 0.15s ease;
}

.bookEntryBtn:hover .bookEntryChevron,
.bookEntryBtn:focus-visible .bookEntryChevron {
	color: var(--color-primary-element);
	transform: translateX(2px);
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

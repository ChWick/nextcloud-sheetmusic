<template>
  <ViewHeader
    :title="config.plural"
    :create-label="effectiveCanWrite ? t('sheetmusic', 'New {entity}', { entity: config.singular }, { escape: false }) : undefined"
    @create="openCreateDialog">
    <NcButton
      v-if="effectiveCanWrite"
      :title="t('sheetmusic', 'Merge duplicates')"
      :aria-label="t('sheetmusic', 'Merge duplicates')"
      @click="openMergeDialog()">
      <template #icon>
        <MergeIcon :size="20" />
      </template>
      {{ t('sheetmusic', 'Merge duplicates') }}
    </NcButton>
  </ViewHeader>
  <div :class="$style.entitiesArea">
    <div :class="$style.searchWrapper">
      <NcTextField
        v-model="searchQuery"
        :placeholder="t('sheetmusic', 'Search {entities}…', { entities: config.plural.toLowerCase() }, { escape: false })"
        :label="t('sheetmusic', 'Search {entities}', { entities: config.plural.toLowerCase() }, { escape: false })"
        :class="$style.searchInput" />
    </div>
    <div :class="$style.listColumn">
      <ul :class="$style.entityList">
        <li v-for="entity in visibleEntities"
            :key="entity.id"
            :class="[$style.entityRow, revealedDeleteEntityId === entity.id && effectiveCanWrite && $style.deleteRevealed]"
            @touchstart="effectiveCanWrite && handleRowTouchStart($event)"
            @touchend="effectiveCanWrite && handleRowTouchEnd(entity, $event)"
            @touchcancel="handleRowTouchCancel">
          <div v-if="editingEntityId === entity.id" :class="$style.editFieldWrapper">
            <input
              ref="editInputRef"
              v-model="editingEntityName"
              type="text"
              :class="$style.inlineEditInput"
              :aria-label="t('sheetmusic', 'Rename {entity}', { entity: config.singular }, { escape: false })"
              :disabled="isUpdatingEntity"
              @keyup.enter="saveEditEntity(entity)"
              @keyup.escape="cancelEditEntity" >
          </div>
          <button v-else
                  type="button"
                  :class="$style.entityButton"
                  :title="t('sheetmusic', 'Show the songs with this {entity}', { entity: config.singular }, { escape: false })"
                  @click="showSongsOf(entity)">
            <span>{{ entityDisplayLabel(entity) }}</span>
            <span
              v-if="isKeyEntity && getKeyMetaBadge(entity)"
              :class="$style.variantBadge"
              data-test="entity-key-meta-badge">
              {{ getKeyMetaBadge(entity) }}
            </span>
            <span
              v-if="isSignatureEntity && getSignatureMetaBadge(entity)"
              :class="$style.variantBadge"
              data-test="entity-signature-meta-badge">
              {{ getSignatureMetaBadge(entity) }}
            </span>
            <span
              v-if="isVoiceEntity && getVoiceVariantBadge(entity)"
              :class="$style.variantBadge"
              data-test="entity-voice-variant-badge">
              {{ getVoiceVariantBadge(entity) }}
            </span>
            <span
              v-if="isWorkEntity && getWorkMetaBadge(entity)"
              :class="$style.variantBadge"
              data-test="entity-work-meta-badge">
              {{ getWorkMetaBadge(entity) }}
            </span>
            <span
              v-if="isWorkEntity && getWorkAltTitles(entity)"
              :class="$style.altTitleHint"
              data-test="entity-work-alt-titles">
              ({{ getWorkAltTitles(entity) }})
            </span>
            <span
              v-if="isBookEntity && getBookMetaBadge(entity)"
              :class="$style.variantBadge"
              data-test="entity-book-meta-badge">
              {{ getBookMetaBadge(entity) }}
            </span>
          </button>
          <span :class="$style.entitySongCount">{{ songCountLabel(entity) }}</span>
          <div v-if="effectiveCanWrite" :class="$style.rowActions">
            <template v-if="editingEntityId === entity.id">
              <NcButton
                variant="primary"
                :class="$style.actionButton"
                :disabled="isUpdatingEntity || !editingEntityName.trim()"
                :aria-label="t('sheetmusic', 'Save {entity}', { entity: config.singular }, { escape: false })"
                :title="t('sheetmusic', 'Save {entity}', { entity: config.singular }, { escape: false })"
                @click="saveEditEntity(entity)">
                <template #icon>
                  <CheckIcon :size="20" />
                </template>
              </NcButton>
              <NcButton
                :class="$style.actionButton"
                :disabled="isUpdatingEntity"
                :aria-label="t('sheetmusic', 'Cancel')"
                :title="t('sheetmusic', 'Cancel')"
                @click="cancelEditEntity">
                <template #icon>
                  <CloseIcon :size="20" />
                </template>
              </NcButton>
            </template>
            <template v-else>
              <NcButton
                v-if="entityType === 'books'"
                :class="$style.actionButton"
                :aria-label="t('sheetmusic', 'Edit book details')"
                :title="t('sheetmusic', 'Edit book details')"
                data-test="edit-book-meta-btn"
                @click="openBookMetaDialog(entity)">
                <template #icon>
                  <PencilIcon :size="20" />
                </template>
              </NcButton>
              <NcButton
                v-if="entityType === 'books'"
                :class="$style.actionButton"
                :aria-label="t('sheetmusic', 'Duplicate as new version')"
                :title="t('sheetmusic', 'Duplicate as new version')"
                data-test="duplicate-book-version-btn"
                @click="openDuplicateBookDialog(entity)">
                <template #icon>
                  <ContentCopyIcon :size="20" />
                </template>
              </NcButton>
              <NcButton
                v-if="isBookEntity"
                :class="$style.actionButton"
                :disabled="!canConvertEntity(entity)"
                :aria-label="convertButtonTitle(entity)"
                :title="convertButtonTitle(entity)"
                data-test="convert-book-to-work-btn"
                @click="openConvertDialog(entity)">
                <template #icon>
                  <SwapHorizontalIcon :size="20" />
                </template>
              </NcButton>
              <NcButton
                v-if="isVoiceEntity"
                :class="$style.actionButton"
                :aria-label="t('sheetmusic', 'Edit part variant')"
                :title="t('sheetmusic', 'Edit part variant')"
                data-test="edit-voice-variant-btn"
                @click="openVoiceVariantDialog(entity)">
                <template #icon>
                  <PencilIcon :size="20" />
                </template>
              </NcButton>
              <NcButton
                v-if="isWorkEntity"
                :class="$style.actionButton"
                :aria-label="t('sheetmusic', 'Add song to this work')"
                :title="t('sheetmusic', 'Add song to this work')"
                data-test="add-song-to-work-btn"
                @click="addSongToWork(entity)">
                <template #icon>
                  <PlusIcon :size="20" />
                </template>
              </NcButton>
              <NcButton
                v-if="isWorkEntity"
                :class="$style.actionButton"
                :aria-label="t('sheetmusic', 'Edit work details')"
                :title="t('sheetmusic', 'Edit work details')"
                data-test="edit-work-meta-btn"
                @click="openWorkMetaDialog(entity)">
                <template #icon>
                  <PencilIcon :size="20" />
                </template>
              </NcButton>
              <NcButton
                v-if="isWorkEntity"
                :class="$style.actionButton"
                :aria-label="t('sheetmusic', 'Convert to book')"
                :title="t('sheetmusic', 'Convert to book')"
                data-test="convert-work-to-book-btn"
                @click="openConvertDialog(entity)">
                <template #icon>
                  <SwapHorizontalIcon :size="20" />
                </template>
              </NcButton>
              <NcButton
                :class="$style.actionButton"
                :aria-label="t('sheetmusic', 'Rename {entity}', { entity: config.singular }, { escape: false })"
                :title="t('sheetmusic', 'Rename {entity}', { entity: config.singular }, { escape: false })"
                data-test="rename-entity-btn"
                @click="startEditEntity(entity)">
                <template #icon>
                  <FormTextboxIcon :size="20" />
                </template>
              </NcButton>
              <NcButton
                :class="$style.actionButton"
                :aria-label="t('sheetmusic', 'Merge {entity}', { entity: config.singular }, { escape: false })"
                :title="t('sheetmusic', 'Merge {entity}', { entity: config.singular }, { escape: false })"
                @click="openMergeDialog(entity)">
                <template #icon>
                  <MergeIcon :size="20" />
                </template>
              </NcButton>
              <NcButton variant="error"
                        :class="$style.deleteButton"
                        :aria-label="t('sheetmusic', 'Delete {entity}', { entity: config.singular }, { escape: false })"
                        :title="t('sheetmusic', 'Delete {entity}', { entity: config.singular }, { escape: false })"
                        @click="openDeleteDialog(entity)">
                <template #icon>
                  <DeleteIcon :size="20" />
                </template>
              </NcButton>
            </template>
          </div>
        </li>
        <li v-if="!isLoading && !fileError && visibleEntities.length === 0">
          {{ searchQuery.trim() && entities.length > 0
            ? t('sheetmusic', 'No {entities} match the search query.', { entities: config.plural.toLowerCase() }, { escape: false })
            : t('sheetmusic', 'No {entities} in this library yet.', { entities: config.plural.toLowerCase() }, { escape: false }) }}
        </li>
      </ul>
      <p v-if="fileError" :class="$style.error" role="alert">{{ fileError }}</p>
    </div>

    <NameInputDialog
      v-model:name="newEntityName"
      :open="isCreateDialogOpen"
      :title="t('sheetmusic', 'New {entity}', { entity: config.singular }, { escape: false })"
      :prompt="t('sheetmusic', 'The new {entity} can be assigned to songs right afterwards.', { entity: config.singular }, { escape: false })"
      :placeholder="namePlaceholder"
      :submit-label="t('sheetmusic', 'Create {entity}', { entity: config.singular }, { escape: false })"
      :is-submitting="isCreating"
      :error="createError"
      @close="closeCreateDialog"
      @submit="createEntity" />

    <ConfirmDeleteDialog
      :open="isDeleteDialogOpen"
      :title="t('sheetmusic', 'Delete {entity}', { entity: config.singular }, { escape: false })"
      :confirm-label="t('sheetmusic', 'Delete {entity}', { entity: config.singular }, { escape: false })"
      :is-deleting="isDeleting"
      :error="deleteError"
      :show-loading-icon="false"
      @close="closeDeleteDialog"
      @confirm="deleteEntity">
      <p>{{ t('sheetmusic', 'Delete "{name}"?', { name: entityToDelete ? entityLabel(entityToDelete) : '' }, { escape: false }) }}</p>
      <p>{{ t('sheetmusic', 'All songs stay in the library. Only the {entity} entry is removed from them.', { entity: config.singular }, { escape: false }) }}</p>
    </ConfirmDeleteDialog>

    <EntityMergeDialog
      :open="isMergeDialogOpen"
      :selected-library="selectedLibrary"
      :entity-type="entityType"
      :singular="config.singular"
      :plural="config.plural"
      :entities="entities"
      :entity-song-counts="entitySongCounts"
      :initial-entity="entityToMerge"
      @close="closeMergeDialog"
      @merged="handleEntityMerged" />

    <NameInputDialog
      v-if="duplicatingBook"
      :open="Boolean(duplicatingBook)"
      :title="t('sheetmusic', 'New Binder / Book Version')"
      :label="t('sheetmusic', 'New version title')"
      :initial-value="`${entityLabel(duplicatingBook)} v2`"
      :confirm-label="t('sheetmusic', 'Duplicate')"
      :is-submitting="isDuplicatingBook"
      data-test="duplicate-book-dialog"
      @close="duplicatingBook = null"
      @submit="handleDuplicateBook" />

    <VoiceVariantDialog
      :open="Boolean(editingVoiceVariant)"
      :voice="editingVoiceVariant"
      :is-saving="isSavingVoiceVariant"
      @close="editingVoiceVariant = null"
      @save="handleSaveVoiceVariant" />

    <WorkMetaDialog
      :open="Boolean(editingWorkMeta)"
      :work="editingWorkMeta"
      :composers="composers"
      :song-count="editingWorkMeta ? (entitySongCounts.get(editingWorkMeta.id) ?? 0) : 0"
      :is-saving="isSavingWorkMeta"
      @close="editingWorkMeta = null"
      @save="handleSaveWorkMeta" />

    <BookMetaDialog
      :open="Boolean(editingBookMeta)"
      :book="editingBookMeta"
      :is-saving="isSavingBookMeta"
      @close="editingBookMeta = null"
      @save="handleSaveBookMeta" />

    <ConvertEntityDialog
      v-if="isBookEntity || isWorkEntity"
      :open="Boolean(convertingEntity)"
      :entity="convertingEntity"
      :source-type="isBookEntity ? 'book' : 'work'"
      :song-count="convertingEntity ? (entitySongCounts.get(convertingEntity.id) ?? 0) : 0"
      :composers="composers"
      :suggested-composers="suggestedConvertWorkComposers"
      :conflicting-songs="convertingEntity && isBookEntity ? getBookWorkConflicts(convertingEntity) : []"
      :is-converting="isConvertingEntity"
      :error="convertError"
      @close="closeConvertDialog"
      @confirm="handleConvertEntity" />
  </div>
</template>

<script setup lang="ts">
import type { EntityType, FilterEntity, LibraryData, Song } from '../types/song'

import { translate as t } from '@nextcloud/l10n'
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { loadState } from '@nextcloud/initial-state'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import ContentCopyIcon from 'vue-material-design-icons/ContentCopy.vue'
import DeleteIcon from 'vue-material-design-icons/Delete.vue'
import FormTextboxIcon from 'vue-material-design-icons/FormTextbox.vue'
import MergeIcon from 'vue-material-design-icons/Merge.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import SwapHorizontalIcon from 'vue-material-design-icons/SwapHorizontal.vue'
import ConfirmDeleteDialog from './ConfirmDeleteDialog.vue'
import NameInputDialog from './NameInputDialog.vue'
import ViewHeader from './ViewHeader.vue'
import EntityMergeDialog from './EntityMergeDialog.vue'
import BookMetaDialog from './entities/BookMetaDialog.vue'
import ConvertEntityDialog, { type ConvertEntityConfirmPayload } from './entities/ConvertEntityDialog.vue'
import VoiceVariantDialog from './entities/VoiceVariantDialog.vue'
import WorkMetaDialog from './entities/WorkMetaDialog.vue'
import { formatVoiceVariantBadge, type VoiceClef, type VoiceRole } from '../utils/voice-variant'
import { formatBookBadge, matchesBookOptionSearch } from '../utils/book-meta'
import { formatKeyAccidentals, formatMusicalKey, getKeySearchTokens, parseMusicalKey, useKeyNotation } from '../utils/musical-key'
import { formatTimeSignature, formatTimeSignatureBadge, getTimeSignatureSearchTokens } from '../utils/time-signature'
import { formatWorkBadge, indexComposersById } from '../utils/work-meta'
import { saveBookDetails, saveWorkDetails, type BookMetaSavePayload, type WorkMetaSavePayload } from '../composables/useEntityMetaMutations'
import type { Book, Composer, Key, Signature, Voice, Work } from '../types/song'
import { ENTITY_COLUMNS, type SongEntityProp } from './songs/song-view-columns'
import { useLibraryData } from '../composables/useLibraryData'
import { apiDelete, apiPost } from '../api/client'
import { describeRequestFailure } from '../utils/api'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { normalizeSearchString } from '../utils/string'

const props = withDefaults(
  defineProps<{
    selectedLibrary: number
    /** Which of the song filters this view manages: composers, artists, books, works, genres, keys, tags, years, signatures or versionlabels. */
    entityType: EntityType
    canWrite?: boolean
  }>(),
  {
    canWrite: true,
  },
)

const isPublicShare = Boolean(loadState('sheetmusic', 'isPublicShare', false))
const effectiveCanWrite = computed(() => !isPublicShare && props.canWrite !== false)
const { notation: keyNotation } = useKeyNotation()
const isVoiceEntity = computed(() => props.entityType === 'voices' || props.entityType === 'instruments')
const isWorkEntity = computed(() => props.entityType === 'works')
const isBookEntity = computed(() => props.entityType === 'books')
const isKeyEntity = computed(() => props.entityType === 'keys')
const isSignatureEntity = computed(() => props.entityType === 'signatures')

const duplicatingBook = ref<FilterEntity | null>(null)
const isDuplicatingBook = ref(false)
const editingVoiceVariant = ref<Voice | null>(null)
const isSavingVoiceVariant = ref(false)
const editingWorkMeta = ref<Work | null>(null)
const isSavingWorkMeta = ref(false)
const editingBookMeta = ref<Book | null>(null)
const isSavingBookMeta = ref(false)
const convertingEntityId = ref<number | null>(null)
const isConvertingEntity = ref(false)
const convertError = ref('')

function getVoiceVariantBadge(entity: FilterEntity): string {
  return formatVoiceVariantBadge(entity as Voice)
}

function getWorkMetaBadge(entity: FilterEntity): string {
  return formatWorkBadge(entity as Work, composersById.value)
}

function getWorkAltTitles(entity: FilterEntity): string {
  return (entity as Work).altTitles?.trim() ?? ''
}

function getBookMetaBadge(entity: FilterEntity): string {
  return formatBookBadge(entity as Book)
}

function getKeyMetaBadge(entity: FilterEntity): string {
  const parsed = parseMusicalKey(entity as Key)
  return parsed && parsed.accidentals !== null ? formatKeyAccidentals(parsed.accidentals) : ''
}

function getSignatureMetaBadge(entity: FilterEntity): string {
  return formatTimeSignatureBadge(entity as Signature)
}

function openWorkMetaDialog(entity: FilterEntity) {
  editingWorkMeta.value = entity as Work
}

function addSongToWork(entity: FilterEntity) {
  router.push({
    name: 'LibraryView',
    params: { library: props.selectedLibrary, view: 'new-song' },
    query: { workId: String(entity.id) },
  })
}

function openBookMetaDialog(entity: FilterEntity) {
  editingBookMeta.value = entity as Book
}

async function handleSaveWorkMeta(payload: WorkMetaSavePayload) {
  if (!editingWorkMeta.value || isSavingWorkMeta.value) return
  const isNew = !editingWorkMeta.value.id || editingWorkMeta.value.id <= 0
  isSavingWorkMeta.value = true
  try {
    const { data } = await saveWorkDetails(props.selectedLibrary, editingWorkMeta.value, composers.value, payload)
    if (data) {
      handleLibraryDataUpdate(data)
    } else {
      await loadLibraryData(props.selectedLibrary)
    }
    showSuccess(isNew ? t('sheetmusic', 'Work created.') : t('sheetmusic', 'Work details updated.'))
    editingWorkMeta.value = null
  } catch (err) {
    showError(describeRequestFailure(err, t('sheetmusic', 'Could not save work details.')))
  } finally {
    isSavingWorkMeta.value = false
  }
}

async function handleSaveBookMeta(payload: BookMetaSavePayload) {
  if (!editingBookMeta.value || isSavingBookMeta.value) return
  const isNew = !editingBookMeta.value.id || editingBookMeta.value.id <= 0
  isSavingBookMeta.value = true
  try {
    const { data } = await saveBookDetails(props.selectedLibrary, editingBookMeta.value, payload)
    if (data) {
      handleLibraryDataUpdate(data)
    } else {
      await loadLibraryData(props.selectedLibrary)
    }
    showSuccess(isNew ? t('sheetmusic', 'Book created.') : t('sheetmusic', 'Book details updated.'))
    editingBookMeta.value = null
  } catch (err) {
    showError(describeRequestFailure(err, t('sheetmusic', 'Could not save book details.')))
  } finally {
    isSavingBookMeta.value = false
  }
}

function openDuplicateBookDialog(entity: FilterEntity) {
  duplicatingBook.value = entity
}

async function handleDuplicateBook(newTitle: string) {
  if (!duplicatingBook.value || isDuplicatingBook.value) return
  isDuplicatingBook.value = true
  try {
    const res = await apiPost('/api/books/{id}/duplicate', {
      libraryId: props.selectedLibrary,
      title: newTitle.trim(),
    }, { pathParams: { id: duplicatingBook.value.id } })
    const data = res.data?.ocs?.data as LibraryData | undefined
    if (data) {
      handleLibraryDataUpdate(data)
    }
    showSuccess(t('sheetmusic', 'Created book version "{title}".', { title: newTitle.trim() }))
    duplicatingBook.value = null
  } catch (err) {
    showError(describeRequestFailure(err, t('sheetmusic', 'Could not duplicate book.')))
  } finally {
    isDuplicatingBook.value = false
  }
}

function openVoiceVariantDialog(entity: FilterEntity) {
  editingVoiceVariant.value = entity as Voice
}

async function handleSaveVoiceVariant(payload: { clef: VoiceClef; transposition: string; role: VoiceRole }) {
  if (!editingVoiceVariant.value || isSavingVoiceVariant.value) return
  isSavingVoiceVariant.value = true
  try {
    const res = await apiPost('/api/voices/{id}/variant', {
      libraryId: props.selectedLibrary,
      ...payload,
    }, { pathParams: { id: editingVoiceVariant.value.id } })
    const data = res.data?.ocs?.data as LibraryData | undefined
    if (data) {
      handleLibraryDataUpdate(data)
    }
    showSuccess(t('sheetmusic', 'Part variant updated.'))
    editingVoiceVariant.value = null
  } catch (err) {
    showError(describeRequestFailure(err, t('sheetmusic', 'Could not save part variant.')))
  } finally {
    isSavingVoiceVariant.value = false
  }
}

const router = useRouter()

/** Everything this shared view needs to know about the entity kind it shows. */
interface EntityConfig {
  createEndpoint: string
  deleteEndpoint: string
  nameKey: 'name' | 'title'
  singular: string
  plural: string
}

const currentEntityCol = computed(() =>
  ENTITY_COLUMNS.find((col) =>
    col.entityType === props.entityType
    || (props.entityType === 'instruments' && col.entityType === 'voices'),
  ) ?? ENTITY_COLUMNS[0],
)

const config = computed<EntityConfig>(() => {
  const col = currentEntityCol.value
  return {
    createEndpoint: col.endpoint,
    deleteEndpoint: `${col.endpoint}/{id}`,
    nameKey: col.nameKey,
    singular: col.singularLabel(),
    plural: col.pluralLabel(),
  }
})

const {
  songs,
  composers,
  books,
  works,
  artists,
  genres,
  keys,
  tags,
  years,
  signatures,
  versionLabels,
  voices,
  arrangers,
  fileError,
  isLoading,
  handleLibraryDataUpdate,
  loadLibraryData,
} = useLibraryData()

const libraryEntitiesByProp = {
  composers,
  books,
  works,
  artists,
  genres,
  keys,
  tags,
  years,
  signatures,
  versionLabels,
  voices,
  arrangers,
} satisfies Record<SongEntityProp, { value: FilterEntity[] }>

const entities = computed<FilterEntity[]>(() => {
  const prop = currentEntityCol.value?.songProp
  return prop ? libraryEntitiesByProp[prop].value : []
})

/** Entry whose delete dialog is open. */
const entityToDelete = ref<FilterEntity | null>(null)
const isCreateDialogOpen = ref(false)
const isDeleteDialogOpen = ref(false)
const isMergeDialogOpen = ref(false)
const entityToMerge = ref<FilterEntity | null>(null)
const isCreating = ref(false)
const isDeleting = ref(false)
const editingEntityId = ref<number | null>(null)
const editingEntityName = ref('')
const isUpdatingEntity = ref(false)
const editInputRef = ref<HTMLInputElement | HTMLInputElement[] | null>(null)
const revealedDeleteEntityId = ref<number | null>(null)
const searchQuery = ref('')
const newEntityName = ref('')
const createError = ref('')
const deleteError = ref('')
let rowTouchStart: { x: number; y: number } | null = null

/** Books carry a title, every other entity kind a name. */
function entityLabel(entity: FilterEntity): string {
  return 'title' in entity ? entity.title : entity.name
}

/** Formatted display label (applies active musical key notation for Keys view and structured time signature formatting). */
function entityDisplayLabel(entity: FilterEntity): string {
  if (isKeyEntity.value) {
    return formatMusicalKey(entity as Key, keyNotation.value) || entityLabel(entity)
  }
  if (isSignatureEntity.value) {
    return formatTimeSignature(entity as Signature) || entityLabel(entity)
  }
  return entityLabel(entity)
}

const namePlaceholder = computed(() => {
  if (config.value.nameKey === 'title') {
    return t('sheetmusic', 'Enter a title')
  }
  if (props.entityType === 'years') {
    return t('sheetmusic', 'Enter a year')
  }
  if (props.entityType === 'signatures') {
    return t('sheetmusic', 'Enter a time signature (e.g. 4/4)')
  }
  if (props.entityType === 'versionlabels') {
    return t('sheetmusic', 'Enter a source type')
  }
  if (props.entityType === 'instruments' || props.entityType === 'voices') {
    return t('sheetmusic', 'Enter a voice name (e.g. Soprano, Violin 1)')
  }
  return t('sheetmusic', 'Enter a name')
})

/** The entries of the kind this view manages that the song carries. */
function entitiesOfSong(song: Song): FilterEntity[] {
  return currentEntityCol.value.getItems(song)
}

/** Number of distinct songs carrying each entry in this view. */
const entitySongCounts = computed(() => {
  const counts = new Map<number, number>()
  for (const song of songs.value) {
    const attachedEntityIds = new Set(entitiesOfSong(song).map(entity => entity.id))
    for (const id of attachedEntityIds) {
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
  }
  return counts
})

/** Active songs linked to each book that already have a work assigned (blocks book -> work conversion). */
const bookWorkConflictsById = computed(() => {
  const conflicts = new Map<number, Array<{ id: number; title: string }>>()
  if (!isBookEntity.value) return conflicts
  for (const song of songs.value) {
    if ((song.works ?? []).length === 0) continue
    const seenBooks = new Set<number>()
    for (const book of song.books ?? []) {
      if (seenBooks.has(book.id)) continue
      seenBooks.add(book.id)
      const list = conflicts.get(book.id) ?? []
      list.push({ id: song.id, title: song.title })
      conflicts.set(book.id, list)
    }
  }
  return conflicts
})

const convertingEntity = computed<Book | Work | null>(() => {
  if (convertingEntityId.value === null) return null
  return (entities.value.find((e) => e.id === convertingEntityId.value) as Book | Work | undefined) ?? null
})

/**
 * When converting a Book -> Work, suggest composers if all linked songs that have composers
 * share the exact same composer set (avoiding multi-composer anthologies).
 */
const suggestedConvertWorkComposers = computed<Composer[]>(() => {
  if (!isBookEntity.value || !convertingEntity.value) return []
  const bookId = convertingEntity.value.id
  let sharedKey: string | null = null
  let sharedIds: number[] = []

  for (const song of songs.value) {
    if (!(song.books ?? []).some((b) => b.id === bookId)) continue
    const ids = Array.from(new Set((song.composers ?? []).map((c) => c.id))).sort((a, b) => a - b)
    if (ids.length === 0) continue
    const key = ids.join(',')
    if (sharedKey === null) {
      sharedKey = key
      sharedIds = ids
    } else if (sharedKey !== key) {
      return []
    }
  }

  return sharedIds
    .map((id) => composersById.value.get(id))
    .filter((c): c is Composer => Boolean(c))
})

function getBookWorkConflicts(entity: FilterEntity): Array<{ id: number; title: string }> {
  return bookWorkConflictsById.value.get(entity.id) ?? []
}

function canConvertEntity(entity: FilterEntity): boolean {
  if (isWorkEntity.value) return true
  if (isBookEntity.value) return getBookWorkConflicts(entity).length === 0
  return false
}

function convertButtonTitle(entity: FilterEntity): string {
  if (isWorkEntity.value) {
    return t('sheetmusic', 'Convert to book')
  }
  const conflicts = getBookWorkConflicts(entity)
  if (conflicts.length === 0) {
    return t('sheetmusic', 'Convert to work')
  }
  if (conflicts.length === 1) {
    return t('sheetmusic', 'Cannot convert to work: "{song}" already has a work assigned.', { song: conflicts[0].title }, { escape: false })
  }
  return t('sheetmusic', 'Cannot convert to work: {count} songs already have a work assigned.', { count: conflicts.length }, { escape: false })
}

function openConvertDialog(entity: FilterEntity) {
  convertError.value = ''
  convertingEntityId.value = entity.id
}

function closeConvertDialog() {
  convertingEntityId.value = null
  convertError.value = ''
}

async function handleConvertEntity(payload: ConvertEntityConfirmPayload) {
  const entity = convertingEntity.value
  if (!entity || isConvertingEntity.value) return
  const targetType = payload.targetType
  const label = targetType === 'work' ? payload.name.trim() : payload.title.trim()

  isConvertingEntity.value = true
  convertError.value = ''
  try {
    let body: {
      libraryId: number
      targetType: 'book' | 'work'
      name?: string
      title?: string
      workType?: string
      opus?: string
      catalogNumber?: string
      altTitles?: string
      composerIds?: number[]
      syncSongComposers?: boolean
      publisher?: string
      edition?: string
      editor?: string
      isbn?: string
    }

    if (payload.targetType === 'work') {
      const resolvedComposerIds = [...payload.composerIds]
      for (const rawName of payload.newComposerNames ?? []) {
        const name = rawName.trim()
        if (!name) continue
        const existing = composers.value.find(
          (c) => c.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase(),
        )
        if (existing) {
          if (!resolvedComposerIds.includes(existing.id)) {
            resolvedComposerIds.push(existing.id)
          }
          continue
        }
        const createdRes = await apiPost('/api/composers', {
          libraryId: props.selectedLibrary,
          name,
        })
        const createdId = Number(createdRes.data?.ocs?.data?.id ?? 0)
        if (createdId > 0 && !resolvedComposerIds.includes(createdId)) {
          resolvedComposerIds.push(createdId)
        }
      }

      body = {
        libraryId: props.selectedLibrary,
        targetType: 'work',
        name: payload.name.trim(),
        workType: payload.workType,
        opus: payload.opus,
        catalogNumber: payload.catalogNumber,
        altTitles: payload.altTitles,
        composerIds: resolvedComposerIds,
        syncSongComposers: payload.syncSongComposers,
      }
    } else {
      body = {
        libraryId: props.selectedLibrary,
        targetType: 'book',
        title: payload.title.trim(),
        publisher: payload.publisher,
        edition: payload.edition,
        editor: payload.editor,
        isbn: payload.isbn,
      }
    }

    const res = await apiPost(
      '/api/entities/{id}/convert',
      body,
      { pathParams: { id: entity.id } },
    )
    const data = res.data?.ocs?.data as LibraryData | undefined
    if (data) {
      handleLibraryDataUpdate(data)
    } else {
      await loadLibraryData(props.selectedLibrary)
    }
    closeConvertDialog()
    showSuccess(
      targetType === 'work'
        ? t('sheetmusic', 'Converted "{name}" to a work.', { name: label }, { escape: false })
        : t('sheetmusic', 'Converted "{name}" to a book.', { name: label }, { escape: false }),
    )
  } catch (err) {
    const message = describeRequestFailure(
      err,
      targetType === 'work'
        ? t('sheetmusic', 'Could not convert book to work.')
        : t('sheetmusic', 'Could not convert work to book.'),
    )
    convertError.value = message
    showError(message)
  } finally {
    isConvertingEntity.value = false
  }
}

function songCountLabel(entity: FilterEntity): string {
  const count = entitySongCounts.value.get(entity.id) ?? 0
  const unit = count === 1
    ? t('sheetmusic', 'song')
    : t('sheetmusic', 'songs')
  return `${count} ${unit}`
}

function handleRowTouchStart(event: TouchEvent) {
  const touch = event.touches[0]
  rowTouchStart = touch ? { x: touch.clientX, y: touch.clientY } : null
}

function handleRowTouchEnd(entity: FilterEntity, event: TouchEvent) {
  const start = rowTouchStart
  rowTouchStart = null
  const touch = event.changedTouches[0]
  if (!start || !touch) return

  const deltaX = touch.clientX - start.x
  const deltaY = touch.clientY - start.y
  if (Math.abs(deltaX) < 40 || Math.abs(deltaX) <= Math.abs(deltaY)) return

  revealedDeleteEntityId.value = deltaX < 0
    ? entity.id
    : revealedDeleteEntityId.value === entity.id ? null : revealedDeleteEntityId.value
}

function handleRowTouchCancel() {
  rowTouchStart = null
}

const composersById = computed(() => indexComposersById(composers.value))

/**
 * The entries this view lists, filtered by the text search query.
 */
const visibleEntities = computed(() => {
  const query = normalizeSearchString(searchQuery.value)
  if (!query) return entities.value
  return entities.value.filter(entity => {
    if (normalizeSearchString(entityLabel(entity)).includes(query)) return true
    if (isKeyEntity.value) {
      if (normalizeSearchString(entityDisplayLabel(entity)).includes(query)) return true
      if (getKeySearchTokens(entity as Key).some((tok) => normalizeSearchString(tok).includes(query))) return true
    }
    if (isSignatureEntity.value) {
      if (normalizeSearchString(entityDisplayLabel(entity)).includes(query)) return true
      if (getTimeSignatureSearchTokens(entity as Signature).some((tok) => normalizeSearchString(tok).includes(query))) return true
    }
    if (isWorkEntity.value) {
      const work = entity as Work
      if (work.altTitles && normalizeSearchString(work.altTitles).includes(query)) return true
      if (work.opus && normalizeSearchString(work.opus).includes(query)) return true
      if (work.catalogNumber && normalizeSearchString(work.catalogNumber).includes(query)) return true
      const badge = formatWorkBadge(work, composersById.value)
      if (badge && normalizeSearchString(badge).includes(query)) return true
    }
    if (isBookEntity.value && matchesBookOptionSearch(entity as Book, searchQuery.value)) {
      return true
    }
    return false
  })
})

// Watch for library or entity kind changes
watch(
  [() => props.selectedLibrary, () => props.entityType],
  ([library]) => {
    // An open delete or merge dialog belongs to the previous library or entity kind.
    closeDeleteDialog()
    closeMergeDialog()
    closeConvertDialog()
    cancelEditEntity()
    if (library) loadLibraryData(library)
  },
  { immediate: true },
)

/**
 * Picking an entry shows its songs: the songs view opens with this entry as the
 * only filter, in one history entry so going back returns to this view again.
 */
function showSongsOf(entity: FilterEntity) {
  router.push({
    name: 'LibraryView',
    params: { library: props.selectedLibrary, view: 'songs' },
    query: { [props.entityType]: String(entity.id) },
  })
}

/*** Creating an entity ***/
function openCreateDialog() {
  if (isWorkEntity.value) {
    editingWorkMeta.value = { id: 0, name: '' }
    return
  }
  if (isBookEntity.value) {
    editingBookMeta.value = { id: 0, title: '' }
    return
  }
  newEntityName.value = ''
  createError.value = ''
  isCreateDialogOpen.value = true
}
function closeCreateDialog() {
  isCreateDialogOpen.value = false
  createError.value = ''
}
async function createEntity() {
  const name = newEntityName.value.trim()
  if (!name || isCreating.value) return

  isCreating.value = true
  createError.value = ''
  try {
    const postEndpoint = config.value.createEndpoint
    const body = { libraryId: props.selectedLibrary, [config.value.nameKey]: name }

    await apiPost(postEndpoint as any, body as any)
    closeCreateDialog()
    await loadLibraryData(props.selectedLibrary)
    showSuccess(t('sheetmusic', '{entity} "{name}" created successfully.', { entity: config.value.singular, name }, { escape: false }))
  } catch {
    createError.value = t('sheetmusic', 'Could not create the {entity}.', { entity: config.value.singular }, { escape: false })
    showError(createError.value)
  } finally {
    isCreating.value = false
  }
}

/*** Deleting an entity ***/
function openDeleteDialog(entity: FilterEntity) {
  entityToDelete.value = entity
  deleteError.value = ''
  isDeleteDialogOpen.value = true
}
function closeDeleteDialog() {
  isDeleteDialogOpen.value = false
  deleteError.value = ''
  entityToDelete.value = null
}
/**
 * Remove the entry the dialog was opened for. The songs of the library stay and
 * only lose this entry in their field, which the refreshed library data of the
 * response shows.
 */
async function deleteEntity() {
  const entity = entityToDelete.value
  if (!entity || isDeleting.value) return

  isDeleting.value = true
  deleteError.value = ''
  try {
    const entityName = entityLabel(entity)
    const deleteEndpoint = config.value.deleteEndpoint
    const response = await apiDelete(deleteEndpoint as any, {
      pathParams: { id: entity.id },
      queryParams: { libraryId: props.selectedLibrary },
    })
    closeDeleteDialog()
    handleLibraryDataUpdate(response.data.ocs.data)
    if (entityName) {
      showSuccess(t('sheetmusic', '{entity} "{name}" deleted successfully.', { entity: config.value.singular, name: entityName }, { escape: false }))
    } else {
      showSuccess(t('sheetmusic', '{entity} deleted successfully.', { entity: config.value.singular }, { escape: false }))
    }
  } catch {
    deleteError.value = t('sheetmusic', 'Could not delete the {entity}.', { entity: config.value.singular }, { escape: false })
    showError(deleteError.value)
  } finally {
    isDeleting.value = false
  }
}

/*** Merging entities ***/
function openMergeDialog(entity?: FilterEntity) {
  entityToMerge.value = entity ?? null
  isMergeDialogOpen.value = true
}

function startEditEntity(entity: FilterEntity) {
  editingEntityId.value = entity.id
  editingEntityName.value = entityLabel(entity)
  nextTick(() => {
    const raw = editInputRef.value
    const input = Array.isArray(raw) ? raw[0] : raw
    input?.focus()
    input?.select()
  })
}

function cancelEditEntity() {
  editingEntityId.value = null
  editingEntityName.value = ''
}

async function saveEditEntity(entity: FilterEntity) {
  const nextName = editingEntityName.value.trim()
  if (!nextName || isUpdatingEntity.value) {
    return
  }
  if (nextName === entityLabel(entity)) {
    cancelEditEntity()
    return
  }

  isUpdatingEntity.value = true
  try {
    const response = await apiPost(
      '/api/entities/{id}' as any,
      {
        libraryId: props.selectedLibrary,
        entityType: props.entityType,
        [config.value.nameKey]: nextName,
      } as any,
      {
        pathParams: { id: entity.id },
      } as any,
    )
    handleLibraryDataUpdate((response.data?.ocs?.data ?? null) as LibraryData | null)
    showSuccess(t('sheetmusic', 'Updated "{name}".', { name: nextName }, { escape: false }))
    cancelEditEntity()
  } catch (e: unknown) {
    showError(describeRequestFailure(e, t('sheetmusic', 'Could not update {entity}.', { entity: config.value.singular }, { escape: false })))
  } finally {
    isUpdatingEntity.value = false
  }
}

function closeMergeDialog() {
  isMergeDialogOpen.value = false
  entityToMerge.value = null
}

function handleEntityMerged(newLibraryData?: LibraryData) {
  if (newLibraryData) {
    handleLibraryDataUpdate(newLibraryData)
  } else {
    loadLibraryData(props.selectedLibrary)
  }
}
</script>

<style module>
.entitiesArea {
  margin: 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.searchWrapper {
  max-width: 400px;
}
.searchInput {
  width: 100%;
}
.entityList {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content auto;
  column-gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.entityRow {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: center;
  border-bottom: 1px solid var(--color-border);
  min-width: 0;
}
.entityList > li:not(.entityRow) {
  grid-column: 1 / -1;
}
.entityButton {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  flex: 1;
  padding: 10px 4px 10px 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
  min-width: 0;
}
.entityButton:hover {
  background: var(--color-background-hover);
}
.entitySongCount {
  color: var(--color-text-maxcontrast);
  white-space: nowrap;
}
.listColumn {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.rowActions {
  display: flex;
  align-items: center;
  gap: 4px;
}
.deleteButton,
.actionButton {
  flex-shrink: 0;
}
.editFieldWrapper {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
}
.inlineEditInput {
  width: 100%;
  min-width: 0;
  padding: 6px 8px;
  font: inherit;
  color: inherit;
  background: var(--color-main-background);
  border: 1px solid var(--color-primary-element);
  border-radius: var(--border-radius);
}
@media (max-width: 768px) {
  .deleteButton {
    visibility: hidden;
  }
  .deleteRevealed .deleteButton {
    visibility: visible;
  }
}
.dialogActions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 24px;
}
.error {
  color: var(--color-error-text);
}
.variantBadge {
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid var(--color-primary-element);
  background: var(--color-primary-element-light);
  color: var(--color-primary-element-light-text, var(--color-main-text));
  font-size: 0.74rem;
  font-weight: 600;
}
.altTitleHint {
  font-size: 0.82rem;
  color: var(--color-text-maxcontrast);
}
</style>
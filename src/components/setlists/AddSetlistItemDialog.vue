<template>
  <NcDialog
    v-if="open"
    :name="t('sheetmusic', 'Add to setlist')"
    size="normal"
    @close="emit('close')">
    <div :class="$style.addItemContent">
      <p>{{ t('sheetmusic', 'Select a song from your library:') }}</p>
      <NcTextField
        v-model="searchQuery"
        :placeholder="t('sheetmusic', 'Filter by title, book number (e.g. 201), or catalog…')"
        :label="t('sheetmusic', 'Filter songs')"
        :class="$style.songSearchInput" />

      <div :class="$style.songSelectionList">
        <div
          v-for="song in filteredSongs"
          :key="song.id"
          :class="[
            $style.songChoiceRow,
            selectedSong?.id === song.id && $style.songChoiceSelected,
          ]"
          @click="selectSong(song)">
          <div :class="$style.songChoiceInfo">
            <span :class="$style.songChoiceTitle">{{ song.title }}</span>
            <span v-if="formatSongChoiceMeta(song)" :class="$style.songChoiceMeta">
              {{ formatSongChoiceMeta(song) }}
            </span>
            <span v-if="song.bookmarks && song.bookmarks.length > 0" :class="$style.songChoiceBookmarkCount">
              {{ t('sheetmusic', '{count} bookmarks', { count: song.bookmarks.length }, { escape: false }) }}
            </span>
          </div>
        </div>
        <div v-if="filteredSongs.length === 0" :class="$style.noSongsMatch">
          {{ t('sheetmusic', 'No songs match your search.') }}
        </div>
      </div>

      <!-- Quick switch between parent and child versions of the selected song -->
      <div v-if="selectedSongFamily.length > 1" :class="$style.versionPickerArea" data-test="add-setlist-version-picker">
        <h4>{{ t('sheetmusic', 'Version / Setting:') }}</h4>
        <div :class="$style.versionButtons">
          <NcButton
            v-for="ver in selectedSongFamily"
            :key="ver.id"
            size="small"
            :variant="selectedSong?.id === ver.id ? 'primary' : 'secondary'"
            :data-test="`add-setlist-version-${ver.id}`"
            @click="selectSong(ver)">
            {{ ver.title }}
          </NcButton>
        </div>
      </div>

      <!-- If song selected: Option for Whole Song vs Specific Bookmark -->
      <div v-if="selectedSong" :class="$style.targetOptionArea">
        <h4>{{ t('sheetmusic', 'Include:') }}</h4>
        <div :class="$style.radioOption">
          <NcCheckboxRadioSwitch
            v-model="targetType"
            type="radio"
            name="setlist-item-target-type"
            value="entire_song">
            <strong>{{ t('sheetmusic', 'Entire Song') }}</strong> ({{ selectedSong.title }})
          </NcCheckboxRadioSwitch>
        </div>

        <div v-if="selectedSong.bookmarks && selectedSong.bookmarks.length > 0" :class="$style.radioOption">
          <NcCheckboxRadioSwitch
            v-model="targetType"
            type="radio"
            name="setlist-item-target-type"
            value="bookmark">
            <strong>{{ t('sheetmusic', 'Specific Bookmark / Movement') }}</strong>
          </NcCheckboxRadioSwitch>
          <div v-if="targetType === 'bookmark'" :class="$style.bookmarkDropdown">
            <NcSelect
              :model-value="selectedBookmarkOption"
              :options="bookmarkOptions"
              label="label"
              :clearable="false"
              :searchable="false"
              :placeholder="t('sheetmusic', 'Select a bookmark…')"
              :input-label="t('sheetmusic', 'Bookmark')"
              :class="$style.selectBookmark"
              @update:model-value="handleBookmarkSelect" />
          </div>
        </div>
        <p v-else :class="$style.noBookmarksNote">
          <em>{{ t('sheetmusic', 'This song has no bookmarks defined.') }}</em>
        </p>
      </div>

      <p v-if="error" :class="$style.error" role="alert">{{ error }}</p>
    </div>

    <template #actions>
      <NcButton @click="emit('close')">{{ t('sheetmusic', 'Cancel') }}</NcButton>
      <NcButton
        variant="primary"
        :disabled="isAdding || !canSubmit"
        @click="handleAdd">
        {{ t('sheetmusic', 'Add to setlist') }}
      </NcButton>
    </template>
  </NcDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import type { Song } from '../../types/song'
import { formatEffectiveBooks, formatKeys, getEffectiveBooks, getSongFamily } from '../../utils/song-formatter'

const props = defineProps<{
  open: boolean
  availableSongs: Song[]
  isAdding: boolean
  error: string
}>()

const emit = defineEmits<{
  'close': []
  'add': [payload: { songId: number, bookmarkId: number | null }]
}>()

const searchQuery = ref('')
const selectedSong = ref<Song | null>(null)
const targetType = ref<'entire_song' | 'bookmark'>('entire_song')
const selectedBookmarkId = ref<number | null>(null)

const bookmarkOptions = computed(() =>
  (selectedSong.value?.bookmarks ?? []).map((bm) => ({
    id: bm.id,
    label: `${bm.name} (p. ${bm.pageNum}${bm.endPage ? `–${bm.endPage}` : ''})`,
  })),
)

const selectedBookmarkOption = computed(() =>
  bookmarkOptions.value.find((o) => o.id === selectedBookmarkId.value) ?? null,
)

function handleBookmarkSelect(option: { id: number; label: string } | null) {
  selectedBookmarkId.value = option?.id ?? null
}

watch(() => props.open, (isOpen) => {
  if (isOpen) {
    searchQuery.value = ''
    selectedSong.value = null
    targetType.value = 'entire_song'
    selectedBookmarkId.value = null
  }
}, { immediate: true })

const songsById = computed(() => new Map(props.availableSongs.map((s) => [s.id, s])))

const filteredSongs = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return props.availableSongs
  return props.availableSongs.filter((s) => {
    if (s.title.toLowerCase().includes(q)) return true
    if (s.catalogNumber && s.catalogNumber.toLowerCase().includes(q)) return true
    const books = getEffectiveBooks(s, songsById.value)
    return books.some((b) => {
      const num = b.songNumber?.trim().toLowerCase() ?? ''
      if (!num) return false
      return num.includes(q) || `${b.title.toLowerCase()} ${num}`.includes(q)
    })
  })
})

const selectedSongFamily = computed(() =>
  selectedSong.value ? getSongFamily(selectedSong.value, props.availableSongs).all : [],
)

function formatSongChoiceMeta(song: Song): string {
  const parts: string[] = []
  const booksStr = formatEffectiveBooks(song, songsById.value, '')
  if (booksStr) parts.push(booksStr)
  const keyStr = formatKeys(song, '')
  if (keyStr) parts.push(keyStr)
  if (song.catalogNumber) parts.push(song.catalogNumber)
  return parts.join(' · ')
}

const canSubmit = computed(() => {
  if (!selectedSong.value) return false
  if (targetType.value === 'bookmark' && !selectedBookmarkId.value) return false
  return true
})

function selectSong(song: Song) {
  selectedSong.value = song
  if (song.bookmarks && song.bookmarks.length > 0) {
    selectedBookmarkId.value = song.bookmarks[0].id ?? null
  } else {
    targetType.value = 'entire_song'
    selectedBookmarkId.value = null
  }
}

function handleAdd() {
  if (!selectedSong.value || !canSubmit.value) return
  emit('add', {
    songId: selectedSong.value.id,
    bookmarkId: targetType.value === 'bookmark' ? selectedBookmarkId.value : null,
  })
}
</script>

<style module>
.addItemContent {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 480px;
  overflow-y: auto;
}

.songSearchInput {
  width: 100%;
}

.songSelectionList {
  border: 1px solid var(--color-border);
  border-radius: var(--border-radius-element, 8px);
  max-height: 200px;
  overflow-y: auto;
  padding: 4px;
}

.songChoiceRow {
  padding: 8px 12px;
  cursor: pointer;
  border-radius: 4px;
  transition: background-color 0.15s;
}

.songChoiceRow:hover {
  background-color: var(--color-background-hover);
}

.songChoiceSelected {
  background-color: var(--color-primary-element-light);
  color: var(--color-primary-element-light-text, var(--color-main-text));
  box-shadow: inset 0 0 0 1px var(--color-primary-element);
}

.songChoiceMeta {
  font-size: 0.78rem;
  color: var(--color-text-maxcontrast);
  margin-left: auto;
  margin-right: 8px;
}

.versionPickerArea {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.versionPickerArea h4 {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 600;
}

.versionButtons {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.songChoiceInfo {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.songChoiceTitle {
  font-weight: 500;
}

.songChoiceBookmarkCount {
  font-size: 0.75rem;
  color: var(--color-text-maxcontrast);
  background-color: var(--color-background-darker);
  padding: 2px 6px;
  border-radius: 10px;
}

.noSongsMatch {
  padding: 16px;
  text-align: center;
  color: var(--color-text-maxcontrast);
}

.targetOptionArea {
  margin-top: 8px;
  border-top: 1px solid var(--color-border);
  padding-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.targetOptionArea h4 {
  margin: 0 0 4px 0;
  font-size: 0.95rem;
}

.radioOption {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.bookmarkDropdown {
  margin-left: 24px;
}

.selectBookmark {
  width: 100%;
  padding: 6px 10px;
  border-radius: var(--border-radius-element, 6px);
  border: 1px solid var(--color-border);
  background: var(--color-main-background);
  color: var(--color-main-text);
  font: inherit;
}

.noBookmarksNote {
  font-size: 0.85rem;
  color: var(--color-text-maxcontrast);
  margin: 4px 0;
}

.error {
  color: var(--color-error-text);
  font-size: 0.85rem;
}
</style>

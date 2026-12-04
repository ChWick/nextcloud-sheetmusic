<template>
  <div v-if="isLoading" :class="$style.loadingArea">
    <NcLoadingIcon :size="32" />
  </div>

  <div v-else-if="items.length === 0" :class="$style.emptyDetail">
    <PlaylistPlay :size="48" :class="$style.emptyDetailIcon" />
    <p>{{ t('sheetmusic', 'This setlist is currently empty.') }}</p>
    <p :class="$style.emptyDetailHint">
      {{ t('sheetmusic', 'Add songs or specific bookmarks (movements) to build your performance list.') }}
    </p>
    <NcButton v-if="canWrite !== false" variant="primary" @click="emit('add-item')">
      <template #icon>
        <PlusIcon :size="20" />
      </template>
      {{ t('sheetmusic', 'Add first item') }}
    </NcButton>
  </div>

  <div v-else :class="$style.itemsTableContainer">
    <table :class="$style.itemsTable">
      <thead>
        <tr>
          <th :class="$style.colPos">#</th>
          <th v-if="canWrite !== false" :class="$style.colOrder">{{ t('sheetmusic', 'Order') }}</th>
          <th :class="$style.colTitle">{{ t('sheetmusic', 'Song / Bookmark') }}</th>
          <th :class="$style.colDuration">{{ t('sheetmusic', 'Duration') }}</th>
          <th v-if="canWrite !== false" :class="$style.colActions">{{ t('sheetmusic', 'Actions') }}</th>
        </tr>
      </thead>
      <tbody>
        <template
          v-for="(item, index) in items"
          :key="item.id ?? index">
          <tr :class="$style.itemRow">
            <td :class="$style.colPos">
              <span :class="$style.posBadge">{{ index + 1 }}</span>
            </td>
            <td v-if="canWrite !== false" :class="$style.colOrder">
              <div :class="$style.reorderButtons">
                <NcButton
                  size="small"
                  :disabled="index === 0"
                  :title="t('sheetmusic', 'Move up')"
                  :aria-label="t('sheetmusic', 'Move up')"
                  @click="emit('move', index, index - 1)">
                  <template #icon>
                    <ArrowUpIcon :size="16" />
                  </template>
                </NcButton>
                <NcButton
                  size="small"
                  :disabled="index === items.length - 1"
                  :title="t('sheetmusic', 'Move down')"
                  :aria-label="t('sheetmusic', 'Move down')"
                  @click="emit('move', index, index + 1)">
                  <template #icon>
                    <ArrowDownIcon :size="16" />
                  </template>
                </NcButton>
              </div>
            </td>
            <td :class="$style.colTitle">
              <div :class="$style.titleWrapper">
                <button
                  type="button"
                  :class="$style.songTitleBtn"
                  :title="t('sheetmusic', 'Open in song viewer')"
                  @click="emit('open-song', item)">
                  {{ item.songTitle || t('sheetmusic', 'Untitled song') }}
                </button>

                <!-- Inline bookmark dropdown when song has bookmarks -->
                <NcActions
                  v-if="canWrite !== false && getSongBookmarks(item.songId).length > 0"
                  :force-name="true"
                  :primary="false"
                  :menu-name="formatItemBookmarkLabel(item)"
                  :aria-label="t('sheetmusic', 'Change bookmark for {song}', { song: item.songTitle || '' }, { escape: false })"
                  data-test="setlist-item-bookmark-picker">
                  <template #icon>
                    <BookmarkMusicOutline :size="16" />
                  </template>
                  <NcActionButton
                    :close-after-click="true"
                    data-test="bookmark-option-entire"
                    @click="emit('update-bookmark', item, null)">
                    {{ t('sheetmusic', 'Entire song') }}
                  </NcActionButton>
                  <NcActionButton
                    v-for="bm in getSongBookmarks(item.songId)"
                    :key="bm.id"
                    :close-after-click="true"
                    :data-test="`bookmark-option-${bm.id}`"
                    @click="emit('update-bookmark', item, bm.id)">
                    {{ bm.name }} (p. {{ bm.pageNum }})
                  </NcActionButton>
                </NcActions>

                <!-- Static badge fallback if availableSongs is not loaded yet and item already had bookmark -->
                <span
                  v-else-if="item.bookmarkName"
                  :class="$style.bookmarkBadge"
                  :title="t('sheetmusic', 'Bookmark page {page}', { page: item.pageNum ?? 1 }, { escape: false })">
                  <BookmarkMusicOutline :size="14" :class="$style.bookmarkIcon" />
                  {{ item.bookmarkName }}
                  <span v-if="item.pageNum" :class="$style.bookmarkPage">
                    ({{ item.endPage && item.endPage > item.pageNum ? `pp. ${item.pageNum}–${item.endPage}` : `p. ${item.pageNum}` }})
                  </span>
                </span>

                <!-- Active "My Voice" indicator (playing vs Tacet) -->
                <span
                  v-if="activeVoiceId && getSongVoiceStatus(item.songId) === 'tacet'"
                  :class="$style.tacetBadge"
                  :title="t('sheetmusic', '{voice} is tacet in this piece', { voice: activeVoiceName }, { escape: false })"
                  data-test="setlist-item-tacet-badge">
                  {{ t('sheetmusic', 'Tacet') }}
                </span>
                <span
                  v-else-if="activeVoiceId && getSongVoiceStatus(item.songId) === 'plays'"
                  :class="$style.myVoiceBadge"
                  :title="t('sheetmusic', 'Includes {voice}', { voice: activeVoiceName }, { escape: false })"
                  data-test="setlist-item-my-voice-badge">
                  <CheckCircleOutline :size="14" />
                  {{ activeVoiceName }}
                </span>

                <!-- Read-only voices list dropdown -->
                <NcActions
                  v-if="getSongVoiceNames(item.songId).length > 0"
                  :force-name="true"
                  :primary="false"
                  :menu-name="formatVoicesSummary(item.songId)"
                  :aria-label="t('sheetmusic', 'Voices for {song}', { song: item.songTitle || '' }, { escape: false })"
                  data-test="setlist-item-voices-menu">
                  <template #icon>
                    <AccountVoiceIcon :size="16" />
                  </template>
                  <NcActionText
                    v-for="voiceLabel in getSongVoiceNames(item.songId)"
                    :key="voiceLabel">
                    {{ voiceLabel }}
                  </NcActionText>
                </NcActions>
              </div>
            </td>
            <td :class="$style.colDuration">
              {{ item.duration ? formatDuration(item.duration) : '—' }}
            </td>
            <td v-if="canWrite !== false" :class="$style.colActions">
              <div :class="$style.rowActionBtns">
                <NcButton
                  v-if="index < items.length - 1 && !breakAfterMap.has(index)"
                  variant="tertiary"
                  size="small"
                  :title="t('sheetmusic', 'Insert intermission / break after this song')"
                  :aria-label="t('sheetmusic', 'Insert intermission / break after this song')"
                  :data-test="`add-break-after-${index}`"
                  @click="emit('add-break', index)">
                  <template #icon>
                    <CoffeeOutlineIcon :size="16" />
                  </template>
                </NcButton>
                <NcButton
                  variant="error"
                  size="small"
                  :title="t('sheetmusic', 'Remove from setlist')"
                  :aria-label="t('sheetmusic', 'Remove from setlist')"
                  @click="emit('remove', item)">
                  <template #icon>
                    <DeleteIcon :size="16" />
                  </template>
                </NcButton>
              </div>
            </td>
          </tr>
          <SetlistBreakRow
            v-if="breakAfterMap.has(index)"
            :break-item="breakAfterMap.get(index)!"
            :segment-number="(segmentByEndIndex.get(index)?.index ?? 0) + 1"
            :segment-duration-seconds="segmentByEndIndex.get(index)?.durationSeconds ?? 0"
            :col-span="canWrite !== false ? 5 : 3"
            :can-write="canWrite"
            @update="emit('update-break', $event)"
            @remove="emit('remove-break', $event)" />
        </template>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcActionText from '@nextcloud/vue/components/NcActionText'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import AccountVoiceIcon from 'vue-material-design-icons/AccountVoice.vue'
import ArrowUpIcon from 'vue-material-design-icons/ArrowUp.vue'
import ArrowDownIcon from 'vue-material-design-icons/ArrowDown.vue'
import CheckCircleOutline from 'vue-material-design-icons/CheckCircleOutline.vue'
import CoffeeOutlineIcon from 'vue-material-design-icons/CoffeeOutline.vue'
import DeleteIcon from 'vue-material-design-icons/Delete.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import PlaylistPlay from 'vue-material-design-icons/PlaylistPlay.vue'
import BookmarkMusicOutline from 'vue-material-design-icons/BookmarkMusicOutline.vue'
import SetlistBreakRow from './SetlistBreakRow.vue'
import type { Bookmark, SetlistItem, Song, Voice } from '../../types/song'
import { isVoiceTacetForSong } from '../../composables/useActiveVoicePreference'
import { isScorePlayableFile } from '../../utils/file'
import { computeSetlistTiming, type SetlistBreak } from '../../utils/setlist-timing'
import { formatDuration } from '../../utils/song-formatter'

const props = withDefaults(
  defineProps<{
    items: SetlistItem[]
    breaks?: SetlistBreak[]
    availableSongs?: Song[]
    voices?: Voice[]
    activeVoiceId?: number | null
    isLoading: boolean
    canWrite?: boolean
  }>(),
  {
    breaks: () => [],
    availableSongs: () => [],
    voices: () => [],
    activeVoiceId: null,
    canWrite: true,
  },
)

const emit = defineEmits<{
  'move': [fromIndex: number, toIndex: number]
  'open-song': [item: SetlistItem]
  'update-bookmark': [item: SetlistItem, bookmarkId: number | null]
  'remove': [item: SetlistItem]
  'add-item': []
  'add-break': [afterIndex: number]
  'update-break': [updated: SetlistBreak]
  'remove-break': [afterIndex: number]
}>()

const breakAfterMap = computed(() => new Map(props.breaks.map((b) => [b.afterIndex, b])))
const timing = computed(() => computeSetlistTiming(props.items, props.breaks))
const segmentByEndIndex = computed(() => new Map(timing.value.segments.map((s) => [s.endItemIndex, s])))

const bookmarksBySongId = computed<Record<number, Bookmark[]>>(() => {
  const map: Record<number, Bookmark[]> = {}
  for (const song of props.availableSongs) {
    if (song.id && song.bookmarks && song.bookmarks.length > 0) {
      map[song.id] = song.bookmarks
    }
  }
  return map
})

const songsById = computed(() => new Map(props.availableSongs.map((s) => [s.id, s])))
const voicesById = computed(() => new Map(props.voices.map((v) => [v.id, v.name])))
const activeVoiceName = computed(() =>
  props.activeVoiceId ? (voicesById.value.get(props.activeVoiceId) ?? '') : '',
)

function getSongVoiceNames(songId: number): string[] {
  const song = songsById.value.get(songId)
  if (!song) return []
  const scoreFiles = (song.files ?? []).filter((f) => isScorePlayableFile(f))
  const names = new Set<string>()
  let hasGlobal = false
  for (const f of scoreFiles) {
    if (!Array.isArray(f.voiceIds) || f.voiceIds.length === 0) {
      hasGlobal = true
    } else {
      for (const vid of f.voiceIds) {
        const name = voicesById.value.get(vid)
        if (name) names.add(name)
      }
    }
  }
  const sorted = Array.from(names).sort((a, b) => a.localeCompare(b))
  if (hasGlobal) {
    sorted.unshift(t('sheetmusic', 'Global (All Voices)'))
  }
  return sorted
}

function formatVoicesSummary(songId: number): string {
  const names = getSongVoiceNames(songId)
  if (names.length === 1) return names[0]
  return t('sheetmusic', '{count} voices', { count: names.length }, { escape: false })
}

function getSongVoiceStatus(songId: number): 'plays' | 'tacet' | 'none' {
  if (!props.activeVoiceId) return 'none'
  const song = songsById.value.get(songId)
  if (!song || !(song.files ?? []).some((f) => isScorePlayableFile(f))) return 'none'
  return isVoiceTacetForSong(song, props.activeVoiceId) ? 'tacet' : 'plays'
}

function getSongBookmarks(songId: number): Bookmark[] {
  return bookmarksBySongId.value[songId] ?? []
}

function formatItemBookmarkLabel(item: SetlistItem): string {
  if (!item.bookmarkId) {
    return t('sheetmusic', 'Entire song')
  }
  const match = getSongBookmarks(item.songId).find((bm) => bm.id === item.bookmarkId)
  if (match) {
    return `${match.name} (p. ${match.pageNum})`
  }
  return item.bookmarkName || t('sheetmusic', 'Entire song')
}
</script>

<style module>
.loadingArea,
.emptyDetail {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px 16px;
  text-align: center;
  color: var(--color-text-maxcontrast);
}

.emptyDetailIcon {
  margin-bottom: 16px;
  opacity: 0.5;
}

.emptyDetailHint {
  font-size: 0.85rem;
  margin-bottom: 16px;
}

.itemsTableContainer {
  width: 100%;
  overflow-x: auto;
}

.itemsTable {
  width: 100%;
  border-collapse: collapse;
}

.itemsTable th {
  text-align: start;
  padding: 8px 12px;
  font-weight: 600;
  font-size: 0.85rem;
  color: var(--color-text-maxcontrast);
  border-bottom: 2px solid var(--color-border);
}

.itemRow {
  border-bottom: 1px solid var(--color-border);
  transition: background-color 0.15s ease;
}

.itemRow:hover {
  background-color: var(--color-background-hover);
}

.itemsTable td {
  padding: 10px 12px;
  vertical-align: middle;
}

.colPos {
  width: 48px;
  text-align: center;
}

.posBadge {
  font-weight: 600;
  color: var(--color-text-maxcontrast);
}

.colOrder {
  width: 80px;
}

.reorderButtons {
  display: flex;
  gap: 2px;
}

.colTitle {
  min-width: 200px;
}

.titleWrapper {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.songTitleBtn {
  background: transparent;
  border: 0;
  padding: 0;
  color: var(--color-primary-element, #0082c9);
  font: inherit;
  font-weight: 500;
  cursor: pointer;
  text-align: start;
}

.songTitleBtn:hover {
  text-decoration: underline;
}

.bookmarkBadge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  background-color: var(--color-primary-element-light, rgba(0, 130, 201, 0.12));
  color: var(--color-primary-element, #0082c9);
  border-radius: 12px;
  font-size: 0.8rem;
  font-weight: 500;
}

.inlineBookmarkPicker {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 12px;
  font-size: 0.8rem;
  font-weight: 500;
  padding: 1px 6px;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.inlineBookmarkPicker.hasBookmark {
  background-color: var(--color-primary-element-light, rgba(0, 130, 201, 0.12));
  color: var(--color-primary-element, #0082c9);
}

.inlineBookmarkPicker.noBookmark {
  background-color: var(--color-background-hover, rgba(127, 127, 127, 0.08));
  color: var(--color-text-maxcontrast, #555);
  border: 1px dashed var(--color-border, #ccc);
}

.inlineBookmarkPicker:hover {
  opacity: 0.9;
}

.inlineBookmarkSelect {
  appearance: none;
  -webkit-appearance: none;
  background: transparent;
  border: 0;
  color: inherit;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 500;
  padding: 2px 14px 2px 2px;
  cursor: pointer;
  outline: none;
  background-image: url("data:image/svg+xml;charset=UTF-8,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%20fill='%23666'%3E%3Cpath%20d='M7%2010l5%205%205-5z'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 0 center;
  background-size: 14px;
}

.inlineBookmarkSelect:focus-visible {
  outline: 2px solid var(--color-primary-element, #0082c9);
  border-radius: 4px;
}

.inlineBookmarkSelect option {
  background-color: var(--color-main-background, #fff);
  color: var(--color-main-text, #222);
}

.bookmarkIcon {
  flex-shrink: 0;
}

.bookmarkPage {
  opacity: 0.85;
}

.colDuration {
  width: 80px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-maxcontrast);
}

.colActions {
  width: 96px;
  text-align: end;
}

.rowActionBtns {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
}
.myVoiceBadge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--color-success, #2d7a46);
  background: color-mix(in srgb, var(--color-success, #2d7a46) 14%, transparent);
  white-space: nowrap;
}

.tacetBadge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--color-text-maxcontrast);
  background: var(--color-background-dark);
  white-space: nowrap;
}
</style>

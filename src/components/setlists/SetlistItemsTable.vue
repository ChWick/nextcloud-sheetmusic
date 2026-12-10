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
          <th v-if="canDragReorder" :class="$style.colDrag" :aria-label="t('sheetmusic', 'Drag to reorder')" />
          <th :class="$style.colPos">#</th>
          <th v-if="canWrite !== false" :class="$style.colOrder">{{ t('sheetmusic', 'Order') }}</th>
          <th :class="$style.colTitle">{{ t('sheetmusic', 'Song / Bookmark') }}</th>
          <th :class="$style.colDuration">{{ t('sheetmusic', 'Duration') }}</th>
          <th :class="$style.colActions">{{ t('sheetmusic', 'Actions') }}</th>
        </tr>
      </thead>
      <tbody>
        <template
          v-for="(item, index) in items"
          :key="item.id ?? index">
          <tr
            :class="[
              $style.itemRow,
              canDragReorder && $style.itemRowDraggable,
              dragIndex === index && $style.itemRowDragging,
              dropTargetIndex === index && dropPlacement === 'before' && $style.itemRowDropBefore,
              dropTargetIndex === index && dropPlacement === 'after' && $style.itemRowDropAfter,
            ]"
            :draggable="canDragReorder"
            data-test="setlist-item-row"
            :data-index="index"
            @dragstart="onDragStart(index, $event)"
            @dragover="onDragOver(index, $event)"
            @dragleave="onDragLeave(index, $event)"
            @drop="onDrop(index, $event)"
            @dragend="onDragEnd">
            <td v-if="canDragReorder" :class="$style.colDrag">
              <span
                :class="$style.dragHandle"
                :title="t('sheetmusic', 'Drag to reorder')"
                data-test="setlist-item-drag-handle"
                aria-hidden="true">
                <DragVerticalIcon :size="18" />
              </span>
            </td>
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
                  :title="t('sheetmusic', 'Preview song')"
                  @click="emit('open-song', item)">
                  {{ item.songTitle || t('sheetmusic', 'Untitled song') }}
                </button>
                <span
                  v-if="getBinderSlotLabel(item.songId)"
                  :class="$style.binderSlotBadge"
                  :title="t('sheetmusic', 'Physical binder slot number')"
                  data-test="setlist-item-binder-slot">
                  #{{ getBinderSlotLabel(item.songId) }}
                </span>

                <!-- Inline related-song version switcher when song belongs to a cluster -->
                <NcActions
                  v-if="canWrite !== false && getSongFamilyMembers(item.songId).length > 1"
                  :force-name="true"
                  :primary="false"
                  :menu-name="t('sheetmusic', 'Versions ({count})', { count: getSongFamilyMembers(item.songId).length }, { escape: false })"
                  :aria-label="t('sheetmusic', 'Switch version for {song}', { song: item.songTitle || '' }, { escape: false })"
                  data-test="setlist-item-version-picker">
                  <template #icon>
                    <SwapHorizontalIcon :size="16" />
                  </template>
                  <NcActionButton
                    v-for="ver in getSongFamilyMembers(item.songId)"
                    :key="ver.id"
                    :close-after-click="true"
                    :disabled="ver.id === item.songId"
                    :data-test="`version-option-${ver.id}`"
                    @click="emit('update-song', item, ver.id)">
                    {{ formatVersionOptionLabel(ver) }}
                  </NcActionButton>
                </NcActions>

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
            <td :class="$style.colActions">
              <div :class="$style.rowActionBtns">
                <NcButton
                  v-if="canWrite !== false && index < items.length - 1 && !breakAfterMap.has(index)"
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
                  variant="tertiary"
                  size="small"
                  :title="t('sheetmusic', 'Play from this song')"
                  :aria-label="t('sheetmusic', 'Play from this song')"
                  data-test="setlist-item-play-btn"
                  @click="emit('play-from', item, index)">
                  <template #icon>
                    <PlayIcon :size="16" />
                  </template>
                </NcButton>
                <NcButton
                  v-if="canWrite !== false"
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
            :col-span="(canWrite !== false ? 5 : 4) + (canDragReorder ? 1 : 0)"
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
import DragVerticalIcon from 'vue-material-design-icons/DragVertical.vue'
import CheckCircleOutline from 'vue-material-design-icons/CheckCircleOutline.vue'
import CoffeeOutlineIcon from 'vue-material-design-icons/CoffeeOutline.vue'
import DeleteIcon from 'vue-material-design-icons/Delete.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import PlaylistPlay from 'vue-material-design-icons/PlaylistPlay.vue'
import BookmarkMusicOutline from 'vue-material-design-icons/BookmarkMusicOutline.vue'
import SwapHorizontalIcon from 'vue-material-design-icons/SwapHorizontal.vue'
import SetlistBreakRow from './SetlistBreakRow.vue'
import type { Bookmark, SetlistItem, Song, Voice } from '../../types/song'
import { isVoiceTacetForSong } from '../../composables/useActiveVoicePreference'
import { useListDragReorder } from '../../composables/useListDragReorder'
import { isScorePlayableFile } from '../../utils/file'
import { computeSetlistTiming, type SetlistBreak } from '../../utils/setlist-timing'
import { formatComposers, formatDuration, formatKeys, getSongTypeBadge } from '../../utils/song-formatter'

const props = withDefaults(
  defineProps<{
    items: SetlistItem[]
    breaks?: SetlistBreak[]
    availableSongs?: Song[]
    voices?: Voice[]
    activeVoiceId?: number | null
    referenceBookId?: number | null
    isLoading: boolean
    canWrite?: boolean
  }>(),
  {
    breaks: () => [],
    availableSongs: () => [],
    voices: () => [],
    activeVoiceId: null,
    referenceBookId: null,
    canWrite: true,
  },
)

function getBinderSlotLabel(songId: number): string {
  if (!props.referenceBookId) return ''
  const song = props.availableSongs.find((s) => Number(s.id) === Number(songId))
  const book = (song?.books ?? []).find((b) => Number(b.id) === Number(props.referenceBookId))
  return book?.songNumber?.trim() ?? ''
}

const emit = defineEmits<{
  'move': [fromIndex: number, toIndex: number]
  'open-song': [item: SetlistItem]
  'play-from': [item: SetlistItem, index: number]
  'update-bookmark': [item: SetlistItem, bookmarkId: number | null]
  'update-song': [item: SetlistItem, songId: number]
  'remove': [item: SetlistItem]
  'add-item': []
  'add-break': [afterIndex: number]
  'update-break': [updated: SetlistBreak]
  'remove-break': [afterIndex: number]
}>()

const canDragReorder = computed(() => props.canWrite !== false && props.items.length > 1)

const {
  dragIndex,
  dropTargetIndex,
  dropPlacement,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
} = useListDragReorder({
  isEnabled: () => canDragReorder.value,
  onReorder: (fromIndex, toIndex) => emit('move', fromIndex, toIndex),
})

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

const familyMembersBySongId = computed<Map<number, Song[]>>(() => {
  const songsByCluster = new Map<string, Song[]>()
  for (const song of props.availableSongs) {
    for (const cid of song.clusterIds ?? []) {
      const bucket = songsByCluster.get(cid)
      if (bucket) {
        bucket.push(song)
      } else {
        songsByCluster.set(cid, [song])
      }
    }
  }

  const map = new Map<number, Song[]>()
  for (const song of props.availableSongs) {
    const cids = song.clusterIds ?? []
    if (cids.length === 0) continue
    const seen = new Map<number, Song>()
    seen.set(song.id, song)
    for (const cid of cids) {
      for (const peer of songsByCluster.get(cid) ?? []) {
        seen.set(peer.id, peer)
      }
    }
    if (seen.size > 1) {
      const sorted = Array.from(seen.values()).sort((a, b) =>
        a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }),
      )
      map.set(song.id, sorted)
    }
  }
  return map
})

function getSongFamilyMembers(songId: number): Song[] {
  return familyMembersBySongId.value.get(songId) ?? []
}

function formatVersionOptionLabel(song: Song): string {
  const badge = getSongTypeBadge(song)
  const prefix = badge ? `[${badge}] ` : ''
  const details: string[] = []
  const composer = formatComposers(song, '')
  if (composer) details.push(composer)
  const key = formatKeys(song, '')
  if (key) details.push(key)
  if (song.catalogNumber) details.push(song.catalogNumber)
  const suffix = details.length > 0 ? ` (${details.join(' · ')})` : ''
  return `${prefix}${song.title}${suffix}`
}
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
  transition: background-color 0.15s ease, opacity 0.15s ease;
}

.itemRowDraggable {
  cursor: grab;
}

.itemRowDragging {
  opacity: 0.45;
  cursor: grabbing;
}

.itemRowDropBefore td {
  box-shadow: inset 0 2px 0 var(--color-primary-element);
}

.itemRowDropAfter td {
  box-shadow: inset 0 -2px 0 var(--color-primary-element);
}

.itemRow:hover {
  background-color: var(--color-background-hover);
}

.itemsTable td {
  padding: 10px 12px;
  vertical-align: middle;
}

.colDrag {
  width: 32px;
  padding-inline: 4px !important;
  text-align: center;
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
  align-items: center;
  gap: 2px;
}

.dragHandle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-maxcontrast);
  cursor: grab;
  padding: 2px;
  border-radius: var(--border-radius, 4px);
}

.dragHandle:hover {
  color: var(--color-main-text);
  background: var(--color-background-dark);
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
  width: 128px;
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
  color: var(--color-primary-element-text);
  background-color: var(--color-primary-element);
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

.binderSlotBadge {
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid var(--color-primary-element);
  background: var(--color-primary-element-light);
  color: var(--color-primary-element-light-text, var(--color-main-text));
  font-size: 0.74rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
</style>

<template>
  <div v-if="hasMetadata" :class="$style.metadata">
    <div v-for="item in entityItems" :key="item.key" :class="$style.metaItem">
      <span :class="$style.metaLabel">{{ item.label }}</span>
      <span>{{ item.value }}</span>
    </div>
    <div v-if="effectiveAudioFiles.length > 0" :class="$style.metaItem">
      <span :class="$style.metaLabel">{{ t('sheetmusic', 'Audio Files:') }}</span>
      <span>{{ effectiveAudioFiles.map((a) => a.title || a.file).join(', ') }}</span>
    </div>
    <div v-for="item in scalarItems" :key="item.key" :class="$style.metaItem">
      <span :class="$style.metaLabel">{{ item.label }}</span>
      <span>{{ item.value }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import type { AudioFile, Book, Song, SongEntityLists } from '../../types/song'
import { formatBookWithNumber, getEffectiveBooks } from '../../utils/song-formatter'
import { formatWorkWithPart } from '../../utils/work-meta'
import { ENTITY_COLUMNS, SONG_SCALAR_FIELDS } from '../songs/song-view-columns'

const props = defineProps<SongEntityLists & {
  song: Song
  allSongs?: Song[]
  audioFiles?: AudioFile[]
}>()

const songsById = computed(() => new Map((props.allSongs ?? []).map((s) => [s.id, s])))

const effectiveBooks = computed<Book[]>(() =>
  props.books ?? getEffectiveBooks(props.song, songsById.value),
)

const hasBookNumbers = computed(() =>
  effectiveBooks.value.some((b) => Boolean(b.songNumber?.trim())),
)

const entityItems = computed(() =>
  ENTITY_COLUMNS.flatMap((col) => {
    if (col.songProp === 'books') {
      if (effectiveBooks.value.length === 0) return []
      const value = effectiveBooks.value.map((b) => formatBookWithNumber(b)).filter(Boolean).join(', ')
      return value ? [{ key: col.songProp, label: col.cardLabel(), value }] : []
    }
    if (col.songProp === 'works') {
      const items = props.works ?? props.song.works ?? []
      if (items.length === 0) return []
      const value = items.map((w) => formatWorkWithPart(w)).filter(Boolean).join(', ')
      return value ? [{ key: col.songProp, label: col.cardLabel(), value }] : []
    }
    const items = props[col.songProp] ?? col.getItems(props.song)
    if (!items || items.length === 0) return []
    const value = items.map((item: any) => item.title ?? item.name).filter(Boolean).join(', ')
    if (!value) return []
    return [{ key: col.songProp, label: col.cardLabel(), value }]
  }),
)

const effectiveAudioFiles = computed(() => props.audioFiles ?? props.song.audioFiles ?? [])

const scalarItems = computed(() =>
  SONG_SCALAR_FIELDS.flatMap((field) => {
    if (field.key === 'songNumber' && hasBookNumbers.value) return []
    const value = field.formatViewerValue(props.song)
    if (!value) return []
    return [{ key: field.key, label: field.cardLabel(), value }]
  }),
)

const hasMetadata = computed(() =>
  entityItems.value.length > 0
  || effectiveAudioFiles.value.length > 0
  || scalarItems.value.length > 0,
)
</script>

<style module>
.metadata {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 8px 16px;
  background-color: var(--color-background-dark);
  font-size: 0.85rem;
  border-bottom: 1px solid var(--color-border);
}

.metaItem {
  display: flex;
  align-items: center;
  gap: 4px;
}

.metaLabel {
  font-weight: 600;
  color: var(--color-text-maxcontrast);
}
</style>

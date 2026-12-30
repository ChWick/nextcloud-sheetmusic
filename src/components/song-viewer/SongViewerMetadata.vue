<template>
  <div v-if="hasMetadata" :class="$style.metadata">
    <div v-for="item in entityItems" :key="item.key" :class="$style.metaItem">
      <span :class="$style.metaLabel">{{ item.label }}</span>
      <span :class="$style.chipList">
        <template v-for="entry in item.entries" :key="`${item.entityType}-${entry.id}`">
          <button
            type="button"
            :class="$style.metaChip"
            :title="t('sheetmusic', 'Show all songs matching {label}', { label: entry.text }, { escape: false })"
            :data-test="`meta-chip-${item.entityType}-${entry.id}`"
            @click="emit('filter-entity', item.entityType, entry.id)">
            <span>{{ entry.text }}</span>
            <span v-if="entry.badge" :class="$style.metaChipBadge" :data-test="`meta-badge-${item.entityType}-${entry.id}`">
              {{ entry.badge }}
            </span>
          </button>
        </template>
      </span>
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
import type { AudioFile, Book, EntityType, Song, SongEntityLists, Work } from '../../types/song'
import { formatBookBadge } from '../../utils/book-meta'
import { formatBookWithNumber, getEffectiveBooks } from '../../utils/song-formatter'
import { formatWorkBadge, formatWorkWithPart } from '../../utils/work-meta'
import { ENTITY_COLUMNS, SONG_SCALAR_FIELDS } from '../songs/song-view-columns'

const props = defineProps<SongEntityLists & {
  song: Song
  allSongs?: Song[]
  audioFiles?: AudioFile[]
}>()

const emit = defineEmits<{
  'filter-entity': [entityType: EntityType, entityId: number]
}>()

interface MetaChipEntry {
  id: number
  text: string
  badge?: string
}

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
      const entries: MetaChipEntry[] = effectiveBooks.value
        .map((b) => {
          const text = formatBookWithNumber(b).trim()
          const badge = formatBookBadge(b)
          return text ? { id: b.id, text, ...(badge ? { badge } : {}) } : null
        })
        .filter((e): e is MetaChipEntry => e !== null)
      return entries.length > 0 ? [{ key: col.songProp, entityType: col.entityType, label: col.cardLabel(), entries }] : []
    }
    if (col.songProp === 'works') {
      const items = (props.works ?? props.song.works ?? []) as Work[]
      if (items.length === 0) return []
      const entries: MetaChipEntry[] = items
        .map((w) => {
          const text = formatWorkWithPart(w).trim()
          const badge = formatWorkBadge(w)
          return text ? { id: w.id, text, ...(badge ? { badge } : {}) } : null
        })
        .filter((e): e is MetaChipEntry => e !== null)
      return entries.length > 0 ? [{ key: col.songProp, entityType: col.entityType, label: col.cardLabel(), entries }] : []
    }
    const items = props[col.songProp] ?? col.getItems(props.song)
    if (!items || items.length === 0) return []
    const entries: MetaChipEntry[] = items
      .map((item: any) => {
        const text = String(item.title ?? item.name ?? '').trim()
        return text ? { id: Number(item.id), text } : null
      })
      .filter((e): e is MetaChipEntry => e !== null)
    return entries.length > 0 ? [{ key: col.songProp, entityType: col.entityType, label: col.cardLabel(), entries }] : []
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
  padding: 10px 14px;
  background-color: var(--color-background-dark);
  border-radius: var(--border-radius, 6px);
  font-size: 0.85rem;
}

.metaItem {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 6px;
}

.metaLabel {
  font-weight: 600;
  color: var(--color-text-maxcontrast);
}

.chipList {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

button[type='button'].metaChip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 26px;
  margin: 0;
  padding: 2px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--border-radius-pill, 999px);
  background-color: var(--color-main-background);
  color: var(--color-main-text);
  font-size: 0.82rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.12s ease, border-color 0.12s ease;
}

button[type='button'].metaChip:hover {
  background-color: var(--color-background-hover);
  border-color: var(--color-primary-element);
}

.metaChipBadge {
  font-size: 0.75rem;
  color: var(--color-text-maxcontrast);
  font-weight: 400;
}
</style>

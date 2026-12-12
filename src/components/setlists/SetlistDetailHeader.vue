<template>
  <div :class="$style.detailHeader">
    <div :class="$style.detailTitleArea">
      <span :class="$style.detailSubtitle" data-test="setlist-timing-subtitle">
        {{ t('sheetmusic', '{count} items', { count: itemCount }, { escape: false }) }}
        <span v-if="breakCount > 0"> • {{ t('sheetmusic', '{count} breaks', { count: breakCount }, { escape: false }) }}</span>
        <span v-if="totalDurationFormatted"> • {{ totalDurationFormatted }}</span>
        <span v-if="targetDurationFormatted && !(overtimeSeconds > 0)" :class="$style.targetBadge" data-test="setlist-target-badge">
          / {{ targetDurationFormatted }}
        </span>
        <span v-if="overtimeSeconds > 0" :class="$style.overtimeBadge" data-test="setlist-overtime-badge">
          {{ t('sheetmusic', 'Overtime +{time}', { time: overtimeFormatted }, { escape: false }) }}
        </span>
        <span v-if="isDraft" :class="$style.draftBadge" data-test="setlist-draft-badge">
          {{ t('sheetmusic', 'Draft (hidden from read-only members)') }}
        </span>
        <span v-if="isOffline && lastSyncedLabel" data-test="setlist-offline-synced-at">
          • {{ t('sheetmusic', 'Synced {time}', { time: lastSyncedLabel }, { escape: false }) }}
        </span>
      </span>
    </div>
    <div :class="$style.actions">
      <ResponsiveNcButton
        v-if="itemCount > 0"
        variant="primary"
        collapse-at="container-560"
        :label="t('sheetmusic', 'Play Setlist')"
        @click="emit('play')">
        <template #icon>
          <PlayIcon :size="20" />
        </template>
      </ResponsiveNcButton>
      <ResponsiveNcButton
        v-if="canWrite !== false"
        :variant="itemCount > 0 ? 'secondary' : 'primary'"
        collapse-at="container-560"
        :label="t('sheetmusic', 'Add Song / Bookmark')"
        @click="emit('add-item')">
        <template #icon>
          <PlusIcon :size="20" />
        </template>
      </ResponsiveNcButton>
      <ViewportPopover
        v-model:open="isTimingPopoverOpen"
        :title="t('sheetmusic', 'Concert Timing Plan')"
        pane-test-id="setlist-timing-plan-popover"
        :pane-class="$style.timingPopover"
        :teleport="true">
        <template #trigger="{ toggle }">
          <ResponsiveNcButton
            variant="tertiary"
            collapse-at="container-560"
            :label="t('sheetmusic', 'Concert Timing')"
            data-test="setlist-timing-plan-btn"
            @click="toggle">
            <template #icon>
              <TimerOutlineIcon :size="20" />
            </template>
          </ResponsiveNcButton>
        </template>
        <div :class="$style.popoverBody">
          <p :class="$style.popoverHint">
            {{ t('sheetmusic', 'Set an optional time budget and transition time for announcements or tuning between songs.') }}
          </p>
          <NcTextField
            :model-value="targetMinutesInput"
            type="number"
            min="0"
            max="600"
            :label="t('sheetmusic', 'Target concert duration (minutes)')"
            :placeholder="t('sheetmusic', 'e.g. 60')"
            data-test="setlist-target-minutes-input"
            @update:model-value="onTargetMinutesInput" />
          <NcTextField
            :model-value="moderationSecondsInput"
            type="number"
            min="0"
            max="600"
            :label="t('sheetmusic', 'Time between songs (seconds)')"
            :placeholder="t('sheetmusic', 'e.g. 30')"
            data-test="setlist-moderation-seconds-input"
            @update:model-value="onModerationSecondsInput" />
          <div :class="$style.breakdown" data-test="setlist-timing-breakdown">
            <div :class="$style.breakdownRow">
              <span>{{ t('sheetmusic', 'Music') }}</span>
              <span>{{ formatStageDuration(songSeconds) }}</span>
            </div>
            <div v-if="breakCount > 0" :class="$style.breakdownRow">
              <span>{{ t('sheetmusic', 'Intermission breaks ({count})', { count: breakCount }) }}</span>
              <span>{{ formatStageDuration(breakSeconds) }}</span>
            </div>
            <div v-if="concertPlan.moderationSeconds > 0 && transitionCount > 0" :class="$style.breakdownRow">
              <span>{{ t('sheetmusic', 'Between songs ({count} × {sec}s)', { count: transitionCount, sec: concertPlan.moderationSeconds }) }}</span>
              <span>{{ formatStageDuration(transitionSecondsTotal) }}</span>
            </div>
            <div :class="[$style.breakdownRow, $style.breakdownTotal]">
              <span>{{ t('sheetmusic', 'Total') }}</span>
              <span>{{ totalDurationFormatted || '0:00' }}</span>
            </div>
          </div>
          <div v-if="books.length > 0 && canWrite !== false" :class="$style.binderField">
            <span :class="$style.binderLabel">{{ t('sheetmusic', 'Physical binder / book') }}</span>
            <NcSelect
              :options="bookOptions"
              label="label"
              :model-value="selectedBookOption"
              :clearable="false"
              data-test="setlist-reference-book-select"
              @update:model-value="onReferenceBookChange" />
          </div>
        </div>
      </ViewportPopover>
      <NcActions
        v-if="itemCount > 0"
        :aria-label="t('sheetmusic', 'Export setlist')"
        :menu-name="t('sheetmusic', 'Export')"
        :force-name="true"
        data-test="setlist-export-menu">
        <template #icon>
          <NcLoadingIcon v-if="isExportingPdf" :size="18" />
          <FileExportOutlineIcon v-else :size="20" />
        </template>
        <NcActionButton
          :close-after-click="true"
          data-test="setlist-export-booklet-btn"
          @click="emit('export-booklet')">
          <template #icon>
            <BookOpenPageVariantOutlineIcon :size="20" />
          </template>
          {{ t('sheetmusic', 'Export / Print Booklet (PDF)') }}
        </NcActionButton>
        <NcActionButton
          :close-after-click="true"
          :disabled="isExportingPdf"
          data-test="setlist-export-pdf-btn"
          @click="emit('export-pdf')">
          <template #icon>
            <FilePdfBoxIcon :size="20" />
          </template>
          {{ t('sheetmusic', 'Export Program Sheet (PDF)') }}
        </NcActionButton>
        <NcActionButton
          :close-after-click="true"
          data-test="setlist-export-xlsx-btn"
          @click="emit('export-spreadsheet', 'xlsx')">
          <template #icon>
            <FileExcelOutlineIcon :size="20" />
          </template>
          {{ t('sheetmusic', 'Export GEMA / Program (.xlsx)') }}
        </NcActionButton>
        <NcActionButton
          :close-after-click="true"
          data-test="setlist-export-csv-btn"
          @click="emit('export-spreadsheet', 'csv')">
          <template #icon>
            <FileExcelOutlineIcon :size="20" />
          </template>
          {{ t('sheetmusic', 'Export GEMA / Program (.csv)') }}
        </NcActionButton>
      </NcActions>
      <NcActions
        v-if="canWrite !== false || offlineSupported"
        :aria-label="t('sheetmusic', 'More setlist actions')"
        data-test="setlist-more-actions-menu">
        <NcActionButton
          v-if="canWrite !== false"
          :close-after-click="true"
          data-test="setlist-toggle-draft-btn"
          @click="emit('toggle-draft')">
          <template #icon>
            <EyeOffOutlineIcon v-if="!isDraft" :size="20" />
            <EyeOutlineIcon v-else :size="20" />
          </template>
          {{ isDraft ? t('sheetmusic', 'Publish Setlist') : t('sheetmusic', 'Move to Draft') }}
        </NcActionButton>
        <NcActionButton
          v-if="offlineSupported"
          :close-after-click="true"
          :disabled="isSyncingOffline"
          data-test="setlist-toggle-offline-btn"
          @click="emit('toggle-offline')">
          <template #icon>
            <NcLoadingIcon v-if="isSyncingOffline" :size="18" />
            <CloudCheckOutline v-else-if="isOffline" :size="20" />
            <CloudDownloadOutline v-else :size="20" />
          </template>
          {{ offlineButtonLabel }}
        </NcActionButton>
        <NcActionButton
          v-if="offlineSupported && isOffline"
          :close-after-click="true"
          :disabled="isSyncingOffline"
          data-test="sync-offline-now-btn"
          @click="emit('sync-offline-now')">
          <template #icon>
            <RefreshIcon :size="20" />
          </template>
          {{ t('sheetmusic', 'Sync now') }}
        </NcActionButton>
      </NcActions>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import type { Book } from '../../types/song'
import ResponsiveNcButton from '../ResponsiveNcButton.vue'
import ViewportPopover from '../ViewportPopover.vue'
import BookOpenPageVariantOutlineIcon from 'vue-material-design-icons/BookOpenPageVariantOutline.vue'
import CloudCheckOutline from 'vue-material-design-icons/CloudCheckOutline.vue'
import CloudDownloadOutline from 'vue-material-design-icons/CloudDownloadOutline.vue'
import EyeOffOutlineIcon from 'vue-material-design-icons/EyeOffOutline.vue'
import EyeOutlineIcon from 'vue-material-design-icons/EyeOutline.vue'
import FileExcelOutlineIcon from 'vue-material-design-icons/FileExcelOutline.vue'
import FileExportOutlineIcon from 'vue-material-design-icons/FileExportOutline.vue'
import FilePdfBoxIcon from 'vue-material-design-icons/FilePdfBox.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import RefreshIcon from 'vue-material-design-icons/Refresh.vue'
import TimerOutlineIcon from 'vue-material-design-icons/TimerOutline.vue'
import { formatStageDuration, type SetlistConcertPlan } from '../../utils/setlist-timing'

const props = withDefaults(
  defineProps<{
    itemCount: number
    breakCount?: number
    songSeconds?: number
    breakSeconds?: number
    transitionCount?: number
    transitionSecondsTotal?: number
    totalDurationFormatted?: string | null
    targetDurationFormatted?: string | null
    overtimeSeconds?: number
    concertPlan?: SetlistConcertPlan
    isDraft?: boolean
    books?: Book[]
    referenceBookId?: number | null
    isExportingPdf?: boolean
    canWrite?: boolean
    offlineSupported?: boolean
    isOffline?: boolean
    isSyncingOffline?: boolean
    offlineProgressText?: string
    offlineSyncedAt?: number | null
  }>(),
  {
    breakCount: 0,
    songSeconds: 0,
    breakSeconds: 0,
    transitionCount: 0,
    transitionSecondsTotal: 0,
    totalDurationFormatted: null,
    targetDurationFormatted: null,
    overtimeSeconds: 0,
    concertPlan: () => ({ targetMinutes: null, moderationSeconds: 0 }),
    isDraft: false,
    books: () => [],
    referenceBookId: null,
    isExportingPdf: false,
    canWrite: true,
    offlineSupported: false,
    isOffline: false,
    isSyncingOffline: false,
    offlineProgressText: '',
    offlineSyncedAt: null,
  },
)

const emit = defineEmits<{
  'add-item': []
  play: []
  'toggle-offline': []
  'sync-offline-now': []
  'update-concert-plan': [plan: SetlistConcertPlan]
  'toggle-draft': []
  'update-reference-book': [bookId: number | null]
  'export-pdf': []
  'export-booklet': []
  'export-spreadsheet': [format: 'xlsx' | 'csv']
}>()

const bookOptions = computed(() => [
  { id: null as number | null, label: t('sheetmusic', 'None') },
  ...props.books.map((b) => ({ id: b.id as number | null, label: b.title })),
])

const selectedBookOption = computed(() =>
  bookOptions.value.find((o) => o.id === (props.referenceBookId ?? null)) ?? bookOptions.value[0],
)

function onReferenceBookChange(opt: { id: number | null } | null) {
  emit('update-reference-book', opt?.id ?? null)
}

const isTimingPopoverOpen = ref(false)

const targetMinutesInput = computed(() =>
  props.concertPlan.targetMinutes !== null && props.concertPlan.targetMinutes > 0
    ? String(props.concertPlan.targetMinutes)
    : '',
)

const moderationSecondsInput = computed(() =>
  props.concertPlan.moderationSeconds > 0
    ? String(props.concertPlan.moderationSeconds)
    : '',
)

const overtimeFormatted = computed(() => formatStageDuration(props.overtimeSeconds))

function onTargetMinutesInput(value: string | number) {
  const num = Number(value)
  emit('update-concert-plan', {
    targetMinutes: Number.isFinite(num) && num > 0 ? Math.min(600, Math.round(num)) : null,
    moderationSeconds: props.concertPlan.moderationSeconds,
  })
}

function onModerationSecondsInput(value: string | number) {
  const num = Number(value)
  emit('update-concert-plan', {
    targetMinutes: props.concertPlan.targetMinutes,
    moderationSeconds: Number.isFinite(num) && num > 0 ? Math.min(600, Math.round(num)) : 0,
  })
}

const lastSyncedLabel = computed(() => {
  if (!props.offlineSyncedAt) return ''
  try {
    return new Date(props.offlineSyncedAt).toLocaleString(undefined, {
      dateStyle: 'short',
      timeStyle: 'short',
    })
  } catch {
    return new Date(props.offlineSyncedAt).toLocaleString()
  }
})

const offlineButtonLabel = computed(() => {
  if (props.isSyncingOffline) {
    return props.offlineProgressText || t('sheetmusic', 'Saving offline…')
  }
  return props.isOffline
    ? t('sheetmusic', 'Available offline')
    : t('sheetmusic', 'Save offline')
})
</script>

<style module>
.detailHeader {
  container-type: inline-size;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  border-bottom: 1px solid var(--color-border);
  padding-bottom: 12px;
}

.actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
  margin-left: auto;
}

.detailTitleArea {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1 1 200px;
  min-width: 0;
}

.detailSubtitle {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 0.9rem;
  color: var(--color-text-maxcontrast);
}

.targetBadge {
  font-weight: 600;
  color: var(--color-main-text);
}

.overtimeBadge,
.draftBadge {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--color-warning);
  color: var(--color-warning-text, var(--color-main-text));
  border: 1px solid var(--color-element-warning, var(--color-warning-text));
  font-size: 0.78rem;
  font-weight: 700;
}

.popoverWrap {
  position: relative;
}

.timingPopover {
  width: 280px;
}

.popoverBody {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
}

.popoverHint {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.35;
  color: var(--color-text-maxcontrast);
}

.breakdown {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: 8px;
  border-top: 1px solid var(--color-border);
  font-size: 0.82rem;
  color: var(--color-text-maxcontrast);
}

.breakdownRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-variant-numeric: tabular-nums;
}

.breakdownTotal {
  padding-top: 4px;
  border-top: 1px dashed var(--color-border);
  font-weight: 700;
  color: var(--color-main-text);
}

.binderField {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: 8px;
  border-top: 1px solid var(--color-border);
}

.binderLabel {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--color-text-maxcontrast);
}
</style>

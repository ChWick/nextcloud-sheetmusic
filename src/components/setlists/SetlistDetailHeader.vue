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
          <NcTextField
            :model-value="targetMinutesInput"
            type="number"
            min="0"
            max="600"
            :label="t('sheetmusic', 'Target duration (minutes)')"
            :placeholder="t('sheetmusic', 'e.g. 60')"
            data-test="setlist-target-minutes-input"
            @update:model-value="onTargetMinutesInput" />
          <NcTextField
            :model-value="moderationSecondsInput"
            type="number"
            min="0"
            max="600"
            :label="t('sheetmusic', 'Moderation buffer between songs (seconds)')"
            :placeholder="t('sheetmusic', 'e.g. 30')"
            data-test="setlist-moderation-seconds-input"
            @update:model-value="onModerationSecondsInput" />
        </div>
      </ViewportPopover>
      <ResponsiveNcButton
        v-if="itemCount > 0"
        variant="tertiary"
        collapse-at="container-560"
        :disabled="isExportingPdf"
        :label="t('sheetmusic', 'Export PDF')"
        data-test="setlist-export-pdf-btn"
        @click="emit('export-pdf')">
        <template #icon>
          <NcLoadingIcon v-if="isExportingPdf" :size="18" />
          <FilePdfBoxIcon v-else :size="20" />
        </template>
      </ResponsiveNcButton>
      <ResponsiveNcButton
        v-if="offlineSupported"
        :variant="isOffline ? 'secondary' : 'tertiary'"
        collapse-at="container-560"
        :disabled="isSyncingOffline"
        :aria-pressed="isOffline"
        :label="offlineButtonLabel"
        @click="emit('toggle-offline')">
        <template #icon>
          <NcLoadingIcon v-if="isSyncingOffline" :size="18" />
          <CloudCheckOutline v-else-if="isOffline" :size="20" />
          <CloudDownloadOutline v-else :size="20" />
        </template>
      </ResponsiveNcButton>
      <ResponsiveNcButton
        v-if="offlineSupported && isOffline"
        variant="tertiary"
        collapse-at="container-560"
        :disabled="isSyncingOffline"
        :label="t('sheetmusic', 'Sync now')"
        data-test="sync-offline-now-btn"
        @click="emit('sync-offline-now')">
        <template #icon>
          <RefreshIcon :size="20" />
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
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import ResponsiveNcButton from '../ResponsiveNcButton.vue'
import ViewportPopover from '../ViewportPopover.vue'
import CloudCheckOutline from 'vue-material-design-icons/CloudCheckOutline.vue'
import CloudDownloadOutline from 'vue-material-design-icons/CloudDownloadOutline.vue'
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
    totalDurationFormatted?: string | null
    targetDurationFormatted?: string | null
    overtimeSeconds?: number
    concertPlan?: SetlistConcertPlan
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
    targetDurationFormatted: null,
    overtimeSeconds: 0,
    concertPlan: () => ({ targetMinutes: null, moderationSeconds: 0 }),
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
  'export-pdf': []
}>()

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
  flex-shrink: 0;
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

.overtimeBadge {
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

.popoverTitle {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--color-main-text);
}
</style>

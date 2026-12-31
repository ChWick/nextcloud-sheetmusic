<template>
  <template v-if="isEditInUrl && openSong">
    <ResponsiveNcButton
      variant="secondary"
      icon-only
      :label="t('sheetmusic', 'Save without closing')"
      @click="$emit('saveEdit', false)">
      <template #icon>
        <ContentSaveOutlineIcon :size="20" />
      </template>
    </ResponsiveNcButton>
    <ResponsiveNcButton
      variant="primary"
      icon-only
      :label="t('sheetmusic', 'Save and close')"
      @click="$emit('saveEdit', true)">
      <template #icon>
        <CheckIcon :size="20" />
      </template>
    </ResponsiveNcButton>
    <NcActions :aria-label="t('sheetmusic', 'More song actions')">
      <NcActionButton :close-after-click="true" @click="$emit('openHistory')">
        <template #icon>
          <History :size="20" />
        </template>
        {{ t('sheetmusic', 'Song history & revisions') }}
      </NcActionButton>
      <NcActionSeparator />
      <NcActionButton
        :close-after-click="true"
        class="sheetmusic-destructive-action"
        @click="$emit('deleteEdit')">
        <template #icon>
          <DeleteIcon :size="20" />
        </template>
        {{ t('sheetmusic', 'Delete song') }}
      </NcActionButton>
    </NcActions>
  </template>
  <template v-else-if="standaloneCreate">
    <ResponsiveNcButton
      variant="secondary"
      icon-only
      :label="t('sheetmusic', 'Cancel')"
      @click="$emit('cancelCreate')">
      <template #icon>
        <CloseIcon :size="20" />
      </template>
    </ResponsiveNcButton>
    <ResponsiveNcButton
      variant="primary"
      icon-only
      :label="t('sheetmusic', 'Create song')"
      @click="$emit('saveCreate')">
      <template #icon>
        <CheckIcon :size="20" />
      </template>
    </ResponsiveNcButton>
  </template>
  <template v-else-if="!standaloneCreate && !isEditInUrl && !isModifyPdfInUrl">
    <NcActions
      v-if="canWrite || hasExportablePdf"
      :aria-label="t('sheetmusic', 'More song actions')">
      <NcActionButton
        v-if="hasExportablePdf"
        :close-after-click="true"
        data-test="song-export-pdf-action"
        @click="$emit('exportPdf')">
        <template #icon>
          <PrinterIcon :size="20" />
        </template>
        {{ t('sheetmusic', 'Export / Print PDF') }}
      </NcActionButton>
      <NcActionButton v-if="canWrite && openSong" :close-after-click="true" data-test="song-add-to-setlist-action" @click="$emit('addToSetlist')">
        <template #icon>
          <PlaylistPlusIcon :size="20" />
        </template>
        {{ t('sheetmusic', 'Add to setlist') }}
      </NcActionButton>
      <NcActionButton v-if="canWrite && openSong" :close-after-click="true" @click="$emit('openHistory')">
        <template #icon>
          <History :size="20" />
        </template>
        {{ t('sheetmusic', 'Song history & revisions') }}
      </NcActionButton>
      <NcActionButton v-if="canWrite && openSong" :close-after-click="true" @click="$emit('duplicate')">
        <template #icon>
          <ContentCopyIcon :size="20" />
        </template>
        {{ t('sheetmusic', 'Duplicate song') }}
      </NcActionButton>
      <NcActionSeparator v-if="canWrite && (hasExportablePdf || openSong)" />
      <NcActionButton
        v-if="canWrite"
        :close-after-click="true"
        class="sheetmusic-destructive-action"
        @click="$emit('deleteView')">
        <template #icon>
          <DeleteIcon :size="20" />
        </template>
        {{ t('sheetmusic', 'Delete song') }}
      </NcActionButton>
    </NcActions>
  </template>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { t } from '@nextcloud/l10n'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActionSeparator from '@nextcloud/vue/components/NcActionSeparator'
import NcActions from '@nextcloud/vue/components/NcActions'
import ResponsiveNcButton from '../ResponsiveNcButton.vue'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import ContentSaveOutlineIcon from 'vue-material-design-icons/ContentSaveOutline.vue'
import History from 'vue-material-design-icons/History.vue'
import ContentCopyIcon from 'vue-material-design-icons/ContentCopy.vue'
import DeleteIcon from 'vue-material-design-icons/Delete.vue'
import PlaylistPlusIcon from 'vue-material-design-icons/PlaylistPlus.vue'
import PrinterIcon from 'vue-material-design-icons/Printer.vue'
import type { Song } from '../../types/song'
import { getPdfFiles } from '../../utils/file'

const props = withDefaults(defineProps<{
	isEditInUrl: boolean
	openSong: Song | null
	standaloneCreate: boolean
	isModifyPdfInUrl: boolean
	canWrite?: boolean
}>(), {
	canWrite: true,
})

const hasExportablePdf = computed(() => Boolean(props.openSong && getPdfFiles(props.openSong.files).length > 0))

defineEmits<{
	deleteEdit: []
	openHistory: []
	saveEdit: [close: boolean]
	cancelCreate: []
	saveCreate: []
	duplicate: []
	addToSetlist: []
	exportPdf: []
	deleteView: []
}>()
</script>

<!--
  SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcTextField from '@nextcloud/vue/components/NcTextField'

const title = defineModel<string>('title', { required: true })
const publisher = defineModel<string>('publisher', { required: true })
const edition = defineModel<string>('edition', { required: true })
const editor = defineModel<string>('editor', { required: true })
const isbn = defineModel<string>('isbn', { required: true })
const movePublisherFromSong = defineModel<boolean>('movePublisherFromSong', { default: false })

withDefaults(defineProps<{
	showMovePublisher?: boolean
	twoColumn?: boolean
	testIdPrefix?: string
	titleTestId?: string
}>(), {
	showMovePublisher: false,
	twoColumn: false,
	testIdPrefix: 'book-meta',
	titleTestId: '',
})
</script>

<template>
	<NcTextField
		v-model="title"
		:label="t('sheetmusic', 'Book / Album Title')"
		:placeholder="t('sheetmusic', 'e.g. Real Book Vol. 1')"
		:data-test="titleTestId || `${testIdPrefix}-title-input`"
		required />

	<NcCheckboxRadioSwitch
		v-if="showMovePublisher"
		:model-value="movePublisherFromSong"
		type="checkbox"
		:data-test="`${testIdPrefix}-move-publisher-checkbox`"
		@update:model-value="movePublisherFromSong = Boolean($event)">
		{{ t('sheetmusic', 'Move Publisher from song to this book (avoid duplicate)') }}
	</NcCheckboxRadioSwitch>

	<div :class="twoColumn ? $style.twoColRow : $style.stack">
		<NcTextField
			v-model="publisher"
			:label="t('sheetmusic', 'Publisher')"
			:placeholder="t('sheetmusic', 'e.g. Schott, Hal Leonard')"
			:data-test="`${testIdPrefix}-publisher-input`" />

		<NcTextField
			v-model="edition"
			:label="t('sheetmusic', 'Edition / Volume')"
			:placeholder="t('sheetmusic', 'e.g. 6th Ed., Medium High')"
			:data-test="`${testIdPrefix}-edition-input`" />
	</div>

	<div :class="twoColumn ? $style.twoColRow : $style.stack">
		<NcTextField
			v-model="editor"
			:label="t('sheetmusic', 'Editor / Author')"
			:placeholder="t('sheetmusic', 'e.g. John Glenn Paton')"
			:data-test="`${testIdPrefix}-editor-input`" />

		<NcTextField
			v-model="isbn"
			:label="t('sheetmusic', 'ISBN / Catalog No.')"
			:placeholder="t('sheetmusic', 'e.g. ED 1234, 978-…')"
			:data-test="`${testIdPrefix}-isbn-input`" />
	</div>
</template>

<style module>
.twoColRow {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
	gap: 10px;
	min-width: 0;
}

.stack {
	display: flex;
	flex-direction: column;
	gap: 12px;
	min-width: 0;
}
</style>

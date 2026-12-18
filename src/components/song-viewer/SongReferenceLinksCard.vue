<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { computed, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import DeleteOutlineIcon from 'vue-material-design-icons/DeleteOutline.vue'
import LinkVariantIcon from 'vue-material-design-icons/LinkVariant.vue'
import MicrophoneIcon from 'vue-material-design-icons/Microphone.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import type { LibraryData, ReferenceAudioLink, Song } from '../../types/song'
import { apiPost } from '../../api/client'
import {
	detectReferenceAudioProvider,
	formatReferenceAudioProvider,
	isValidReferenceAudioUrl,
} from '../../utils/reference-audio'

const props = withDefaults(defineProps<{
	song: Song
	libraryId: number
	canWrite?: boolean
}>(), {
	canWrite: false,
})

const emit = defineEmits<{
	updated: [data: LibraryData]
	'record-take': []
}>()

const isAdding = ref(false)
const isSaving = ref(false)
const newUrl = ref('')
const newComment = ref('')
const errorText = ref('')

const links = computed<ReferenceAudioLink[]>(() => props.song.referenceAudioLinks ?? [])

const canSubmit = computed(() =>
	!isSaving.value && isValidReferenceAudioUrl(newUrl.value),
)

function buildSongSavePayload(nextLinks: ReferenceAudioLink[]) {
	const s = props.song
	return {
		libraryId: props.libraryId,
		title: s.title,
		composerIds: (s.composers ?? []).map((c) => c.id),
		bookIds: (s.books ?? []).map((b) => b.id),
		collectionIds: (s.collections ?? []).map((c) => c.id),
		artistIds: (s.artists ?? []).map((a) => a.id),
		genreIds: (s.genres ?? []).map((g) => g.id),
		keyIds: (s.keys ?? []).map((k) => k.id),
		customGroupIds: (s.customGroups ?? []).map((g) => g.id),
		yearIds: (s.years ?? []).map((y) => y.id),
		signatureIds: (s.signatures ?? []).map((sig) => sig.id),
		sourceTypeIds: (s.sourceTypes ?? []).map((st) => st.id),
		instrumentIds: (s.voices ?? []).map((v) => v.id),
		arrangerIds: (s.arrangers ?? []).map((a) => a.id),
		stars: s.stars ?? null,
		difficulty: s.difficulty ?? null,
		duration: s.duration ?? null,
		keywords: s.keywords ?? '',
		custom: s.custom ?? '',
		custom2: s.custom2 ?? '',
		sortTitle: s.sortTitle ?? '',
		opus: s.opus ?? '',
		catalogNumber: s.catalogNumber ?? '',
		songNumber: s.songNumber ?? '',
		bookmarks: s.bookmarks ?? [],
		audioFiles: s.audioFiles ?? [],
		referenceAudioLinks: nextLinks,
	}
}

async function persistLinks(nextLinks: ReferenceAudioLink[]) {
	isSaving.value = true
	errorText.value = ''
	try {
		const res = await apiPost('/api/songs/{id}', buildSongSavePayload(nextLinks), {
			pathParams: { id: props.song.id },
		})
		const data = res.data?.ocs?.data as LibraryData | undefined
		if (data) {
			emit('updated', data)
		}
	} catch {
		errorText.value = t('sheetmusic', 'Could not save resource link.')
	} finally {
		isSaving.value = false
	}
}

async function handleAddLink() {
	const trimmedUrl = newUrl.value.trim()
	if (!isValidReferenceAudioUrl(trimmedUrl)) {
		errorText.value = t('sheetmusic', 'Please enter a valid http:// or https:// URL.')
		return
	}
	const entry: ReferenceAudioLink = {
		id: `ref-${Date.now()}`,
		url: trimmedUrl,
		provider: detectReferenceAudioProvider(trimmedUrl),
		comment: newComment.value.trim(),
	}
	await persistLinks([...links.value, entry])
	if (!errorText.value) {
		newUrl.value = ''
		newComment.value = ''
		isAdding.value = false
	}
}

async function handleRemoveLink(id: string) {
	await persistLinks(links.value.filter((l) => l.id !== id))
}
</script>

<template>
	<div
		v-if="links.length > 0 || canWrite"
		:class="$style.card"
		data-test="hub-reference-audio-card">
		<div :class="$style.header">
			<span :class="$style.title">
				<LinkVariantIcon :size="18" />
				{{ t('sheetmusic', 'Other Resources') }}
			</span>
			<div v-if="canWrite" :class="$style.headerActions">
				<button
					v-if="libraryId > 0"
					type="button"
					:class="$style.addLinkBtn"
					data-test="song-hub-record-button"
					@click="emit('record-take')">
					<MicrophoneIcon :size="15" />
					{{ t('sheetmusic', 'Record Take') }}
				</button>
				<button
					v-if="!isAdding"
					type="button"
					:class="$style.addLinkBtn"
					data-test="reference-audio-add-toggle"
					@click="isAdding = true">
					<PlusIcon :size="15" />
					{{ t('sheetmusic', 'Add Link') }}
				</button>
			</div>
		</div>

		<div v-if="isAdding && canWrite" :class="$style.addForm" data-test="reference-audio-form">
			<NcTextField
				v-model="newUrl"
				:label="t('sheetmusic', 'Resource URL (YouTube, IMSLP, MIDI, website)')"
				placeholder="https://imslp.org/... or https://www.youtube.com/watch?v=..."
				data-test="reference-audio-url-input" />
			<NcTextField
				v-model="newComment"
				:label="t('sheetmusic', 'Note (optional)')"
				:placeholder="t('sheetmusic', 'e.g. Studio recording, MIDI file, IMSLP edition, program notes')"
				data-test="reference-audio-comment-input" />
			<div :class="$style.formActions">
				<NcButton
					size="small"
					variant="primary"
					:disabled="!canSubmit"
					data-test="reference-audio-save-btn"
					@click="handleAddLink">
					{{ t('sheetmusic', 'Save Link') }}
				</NcButton>
				<NcButton
					size="small"
					variant="tertiary"
					:disabled="isSaving"
					@click="isAdding = false; errorText = ''">
					{{ t('sheetmusic', 'Cancel') }}
				</NcButton>
			</div>
		</div>

		<p v-if="errorText" :class="$style.errorText" data-test="reference-audio-error">
			{{ errorText }}
		</p>

		<div v-if="links.length > 0" :class="$style.list">
			<div
				v-for="link in links"
				:key="link.id"
				:class="$style.row"
				data-test="reference-audio-row">
				<span :class="$style.providerBadge" data-test="reference-audio-provider">
					{{ formatReferenceAudioProvider(link.provider) }}
				</span>
				<a
					:href="link.url"
					target="_blank"
					rel="noopener noreferrer"
					:class="$style.linkAnchor"
					data-test="reference-audio-link">
					<span :class="$style.linkLabel">{{ link.comment || link.url }}</span>
					<OpenInNewIcon :size="14" />
				</a>
				<NcButton
					v-if="canWrite"
					size="small"
					variant="tertiary"
					:disabled="isSaving"
					:aria-label="t('sheetmusic', 'Remove resource link')"
					:title="t('sheetmusic', 'Remove resource link')"
					data-test="reference-audio-remove-btn"
					@click="handleRemoveLink(link.id)">
					<template #icon>
						<DeleteOutlineIcon :size="16" />
					</template>
				</NcButton>
			</div>
		</div>
		<p v-else-if="!isAdding" :class="$style.mutedHint">
			{{ t('sheetmusic', 'No external resources linked yet.') }}
		</p>
	</div>
</template>

<style module>
.card {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 12px 14px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 10px);
	background: var(--color-main-background);
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 8px;
}

.headerActions {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 4px;
}

.title {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-weight: 600;
	font-size: 0.92rem;
	color: var(--color-main-text);
}

.addLinkBtn {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 2px 6px;
	border: none;
	border-radius: var(--border-radius);
	background: transparent;
	color: var(--color-primary-element);
	font-size: 0.82rem;
	font-weight: 600;
	cursor: pointer;
}

.addLinkBtn:hover {
	background: var(--color-background-hover);
}

.addForm {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 8px 0 4px;
}

.formActions {
	display: flex;
	align-items: center;
	gap: 8px;
}

.list {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.row {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 6px 8px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background: var(--color-background-hover);
}

.providerBadge {
	flex-shrink: 0;
	padding: 2px 7px;
	border-radius: 999px;
	border: 1px solid var(--color-primary-element);
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text, var(--color-main-text));
	font-size: 0.72rem;
	font-weight: 700;
}

.linkAnchor {
	flex: 1;
	min-width: 0;
	display: inline-flex;
	align-items: center;
	gap: 4px;
	color: var(--color-main-text);
	text-decoration: none;
	font-size: 0.85rem;
}

.linkAnchor:hover {
	color: var(--color-primary-element);
	text-decoration: underline;
}

.linkLabel {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.mutedHint {
	margin: 0;
	font-size: 0.82rem;
	color: var(--color-text-maxcontrast);
}

.errorText {
	margin: 0;
	font-size: 0.82rem;
	color: var(--color-error-text, var(--color-element-error));
}
</style>

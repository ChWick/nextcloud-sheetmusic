<script setup lang="ts">
/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { ref, watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcTextArea from '@nextcloud/vue/components/NcTextArea'
import CommentOutlineIcon from 'vue-material-design-icons/CommentOutline.vue'
import DeleteOutlineIcon from 'vue-material-design-icons/DeleteOutline.vue'
import SendIcon from 'vue-material-design-icons/Send.vue'
import {
	createSongComment,
	deleteSongComment,
	fetchSongComments,
	type SongComment,
} from '../../api/comments'

const props = defineProps<{
	songId: number
}>()

const comments = ref<SongComment[]>([])
const draft = ref('')
const isLoading = ref(false)
const isSaving = ref(false)
const errorText = ref('')

async function loadComments(id: number) {
	if (!id || id <= 0) {
		comments.value = []
		return
	}
	isLoading.value = true
	errorText.value = ''
	try {
		comments.value = await fetchSongComments(id)
	} catch {
		errorText.value = t('sheetmusic', 'Could not load comments.')
	} finally {
		isLoading.value = false
	}
}

watch(() => props.songId, (id) => {
	void loadComments(id)
}, { immediate: true })

async function handleSubmit() {
	const msg = draft.value.trim()
	if (!msg || isSaving.value) return
	isSaving.value = true
	errorText.value = ''
	try {
		const created = await createSongComment(props.songId, msg)
		comments.value = [created, ...comments.value]
		draft.value = ''
	} catch {
		errorText.value = t('sheetmusic', 'Could not post comment.')
	} finally {
		isSaving.value = false
	}
}

async function handleDelete(commentId: string) {
	if (isSaving.value) return
	isSaving.value = true
	errorText.value = ''
	try {
		await deleteSongComment(props.songId, commentId)
		comments.value = comments.value.filter((c) => c.id !== commentId)
	} catch {
		errorText.value = t('sheetmusic', 'Could not delete comment.')
	} finally {
		isSaving.value = false
	}
}

function formatTimestamp(iso: string): string {
	try {
		return new Date(iso).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
	} catch {
		return iso
	}
}
</script>

<template>
	<div :class="$style.card" data-test="hub-song-comments-card">
		<div :class="$style.header">
			<span :class="$style.title">
				<CommentOutlineIcon :size="18" />
				{{ t('sheetmusic', 'Comments') }}
				<span v-if="comments.length > 0" :class="$style.count">({{ comments.length }})</span>
			</span>
		</div>

		<div :class="$style.composer">
			<NcTextArea
				v-model="draft"
				:label="t('sheetmusic', 'Add a rehearsal note or comment')"
				:placeholder="t('sheetmusic', 'e.g. Bar 42: cut to coda, or Trumpet 2 page 2 missing')"
				:rows="2"
				data-test="song-comment-input" />
			<div :class="$style.composerActions">
				<NcButton
					size="small"
					variant="primary"
					:disabled="isSaving || !draft.trim()"
					data-test="song-comment-submit-btn"
					@click="handleSubmit">
					<template #icon>
						<SendIcon :size="15" />
					</template>
					{{ t('sheetmusic', 'Post') }}
				</NcButton>
			</div>
		</div>

		<p v-if="errorText" :class="$style.errorText" role="alert">
			{{ errorText }}
		</p>

		<div v-if="comments.length > 0" :class="$style.list">
			<div
				v-for="comment in comments"
				:key="comment.id"
				:class="$style.row"
				data-test="song-comment-row">
				<div :class="$style.rowHeader">
					<strong :class="$style.author">{{ comment.authorDisplayName }}</strong>
					<span :class="$style.timestamp">{{ formatTimestamp(comment.createdAt) }}</span>
					<NcButton
						v-if="comment.canDelete"
						size="small"
						variant="tertiary"
						:disabled="isSaving"
						:aria-label="t('sheetmusic', 'Delete comment')"
						:title="t('sheetmusic', 'Delete comment')"
						data-test="song-comment-delete-btn"
						@click="handleDelete(comment.id)">
						<template #icon>
							<DeleteOutlineIcon :size="15" />
						</template>
					</NcButton>
				</div>
				<p :class="$style.message" data-test="song-comment-message">{{ comment.message }}</p>
			</div>
		</div>
		<p v-else-if="!isLoading" :class="$style.mutedHint">
			{{ t('sheetmusic', 'No comments yet.') }}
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
}

.title {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-weight: 600;
	font-size: 0.92rem;
	color: var(--color-main-text);
}

.count {
	font-weight: 400;
	color: var(--color-text-maxcontrast);
}

.composer {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.composerActions {
	display: flex;
	justify-content: flex-end;
}

.list {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.row {
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 8px 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius, 6px);
	background: var(--color-background-hover);
}

.rowHeader {
	display: flex;
	align-items: center;
	gap: 8px;
}

.author {
	font-size: 0.82rem;
	color: var(--color-main-text);
}

.timestamp {
	font-size: 0.75rem;
	color: var(--color-text-maxcontrast);
	margin-right: auto;
}

.message {
	margin: 0;
	font-size: 0.86rem;
	line-height: 1.4;
	white-space: pre-wrap;
	color: var(--color-main-text);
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

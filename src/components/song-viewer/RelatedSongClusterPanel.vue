<script setup lang="ts">
import type { LibraryData, Song, SourceType } from '../../types/song'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import { computed, ref, watch } from 'vue'
import ContentSaveOutlineIcon from 'vue-material-design-icons/ContentSaveOutline.vue'
import LinkVariantOffIcon from 'vue-material-design-icons/LinkVariantOff.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import { ocsDelete } from '../../api/ocs'
import { describeRequestFailure } from '../../utils/api'
import { formatBooks, formatComposers, formatKeys, getSongTypeBadge } from '../../utils/song-formatter'
import { executeInlineSongUpdate } from '../songs/song-inline-update'

interface NamedOption {
	id?: number
	name: string
}

interface ClusterGroup {
	clusterId: string
	isSharedWithCurrent: boolean
	members: Song[]
}

const props = withDefaults(defineProps<{
	currentSong: Song
	relatedSong: Song
	allSongs: Song[]
	libraryId: number
	libraryData?: Partial<LibraryData>
	sourceTypes?: SourceType[]
	canWrite?: boolean
}>(), {
	libraryData: () => ({}),
	sourceTypes: () => [],
	canWrite: true,
})

const emit = defineEmits<{
	updated: [data: LibraryData]
	unlinked: []
	'open-song': []
}>()

const isBusy = ref(false)
const isSavingSourceType = ref(false)
const selectedSourceTypes = ref<NamedOption[]>([])

watch(() => props.relatedSong, (next) => {
	selectedSourceTypes.value = (next.sourceTypes ?? []).map((st) => ({ id: st.id, name: st.name }))
}, { immediate: true })

function createSourceTypeOption(label: string): NamedOption {
	return { name: label.trim() }
}

const isSourceTypeDirty = computed(() => {
	const currentNames = (props.relatedSong.sourceTypes ?? []).map((st) => st.name.trim()).filter(Boolean)
	const nextNames = selectedSourceTypes.value.map((st) => st.name.trim()).filter(Boolean)
	if (currentNames.length !== nextNames.length) return true
	return currentNames.some((name, idx) => name !== nextNames[idx])
})

async function saveSourceTypes() {
	if (!props.canWrite || isSavingSourceType.value || props.libraryId <= 0 || !isSourceTypeDirty.value) return
	isSavingSourceType.value = true
	try {
		await executeInlineSongUpdate(
			props.libraryId,
			props.relatedSong,
			{ sourceTypes: selectedSourceTypes.value },
			props.libraryData,
			(data) => emit('updated', data),
		)
	} finally {
		isSavingSourceType.value = false
	}
}

const currentClusterSet = computed(() => new Set(props.currentSong.clusterIds ?? []))

const clusters = computed<ClusterGroup[]>(() => {
	const relatedClusterIds = props.relatedSong.clusterIds ?? []
	if (relatedClusterIds.length === 0) return []

	return relatedClusterIds.map((clusterId) => {
		const members = props.allSongs
			.filter((s) => (s.clusterIds ?? []).includes(clusterId))
			.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }))
		return {
			clusterId,
			isSharedWithCurrent: currentClusterSet.value.has(clusterId),
			members,
		}
	})
})

const sharesClusterWithCurrent = computed(() =>
	clusters.value.some((c) => c.isSharedWithCurrent),
)

function formatPeerMeta(song: Song): string {
	const parts: string[] = []
	const composer = formatComposers(song, '')
	if (composer) parts.push(composer)
	const key = formatKeys(song, '')
	if (key) parts.push(key)
	const books = formatBooks(song, '')
	if (books) parts.push(books)
	return parts.join(' · ')
}

async function unlinkFromCluster(clusterId?: string) {
	if (isBusy.value || props.libraryId <= 0) return
	isBusy.value = true
	try {
		const params: Record<string, string | number> = { libraryId: props.libraryId }
		if (clusterId) {
			params.clusterId = clusterId
		}
		const data = (await ocsDelete<LibraryData>(
			`/api/songs/${props.currentSong.id}/relations/${props.relatedSong.id}`,
			{ params },
		)) as LibraryData
		showSuccess(t('sheetmusic', 'Removed "{title}" from cluster.', { title: props.relatedSong.title }, { escape: false }))
		emit('updated', data)
		emit('unlinked')
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to remove song from cluster.')))
	} finally {
		isBusy.value = false
	}
}
</script>

<template>
	<div :class="$style.panel" data-test="related-song-cluster-panel">
		<div :class="$style.summaryCard">
			<div :class="$style.summaryTitleRow">
				<span v-if="getSongTypeBadge(relatedSong)" :class="$style.badge">
					{{ getSongTypeBadge(relatedSong) }}
				</span>
				<strong :class="$style.summaryTitle">{{ relatedSong.title }}</strong>
			</div>
			<span v-if="formatPeerMeta(relatedSong)" :class="$style.summaryMeta">
				{{ formatPeerMeta(relatedSong) }}
			</span>
			<div :class="$style.summaryActions">
				<NcButton
					size="small"
					variant="secondary"
					data-test="cluster-panel-open-song-btn"
					@click="emit('open-song')">
					<template #icon>
						<OpenInNewIcon :size="16" />
					</template>
					{{ t('sheetmusic', 'Open song') }}
				</NcButton>
				<NcButton
					v-if="canWrite && sharesClusterWithCurrent"
					size="small"
					variant="error"
					:disabled="isBusy"
					data-test="cluster-panel-unlink-btn"
					@click="unlinkFromCluster()">
					<template #icon>
						<LinkVariantOffIcon :size="16" />
					</template>
					{{ t('sheetmusic', 'Unlink from cluster') }}
				</NcButton>
			</div>
		</div>

		<div v-if="canWrite" :class="$style.sourceTypeSection" data-test="cluster-panel-source-type">
			<NcSelect
				v-model="selectedSourceTypes"
				:options="sourceTypes"
				:multiple="true"
				:taggable="true"
				:create-option="createSourceTypeOption"
				:close-on-select="false"
				:disabled="isSavingSourceType || isBusy"
				:input-label="t('sheetmusic', 'Source Type (badge)')"
				:placeholder="t('sheetmusic', 'e.g. Melodie, Choralvorspiel, Orgelchoral…')"
				label="name"
				track-by="name" />
			<NcButton
				v-if="isSourceTypeDirty"
				size="small"
				variant="primary"
				:disabled="isSavingSourceType || isBusy"
				data-test="cluster-panel-save-source-type-btn"
				@click="saveSourceTypes">
				<template #icon>
					<ContentSaveOutlineIcon :size="16" />
				</template>
				{{ isSavingSourceType ? t('sheetmusic', 'Saving…') : t('sheetmusic', 'Save source type') }}
			</NcButton>
		</div>

		<div v-if="clusters.length > 0" :class="$style.clusterGroups">
			<div
				v-for="(group, idx) in clusters"
				:key="group.clusterId"
				:class="$style.clusterGroup"
				:data-test="`cluster-panel-group-${group.clusterId}`">
				<div :class="$style.clusterGroupHeader">
					<span :class="$style.clusterGroupTitle">
						{{ clusters.length > 1
							? t('sheetmusic', 'Cluster {num} ({count} songs)', { num: idx + 1, count: group.members.length }, { escape: false })
							: t('sheetmusic', 'Cluster members ({count})', { count: group.members.length }, { escape: false }) }}
					</span>
					<NcButton
						v-if="canWrite && clusters.length > 1"
						size="small"
						variant="tertiary"
						:disabled="isBusy"
						:title="t('sheetmusic', 'Remove song from this cluster')"
						:data-test="`cluster-panel-unlink-${group.clusterId}`"
						@click="unlinkFromCluster(group.clusterId)">
						<template #icon>
							<LinkVariantOffIcon :size="16" />
						</template>
					</NcButton>
				</div>

				<div :class="$style.memberList">
					<div
						v-for="member in group.members"
						:key="member.id"
						:class="[
							$style.memberRow,
							member.id === relatedSong.id && $style.memberRowActive,
						]">
						<span v-if="getSongTypeBadge(member)" :class="$style.badge">
							{{ getSongTypeBadge(member) }}
						</span>
						<span :class="$style.memberTitle">{{ member.title }}</span>
						<span v-if="member.id === currentSong.id" :class="$style.roleTag">
							{{ t('sheetmusic', 'Current') }}
						</span>
						<span v-else-if="member.id === relatedSong.id" :class="$style.roleTag">
							{{ t('sheetmusic', 'Viewing') }}
						</span>
					</div>
				</div>
			</div>
		</div>

		<p v-else :class="$style.mutedHint">
			{{ t('sheetmusic', 'This song is not currently linked to any cluster.') }}
		</p>
	</div>
</template>

<style module>
.panel {
	flex: 1 1 0;
	min-height: 0;
	overflow-y: auto;
	display: flex;
	flex-direction: column;
	gap: 14px;
	padding: 12px 16px 20px;
}

.summaryCard {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 10px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-background-hover);
}

.summaryTitleRow {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
}

.summaryTitle {
	font-size: 0.92rem;
	color: var(--color-main-text);
}

.summaryMeta {
	font-size: 0.8rem;
	color: var(--color-text-maxcontrast);
}

.summaryActions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin-top: 2px;
}

.sourceTypeSection {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 8px;
}

.sourceTypeSection > :first-child {
	width: 100%;
}

.clusterGroups {
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.clusterGroup {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.clusterGroupHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.clusterGroupTitle {
	font-size: 0.82rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	text-transform: uppercase;
	letter-spacing: 0.03em;
}

.memberList {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.memberRow {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
	width: 100%;
	padding: 6px 8px;
	border: 1px solid var(--color-border);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
	text-align: left;
}

.memberRowActive {
	border-color: var(--color-primary-element);
	background: var(--color-primary-element-light);
}

.memberTitle {
	font-size: 0.86rem;
	font-weight: 500;
	flex: 1 1 auto;
	min-width: 0;
}

.badge {
	display: inline-flex;
	align-items: center;
	padding: 2px 6px;
	border-radius: 999px;
	font-size: 0.72rem;
	font-weight: 600;
	border: 1px solid var(--color-border-dark);
	background: var(--color-background-dark);
	color: var(--color-main-text);
	flex-shrink: 0;
}

.roleTag {
	font-size: 0.72rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	padding: 1px 6px;
	border-radius: 999px;
	background: var(--color-background-dark);
}

.mutedHint {
	margin: 0;
	font-size: 0.84rem;
	color: var(--color-text-maxcontrast);
}
</style>

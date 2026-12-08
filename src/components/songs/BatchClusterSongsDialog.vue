<script setup lang="ts">
import type { LibraryData, Song } from '../../types/song'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { translate as t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import { computed, ref, watch } from 'vue'
import { ocsPost } from '../../api/ocs'
import { describeRequestFailure } from '../../utils/api'

interface ExistingClusterOption {
	clusterId: string
	members: Song[]
	newCount: number
	previewTitles: string
	extraCount: number
}

const NEW_CLUSTER_VALUE = '__new__'

const props = defineProps<{
	open: boolean
	libraryId: number
	selectedSongs: Song[]
	allSongs: Song[]
}>()

const emit = defineEmits<{
	'update:open': [value: boolean]
	clustered: [data: LibraryData]
}>()

const isSubmitting = ref(false)
const selectedTarget = ref<string>(NEW_CLUSTER_VALUE)

const existingClusters = computed<ExistingClusterOption[]>(() => {
	const unionIds: string[] = []
	const seen = new Set<string>()
	for (const song of props.selectedSongs) {
		for (const cid of song.clusterIds ?? []) {
			if (cid && !seen.has(cid)) {
				seen.add(cid)
				unionIds.push(cid)
			}
		}
	}
	if (unionIds.length === 0) {
		return []
	}

	const membersByCluster = new Map<string, Song[]>()
	for (const song of props.allSongs) {
		for (const cid of song.clusterIds ?? []) {
			if (!seen.has(cid)) continue
			const bucket = membersByCluster.get(cid)
			if (bucket) {
				bucket.push(song)
			} else {
				membersByCluster.set(cid, [song])
			}
		}
	}

	return unionIds.map((clusterId) => {
		const members = (membersByCluster.get(clusterId) ?? [])
			.slice()
			.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }))
		const memberIds = new Set(members.map((m) => m.id))
		const newCount = props.selectedSongs.filter((s) => !memberIds.has(s.id)).length
		const previewLimit = 3
		const previewTitles = members.slice(0, previewLimit).map((m) => m.title).join(' · ')
		const extraCount = Math.max(0, members.length - previewLimit)
		return {
			clusterId,
			members,
			newCount,
			previewTitles,
			extraCount,
		}
	})
})

const activeExistingCluster = computed(() =>
	existingClusters.value.find((c) => c.clusterId === selectedTarget.value) ?? null,
)

const isConfirmDisabled = computed(() => {
	if (isSubmitting.value || props.selectedSongs.length < 2) return true
	if (selectedTarget.value !== NEW_CLUSTER_VALUE && activeExistingCluster.value?.newCount === 0) {
		return true
	}
	return false
})

watch(() => props.open, (isOpen) => {
	if (!isOpen) return
	const firstWithNew = existingClusters.value.find((c) => c.newCount > 0)
	selectedTarget.value = firstWithNew ? firstWithNew.clusterId : NEW_CLUSTER_VALUE
})

function closeDialog() {
	if (isSubmitting.value) return
	emit('update:open', false)
}

async function confirmCluster() {
	if (isConfirmDisabled.value || props.libraryId <= 0) return
	isSubmitting.value = true
	try {
		const isNew = selectedTarget.value === NEW_CLUSTER_VALUE
		const data = (await ocsPost<LibraryData>('/api/songs-batch-cluster', {
			libraryId: props.libraryId,
			songIds: props.selectedSongs.map((s) => s.id),
			clusterId: isNew ? null : selectedTarget.value,
		})) as LibraryData
		showSuccess(
			isNew
				? t('sheetmusic', 'Grouped {count} songs into a new cluster.', { count: props.selectedSongs.length }, { escape: false })
				: t('sheetmusic', 'Added selected songs to the existing cluster.'),
		)
		emit('clustered', data)
		emit('update:open', false)
	} catch (err) {
		showError(describeRequestFailure(err, t('sheetmusic', 'Failed to link selected songs into a cluster.')))
	} finally {
		isSubmitting.value = false
	}
}
</script>

<template>
	<NcDialog
		v-if="open"
		:name="t('sheetmusic', 'Link {count} songs into a cluster', { count: selectedSongs.length }, { escape: false })"
		size="normal"
		data-test="batch-cluster-songs-dialog"
		@close="closeDialog">
		<div :class="$style.dialogBody">
			<p :class="$style.intro">
				{{ t('sheetmusic', 'Choose whether to form a new related-songs cluster or add the selected songs to an existing cluster.') }}
			</p>

			<div :class="$style.optionList" role="radiogroup">
				<div
					:class="[$style.optionCard, selectedTarget === NEW_CLUSTER_VALUE && $style.optionCardSelected]"
					data-test="cluster-option-new"
					@click="selectedTarget = NEW_CLUSTER_VALUE">
					<NcCheckboxRadioSwitch
						v-model="selectedTarget"
						type="radio"
						name="batch-cluster-target"
						:value="NEW_CLUSTER_VALUE"
						:class="$style.radioSwitch">
						<div :class="$style.optionContent">
							<span :class="$style.optionTitle">
								{{ t('sheetmusic', 'Create a new cluster') }}
							</span>
							<span :class="$style.optionMeta">
								{{ t('sheetmusic', 'Group all {count} selected songs into a new related-songs cluster.', { count: selectedSongs.length }, { escape: false }) }}
							</span>
						</div>
					</NcCheckboxRadioSwitch>
				</div>

				<template v-if="existingClusters.length > 0">
					<div :class="$style.sectionLabel">
						{{ t('sheetmusic', 'Add to an existing cluster') }}
					</div>
					<div
						v-for="cluster in existingClusters"
						:key="cluster.clusterId"
						:class="[
							$style.optionCard,
							selectedTarget === cluster.clusterId && $style.optionCardSelected,
							cluster.newCount === 0 && $style.optionCardMuted,
						]"
						:data-test="`cluster-option-${cluster.clusterId}`"
						@click="selectedTarget = cluster.clusterId">
						<NcCheckboxRadioSwitch
							v-model="selectedTarget"
							type="radio"
							name="batch-cluster-target"
							:value="cluster.clusterId"
							:class="$style.radioSwitch">
							<div :class="$style.optionContent">
								<span :class="$style.optionTitle">
									{{ cluster.previewTitles }}
									<span v-if="cluster.extraCount > 0" :class="$style.extraCount">
										{{ t('sheetmusic', '+{count} more', { count: cluster.extraCount }, { escape: false }) }}
									</span>
								</span>
								<span :class="$style.optionMeta">
									{{ t('sheetmusic', '{count} songs in cluster', { count: cluster.members.length }, { escape: false }) }}
									·
									<template v-if="cluster.newCount > 0">
										{{ t('sheetmusic', 'adds {count} selected song(s)', { count: cluster.newCount }, { escape: false }) }}
									</template>
									<template v-else>
										{{ t('sheetmusic', 'all selected songs are already in this cluster') }}
									</template>
								</span>
							</div>
						</NcCheckboxRadioSwitch>
					</div>
				</template>
			</div>
		</div>

		<template #actions>
			<NcButton :disabled="isSubmitting" @click="closeDialog">
				{{ t('sheetmusic', 'Cancel') }}
			</NcButton>
			<NcButton
				variant="primary"
				:disabled="isConfirmDisabled"
				data-test="confirm-batch-cluster-btn"
				@click="confirmCluster">
				{{ selectedTarget === NEW_CLUSTER_VALUE
					? t('sheetmusic', 'Create cluster')
					: t('sheetmusic', 'Add to cluster') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style module>
.dialogBody {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 4px 0 12px;
}

.intro {
	margin: 0;
	font-size: 0.9rem;
	color: var(--color-text-maxcontrast);
}

.sectionLabel {
	margin-top: 4px;
	font-size: 0.8rem;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
	text-transform: uppercase;
	letter-spacing: 0.03em;
}

.optionList {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.optionCard {
	display: flex;
	align-items: flex-start;
	gap: 10px;
	padding: 10px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-main-background);
	cursor: pointer;
	transition: border-color 0.15s ease, background-color 0.15s ease;
}

.optionCard:hover {
	border-color: var(--color-primary-element);
	background: var(--color-background-hover);
}

.optionCardSelected {
	border-color: var(--color-primary-element);
	background: var(--color-primary-element-light);
}

.optionCardMuted {
	opacity: 0.72;
}

.radioSwitch {
	width: 100%;
	margin: 0;
}

.optionContent {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.optionTitle {
	font-size: 0.9rem;
	font-weight: 600;
	color: var(--color-main-text);
	overflow-wrap: break-word;
}

.extraCount {
	font-weight: 500;
	color: var(--color-text-maxcontrast);
}

.optionMeta {
	font-size: 0.8rem;
	color: var(--color-text-maxcontrast);
}
</style>

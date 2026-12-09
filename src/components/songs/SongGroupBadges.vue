<script setup lang="ts">
import LinkVariantIcon from 'vue-material-design-icons/LinkVariant.vue'
import type { SongGroupBadge } from '../../utils/song-group-visuals'

defineProps<{
	badges?: SongGroupBadge[]
}>()
</script>

<template>
	<span v-if="badges && badges.length > 0" :class="$style.groupBadges" data-test="song-group-badges">
		<span
			v-for="badge in badges"
			:key="badge.clusterId"
			:class="$style.groupPill"
			:style="{
				borderColor: badge.accentColor,
				backgroundColor: badge.tintColor,
			}"
			:title="badge.tooltip"
			:aria-label="badge.tooltip"
			:data-test="`song-group-badge-${badge.clusterId}`">
			<LinkVariantIcon :size="12" :style="{ color: badge.accentColor }" aria-hidden="true" />
			<span>{{ badge.memberCount }}</span>
		</span>
	</span>
</template>

<style module>
.groupBadges {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	flex-shrink: 0;
}

.groupPill {
	display: inline-flex;
	align-items: center;
	gap: 3px;
	padding: 1px 6px;
	border: 1px solid transparent;
	border-radius: 999px;
	font-size: 0.72rem;
	font-weight: 600;
	line-height: 1.3;
	color: var(--color-main-text);
	white-space: nowrap;
}
</style>

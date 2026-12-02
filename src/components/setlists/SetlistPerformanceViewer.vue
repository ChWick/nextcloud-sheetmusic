<script setup lang="ts">
import ScorePlayer from '../player/ScorePlayer.vue'
import type { SheetAnnotation } from '../../types/annotation'
import type { LibraryData, SetlistFile, SetlistItem, Song, Voice } from '../../types/song'

withDefaults(defineProps<{
	setlistId?: number
	setlistName?: string
	items: SetlistItem[]
	files?: SetlistFile[]
	songs: Song[]
	voices?: Voice[]
	libraryId: number
	initialIndex?: number
	preferredFileId?: string | number
	initialAnnotations?: SheetAnnotation[]
	canWrite?: boolean
	canInspect?: boolean
	autoStartPractice?: boolean
}>(), {
	setlistId: undefined,
	setlistName: '',
	files: () => [],
	voices: () => [],
	initialIndex: 0,
	preferredFileId: undefined,
	initialAnnotations: undefined,
	canWrite: true,
	canInspect: false,
	autoStartPractice: false,
})

const emit = defineEmits<{
	close: []
	'open-inspector': [song: Song]
	'updated-library': [data: LibraryData]
	'update:current-index': [index: number]
	'update:annotations': [annotations: SheetAnnotation[]]
}>()
</script>

<template>
	<ScorePlayer
		v-bind="$props"
		@close="emit('close')"
		@open-inspector="emit('open-inspector', $event)"
		@updated-library="emit('updated-library', $event)"
		@update:current-index="emit('update:current-index', $event)"
		@update:annotations="emit('update:annotations', $event)" />
</template>

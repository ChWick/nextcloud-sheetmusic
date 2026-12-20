import { defineComponent, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Song } from '../../../src/types/song'
import { useSongPlayback } from '../../../src/composables/useSongPlayback'

function makeSong(id: number, title: string): Song {
	return {
		id,
		title,
		files: [
			{
				id: id * 100 + 1,
				path: `Songs/${title}/backing.mp3`,
				category: 'audio',
				audioRole: 'backing',
				voiceIds: [],
			},
		],
		voices: [],
	} as unknown as Song
}

describe('useSongPlayback pitch shift state', () => {
	it('clamps pitchSemitones to [-12, +12] and resets to 0 when switching songs', async () => {
		const song = ref<Song>(makeSong(1, 'Piece One'))
		let playback!: ReturnType<typeof useSongPlayback>

		const Comp = defineComponent({
			setup() {
				playback = useSongPlayback({
					song: () => song.value,
				})
				return () => null
			},
		})
		const wrapper = mount(Comp)

		expect(playback.pitchSemitones.value).toBe(0)
		playback.setPitchSemitones(4)
		expect(playback.pitchSemitones.value).toBe(4)

		playback.setPitchSemitones(-30)
		expect(playback.pitchSemitones.value).toBe(-12)

		playback.setPitchSemitones(19)
		expect(playback.pitchSemitones.value).toBe(12)

		// Switching songs resets pitch shift back to 0 semitones
		song.value = makeSong(2, 'Piece Two')
		await wrapper.vm.$nextTick()
		expect(playback.pitchSemitones.value).toBe(0)

		wrapper.unmount()
	})

	it('updates hasPlayback, availableSources, and selectedSourceKey when a first .webm recording is added', async () => {
		const song = ref<Song>({
			id: 10,
			title: 'Recorded Piece',
			files: [
				{
					id: 1001,
					path: 'Songs/Recorded Piece/score.pdf',
					category: 'score',
					voiceIds: [],
				},
			],
			voices: [],
		} as unknown as Song)

		let playback!: ReturnType<typeof useSongPlayback>
		const Comp = defineComponent({
			setup() {
				playback = useSongPlayback({
					song: () => song.value,
				})
				return () => null
			},
		})
		const wrapper = mount(Comp)

		expect(playback.hasPlayback.value).toBe(false)
		expect(playback.availableSources.value).toHaveLength(0)
		expect(playback.selectedSourceKey.value).toBe('')

		// Adding the first .webm rehearsal take transitions hasPlayback to true and selects it
		song.value = {
			...song.value,
			files: [
				...song.value.files!,
				{
					id: 1002,
					path: 'Songs/Recorded Piece/Take 1.webm',
					category: 'audio',
					audioRole: 'practice',
					voiceIds: [],
				},
			],
		} as unknown as Song
		await wrapper.vm.$nextTick()

		expect(playback.hasPlayback.value).toBe(true)
		expect(playback.availableSources.value).toHaveLength(1)
		expect(playback.availableSources.value[0].kind).toBe('audio')
		expect(playback.selectedSourceKey.value).toBe('1002')
		expect(playback.playbackFiles.value.fullMixFiles).toHaveLength(1)

		wrapper.unmount()
	})
})

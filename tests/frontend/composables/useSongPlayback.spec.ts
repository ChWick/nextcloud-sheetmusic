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
})

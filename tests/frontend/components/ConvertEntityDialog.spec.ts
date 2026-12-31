/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ConvertEntityDialog from '../../../src/components/entities/ConvertEntityDialog.vue'

vi.mock('@nextcloud/l10n', async (importOriginal) => {
	const actual = await importOriginal<typeof import('@nextcloud/l10n')>()
	return {
		...actual,
		translate: vi.fn((_app: string, text: string, vars?: Record<string, any>) => {
			if (!vars) return text
			let res = text
			for (const [k, v] of Object.entries(vars)) {
				res = res.replace(`{${k}}`, String(v))
			}
			return res
		}),
	}
})

describe('ConvertEntityDialog.vue', () => {
	it('displays source book details and emits edited target work payload on confirm', async () => {
		const schubert = { id: 1, name: 'Franz Schubert' }
		const wrapper = mount(ConvertEntityDialog, {
			props: {
				open: true,
				sourceType: 'book',
				songCount: 3,
				composers: [schubert],
				suggestedComposers: [schubert],
				entity: {
					id: 10,
					title: 'Winterreise',
					publisher: 'Peters',
					edition: 'Urtext',
					editor: 'Max Friedlaender',
					isbn: 'EP 20a',
				},
			},
			global: { stubs: { teleport: true } },
		})

		expect(wrapper.find('[data-test="convert-entity-dialog"]').exists()).toBe(true)
		const sourceInfo = wrapper.find('[data-test="convert-source-info"]')
		expect(sourceInfo.text()).toContain('Current Book')
		expect(sourceInfo.text()).toContain('Winterreise')
		expect(sourceInfo.text()).toContain('3 songs')
		expect(sourceInfo.text()).toContain('Peters')
		expect(sourceInfo.text()).toContain('Urtext')
		expect(sourceInfo.text()).toContain('Max Friedlaender')
		expect(sourceInfo.text()).toContain('EP 20a')
		expect(wrapper.find('[data-test="convert-metadata-warning"]').text()).toContain('Book-specific details above will be cleared')
		expect(wrapper.find('[data-test="convert-conflicts-box"]').exists()).toBe(false)

		// Edit target Work details
		await wrapper.find('[data-test="convert-target-name-input"]').setValue('Winterreise (Complete)')
		await wrapper.find('[data-test="convert-target-opus-input"]').setValue('Op. 89')
		await wrapper.find('[data-test="convert-target-catalog-input"]').setValue('D. 911')
		await wrapper.find('[data-test="convert-target-alt-titles-input"]').setValue('Winter Journey')

		const confirmBtn = wrapper.find('[data-test="convert-entity-confirm-btn"]')
		expect(confirmBtn.attributes('disabled')).toBeUndefined()
		await confirmBtn.trigger('click')

		expect(wrapper.emitted('confirm')).toEqual([
			[
				{
					targetType: 'work',
					name: 'Winterreise (Complete)',
					workType: '',
					opus: 'Op. 89',
					catalogNumber: 'D. 911',
					altTitles: 'Winter Journey',
					composerIds: [1],
					syncSongComposers: false,
				},
			],
		])

		await wrapper.find('[data-test="convert-entity-cancel-btn"]').trigger('click')
		expect(wrapper.emitted('close')).toHaveLength(1)
	})

	it('displays source work details and emits edited target book payload on confirm', async () => {
		const wrapper = mount(ConvertEntityDialog, {
			props: {
				open: true,
				sourceType: 'work',
				songCount: 1,
				composers: [{ id: 1, name: 'W. A. Mozart' }],
				entity: {
					id: 22,
					name: 'Die Zauberflöte',
					workType: 'opera',
					opus: 'Op. 1',
					catalogNumber: 'K. 620',
					altTitles: 'The Magic Flute',
					composerIds: [1],
				},
			},
			global: { stubs: { teleport: true } },
		})

		const sourceInfo = wrapper.find('[data-test="convert-source-info"]')
		expect(sourceInfo.text()).toContain('Current Work')
		expect(sourceInfo.text()).toContain('Die Zauberflöte')
		expect(sourceInfo.text()).toContain('Opera')
		expect(sourceInfo.text()).toContain('W. A. Mozart')
		expect(sourceInfo.text()).toContain('Op. 1')
		expect(sourceInfo.text()).toContain('K. 620')
		expect(sourceInfo.text()).toContain('The Magic Flute')
		expect(wrapper.find('[data-test="convert-metadata-warning"]').text()).toContain('Work-specific details above will be cleared')

		// Edit target Book details
		await wrapper.find('[data-test="convert-target-name-input"]').setValue('Die Zauberflöte Vocal Score')
		await wrapper.find('[data-test="convert-target-publisher-input"]').setValue('Bärenreiter')
		await wrapper.find('[data-test="convert-target-edition-input"]').setValue('Urtext')
		await wrapper.find('[data-test="convert-target-editor-input"]').setValue('Gernot Gruber')
		await wrapper.find('[data-test="convert-target-isbn-input"]').setValue('BA 4553')

		await wrapper.find('[data-test="convert-entity-confirm-btn"]').trigger('click')
		expect(wrapper.emitted('confirm')).toEqual([
			[
				{
					targetType: 'book',
					title: 'Die Zauberflöte Vocal Score',
					publisher: 'Bärenreiter',
					edition: 'Urtext',
					editor: 'Gernot Gruber',
					isbn: 'BA 4553',
				},
			],
		])

		// Clearing title disables confirm
		await wrapper.find('[data-test="convert-target-name-input"]').setValue('   ')
		expect(wrapper.find('[data-test="convert-entity-confirm-btn"]').attributes('disabled')).toBeDefined()
	})

	it('lists conflicting songs with existing work names, supports selective and overwrite-all resolution, and emits open-song', async () => {
		const conflicts = [
			{ id: 1, title: 'Song 1', existingWorkName: 'Die Zauberflöte' },
			{ id: 2, title: 'Song 2', existingWorkName: 'Carmen' },
		]
		const wrapper = mount(ConvertEntityDialog, {
			props: {
				open: true,
				sourceType: 'book',
				songCount: 4,
				entity: { id: 10, title: 'Opera Anthology' },
				composers: [{ id: 1, name: 'W. A. Mozart' }],
				suggestedComposers: [{ id: 1, name: 'W. A. Mozart' }],
				conflictingSongs: conflicts,
			},
			global: { stubs: { teleport: true } },
		})

		const box = wrapper.find('[data-test="convert-conflicts-box"]')
		expect(box.exists()).toBe(true)
		expect(box.text()).toContain('2 songs already have a work assigned')
		expect(box.text()).toContain('Song 1')
		expect(box.text()).toContain('Die Zauberflöte')
		expect(box.text()).toContain('Song 2')
		expect(box.text()).toContain('Carmen')
		// Target form remains editable alongside conflict resolution
		expect(wrapper.find('[data-test="convert-target-form"]').exists()).toBe(true)

		// Initially disabled until user chooses songs to overwrite
		expect(wrapper.find('[data-test="convert-entity-confirm-btn"]').attributes('disabled')).toBeDefined()

		// Clicking open-song button emits open-song with song id
		const openButtons = wrapper.findAll('[data-test="convert-conflict-open-song-btn"]')
		expect(openButtons).toHaveLength(2)
		await openButtons[0].trigger('click')
		expect(wrapper.emitted('open-song')).toEqual([[1]])

		// Select only Song 1 -> enables confirm and emits overwriteSongIds: [1]
		const songCheckboxes = wrapper.findAll('[data-test="convert-conflict-song-checkbox"]')
		expect(songCheckboxes).toHaveLength(2)
		await songCheckboxes[0].setValue(true)
		await wrapper.vm.$nextTick()

		expect(wrapper.find('[data-test="convert-conflict-resolution-note"]').text()).toContain('1 selected song(s) will be overwritten; 1 unselected song(s) will keep their current work')
		expect(wrapper.text()).toContain('Also update composer on all 3 song(s) in this work')
		const confirmBtn = wrapper.find('[data-test="convert-entity-confirm-btn"]')
		expect(confirmBtn.attributes('disabled')).toBeUndefined()
		expect(confirmBtn.text()).toContain('Overwrite & convert to work')

		await confirmBtn.trigger('click')
		expect(wrapper.emitted('confirm')?.[0]?.[0]).toMatchObject({
			targetType: 'work',
			name: 'Opera Anthology',
			overwriteSongIds: [1],
		})

		// Toggle Overwrite all -> emits overwriteConflicts: true and updates composer-sync count to all 4 songs
		await wrapper.find('[data-test="convert-overwrite-all-checkbox"]').setValue(true)
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[data-test="convert-conflict-resolution-note"]').text()).toContain('all 2 conflicting songs')
		expect(wrapper.text()).toContain('Also update composer on all 4 song(s) in this work')
		await confirmBtn.trigger('click')
		expect(wrapper.emitted('confirm')?.[1]?.[0]).toMatchObject({
			targetType: 'work',
			name: 'Opera Anthology',
			overwriteConflicts: true,
		})

		// Toggle Skip conflicting songs -> unchecks overwrite selection, shows 2 remaining clean songs, emits skipConflicts: true
		await wrapper.find('[data-test="convert-skip-conflicts-checkbox"]').setValue(true)
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[data-test="convert-conflict-resolution-note"]').text()).toContain('All 2 conflicting song(s) will keep their current work')
		expect(wrapper.find('[data-test="convert-conflict-resolution-note"]').text()).toContain('2 other song(s) will stay in the converted work')
		expect(wrapper.text()).toContain('Also update composer on all 2 song(s) in this work')
		expect(confirmBtn.attributes('disabled')).toBeUndefined()
		expect(confirmBtn.text()).toContain('Skip conflicts & convert to work')

		await confirmBtn.trigger('click')
		expect(wrapper.emitted('confirm')?.[2]?.[0]).toMatchObject({
			targetType: 'work',
			name: 'Opera Anthology',
			skipConflicts: true,
		})
	})

	it('displays error message, disables buttons, and ignores close while converting', () => {
		const wrapper = mount(ConvertEntityDialog, {
			props: {
				open: true,
				sourceType: 'book',
				songCount: 0,
				entity: { id: 10, title: 'Empty Book' },
				isConverting: true,
				error: 'A work named "Empty Book" already exists.',
			},
			global: { stubs: { teleport: true } },
		})

		expect(wrapper.find('[data-test="convert-entity-error"]').text()).toContain('A work named "Empty Book" already exists.')
		expect(wrapper.find('[data-test="convert-entity-confirm-btn"]').attributes('disabled')).toBeDefined()
		expect(wrapper.find('[data-test="convert-entity-cancel-btn"]').attributes('disabled')).toBeDefined()

		wrapper.findComponent({ name: 'NcDialog' }).vm.$emit('closing')
		expect(wrapper.emitted('close')).toBeUndefined()
	})

	it('renders zero-song copy, omits metadata warning when clean, and formats singular conflict', () => {
		const emptyBook = mount(ConvertEntityDialog, {
			props: {
				open: true,
				sourceType: 'book',
				songCount: 0,
				entity: { id: 1, title: 'Blank Book' },
			},
			global: { stubs: { teleport: true } },
		})
		expect(emptyBook.text()).toContain('No songs are currently linked to this book.')
		expect(emptyBook.find('[data-test="convert-metadata-warning"]').exists()).toBe(false)

		const emptyWork = mount(ConvertEntityDialog, {
			props: {
				open: true,
				sourceType: 'work',
				songCount: 0,
				entity: { id: 2, name: 'Blank Work' },
			},
			global: { stubs: { teleport: true } },
		})
		expect(emptyWork.text()).toContain('No songs are currently linked to this work.')
		expect(emptyWork.find('[data-test="convert-metadata-warning"]').exists()).toBe(false)

		const singleConflict = mount(ConvertEntityDialog, {
			props: {
				open: true,
				sourceType: 'book',
				songCount: 2,
				entity: { id: 3, title: 'Mixed Book' },
				conflictingSongs: [{ id: 10, title: 'Aria', existingWorkName: 'Carmen' }],
			},
			global: { stubs: { teleport: true } },
		})
		const conflictBox = singleConflict.find('[data-test="convert-conflicts-box"]')
		expect(conflictBox.text()).toContain('1 song already has a work assigned:')
		expect(conflictBox.text()).toContain('Aria')
		expect(conflictBox.text()).toContain('Carmen')
	})
})

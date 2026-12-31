/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BookMetaFields from '../../../src/components/entities/BookMetaFields.vue'
import WorkMetaFields from '../../../src/components/entities/WorkMetaFields.vue'

describe('BookMetaFields.vue and WorkMetaFields.vue', () => {
	it('binds and updates all BookMetaFields models including optional move-publisher toggle', async () => {
		const wrapper = mount(BookMetaFields, {
			props: {
				title: 'Real Book',
				publisher: 'Hal Leonard',
				edition: '6th Ed.',
				editor: 'Editor A',
				isbn: '123',
				movePublisherFromSong: false,
				showMovePublisher: true,
				twoColumn: true,
				testIdPrefix: 'book-test',
			},
		})

		await wrapper.find('[data-test="book-test-title-input"]').setValue('Real Book Vol. 2')
		await wrapper.find('[data-test="book-test-publisher-input"]').setValue('Schott')
		await wrapper.find('[data-test="book-test-edition-input"]').setValue('Urtext')
		await wrapper.find('[data-test="book-test-editor-input"]').setValue('Max')
		await wrapper.find('[data-test="book-test-isbn-input"]').setValue('ED 1234')
		await wrapper.find('[data-test="book-test-move-publisher-checkbox"]').setValue(true)

		expect(wrapper.emitted('update:title')?.at(-1)).toEqual(['Real Book Vol. 2'])
		expect(wrapper.emitted('update:publisher')?.at(-1)).toEqual(['Schott'])
		expect(wrapper.emitted('update:edition')?.at(-1)).toEqual(['Urtext'])
		expect(wrapper.emitted('update:editor')?.at(-1)).toEqual(['Max'])
		expect(wrapper.emitted('update:isbn')?.at(-1)).toEqual(['ED 1234'])
		expect(wrapper.emitted('update:movePublisherFromSong')?.at(-1)).toEqual([true])
	})

	it('binds and updates all WorkMetaFields models including optional sync & move-catalog toggles', async () => {
		const wrapper = mount(WorkMetaFields, {
			props: {
				name: 'Winterreise',
				workType: 'song_cycle',
				selectedComposers: [{ id: 1, name: 'Franz Schubert' }],
				syncSongComposers: false,
				opus: 'Op. 89',
				catalogNumber: 'D. 911',
				moveCatalogFromSong: false,
				altTitles: '',
				composers: [{ id: 1, name: 'Franz Schubert' }],
				showSyncComposers: true,
				syncComposersLabel: 'Update all 24 songs',
				showMoveCatalog: true,
				twoColumn: true,
				testIdPrefix: 'work-test',
			},
		})

		expect(wrapper.text()).toContain('Update all 24 songs')
		await wrapper.find('[data-test="work-test-name-input"]').setValue('Die schöne Müllerin')
		await wrapper.find('[data-test="work-test-opus-input"]').setValue('Op. 25')
		await wrapper.find('[data-test="work-test-catalog-input"]').setValue('D. 795')
		await wrapper.find('[data-test="work-test-alt-titles-input"]').setValue('The Fair Maid of the Mill')
		await wrapper.find('[data-test="work-test-sync-composers-checkbox"]').setValue(true)
		await wrapper.find('[data-test="work-test-move-catalog-checkbox"]').setValue(true)

		expect(wrapper.emitted('update:name')?.at(-1)).toEqual(['Die schöne Müllerin'])
		expect(wrapper.emitted('update:opus')?.at(-1)).toEqual(['Op. 25'])
		expect(wrapper.emitted('update:catalogNumber')?.at(-1)).toEqual(['D. 795'])
		expect(wrapper.emitted('update:altTitles')?.at(-1)).toEqual(['The Fair Maid of the Mill'])
		expect(wrapper.emitted('update:syncSongComposers')?.at(-1)).toEqual([true])
		expect(wrapper.emitted('update:moveCatalogFromSong')?.at(-1)).toEqual([true])
	})
})

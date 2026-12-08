/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getFilePickerBuilder } from '@nextcloud/dialogs'
import SongFileAddActions from '../../../src/components/song-viewer/SongFileAddActions.vue'

vi.mock('@nextcloud/dialogs', () => ({
	FilePickerClosed: class FilePickerClosed extends Error {},
	getFilePickerBuilder: vi.fn(),
	showError: vi.fn(),
}))

function createMockBuilder(pickedNodes: Array<{ type: string; basename: string; path: string }>, clickLabel = 'Copy') {
	let buttonFactory: ((nodes: unknown[]) => Array<{ label: string; callback: () => void }>) | undefined
	const picker = {
		pickNodes: vi.fn(async () => {
			const buttons = buttonFactory?.(pickedNodes) ?? []
			buttons.find((b) => b.label === clickLabel)?.callback()
			return pickedNodes
		}),
	}
	const builder = {
		setMultiSelect: vi.fn(() => builder),
		setCanPick: vi.fn(() => builder),
		setButtonFactory: vi.fn((fn: (nodes: unknown[]) => Array<{ label: string; callback: () => void }>) => {
			buttonFactory = fn
			return builder
		}),
		setFilter: vi.fn(() => builder),
		build: vi.fn(() => picker),
	}
	return { builder, picker }
}

describe('SongFileAddActions.vue', () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it('uses single-select by default when picking from Nextcloud', async () => {
		const { builder } = createMockBuilder([
			{ type: 'file', basename: 'notes.pdf', path: '/notes.pdf' },
		], 'Copy')
		vi.mocked(getFilePickerBuilder).mockReturnValue(builder as never)

		const wrapper = mount(SongFileAddActions)
		await wrapper.get('[data-test="song-file-add-nextcloud"]').trigger('click')
		await flushPromises()

		expect(builder.setMultiSelect).toHaveBeenCalledWith(false)
		expect(wrapper.emitted('attach-nextcloud')).toEqual([[
			{
				files: [{ path: '/notes.pdf', name: 'notes.pdf' }],
				action: 'copy',
			},
		]])
	})

	it('enables multi-select and emits all chosen files when multiSelect is true', async () => {
		const { builder } = createMockBuilder([
			{ type: 'file', basename: 'soprano.pdf', path: '/Scores/soprano.pdf' },
			{ type: 'file', basename: 'alto.pdf', path: '/Scores/alto.pdf' },
		], 'Move')
		vi.mocked(getFilePickerBuilder).mockReturnValue(builder as never)

		const wrapper = mount(SongFileAddActions, {
			props: { multiSelect: true },
		})
		await wrapper.get('[data-test="song-file-add-nextcloud"]').trigger('click')
		await flushPromises()

		expect(builder.setMultiSelect).toHaveBeenCalledWith(true)
		expect(wrapper.emitted('attach-nextcloud')).toEqual([[
			{
				files: [
					{ path: '/Scores/soprano.pdf', name: 'soprano.pdf' },
					{ path: '/Scores/alto.pdf', name: 'alto.pdf' },
				],
				action: 'move',
			},
		]])
	})
})

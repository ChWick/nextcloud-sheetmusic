/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Node } from '@nextcloud/files'

const {
	mockPickNodes,
	mockSetMultiSelect,
	mockAllowDirectories,
	mockSetFilter,
	FakeFilePickerClosed,
} = vi.hoisted(() => ({
	mockPickNodes: vi.fn(),
	mockSetMultiSelect: vi.fn(),
	mockAllowDirectories: vi.fn(),
	mockSetFilter: vi.fn(),
	FakeFilePickerClosed: class FakeFilePickerClosed extends Error {},
}))

let capturedCanPick: ((node: Node) => boolean) | undefined
let capturedButtonFactory: ((nodes: Node[]) => Array<{ label: string; disabled: boolean; callback?: () => void }>) | undefined

vi.mock('@nextcloud/dialogs', () => ({
	FilePickerClosed: FakeFilePickerClosed,
	getFilePickerBuilder: vi.fn(() => {
		const builder = {
			setMultiSelect: mockSetMultiSelect.mockImplementation(() => builder),
			setCanPick: vi.fn((fn: (node: Node) => boolean) => {
				capturedCanPick = fn
				return builder
			}),
			setButtonFactory: vi.fn((fn: (nodes: Node[]) => Array<{ label: string; disabled: boolean; callback?: () => void }>) => {
				capturedButtonFactory = fn
				return builder
			}),
			allowDirectories: mockAllowDirectories.mockImplementation(() => builder),
			setFilter: mockSetFilter.mockImplementation(() => builder),
			build: vi.fn(() => ({ pickNodes: mockPickNodes })),
		}
		return builder
	}),
}))

import {
	pickNextcloudNodes,
	pickNextcloudNodesWithAction,
	pickSingleNextcloudNode,
	pickSingleNextcloudNodeWithAction,
} from '../../../src/utils/nextcloudFilePicker'

describe('pickSingleNextcloudNode', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		capturedCanPick = undefined
		capturedButtonFactory = undefined
	})

	it('builds picker, disables button for invalid nodes, and returns picked node', async () => {
		const fileNode = { type: 'file', basename: 'score.pdf', path: '/score.pdf' } as unknown as Node
		const folderNode = { type: 'folder', basename: 'Music', path: '/Music' } as unknown as Node
		mockPickNodes.mockResolvedValueOnce([fileNode])

		const picked = await pickSingleNextcloudNode({
			title: 'Pick file',
			canPick: (n) => n.type === 'file',
			selectLabel: (n) => `Select ${n.basename}`,
			emptyLabel: 'Select a file',
		})

		expect(picked).toBe(fileNode)
		expect(capturedCanPick?.(fileNode)).toBe(true)
		expect(capturedCanPick?.(folderNode)).toBe(false)
		expect(capturedButtonFactory?.([])[0]).toMatchObject({ label: 'Select a file', disabled: true })
		expect(capturedButtonFactory?.([folderNode])[0]).toMatchObject({ label: 'Select Music', disabled: true })
		expect(capturedButtonFactory?.([fileNode])[0]).toMatchObject({ label: 'Select score.pdf', disabled: false })
		expect(mockAllowDirectories).not.toHaveBeenCalled()
		expect(mockSetFilter).not.toHaveBeenCalled()
	})

	it('applies allowDirectories and filter when provided', async () => {
		const folderNode = { type: 'folder', basename: 'Scores', path: '/Scores' } as unknown as Node
		mockPickNodes.mockResolvedValueOnce([folderNode])
		const filter = (n: Node) => n.type === 'folder'

		const picked = await pickSingleNextcloudNode({
			title: 'Pick folder',
			canPick: filter,
			filter,
			allowDirectories: true,
			selectLabel: (n) => n.basename,
			emptyLabel: 'Select folder',
		})

		expect(picked).toBe(folderNode)
		expect(mockAllowDirectories).toHaveBeenCalledWith(true)
		expect(mockSetFilter).toHaveBeenCalledWith(filter)
	})

	it('returns null when user closes picker and rethrows unexpected errors', async () => {
		mockPickNodes.mockRejectedValueOnce(new FakeFilePickerClosed('closed'))
		const dismissed = await pickSingleNextcloudNode({
			title: 'Pick file',
			canPick: () => true,
			selectLabel: () => 'Select',
			emptyLabel: 'Select',
		})
		expect(dismissed).toBeNull()

		mockPickNodes.mockRejectedValueOnce(new Error('network down'))
		await expect(pickSingleNextcloudNode({
			title: 'Pick file',
			canPick: () => true,
			selectLabel: () => 'Select',
			emptyLabel: 'Select',
		})).rejects.toThrow('network down')
	})
})

describe('pickNextcloudNodes', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		capturedCanPick = undefined
		capturedButtonFactory = undefined
	})

	it('enables multi-select by default and validates all selected nodes', async () => {
		const fileA = { type: 'file', basename: 'a.pdf', path: '/a.pdf' } as unknown as Node
		const fileB = { type: 'file', basename: 'b.pdf', path: '/b.pdf' } as unknown as Node
		const folder = { type: 'folder', basename: 'dir', path: '/dir' } as unknown as Node
		mockPickNodes.mockResolvedValueOnce([fileA, fileB])

		const picked = await pickNextcloudNodes({
			title: 'Pick files',
			canPick: (n) => n.type === 'file',
			selectLabel: (nodes) => `Select ${nodes.length} files`,
			emptyLabel: 'Select files',
		})

		expect(mockSetMultiSelect).toHaveBeenCalledWith(true)
		expect(picked).toEqual([fileA, fileB])
		expect(capturedButtonFactory?.([])[0]).toMatchObject({ label: 'Select files', disabled: true })
		expect(capturedButtonFactory?.([fileA, folder])[0]).toMatchObject({ disabled: true })
		expect(capturedButtonFactory?.([fileA, fileB])[0]).toMatchObject({ label: 'Select 2 files', disabled: false })
	})
})

describe('pickNextcloudNodesWithAction', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		capturedCanPick = undefined
		capturedButtonFactory = undefined
	})

	it('supports multi-file selection with Copy and Move actions', async () => {
		const fileA = { type: 'file', basename: 'a.pdf', path: '/a.pdf' } as unknown as Node
		const fileB = { type: 'file', basename: 'b.pdf', path: '/b.pdf' } as unknown as Node
		const folder = { type: 'folder', basename: 'dir', path: '/dir' } as unknown as Node

		mockPickNodes.mockImplementationOnce(async () => {
			const buttons = capturedButtonFactory?.([fileA, fileB]) ?? []
			buttons.find((b) => b.label === 'Move')?.callback?.()
			return [fileA, fileB]
		})

		const result = await pickNextcloudNodesWithAction({
			title: 'Select files',
			canPick: (n) => n.type === 'file',
			copyLabel: 'Copy',
			moveLabel: 'Move',
		})

		expect(mockSetMultiSelect).toHaveBeenCalledWith(true)
		expect(result).toEqual({ nodes: [fileA, fileB], action: 'move' })
		expect(capturedButtonFactory?.([])?.every((b) => b.disabled)).toBe(true)
		expect(capturedButtonFactory?.([fileA, folder])?.every((b) => b.disabled)).toBe(true)
		expect(capturedButtonFactory?.([fileA, fileB])?.every((b) => !b.disabled)).toBe(true)
	})

	it('delegates pickSingleNextcloudNodeWithAction with multiSelect disabled', async () => {
		const fileA = { type: 'file', basename: 'a.pdf', path: '/a.pdf' } as unknown as Node
		mockPickNodes.mockResolvedValueOnce([fileA])

		const result = await pickSingleNextcloudNodeWithAction({
			title: 'Select file',
			canPick: (n) => n.type === 'file',
			copyLabel: 'Copy',
			moveLabel: 'Move',
		})

		expect(mockSetMultiSelect).toHaveBeenCalledWith(false)
		expect(result).toEqual({ node: fileA, action: 'copy' })
	})
})

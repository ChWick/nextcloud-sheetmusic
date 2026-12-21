/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { FilePickerClosed, getFilePickerBuilder } from '@nextcloud/dialogs'
import type { INode } from '@nextcloud/files'

export interface PickSingleNodeOptions {
	title: string
	canPick: (node: INode) => boolean
	filter?: (node: INode) => boolean
	allowDirectories?: boolean
	selectLabel: (node: INode) => string
	emptyLabel: string
}

export interface PickNodesOptions {
	title: string
	canPick: (node: INode) => boolean
	filter?: (node: INode) => boolean
	allowDirectories?: boolean
	multiSelect?: boolean
	selectLabel: (nodes: INode[]) => string
	emptyLabel: string
}

/**
 * Opens Nextcloud's file picker for selecting one or more nodes.
 * Returns the picked nodes, or `null` if the user dismissed the picker.
 * Re-throws unexpected errors so callers can display an error message.
 */
export async function pickNextcloudNodes(options: PickNodesOptions): Promise<INode[] | null> {
	let builder = getFilePickerBuilder(options.title)
		.setMultiSelect(options.multiSelect ?? true)
		.setCanPick(options.canPick)
		.setButtonFactory((nodes) => {
			const disabled = nodes.length === 0 || !nodes.every((node) => options.canPick(node))
			return [{
				label: nodes.length > 0 ? options.selectLabel(nodes) : options.emptyLabel,
				callback: () => {},
				disabled,
				variant: 'primary',
			}]
		})

	if (options.allowDirectories) {
		builder = builder.allowDirectories(true)
	}
	if (options.filter) {
		builder = builder.setFilter(options.filter)
	}

	const picker = builder.build()

	try {
		const picked = await picker.pickNodes()
		return picked.length > 0 ? picked : null
	} catch (error) {
		if (error instanceof FilePickerClosed) {
			return null
		}
		throw error
	}
}

/**
 * Opens Nextcloud's file picker for selecting a single node.
 * Returns the picked node, or `null` if the user dismissed the picker.
 * Re-throws unexpected errors so callers can display an error message.
 */
export async function pickSingleNextcloudNode(options: PickSingleNodeOptions): Promise<INode | null> {
	const picked = await pickNextcloudNodes({
		title: options.title,
		canPick: options.canPick,
		filter: options.filter,
		allowDirectories: options.allowDirectories,
		multiSelect: false,
		selectLabel: ([node]) => (node ? options.selectLabel(node) : options.emptyLabel),
		emptyLabel: options.emptyLabel,
	})
	return picked?.[0] ?? null
}

export interface PickNodeWithActionOptions {
	title: string
	canPick: (node: INode) => boolean
	filter?: (node: INode) => boolean
	copyLabel: string
	moveLabel: string
}

export interface PickNodesWithActionOptions extends PickNodeWithActionOptions {
	multiSelect?: boolean
}

const COPY_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"><path fill="currentColor" d="M19,21H8V7H19M19,5H8A2,2 0 0,0 6,7V21A2,2 0 0,0 8,23H19A2,2 0 0,0 21,21V7A2,2 0 0,0 19,5M16,1H4A2,2 0 0,0 2,3V17H4V3H16V1Z"/></svg>'
const MOVE_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"><path fill="currentColor" d="M14,2H6A2,2 0 0,0 4,4V20A2,2 0 0,0 6,22H18A2,2 0 0,0 20,20V8L14,2M18,20H6V4H13V9H18V20M12,19L8,15H11V12H13V15H16L12,19Z"/></svg>'

/**
 * Opens Nextcloud's official file picker with direct "Copy" and "Move" action buttons,
 * supporting single or multi-file selection.
 * Returns `{ nodes, action }`, or `null` if the user dismissed the picker.
 */
export async function pickNextcloudNodesWithAction(
	options: PickNodesWithActionOptions,
): Promise<{ nodes: INode[]; action: 'copy' | 'move' } | null> {
	let chosenAction: 'copy' | 'move' = 'copy'
	let builder = getFilePickerBuilder(options.title)
		.setMultiSelect(options.multiSelect ?? true)
		.setCanPick(options.canPick)
		.setButtonFactory((nodes) => {
			const disabled = nodes.length === 0 || !nodes.every((node) => options.canPick(node))
			return [
				{
					label: options.moveLabel,
					icon: MOVE_ICON_SVG,
					callback: () => {
						chosenAction = 'move'
					},
					disabled,
					variant: 'secondary',
				},
				{
					label: options.copyLabel,
					icon: COPY_ICON_SVG,
					callback: () => {
						chosenAction = 'copy'
					},
					disabled,
					variant: 'primary',
				},
			]
		})

	if (options.filter) {
		builder = builder.setFilter(options.filter)
	}

	const picker = builder.build()

	try {
		const picked = await picker.pickNodes()
		return picked.length > 0 ? { nodes: picked, action: chosenAction } : null
	} catch (error) {
		if (error instanceof FilePickerClosed) {
			return null
		}
		throw error
	}
}

/**
 * Opens Nextcloud's official file picker for a single node with direct "Copy" and "Move" action buttons.
 * Returns `{ node, action }`, or `null` if the user dismissed the picker.
 */
export async function pickSingleNextcloudNodeWithAction(
	options: PickNodeWithActionOptions,
): Promise<{ node: INode; action: 'copy' | 'move' } | null> {
	const result = await pickNextcloudNodesWithAction({
		...options,
		multiSelect: false,
	})
	return result?.nodes[0] ? { node: result.nodes[0], action: result.action } : null
}

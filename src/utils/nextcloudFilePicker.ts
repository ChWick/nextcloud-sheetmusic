/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { FilePickerClosed, getFilePickerBuilder } from '@nextcloud/dialogs'
import type { Node } from '@nextcloud/files'

export interface PickSingleNodeOptions {
	title: string
	canPick: (node: Node) => boolean
	filter?: (node: Node) => boolean
	allowDirectories?: boolean
	selectLabel: (node: Node) => string
	emptyLabel: string
}

/**
 * Opens Nextcloud's file picker for selecting a single node.
 * Returns the picked node, or `null` if the user dismissed the picker.
 * Re-throws unexpected errors so callers can display an error message.
 */
export async function pickSingleNextcloudNode(options: PickSingleNodeOptions): Promise<Node | null> {
	let builder = getFilePickerBuilder(options.title)
		.setMultiSelect(false)
		.setCanPick(options.canPick)
		.setButtonFactory(([node]) => [{
			label: node ? options.selectLabel(node) : options.emptyLabel,
			callback: () => {},
			disabled: !node || !options.canPick(node),
			variant: 'primary',
		}])

	if (options.allowDirectories) {
		builder = builder.allowDirectories(true)
	}
	if (options.filter) {
		builder = builder.setFilter(options.filter)
	}

	const picker = builder.build()

	try {
		const [picked] = await picker.pickNodes()
		return picked ?? null
	} catch (error) {
		if (error instanceof FilePickerClosed) {
			return null
		}
		throw error
	}
}

export interface PickNodeWithActionOptions {
	title: string
	canPick: (node: Node) => boolean
	filter?: (node: Node) => boolean
	copyLabel: string
	moveLabel: string
}

const COPY_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"><path fill="currentColor" d="M19,21H8V7H19M19,5H8A2,2 0 0,0 6,7V21A2,2 0 0,0 8,23H19A2,2 0 0,0 21,21V7A2,2 0 0,0 19,5M16,1H4A2,2 0 0,0 2,3V17H4V3H16V1Z"/></svg>'
const MOVE_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"><path fill="currentColor" d="M14,2H6A2,2 0 0,0 4,4V20A2,2 0 0,0 6,22H18A2,2 0 0,0 20,20V8L14,2M18,20H6V4H13V9H18V20M12,19L8,15H11V12H13V15H16L12,19Z"/></svg>'

/**
 * Opens Nextcloud's official file picker with direct "Copy" and "Move" action buttons.
 * Returns `{ node, action }`, or `null` if the user dismissed the picker.
 */
export async function pickSingleNextcloudNodeWithAction(
	options: PickNodeWithActionOptions,
): Promise<{ node: Node; action: 'copy' | 'move' } | null> {
	let chosenAction: 'copy' | 'move' = 'copy'
	let builder = getFilePickerBuilder(options.title)
		.setMultiSelect(false)
		.setCanPick(options.canPick)
		.setButtonFactory(([node]) => {
			const disabled = !node || !options.canPick(node)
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
		const [picked] = await picker.pickNodes()
		return picked ? { node: picked, action: chosenAction } : null
	} catch (error) {
		if (error instanceof FilePickerClosed) {
			return null
		}
		throw error
	}
}

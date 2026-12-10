/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MusicXmlAbcPreviewPane from '../../../src/components/file-preview/MusicXmlAbcPreviewPane.vue'
import {
	clearWebMscoreCache,
	setWebMscoreLoaderForTesting,
	type WebMscoreModule,
} from '../../../src/utils/webmscore-converter'

const osmdMockState = {
	instances: [] as Array<{
		load: ReturnType<typeof vi.fn>
		render: ReturnType<typeof vi.fn>
		updateGraphic: ReturnType<typeof vi.fn>
		clear: ReturnType<typeof vi.fn>
		setOptions: ReturnType<typeof vi.fn>
		Sheet: { Transpose: number; Instruments: Array<{ Name: string; Visible: boolean }> }
		EngravingRules: Record<string, unknown>
		Zoom: number
	}>,
}

vi.mock('opensheetmusicdisplay', () => {
	class MockTransposeCalculator {}
	class MockOpenSheetMusicDisplay {
		container: HTMLElement
		Sheet = {
			Transpose: 0,
			Instruments: [
				{ Name: 'Melody', Visible: true },
				{ Name: 'Bass', Visible: true },
			],
		}

		EngravingRules: Record<string, unknown> = {}
		Zoom = 1
		TransposeCalculator: unknown = null
		load = vi.fn().mockResolvedValue(undefined)
		render = vi.fn(() => {
			this.container.innerHTML = '<div id="osmdCanvasPage1" style="width: 794px;"><svg data-test="osmd-svg" width="794" height="1123"></svg></div>'
		})

		updateGraphic = vi.fn()
		clear = vi.fn(() => {
			this.container.innerHTML = ''
		})

		setOptions = vi.fn()

		constructor(container: HTMLElement) {
			this.container = container
			osmdMockState.instances.push(this)
		}
	}

	return {
		OpenSheetMusicDisplay: MockOpenSheetMusicDisplay,
		TransposeCalculator: MockTransposeCalculator,
	}
})

describe('MusicXmlAbcPreviewPane', () => {
	beforeEach(() => {
		osmdMockState.instances = []
		clearWebMscoreCache()
		setWebMscoreLoaderForTesting(null)
	})

	afterEach(() => {
		clearWebMscoreCache()
		setWebMscoreLoaderForTesting(null)
	})

	it('renders ABC files with the lightweight SVG renderer without loading OSMD or webmscore', async () => {
		const webmscoreLoader = vi.fn()
		setWebMscoreLoaderForTesting(webmscoreLoader)

		const abc = new TextEncoder().encode('X:1\nT:Greensleeves\nM:6/8\nA | c2 d e>fe |\n')
		const wrapper = mount(MusicXmlAbcPreviewPane, {
			props: {
				binaryData: abc,
				fileName: 'greensleeves.abc',
			},
			global: {
				stubs: { teleport: true },
			},
		})
		await flushPromises()

		expect(wrapper.find('[data-test="notation-format-badge"]').text()).toBe('ABC')
		expect(wrapper.find('[data-test="notation-abc-sheet"]').exists()).toBe(true)
		expect(osmdMockState.instances).toHaveLength(0)
		expect(webmscoreLoader).not.toHaveBeenCalled()
	})

	it('lazily loads OSMD for MusicXML files with fixed A4 layout and supports transposition', async () => {
		const xml = new TextEncoder().encode('<score-partwise version="3.1"></score-partwise>')
		const wrapper = mount(MusicXmlAbcPreviewPane, {
			props: {
				binaryData: xml,
				fileName: 'ode-to-joy.musicxml',
			},
			global: {
				stubs: { teleport: true },
			},
		})
		await flushPromises()

		expect(wrapper.find('[data-test="notation-format-badge"]').text()).toBe('MusicXML')
		expect(wrapper.find('[data-test="notation-zoom-in"]').exists()).toBe(false)
		expect(osmdMockState.instances).toHaveLength(1)
		const osmd = osmdMockState.instances[0]
		expect(osmd.load).toHaveBeenCalledWith('<score-partwise version="3.1"></score-partwise>')
		expect(osmd.setOptions).toHaveBeenCalledWith(expect.objectContaining({
			autoResize: false,
			pageFormat: 'A4_P',
		}))
		expect(osmd.render).toHaveBeenCalled()
		const svg = wrapper.find('[data-test="osmd-svg"]')
		expect(svg.exists()).toBe(true)
		expect(svg.attributes('viewBox')).toBe('0 0 794 1123')

		await wrapper.find('[data-test="notation-transpose-up"]').trigger('click')
		expect(osmd.Sheet.Transpose).toBe(1)
		expect(osmd.updateGraphic).toHaveBeenCalled()
	})

	it('lazily invokes webmscore for MuseScore files and renders converted MusicXML with OSMD', async () => {
		const destroy = vi.fn()
		const saveXml = vi.fn().mockResolvedValue('<score-partwise version="3.1"><work><work-title>Twinkle</work-title></work></score-partwise>')
		const load = vi.fn().mockResolvedValue({ saveXml, destroy })
		const loader = vi.fn().mockResolvedValue({
			ready: Promise.resolve(),
			load,
		} satisfies WebMscoreModule)
		setWebMscoreLoaderForTesting(loader)

		const msczBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3])
		const wrapper = mount(MusicXmlAbcPreviewPane, {
			props: {
				binaryData: msczBytes,
				fileName: 'twinkle-twinkle.mscz',
			},
			global: {
				stubs: { teleport: true },
			},
		})
		await flushPromises()

		expect(wrapper.find('[data-test="notation-format-badge"]').text()).toBe('MuseScore')
		expect(loader).toHaveBeenCalledTimes(1)
		expect(load).toHaveBeenCalledWith('mscz', expect.any(Uint8Array), [], true)
		expect(osmdMockState.instances).toHaveLength(1)
		expect(osmdMockState.instances[0].load).toHaveBeenCalledWith(
			expect.stringContaining('<work-title>Twinkle</work-title>'),
		)
	})
})

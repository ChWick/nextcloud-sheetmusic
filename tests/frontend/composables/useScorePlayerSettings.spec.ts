import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useScorePlayerSettings, type ScorePreviewerSettingsTarget } from '../../../src/composables/useScorePlayerSettings'

describe('useScorePlayerSettings', () => {
	function createPreviewer(): ScorePreviewerSettingsTarget {
		return {
			setAutoLayout: vi.fn(),
			setPageLayout: vi.fn(),
			setDoublePageTurnMode: vi.fn(),
			setZoomMode: vi.fn(),
			setZoomValue: vi.fn(),
			zoomIn: vi.fn(),
			zoomOut: vi.fn(),
			toggleAnnotations: vi.fn(),
		}
	}

	beforeEach(() => {
		localStorage.clear()
	})

	it('updates layout, double-page turn mode, zoom, and annotations on the previewer and persists them', () => {
		const previewer = createPreviewer()
		const applyAutoScrollSettings = vi.fn()

		const settings = useScorePlayerSettings({
			getLibraryId: () => 5,
			getSetlistId: () => undefined,
			getPreviewer: () => previewer,
			getAutoScrollSpeed: () => 40,
			getAutoScrollDelay: () => 2,
			applyAutoScrollSettings,
		})

		settings.onLayoutChange('double')
		expect(settings.layoutChoice.value).toBe('double')
		expect(previewer.setPageLayout).toHaveBeenCalledWith('double')

		settings.onLayoutChange('auto')
		expect(previewer.setAutoLayout).toHaveBeenCalledWith(true)

		settings.onDoublePageTurnModeChange('half')
		expect(settings.doublePageTurnMode.value).toBe('half')
		expect(previewer.setDoublePageTurnMode).toHaveBeenCalledWith('half')

		settings.onZoomSelect('fit-width')
		expect(settings.zoomChoice.value).toBe('fit-width')
		expect(previewer.setZoomMode).toHaveBeenCalledWith('fit-width')

		settings.onZoomSelect('1.5')
		expect(previewer.setZoomValue).toHaveBeenCalledWith('1.5')

		settings.onZoomToggle()
		expect(settings.zoomChoice.value).toBe('fit-page')

		settings.onZoomIn()
		settings.onZoomOut()
		expect(previewer.zoomIn).toHaveBeenCalledTimes(1)
		expect(previewer.zoomOut).toHaveBeenCalledTimes(1)

		const prevShowAnnotations = settings.showAnnotations.value
		settings.onToggleAnnotations()
		expect(settings.showAnnotations.value).toBe(!prevShowAnnotations)
		expect(previewer.toggleAnnotations).toHaveBeenCalledTimes(1)
	})

	it('saves and restores setlist overrides independently from library defaults', () => {
		const previewer = createPreviewer()
		const applyAutoScrollSettings = vi.fn()

		const settings = useScorePlayerSettings({
			getLibraryId: () => 7,
			getSetlistId: () => 22,
			getPreviewer: () => previewer,
			getAutoScrollSpeed: () => 30,
			getAutoScrollDelay: () => 0,
			applyAutoScrollSettings,
		})

		// Save library default with tightCrop = false
		settings.onUpdateTightCrop(false)
		settings.saveCurrentAsLibraryDefault()

		// Enable setlist override and change tightCrop to true
		settings.toggleSetlistOverride(true)
		expect(settings.isSetlistOverride.value).toBe(true)
		settings.onUpdateTightCrop(true)
		expect(settings.tightCrop.value).toBe(true)

		// Disable setlist override -> reverts to library default
		settings.toggleSetlistOverride(false)
		expect(settings.isSetlistOverride.value).toBe(false)
		expect(settings.tightCrop.value).toBe(false)
		expect(applyAutoScrollSettings).toHaveBeenCalled()
	})
})

import { computed, ref, type Ref } from 'vue'
import { useScoreAppearance } from './useScoreAppearance'
import type { DoublePageTurnMode } from '../utils/page-turn'
import {
	createLibraryPerformanceStore,
	createSetlistPerformanceStore,
	getEffectiveStageBackground,
	loadEffectivePerformanceSettings,
	type PerformanceLayoutChoice,
	type PerformanceViewerSettings,
	type PerformanceZoomChoice,
} from '../utils/performance-settings'

export interface ScorePreviewerSettingsTarget {
	setAutoLayout: (enabled: boolean) => void
	setPageLayout: (layout: 'single' | 'double' | 'continuous') => void
	setDoublePageTurnMode: (mode: DoublePageTurnMode) => void
	setZoomMode: (mode: PerformanceZoomChoice) => void
	setZoomValue: (value: string) => void
	zoomIn: () => void
	zoomOut: () => void
	toggleAnnotations: () => void
}

export interface ScorePlayerSettingsOptions {
	getLibraryId: () => number
	getSetlistId: () => number | undefined
	getPreviewer: () => ScorePreviewerSettingsTarget | null | undefined
	getAutoScrollSpeed: () => number
	getAutoScrollDelay: () => number
	applyAutoScrollSettings: (settings: Pick<PerformanceViewerSettings, 'autoScrollSpeed' | 'autoScrollDelay'>) => void
}

export function useScorePlayerSettings(options: ScorePlayerSettingsOptions) {
	const initialLoaded = loadEffectivePerformanceSettings(options.getLibraryId(), options.getSetlistId())

	const isSetlistOverride = ref(initialLoaded.overrideEnabled)
	const showAnnotations = ref(initialLoaded.settings.showAnnotations)
	const interleaveSongs = ref(initialLoaded.settings.interleaveSongs)
	const backgroundColor = ref(initialLoaded.settings.backgroundColor)
	const tightCrop = ref(initialLoaded.settings.tightCrop)
	const layoutChoice: Ref<PerformanceLayoutChoice> = ref(initialLoaded.settings.layoutChoice)
	const doublePageTurnMode: Ref<DoublePageTurnMode> = ref(initialLoaded.settings.doublePageTurnMode)
	const zoomChoice: Ref<PerformanceZoomChoice> = ref(initialLoaded.settings.zoomChoice)

	const {
		scoreColorMode,
		scoreBrightness,
		scoreSepia,
		isNightMode,
		apply: applyScoreAppearance,
		setMode: onUpdateScoreColorMode,
		toggleNight: onToggleNightMode,
		setBrightness: onUpdateScoreBrightness,
		setSepia: onUpdateScoreSepia,
	} = useScoreAppearance({
		initial: initialLoaded.settings,
		onChange: () => persistCurrentSettings(),
	})

	const effectiveOverlayBackground = computed(() =>
		getEffectiveStageBackground(backgroundColor.value, scoreColorMode.value, scoreSepia.value),
	)

	function currentViewerSettings(): PerformanceViewerSettings {
		return {
			layoutChoice: layoutChoice.value,
			doublePageTurnMode: doublePageTurnMode.value,
			zoomChoice: zoomChoice.value,
			showAnnotations: showAnnotations.value,
			interleaveSongs: interleaveSongs.value,
			backgroundColor: backgroundColor.value,
			tightCrop: tightCrop.value,
			scoreColorMode: scoreColorMode.value,
			scoreBrightness: scoreBrightness.value,
			scoreSepia: scoreSepia.value,
			autoScrollSpeed: options.getAutoScrollSpeed(),
			autoScrollDelay: options.getAutoScrollDelay(),
		}
	}

	function persistCurrentSettings() {
		const libraryId = options.getLibraryId()
		if (libraryId <= 0) return
		const settings = currentViewerSettings()
		const setlistId = options.getSetlistId()
		if (isSetlistOverride.value && setlistId && setlistId > 0) {
			createSetlistPerformanceStore(libraryId, setlistId).save({
				...settings,
				overrideEnabled: true,
			})
		} else {
			createLibraryPerformanceStore(libraryId).save(settings)
		}
	}

	function applySettingsToPreviewer(settings: PerformanceViewerSettings) {
		const previewer = options.getPreviewer()
		layoutChoice.value = settings.layoutChoice
		if (settings.layoutChoice === 'auto') {
			previewer?.setAutoLayout(true)
		} else {
			previewer?.setPageLayout(settings.layoutChoice)
		}
		doublePageTurnMode.value = settings.doublePageTurnMode
		previewer?.setDoublePageTurnMode(settings.doublePageTurnMode)
		zoomChoice.value = settings.zoomChoice
		previewer?.setZoomMode(settings.zoomChoice)
		if (showAnnotations.value !== settings.showAnnotations) {
			showAnnotations.value = settings.showAnnotations
			previewer?.toggleAnnotations()
		}
		interleaveSongs.value = settings.interleaveSongs
		backgroundColor.value = settings.backgroundColor
		tightCrop.value = settings.tightCrop
		applyScoreAppearance(settings)
		options.applyAutoScrollSettings(settings)
	}

	function toggleSetlistOverride(enabled: boolean) {
		const libraryId = options.getLibraryId()
		const setlistId = options.getSetlistId()
		if (!setlistId || setlistId <= 0 || libraryId <= 0) return
		isSetlistOverride.value = enabled
		const setlistStore = createSetlistPerformanceStore(libraryId, setlistId)
		if (enabled) {
			setlistStore.save({
				...currentViewerSettings(),
				overrideEnabled: true,
			})
		} else {
			const libraryDefaults = createLibraryPerformanceStore(libraryId).get()
			setlistStore.save({
				...libraryDefaults,
				overrideEnabled: false,
			})
			applySettingsToPreviewer(libraryDefaults)
		}
	}

	function saveCurrentAsLibraryDefault() {
		const libraryId = options.getLibraryId()
		if (libraryId <= 0) return
		createLibraryPerformanceStore(libraryId).save(currentViewerSettings())
	}

	function onLayoutChange(choice: PerformanceLayoutChoice) {
		layoutChoice.value = choice
		const previewer = options.getPreviewer()
		if (choice === 'auto') {
			previewer?.setAutoLayout(true)
		} else {
			previewer?.setPageLayout(choice)
		}
		persistCurrentSettings()
	}

	function onDoublePageTurnModeChange(mode: DoublePageTurnMode) {
		doublePageTurnMode.value = mode
		options.getPreviewer()?.setDoublePageTurnMode(mode)
		persistCurrentSettings()
	}

	function onToggleInterleave() {
		interleaveSongs.value = !interleaveSongs.value
		persistCurrentSettings()
	}

	function onUpdateBackgroundColor(color: string) {
		backgroundColor.value = color
		persistCurrentSettings()
	}

	function onUpdateTightCrop(enabled: boolean) {
		tightCrop.value = enabled
		persistCurrentSettings()
	}

	function onZoomToggle() {
		const next: PerformanceZoomChoice = zoomChoice.value === 'fit-page' ? 'fit-width' : 'fit-page'
		zoomChoice.value = next
		options.getPreviewer()?.setZoomMode(next)
		persistCurrentSettings()
	}

	function onZoomSelect(value: string) {
		if (value === 'fit-page' || value === 'fit-width') {
			zoomChoice.value = value
			options.getPreviewer()?.setZoomMode(value)
			persistCurrentSettings()
		} else {
			options.getPreviewer()?.setZoomValue(value)
		}
	}

	function onZoomIn() {
		options.getPreviewer()?.zoomIn()
	}

	function onZoomOut() {
		options.getPreviewer()?.zoomOut()
	}

	function onToggleAnnotations() {
		showAnnotations.value = !showAnnotations.value
		options.getPreviewer()?.toggleAnnotations()
		persistCurrentSettings()
	}

	return {
		initialSettings: initialLoaded.settings,
		isSetlistOverride,
		showAnnotations,
		interleaveSongs,
		backgroundColor,
		tightCrop,
		layoutChoice,
		doublePageTurnMode,
		zoomChoice,
		scoreColorMode,
		scoreBrightness,
		scoreSepia,
		isNightMode,
		effectiveOverlayBackground,
		currentViewerSettings,
		persistCurrentSettings,
		applySettingsToPreviewer,
		toggleSetlistOverride,
		saveCurrentAsLibraryDefault,
		onUpdateScoreColorMode,
		onToggleNightMode,
		onUpdateScoreBrightness,
		onUpdateScoreSepia,
		onLayoutChange,
		onDoublePageTurnModeChange,
		onToggleInterleave,
		onUpdateBackgroundColor,
		onUpdateTightCrop,
		onZoomToggle,
		onZoomSelect,
		onZoomIn,
		onZoomOut,
		onToggleAnnotations,
	}
}

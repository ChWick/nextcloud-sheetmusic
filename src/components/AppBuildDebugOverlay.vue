<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { getAppVersionMetadata } from '../utils/pwaVersion'

declare const __SHEETMUSIC_BUILD_TIME__: string | undefined

/**
 * Debug build overlay — disabled by default and kept in code for verifying
 * app updates / Service Worker reloads.
 *
 * Enable for testing via any of:
 * - flipping `DEFAULT_ENABLED` to `true`
 * - URL query parameter `?debugBuild=1` (disable with `?debugBuild=0`)
 * - `localStorage.setItem('sheetmusic_debug_build_overlay', '1')`
 * - `window.__sheetmusicDebugBuildOverlay(true)`
 */
const DEFAULT_ENABLED = false
const STORAGE_KEY = 'sheetmusic_debug_build_overlay'

const isEnabled = ref(false)
const versionMeta = getAppVersionMetadata()
const bundleBuildTime = typeof __SHEETMUSIC_BUILD_TIME__ === 'string' && __SHEETMUSIC_BUILD_TIME__
	? __SHEETMUSIC_BUILD_TIME__
	: null
const loadedAt = new Date().toISOString()

function readInitialEnabled(): boolean {
	if (typeof window === 'undefined') {
		return DEFAULT_ENABLED
	}
	try {
		const searchParams = new URLSearchParams(window.location.search)
		const hashQueryIndex = window.location.hash.indexOf('?')
		const hashParams = hashQueryIndex >= 0
			? new URLSearchParams(window.location.hash.slice(hashQueryIndex + 1))
			: null
		const queryFlag = searchParams.get('debugBuild') ?? hashParams?.get('debugBuild')
		if (queryFlag === '1' || queryFlag === 'true') {
			window.localStorage?.setItem(STORAGE_KEY, '1')
			return true
		}
		if (queryFlag === '0' || queryFlag === 'false') {
			window.localStorage?.removeItem(STORAGE_KEY)
			return false
		}
		const stored = window.localStorage?.getItem(STORAGE_KEY)
		if (stored === '1' || stored === 'true') {
			return true
		}
	} catch {
		// Ignore storage / URL parsing errors
	}
	return DEFAULT_ENABLED
}

function setEnabled(next: boolean): void {
	isEnabled.value = next
	try {
		if (next) {
			window.localStorage?.setItem(STORAGE_KEY, '1')
		} else {
			window.localStorage?.removeItem(STORAGE_KEY)
		}
	} catch {
		// Ignore storage errors
	}
}

const displayBuildTime = computed(() => bundleBuildTime ?? versionMeta.buildDate ?? loadedAt)

function syncFromUrl(): void {
	isEnabled.value = readInitialEnabled()
}

onMounted(() => {
	syncFromUrl()
	if (typeof window !== 'undefined') {
		;(window as unknown as Record<string, unknown>).__sheetmusicDebugBuildOverlay = setEnabled
		window.addEventListener('hashchange', syncFromUrl)
	}
})

onUnmounted(() => {
	if (typeof window !== 'undefined') {
		delete (window as unknown as Record<string, unknown>).__sheetmusicDebugBuildOverlay
		window.removeEventListener('hashchange', syncFromUrl)
	}
})
</script>

<template>
	<aside
		v-if="isEnabled"
		:class="$style.overlay"
		role="status"
		aria-live="off"
		data-test="app-build-debug-overlay">
		<div :class="$style.lines">
			<span :class="$style.primary" data-test="debug-build-version">
				v{{ versionMeta.appVersion }} · {{ versionMeta.assetVersion }}
			</span>
			<span :class="$style.meta" data-test="debug-build-time">
				{{ t('sheetmusic', 'Built {time}', { time: displayBuildTime }) }}
			</span>
			<span
				v-if="versionMeta.buildDate && bundleBuildTime && versionMeta.buildDate !== bundleBuildTime"
				:class="$style.meta"
				data-test="debug-server-build-time">
				{{ t('sheetmusic', 'HTML {time}', { time: versionMeta.buildDate }) }}
			</span>
		</div>
	</aside>
</template>

<style module>
.overlay {
	position: fixed;
	left: 12px;
	bottom: 12px;
	z-index: 100100;
	display: flex;
	align-items: flex-start;
	padding: 4px 8px;
	border-radius: var(--border-radius, 6px);
	border: 1px solid color-mix(in srgb, var(--color-primary-element, #0082c9) 45%, transparent);
	background: color-mix(in srgb, var(--color-main-background, #ffffff) 55%, transparent);
	color: var(--color-main-text, #222222);
	opacity: 0.72;
	font-family: monospace;
	font-size: 0.72rem;
	line-height: 1.35;
	max-width: calc(100vw - 24px);
	pointer-events: none;
	user-select: none;
}

.lines {
	display: flex;
	flex-direction: column;
	gap: 1px;
	min-width: 0;
}

.primary {
	font-weight: 700;
	color: var(--color-main-text, #222222);
	white-space: nowrap;
}

.meta {
	color: var(--color-text-maxcontrast, #555555);
	white-space: nowrap;
}
</style>
